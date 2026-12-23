// Course coordinators sheet: for every semester (B.E. and M.Tech) the courses taken from the class timetables
// (theory first, then electives, then labs / projects), the faculty of each section, and the department and
// college-level coordinator chosen for each course. Same layout as the department's "Course Coordinators" sheet.
import ExcelJS from 'exceljs';
import { findCourse } from './timetableScheme.js';
import { courseAbbrOf } from './subjectAbbr.js';

const clean = (n = '') => String(n).replace(/\s+/g, ' ').trim();
const idOf = (v) => String(v && v._id ? v._id : v);
export const SECTIONS = ['IT-1', 'IT-2', 'IT-3'];
const TYPE_ORDER = { core: 0, pe: 1, oe: 1, project: 2, lab: 3 };
const FIRST_YEAR = { Odd: 'I', Even: 'II' };

/** classes = [{ semKey, sections }] of the term. Returns one block per semester, in descending order like the sheet. */
export function courseBlocks({ slots, classes, semType }) {
  const blocks = [];
  // the first-year semester is also a class of the term in the even semester: list it once
  const semKeys = [...new Set([...classes.map((c) => c.semKey), FIRST_YEAR[semType]])];
  for (const semKey of semKeys) {
    const first = semKey === FIRST_YEAR[semType];
    const mine = slots.filter((s) => {
      if (['activity', 'blocked', 'mentoring'].includes(s.kind)) return false;
      // first year: our own class slots plus what our faculty teach to other departments (external, no class)
      if (first) return s.semKey === semKey || (!s.semKey && s.kind === 'external');
      return s.semKey === semKey;
    });
    const courses = new Map();
    for (const s of mine) {
      const ext = s.kind === 'external';
      const sch = s.courseCode && !ext ? findCourse(semKey, s.courseCode) : null;
      const lab = s.kind === 'lab' || s.kind === 'project' || sch?.type === 'lab' || sch?.type === 'project' || (ext && /\blab\b/i.test(s.title || ''));
      const code = s.courseCode || s.subject?.code || '';
      const key = `${semKey}|${code || clean(s.title)}|${lab ? 'L' : 'T'}`;
      if (!courses.has(key)) {
        const abbr = ext ? '' : courseAbbrOf(s);
        const name = s.courseName || s.subject?.name || s.title;
        courses.set(key, {
          key,
          semKey,
          program: semKey.startsWith('M.Tech') ? 'M.Tech' : 'BE',
          type: sch?.type || (s.kind === 'elective' ? 'pe' : s.kind === 'project' ? 'project' : lab ? 'lab' : 'core'),
          group: s.group || sch?.group || '',
          code,
          title: abbr && abbr.toLowerCase() !== String(name).toLowerCase() && !(/lab/i.test(abbr) && /lab/i.test(name)) ? `${clean(name)} (${abbr})` : clean(name),
          order: sch ? sch.order : 1e6,
          sections: new Map(), // section -> Map(facultyId -> { name, batches })
          batches: new Set(),
        });
      }
      const c = courses.get(key);
      if (s.batch) c.batches.add(s.batch);
      const sec = !ext && s.section && s.section !== 'ALL' ? s.section : 'ALL';
      if (!c.sections.has(sec)) c.sections.set(sec, new Map());
      for (const f of s.faculty || []) {
        const id = idOf(f);
        const m = c.sections.get(sec);
        if (!m.has(id)) m.set(id, { name: clean(f.fullName), batches: new Set() });
        if (s.batch) m.get(id).batches.add(s.batch);
      }
    }
    const rows = [...courses.values()]
      .sort((a, b) => (TYPE_ORDER[a.type] ?? 0) - (TYPE_ORDER[b.type] ?? 0) || a.group.localeCompare(b.group) || a.order - b.order || a.title.localeCompare(b.title))
      .map((c) => {
        const sections = {};
        for (const [sec, people] of c.sections) {
          sections[sec] = [...people.values()].map((p) => (c.batches.size > 1 && p.batches.size ? `${p.name} (${[...p.batches].sort().join(', ')})` : p.name));
        }
        return { key: c.key, semKey, program: c.program, type: c.type, group: c.group, code: c.code, title: c.title, sections };
      });
    if (rows.length || !first) blocks.push({ semKey, program: semKey.startsWith('M.Tech') ? 'M.Tech' : 'BE', rows });
  }
  return blocks;
}

const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };
const semNo = (k) => ROMAN[k.replace('M.Tech ', '')] || 0;
export const orderBlocks = (blocks) => [...blocks].sort((a, b) => (a.program === b.program ? semNo(b.semKey) - semNo(a.semKey) : a.program === 'BE' ? -1 : 1));

export const kindLabel = (r) => (r.type === 'core' ? 'CORE' : r.type === 'pe' || r.type === 'oe' ? r.group || 'ELECTIVE' : r.type === 'project' ? 'PROJECT' : 'LAB');

/** Merge the saved coordinators (and the manually added courses) into the blocks. */
export function withCoordinators(blocks, saved = [], manual = []) {
  const by = new Map((saved || []).map((e) => [e.key, e]));
  const out = blocks.map((b) => ({ ...b, rows: b.rows.map((r) => ({ ...r, dept: by.get(r.key)?.dept || null, college: by.get(r.key)?.college || null })) }));
  for (const m of manual || []) {
    let b = out.find((x) => x.semKey === m.semKey);
    if (!b) out.push((b = { semKey: m.semKey, program: m.semKey.startsWith('M.Tech') ? 'M.Tech' : 'BE', rows: [] }));
    b.rows.push({
      key: m.key, manual: true, semKey: m.semKey, program: b.program, type: m.type || 'core', group: m.group || '', code: m.code || '', title: m.title || '',
      sections: Object.fromEntries(Object.entries(m.sections || {}).map(([k, v]) => [k, String(v || '').split('\n').map(clean).filter(Boolean)])),
      dept: by.get(m.key)?.dept || null, college: by.get(m.key)?.college || null,
    });
  }
  return orderBlocks(out);
}

