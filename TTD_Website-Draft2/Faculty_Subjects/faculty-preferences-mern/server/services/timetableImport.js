import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { checkPlacement, DAYS, PERIODS_PER_DAY } from './timetableRules.js';

// Import of timetable allotments from the Excel template. Each row is one block
// (one period, or several consecutive periods for a lab). Rows are checked one after another
// against what is already saved AND the rows above them, using the same rules as the grid.

export const TEMPLATE_COLUMNS = [
  { key: 'semKey', header: 'Semester', width: 12, note: 'III, V, VII, IV, VI, VIII, M.Tech I ...' },
  { key: 'section', header: 'Section', width: 10, note: 'IT-1, IT-2, IT-3, AI&ROB, or ALL for an elective common to every section' },
  { key: 'day', header: 'Day', width: 8, note: 'MON TUE WED THU FRI SAT' },
  { key: 'startPeriod', header: 'Start Period', width: 12, note: '1 to 6' },
  { key: 'count', header: 'No. of Periods', width: 14, note: '1 for theory; any length for a lab (no crossing lunch)' },
  { key: 'kind', header: 'Type', width: 12, note: 'theory, lab, project, elective, activity, external, blocked' },
  { key: 'subjectCode', header: 'Subject Code', width: 14, note: 'Optional. Must match a subject already in CBIT eSutra' },
  { key: 'title', header: 'Label in grid', width: 22, note: 'e.g. DAA, JP LAB, LIBRARY. If empty, the subject short name is used' },
  { key: 'batch', header: 'Batch', width: 8, note: 'B1, B2, B3 (3-batch lab) or short form + 1 or 2 like EMP1, EMP2 (2-batch lab); empty for whole class' },
  { key: 'room', header: 'Room', width: 20, note: 'Lab room, exactly as in the Lists sheet. Optional' },
  { key: 'faculty', header: 'Faculty', width: 40, note: 'Name or CBIT email; separate several with ;  (blocked/external rows need the faculty)' },
];

const KINDS = ['theory', 'lab', 'project', 'elective', 'activity', 'external', 'blocked'];

const normName = (s = '') =>
  String(s)
    .toLowerCase()
    .replace(/\b(dr|mr|mrs|ms|prof|sri|smt)\b\.?/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Query tokens must each be a prefix of some candidate token ("V. Srikanth" -> "Vaskula Srikanth").
function matchFaculty(token, users) {
  const t = String(token).trim();
  if (!t) return { error: 'empty faculty entry' };
  const byEmail = users.find((u) => u.email && u.email.toLowerCase() === t.toLowerCase());
  if (byEmail) return { user: byEmail };
  const q = normName(t).split(' ').filter(Boolean);
  if (!q.length) return { error: `Cannot read faculty "${t}"` };
  const exact = users.filter((u) => normName(u.fullName) === q.join(' '));
  if (exact.length === 1) return { user: exact[0] };
  const loose = users.filter((u) => {
    const c = normName(u.fullName).split(' ');
    return q.every((qt) => c.some((ct) => ct.startsWith(qt)));
  });
  if (loose.length === 1) return { user: loose[0] };
  if (loose.length === 0) return { error: `Faculty "${t}" not found. Add them as a user first, or use their email.` };
  return { error: `Faculty "${t}" matches ${loose.length} people (${loose.slice(0, 3).map((u) => u.fullName).join(', ')}...). Use the email.` };
}

const toDay = (v) => {
  const s = String(v ?? '').trim().toUpperCase().slice(0, 3);
  return DAYS.indexOf(s);
};

/**
 * @param {object[]} rows      parsed template rows keyed by TEMPLATE_COLUMNS keys
 * @param {object}   ctx       { users, subjects, existing (plain entries), scope: {academicYear, semType} }
 * @returns {{rows: object[], proposed: object[]}} per-row result and the entries that can be saved
 */
export function planImport(rows, ctx) {
  const results = [];
  const proposedAll = [];
  const working = [...ctx.existing];

  rows.forEach((raw, i) => {
    const r = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v == null ? '' : typeof v === 'object' ? String(v) : v]));
    const res = { index: i + 1, status: 'ok', messages: [], row: r };
    const fail = (m) => {
      res.status = 'error';
      res.messages.push(m);
    };

    if (Object.values(r).every((v) => String(v).trim() === '')) return; // blank line

    const kind = String(r.kind).trim().toLowerCase();
    if (!KINDS.includes(kind)) fail(`Type "${r.kind}" must be one of ${KINDS.join(', ')}`);
    const day = toDay(r.day);
    if (day < 0) fail(`Day "${r.day}" must be MON to SAT`);
    const start = Number(r.startPeriod);
    const count = r.count === '' ? 1 : Number(r.count);
    if (!Number.isInteger(start) || start < 1 || start > PERIODS_PER_DAY) fail('Start Period must be 1 to 6');
    if (!Number.isInteger(count) || count < 1 || start + count - 1 > PERIODS_PER_DAY) fail('No. of Periods goes past period 6');

    const needsClass = ['theory', 'lab', 'project', 'elective', 'activity'].includes(kind);
    const semKey = String(r.semKey).trim();
    const section = String(r.section).trim();
    if (needsClass && (!semKey || !section)) fail('Semester and Section are required');

    let subject;
    const code = String(r.subjectCode).trim().toUpperCase();
    if (code) {
      subject = ctx.subjects.find((s) => String(s.code).toUpperCase() === code);
      if (!subject) fail(`Subject code ${code} not found in CBIT eSutra`);
    }
    const title = String(r.title).trim() || subject?.name || '';
    if (!title) fail('Give a Label or a Subject Code');

    const faculty = [];
    String(r.faculty)
      .split(/[;\n]/)
      .map((x) => x.trim())
      .filter(Boolean)
      .forEach((tok) => {
        const m = matchFaculty(tok, ctx.users);
        if (m.error) fail(m.error);
        else if (!faculty.some((f) => String(f._id) === String(m.user._id))) faculty.push(m.user);
      });
    if (['external', 'blocked'].includes(kind) && faculty.length === 0) fail('Blocked/external rows need the faculty');

    if (res.status !== 'error') {
      const blockId = crypto.randomUUID();
      const proposed = Array.from({ length: count }, (_, k) => ({
        ...ctx.scope,
        day,
        period: start + k,
        kind,
        title,
        subject: subject?._id,
        faculty: faculty.map((f) => String(f._id)),
        semKey: needsClass ? semKey : undefined,
        section: needsClass ? section : undefined,
        batch: String(r.batch).trim() || undefined,
        room: String(r.room).trim() || undefined,
        blockId,
      }));
      const { errors, warnings } = checkPlacement(working, proposed);
      if (errors.length) {
        errors.forEach((e) => fail(e.message));
      } else {
        if (warnings.length) {
          res.status = 'warning';
          warnings.forEach((w) => res.messages.push(w.message));
        }
        working.push(...proposed);
        proposedAll.push({ index: res.index, status: res.status, entries: proposed });
      }
    }
    results.push(res);
  });

  return { rows: results, proposed: proposedAll };
}

