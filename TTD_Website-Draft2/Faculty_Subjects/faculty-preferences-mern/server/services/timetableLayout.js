// Builds a renderer-independent layout for each timetable sheet. Both the Excel and the PDF
// renderers draw from this, so merged lab blocks, the subject table and the in-charges block
// always look the same in both formats.
//
// Sheet columns (8): Day | P1 | P2 | P3 | lunch | P4 | P5 | P6
// Column widths are chosen so the whole sheet has the proportions of an A4 page, which lets
// Excel's "fit to page" fill the paper instead of leaving it half empty.
import { subjectAbbr, gridLabel } from './subjectAbbr.js';

export const COL_WIDTHS_PORTRAIT = [11, 15, 15, 15, 3.5, 15, 15, 15];
export const COL_WIDTHS_LANDSCAPE = [13, 21, 21, 21, 4, 21, 21, 21];
export const colWidthsFor = (orientation) => (orientation === 'landscape' ? COL_WIDTHS_LANDSCAPE : COL_WIDTHS_PORTRAIT);
export const PERIOD_COL = { 1: 2, 2: 3, 3: 4, 4: 6, 5: 7, 6: 8 }; // 1-based sheet columns
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

const clean = (n = '') => String(n).replace(/\s+/g, ' ').trim();
const idOf = (v) => String(v && v._id ? v._id : v);
// A subject taught as theory and lab shares one record; the lab row is named "<subject> Lab".
const courseName = (s) => {
  const name = s.subject?.name || s.title;
  return s.kind === 'lab' && !/\blab\b/i.test(name) ? `${name} Lab` : name;
};
const batchSuffix = (s) => (s.batch ? ` (${s.batch})` : '');
const facultyNames = (s) => (s.faculty || []).map((f) => clean(f.fullName)).join(', ');

// Build grid rows. Consecutive periods (same half of the day) that hold exactly the same set of
// blocks are merged into one cell, so a 3-period lab shows as one wide cell.
function gridRows(meta, slots, textFor) {
  return meta.days.map((day, d) => {
    const cells = [];
    const perPeriod = meta.periods.map((p) => {
      const here = slots.filter((s) => s.day === d && s.period === p.n);
      const byBlock = new Map();
      here.forEach((s) => byBlock.set(s.blockId, s));
      const blocks = [...byBlock.values()];
      return {
        p: p.n,
        key: [...byBlock.keys()].sort().join('|'),
        text: blocks.map(textFor).join('\n'),
      };
    });
    let i = 0;
    while (i < perPeriod.length) {
      const cur = perPeriod[i];
      let span = 1;
      const half = (n) => (n <= meta.lunchAfterPeriod ? 0 : 1);
      while (
        cur.key &&
        i + span < perPeriod.length &&
        perPeriod[i + span].key === cur.key &&
        half(perPeriod[i + span].p) === half(cur.p)
      ) {
        span += 1;
      }
      cells.push({ p: cur.p, span, text: cur.text });
      i += span;
    }
    return { day, cells };
  });
}

const common = (meta) => ({
  periodHeads: meta.periods.map((p) => ({ p: p.n, roman: ROMAN[p.n - 1], label: p.label })),
  days: meta.days,
});

function personRow(role, p) {
  return [
    { text: role, span: 3 },
    { text: p.name || '', span: 2 },
    { text: p.email || '', span: 2 },
    { text: p.phone || '', span: 1 },
  ];
}