// ---- Excel ----------------------------------------------------------------------------------------
const THIN = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const HEAD = ['S.No', 'Elective/\nCore', 'Course\nCode', 'Title of the Course', 'Section IT-1', 'Section IT-2', 'Section IT-3', 'Dept. Course Coordinator', 'Contact Number', 'Mail ID', 'College Level Course Coordinator', 'Contact Number', 'Mail ID'];
const WIDTHS = [6, 11, 11, 30, 26, 26, 26, 26, 15, 30, 26, 15, 30];

export async function buildCoordinatorWorkbook({ academicYear, semType, blocks }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'EduPrefs';
  const ws = wb.addWorksheet(`${semType} Semester`);
  WIDTHS.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  const cell = (r, c, v, o = {}) => {
    const x = ws.getCell(r, c);
    x.value = v;
    x.font = { name: 'Cambria', size: o.size || 12, bold: !!o.bold };
    x.alignment = { horizontal: o.left ? 'left' : 'center', vertical: 'middle', wrapText: true };
    if (!o.noBorder) x.border = BORDER;
    return x;
  };
  ws.mergeCells(1, 1, 1, 13);
  cell(1, 1, 'CHAITANYA BHARATHI INSTITUTE OF TECHNOLOGY(A)\nDepartment of Information Technology', { bold: true, size: 13, noBorder: true });
  ws.getRow(1).height = 40;
  ws.mergeCells(2, 1, 2, 13);
  cell(2, 1, `COURSE COORDINATORS AY: ${academicYear} ${semType.toUpperCase()} SEMESTER`, { bold: true, size: 12, noBorder: true });
  ws.getRow(2).height = 24;
  let r = 3;
  let n = 0;
  for (const b of blocks) {
    if (!b.rows.length) continue;
    const mt = b.program === 'M.Tech';
    ws.mergeCells(r, 1, r, 4);
    cell(r, 1, mt ? `${b.semKey.replace('M.Tech ', 'M.Tech ')} SEM` : `${b.semKey} SEM`, { bold: true, left: true, noBorder: true });
    r += 1;
    HEAD.forEach((h, i) => {
      const t = mt && (i === 4) ? 'Section AI&ROB' : h;
      const x = cell(r, i + 1, t, { bold: true });
      x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
    });
    if (mt) ws.mergeCells(r, 5, r, 7);
    ws.getRow(r).height = 32;
    r += 1;
    let groupStart = null;
    n = 0;
    b.rows.forEach((row, i) => {
      n += 1;
      cell(r, 1, n);
      const label = kindLabel(row);
      cell(r, 2, label, { bold: true });
      cell(r, 3, row.code);
      cell(r, 4, row.title, { left: true });
      const txt = (k) => (row.sections[k] || []).join('\n');
      const all = row.sections.ALL ? row.sections.ALL.join('\n') : null;
      const secs = mt ? Object.values(row.sections).flat().filter((v, j, a) => a.indexOf(v) === j).join('\n') : null;
      if (mt) {
        ws.mergeCells(r, 5, r, 7);
        cell(r, 5, secs);
        [6, 7].forEach((k) => { ws.getCell(r, k).border = BORDER; });
      } else if (all !== null && !SECTIONS.some((s) => row.sections[s])) {
        ws.mergeCells(r, 5, r, 7);
        cell(r, 5, all);
        [6, 7].forEach((k) => { ws.getCell(r, k).border = BORDER; });
      } else {
        SECTIONS.forEach((s, j) => cell(r, 5 + j, [txt(s), all].filter(Boolean).join('\n') || ''));
      }
      const d = row.dept || {};
      const c = row.college || {};
      cell(r, 8, d.name || '');
      cell(r, 9, d.phone || '');
      cell(r, 10, d.email || '');
      cell(r, 11, c.name || '');
      cell(r, 12, c.phone || '');
      cell(r, 13, c.email || '');
      const lines = Math.max(1, ...[5, 6, 7].map((k) => String(ws.getCell(r, k).value || '').split('\n').length));
      ws.getRow(r).height = Math.max(26, 17 * lines + 4);
      // merge the Elective/Core label over consecutive rows of the same elective group
      const next = b.rows[i + 1];
      const elective = row.type === 'pe' || row.type === 'oe';
      if (elective && groupStart === null) groupStart = r;
      if (groupStart !== null && !(next && next.type === row.type && next.group === row.group)) {
        if (r > groupStart) ws.mergeCells(groupStart, 2, r, 2);
        groupStart = null;
      }
      r += 1;
    });
    r += 1;
  }
  ws.mergeCells(r + 1, 11, r + 1, 13);
  cell(r + 1, 11, 'Head of the Department', { bold: true, noBorder: true });
  ws.mergeCells(r + 2, 11, r + 2, 13);
  cell(r + 2, 11, 'IT', { bold: true, noBorder: true });
  ws.pageSetup = { orientation: 'landscape', paperSize: 8, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