// ---------- the downloadable template ----------
export async function buildTemplate({ users, subjects, meta }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'CBIT IT Timetable';

  const info = wb.addWorksheet('Instructions');
  info.getColumn(1).width = 120;
  [
    `Timetable import template, AY ${meta.academicYear} ${meta.semType} semester`,
    '',
    'Fill the "TT Data" sheet, one row per block, then upload it on the Timetable page (Import).',
    'A theory class is one row with No. of Periods = 1. A lab is one row; set No. of Periods to its real length.',
    'Rows are checked in order. A row that clashes with the timetable or an earlier row is rejected and nothing else is affected.',
    'Rules checked: faculty busy, class/batch busy, room busy, max 5 periods a day per faculty, no block across lunch.',
    'Blocked / external rows mark a faculty member busy (other department, First Year). They need the Faculty column.',
    'Faculty: use the name as in the Lists sheet, or the CBIT email. Several faculty: separate with ;',
    'Column guide:',
    ...TEMPLATE_COLUMNS.map((c) => `   ${c.header}: ${c.note}`),
  ].forEach((t, i) => {
    info.getCell(i + 1, 1).value = t;
    if (i === 0) info.getCell(1, 1).font = { bold: true, size: 13 };
  });

  const ws = wb.addWorksheet('TT Data', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = TEMPLATE_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
  const firstClass = meta.classes[0];
  const example = [
    { semKey: firstClass.semKey, section: firstClass.sections[0], day: 'MON', startPeriod: 1, count: 3, kind: 'lab', subjectCode: '', title: 'JP LAB', batch: 'B1', room: meta.labRooms[0], faculty: users[0]?.fullName || '' },
    { semKey: firstClass.semKey, section: firstClass.sections[0], day: 'TUE', startPeriod: 2, count: 1, kind: 'theory', subjectCode: '', title: 'DAA', batch: '', room: '', faculty: users[1]?.fullName || '' },
    { semKey: firstClass.semKey, section: firstClass.sections[0], day: 'WED', startPeriod: 6, count: 1, kind: 'activity', subjectCode: '', title: 'SPORTS', batch: '', room: '', faculty: '' },
    { semKey: '', section: '', day: 'THU', startPeriod: 4, count: 3, kind: 'external', subjectCode: '', title: 'First Year - PSPC', batch: '', room: '', faculty: users[2]?.fullName || '' },
  ];
  example.forEach((e) => ws.addRow(e));
  ws.getCell('A8').value = '';

  const lists = wb.addWorksheet('Lists');
  const cols = [
    ['Days', DAYS],
    ['Types', KINDS],
    ['Batches', meta.batches],
    ['Rooms', meta.labRooms],
    ['Semesters', meta.classes.map((c) => c.semKey)],
    ['Sections', [...new Set(meta.classes.flatMap((c) => c.sections)), 'ALL']],
    ['Faculty', users.map((u) => u.fullName)],
    ['Subject codes', subjects.map((s) => `${s.code}`)],
    ['Subject names', subjects.map((s) => s.name)],
  ];
  cols.forEach(([h, vals], i) => {
    lists.getCell(1, i + 1).value = h;
    lists.getCell(1, i + 1).font = { bold: true };
    lists.getColumn(i + 1).width = Math.max(14, h.length + 2);
    vals.forEach((v, j) => (lists.getCell(j + 2, i + 1).value = v));
  });
  const colLetter = (i) => String.fromCharCode(65 + i);
  const range = (i, n) => `Lists!$${colLetter(i)}$2:$${colLetter(i)}$${Math.max(2, n + 1)}`;
  const dv = (col, listIdx, n) => {
    for (let r = 2; r <= 500; r++) {
      ws.getCell(`${col}${r}`).dataValidation = { type: 'list', allowBlank: true, formulae: [range(listIdx, n)] };
    }
  };
  dv('A', 4, meta.classes.length);
  dv('B', 5, [...new Set(meta.classes.flatMap((c) => c.sections))].length + 1);
  dv('C', 0, DAYS.length);
  dv('F', 1, KINDS.length);
  dv('I', 2, meta.batches.length);
  dv('J', 3, meta.labRooms.length);
  return wb.xlsx.writeBuffer();
}