function classSheet(meta, slots, settings, semKey, section) {
  const mine = slots.filter((s) => s.semKey === semKey && (s.section === section || s.section === 'ALL'));
  const cls = (settings.classes || []).find((c) => c.semKey === semKey && c.section === section) || {};

  // Subject / faculty table (theory, labs, projects; activities are not courses)
  const seen = new Set();
  const core = [];
  const practicals = [];
  for (const s of mine) {
    if (['activity', 'external', 'blocked'].includes(s.kind)) continue;
    const key = `${s.kind === 'lab' ? 'L' : 'T'}|${s.subject?._id || s.title}|${(s.faculty || []).map(idOf).join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const fac = s.faculty || [];
    const abbr = s.subject ? subjectAbbr(s.subject, s.kind) : '';
    const row = [
      { text: s.subject?.code || '', span: 1 },
      { text: `${courseName(s)}${abbr ? ` (${abbr})` : ''}`, span: 2 },
      { text: fac.map((f) => clean(f.fullName)).join('\n'), span: 2 },
      { text: fac.map((f) => f.email || '').join('\n'), span: 2 },
      { text: fac.map((f) => f.phone || '').join('\n'), span: 1 },
    ];
    (s.kind === 'lab' ? practicals : core).push(row);
  }
  const heading = (text) => [{ text, span: 8, heading: true }];
  const subjectRows = [
    ...(core.length ? [heading('Core Subjects'), ...core] : []),
    ...(practicals.length ? [heading('Practicals'), ...practicals] : []),
  ];

  const inch = [
    personRow('Class Incharge', cls.classIncharge || {}),
    ...(settings.coordinators || []).map((c) => personRow(c.role, c)),
  ];
  const mentors = (cls.mentors && cls.mentors.length ? cls.mentors : [{ label: 'Mentors' }]).map((m) =>
    personRow(m.label ? (m.label.startsWith('Mentors') ? m.label : `Mentors: ${m.label}`) : 'Mentors', m)
  );

  return {
    name: `${semKey} ${section}`,
    orientation: 'portrait',
    titles: [
      'CHAITANYA BHARATHI INSTITUTE OF TECHNOLOGY (A)',
      'Department of Information Technology',
      `Class Time Table for the AY ${meta.academicYear} ${meta.semType.toUpperCase()} Semester`,
    ],
    infoLine: [`Class: ${semKey} Semester ${section}`, `W.E.F.: ${settings.wef || ''}`, `Room No: ${cls.room || ''}`],
    ...common(meta),
    rows: gridRows(meta, mine, (s) => `${gridLabel(s)}${batchSuffix(s)}`),
    tables: [
      { head: [['Sub-Code', 1], ['Course Name', 2], ['Name of the Faculty', 2], ['Mail ID', 2], ['Mobile Number', 1]], rows: subjectRows },
      { head: [['Incharges and Co-Ordinators', 3], ['Name of the Faculty', 2], ['Mail ID', 2], ['Mobile Number', 1]], rows: [...inch, ...mentors] },
    ],
    footerLeft: 'Time Table Incharges',
    footer: 'HEAD OF DEPT, IT',
  };
}

function facultySheet(meta, slots, f) {
  const mine = slots.filter((s) => (s.faculty || []).some((x) => idOf(x) === idOf(f)));
  const count = (kinds) => mine.filter((s) => kinds.includes(s.kind)).length;
  return {
    name: clean(f.fullName).replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Faculty',
    orientation: 'landscape',
    titles: [
      'CHAITANYA BHARATHI INSTITUTE OF TECHNOLOGY (A)',
      'Department of Information Technology',
      `BE ${meta.semType.toUpperCase()} Semester, AY: ${meta.academicYear}`,
    ],
    infoLine: [`Name: ${clean(f.fullName)}`, f.phone ? `Ph: ${f.phone}` : '', ''],
    ...common(meta),
    rows: gridRows(meta, mine, (s) => `${gridLabel(s)}${s.semKey ? ' ' + s.semKey + ' SEM ' + (s.section || '') : ''}${batchSuffix(s)}`),
    tables: [
      {
        head: [['WORK LOAD', 1], ['Theory:', 1], ['Practical:', 1], ['Projects:', 1], ['Mentor / Others:', 2], ['Total:', 2]],
        rows: [[
          { text: '', span: 1 },
          { text: String(count(['theory', 'elective'])), span: 1 },
          { text: String(count(['lab'])), span: 1 },
          { text: String(count(['project'])), span: 1 },
          { text: String(count(['activity', 'external', 'blocked'])), span: 2 },
          { text: String(mine.length), span: 2 },
        ]],
        center: true,
      },
    ],
    footerLeft: 'Time Table Incharges',
    footer: 'Head of the Department',
  };
}

function roomSheet(meta, slots, room) {
  const mine = slots.filter((s) => s.room === room);
  return {
    name: room.replace(/[\\/*?:[\]]/g, '').slice(0, 31),
    orientation: 'landscape',
    titles: [
      'CHAITANYA BHARATHI INSTITUTE OF TECHNOLOGY',
      'Department of Information Technology',
      `LAB TIME TABLES, ${meta.semType.toUpperCase()} SEM AY: ${meta.academicYear}`,
    ],
    infoLine: [room, '', ''],
    ...common(meta),
    rows: gridRows(meta, mine, (s) => `${gridLabel(s)} ${s.semKey || ''} ${s.section || ''}${batchSuffix(s)}\n${facultyNames(s)}`),
    tables: [],
    footerLeft: 'Time Table Incharges',
    footer: 'Head of the Department',
  };
}

function buildSheetsRaw({ type, meta, slots, faculty = [], settings = {}, all, group, semKey, section, id, room }) {
  if (type === 'class') {
    const targets = all ? meta.classes.flatMap((c) => c.sections.map((s) => [c.semKey, s])) : [[semKey, section]];
    return targets.map(([k, s]) => classSheet(meta, slots, settings, k, s));
  }
  if (type === 'faculty') {
    const busy = new Set(slots.flatMap((s) => (s.faculty || []).map(idOf)));
    // `faculty` arrives already in timetable order; filtering keeps that order.
    const list = all
      ? faculty.filter((f) => busy.has(idOf(f)) && (!group || (f.group || 'it') === group))
      : faculty.filter((f) => idOf(f) === String(id));
    return list.map((f) => facultySheet(meta, slots, f));
  }
  if (type === 'room') return (all ? meta.labRooms : [room]).map((r) => roomSheet(meta, slots, r));
  return [];
}

export function buildSheets(opts) {
  const sheets = buildSheetsRaw(opts);
  const signatures = (opts.settings && opts.settings.signatures) || {};
  sheets.forEach((sh) => {
    sh.signatures = signatures;
  });
  return sheets;
}
