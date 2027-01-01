// Builds a renderer-independent layout for each timetable sheet. Both the Excel and the PDF
// renderers draw from this, so merged lab blocks, the subject table and the in-charges block
// always look the same in both formats.
//
// Sheet columns (8): Day | P1 | P2 | P3 | lunch | P4 | P5 | P6
// Column widths are chosen so the whole sheet has the proportions of an A4 page, which lets
// Excel's "fit to page" fill the paper instead of leaving it half empty.
import { subjectAbbr, courseAbbrOf, classLabel } from './subjectAbbr.js';
import { findCourse, groupTitleOf } from './timetableScheme.js';

export const COL_WIDTHS_PORTRAIT = [16, 17, 17, 17, 8, 17, 17, 17];
export const COL_WIDTHS_LANDSCAPE = [17, 23, 23, 23, 8, 23, 23, 23];
export const colWidthsFor = (orientation) => (orientation === 'landscape' ? COL_WIDTHS_LANDSCAPE : COL_WIDTHS_PORTRAIT);
export const LAB_DAY_H = 52; // points per day row in a lab-room timetable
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
const isLabWork = (s) => (s.kind === 'lab' || s.kind === 'project') && s.batch;

// Merges neighbouring periods of one half day that hold the same blocks into one cell.
function runs(meta, list) {
  const cells = [];
  let i = 0;
  const half = (n) => (n <= meta.lunchAfterPeriod ? 0 : 1);
  while (i < list.length) {
    const cur = list[i];
    let span = 1;
    while (cur.key && i + span < list.length && list[i + span].key === cur.key && half(list[i + span].p) === half(cur.p)) span += 1;
    cells.push({ p: cur.p, span, text: cur.text });
    i += span;
  }
  return cells;
}

// In a class timetable the batches of a lab session do not always need the same number of periods: with two 3-hour
// labs and a 2-hour Mini Project, the batch doing the project has a free third period, which the department
// spends in the LIBRARY. Those free periods are added here (for printing only, nothing is stored).
function libraryFillers(meta, daySlots) {
  const out = [];
  for (const half of [0, 1]) {
    const inHalf = (n) => (n <= meta.lunchAfterPeriod ? 0 : 1) === half;
    const lab = daySlots.filter((s) => isLabWork(s) && inHalf(s.period));
    if (!lab.length) continue;
    const lo = Math.min(...lab.map((s) => s.period));
    const hi = Math.max(...lab.map((s) => s.period));
    for (const b of new Set(lab.map((s) => s.batch))) {
      const mine = lab.find((s) => s.batch === b);
      for (let q = lo; q <= hi; q++) {
        const busy = daySlots.some((s) => s.period === q && (s.batch === b || !s.batch) && (s.semKey || '') === (mine.semKey || '') && (s.section || '') === (mine.section || ''));
        if (!busy) {
          out.push({ day: mine.day, period: q, kind: 'activity', title: 'LIBRARY', batch: b, semKey: mine.semKey, section: mine.section, blockId: `fill-${mine.day}-${half}-${b}` });
        }
      }
    }
  }
  return out;
}

// One row per day. A day whose lab batches differ in length gets a second line: the full-length labs are merged
// across the whole session on the first line, the shorter ones (Mini Project, then LIBRARY) are split below.
function gridRows(meta, slots, textFor, opts = {}) {
  const half = (n) => (n <= meta.lunchAfterPeriod ? 0 : 1);
  return meta.days.map((day, di) => {
    const d = meta.dayIndex ? meta.dayIndex[di] : di; // slot.day indexes the full week even when some days are hidden
    let today = slots.filter((s) => s.day === d);
    if (opts.libraryFill) today = [...today, ...libraryFillers(meta, today)];
    const info = (p, only) => {
      const byBlock = new Map();
      today.filter((s) => s.period === p.n && (!only || only(s))).forEach((s) => byBlock.set(s.blockId, s));
      const blocks = [...byBlock.values()];
      return { p: p.n, key: [...byBlock.keys()].sort().join('|'), text: opts.joinBlocks ? opts.joinBlocks(blocks) : [...new Set(blocks.map(textFor))].join(' / ') };
    };
    const plain = () => runs(meta, meta.periods.map((p) => info(p)));

    // which periods hold lab work, and is that work of uneven length?
    let split = null;
    if (opts.libraryFill) {
      for (const h of [0, 1]) {
        const lab = today.filter((s) => isLabWork(s) && half(s.period) === h);
        if (!lab.length) continue;
        const lo = Math.min(...lab.map((s) => s.period));
        const hi = Math.max(...lab.map((s) => s.period));
        const win = meta.periods.filter((p) => p.n >= lo && p.n <= hi);
        const periodsOf = new Map(); // blockId -> periods it occupies
        today.filter((s) => s.period >= lo && s.period <= hi).forEach((s) => periodsOf.set(s.blockId, (periodsOf.get(s.blockId) || new Set()).add(s.period)));
        const full = new Set([...periodsOf].filter(([, ps]) => ps.size === win.length).map(([id]) => id));
        if (full.size && full.size < periodsOf.size && win.length > 1) {
          split = { lo, hi, win, full };
          break;
        }
      }
    }
    if (!split) return { day, cells: plain() };

    const line1 = [];
    const line2 = [];
    const before = runs(meta, meta.periods.filter((p) => p.n < split.lo).map((p) => info(p)));
    const after = runs(meta, meta.periods.filter((p) => p.n > split.hi).map((p) => info(p)));
    line1.push(...before.map((c) => ({ ...c, rowspan: 2 })));
    line1.push(...runs(meta, split.win.map((p) => info(p, (s) => split.full.has(s.blockId)))));
    line2.push(...runs(meta, split.win.map((p) => info(p, (s) => !split.full.has(s.blockId)))).filter((c) => c.text));
    line1.push(...after.map((c) => ({ ...c, rowspan: 2 })));
    return { day, cells: line1, lines: [line1, line2] };
  });
}

const common = (meta) => ({
  periodHeads: meta.periods.map((p) => ({ p: p.n, roman: ROMAN[p.n - 1], label: p.label })),
  days: meta.days,
});

function personRow(role, p) {
  return [
    { text: role, span: 3 },
    { text: p.name || '', span: 2, bold: /^(class incharge|mentors)/i.test(role) },
    { text: p.email || '', span: 2, link: true },
    { text: p.phone || '', span: 1, align: 'center' },
  ];
}


const mailCell = (text, span = 2) => ({ text, span, link: true });

// Subject / faculty table in the layout of the department's timetables: Core Subjects, the elective groups
// (Professional Elective - I ...), Open Electives, then Practicals. One course = one block of rows with the
// code and name merged down; several faculty (batches) go on the following rows.
function subjectTable(mine, semKey) {
  const courses = new Map();
  for (const s of mine) {
    if (['activity', 'external', 'blocked', 'mentoring'].includes(s.kind)) continue;
    const scheme = s.courseCode ? findCourse(semKey, s.courseCode) : null;
    const key = s.courseCode || `legacy|${s.subject?._id || s.title}|${s.kind === 'lab' ? 'L' : 'T'}`;
    if (!courses.has(key)) {
      const abbr = courseAbbrOf(s);
      const name = s.courseName || courseName(s);
      courses.set(key, {
        code: s.courseCode || s.subject?.code || '',
        text: s.courseCode ? `${name} (${abbr})` : `${name}${s.subject ? ` (${subjectAbbr(s.subject, s.kind)})` : ''}`,
        type: scheme?.type || (s.kind === 'elective' ? 'pe' : s.kind === 'lab' || s.kind === 'project' ? 'lab' : 'core'),
        group: s.group || '',
        order: scheme ? scheme.order : 1e6,
        faculty: new Map(),
        batches: new Set(),
      });
    }
    const c = courses.get(key);
    if (s.batch) c.batches.add(s.batch);
    for (const f of s.faculty || []) {
      const id = idOf(f);
      if (!c.faculty.has(id)) c.faculty.set(id, { f, batches: new Set() });
      if (s.batch) c.faculty.get(id).batches.add(s.batch);
    }
  }

  const list = [...courses.values()].sort((a, b) => a.order - b.order);
  const sections = [];
  const section = (title) => {
    let x = sections.find((y) => y.title === title);
    if (!x) sections.push((x = { title, rows: [] }));
    return x;
  };
  const labs = [];
  for (const c of list) {
    if (c.type === 'lab' || c.type === 'project') labs.push(c);
    else if (c.type === 'core') section('Core Subjects').rows.push(c);
    else section(groupTitleOf(semKey, c.group) || 'Electives').rows.push(c);
  }
  // core first, then elective groups in scheme order, then practicals
  const coreFirst = [...sections.filter((x) => x.title === 'Core Subjects'), ...sections.filter((x) => x.title !== 'Core Subjects')];
  if (labs.length) coreFirst.push({ title: 'Practicals', rows: labs });

  const out = [];
  for (const sec of coreFirst) {
    out.push([{ text: sec.title, span: 8, heading: true }]);
    for (const c of sec.rows) {
      const people = [...c.faculty.values()];
      const tag = (p) => (c.batches.size > 1 && p.batches.size ? ` (${[...p.batches].sort().join(', ')})` : '');
      const n = Math.max(1, people.length);
      for (let i = 0; i < n; i++) {
        const p = people[i];
        out.push([
          i === 0 ? { text: c.code, span: 1, rowspan: n, align: 'center' } : { skip: true, span: 1 },
          i === 0 ? { text: c.text, span: 2, rowspan: n } : { skip: true, span: 2 },
          { text: p ? clean(p.f.fullName) + tag(p) : '', span: 2, bold: c.type === 'lab' },
          mailCell(/\.invalid$/.test(p?.f.email || '') ? '' : p?.f.email || ''),
          { text: p?.f.phone || '', span: 1, align: 'center' },
        ]);
      }
    }
  }
  return out;
}

function classSheet(meta, slots, settings, semKey, section) {
  const mine = slots.filter((s) => s.semKey === semKey && (s.section === section || s.section === 'ALL'));
  const cls = (settings.classes || []).find((c) => c.semKey === semKey && c.section === section) || {};

  const subjectRows = subjectTable(mine, semKey);
  // Only the class's working days are printed (e.g. VIII sem: 3 days); a day that already has a period is always kept
  const used = new Set(mine.map((s) => s.day));
  const keep = meta.days.map((d, i) => i).filter((i) => !cls.days?.length || cls.days.includes(meta.days[i]) || used.has(i));
  const m = { ...meta, days: keep.map((i) => meta.days[i]), dayIndex: keep };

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
    infoLine: [`Class: ${semKey.startsWith('M.Tech') ? 'M.Tech - ' + semKey.slice(7) : 'BE - ' + semKey} Semester ${section}`, `W.E.F.: ${settings.wef || ''}`, `Room No: ${cls.room || ''}`],
    ...common(m),
    rows: gridRows(m, mine, (s) => `${classLabel(s)}${batchSuffix(s)}`, { libraryFill: true }),
    tables: [
      { head: [['Sub-Code', 1], ['Course Name', 2], ['Name of the Faculty', 2], ['Mail ID', 2], ['Mobile Number', 1]], rows: subjectRows },
      // first-year classes (I and II sem) print without the in-charges block
      ...(['I', 'II'].includes(semKey) ? [] : [{ band: 'Incharges and Co Ordinators', head: [['', 3], ['Name of the Faculty', 2], ['Mail ID', 2], ['Mobile Number', 1]], rows: [...inch, ...mentors] }]),
    ],
    footerLeft: 'Time table Incharges',
    footer: 'HEAD OF DEPT\nIT',
  };
}

// Workload of one faculty member as printed in the individual timetable. Theory, practical and mentoring
// hours are counted from the timetable; project hours (when set by hand) and admin / other load are entered by hand.
export function workloadOf(slots, f, settings = {}) {
  // a combined class (the same elective for two sections in one period) is one period of this faculty
  const seen = new Set();
  const mine = slots.filter((s) => {
    if (!(s.faculty || []).some((x) => idOf(x) === idOf(f))) return false;
    const k = `${s.day}-${s.period}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const count = (kinds) => mine.filter((s) => kinds.includes(s.kind)).length;
  const manual = (settings.workload || []).find((w) => String(w.faculty) === idOf(f)) || {};
  // periods taught for another department / first year (kind external) count as theory, or practical when the label has LAB
  const ext = mine.filter((s) => s.kind === 'external');
  const extLab = ext.filter((s) => /\blab\b/i.test(s.title || '')).length;
  const theory = count(['theory', 'elective']) + ext.length - extLab;
  const practical = count(['lab']) + extLab;
  const projects = manual.projects != null && manual.projects !== '' ? Number(manual.projects) : count(['project']);
  const mentor = count(['mentoring']);
  const others = Number(manual.others) || 0;
  return { theory, practical, projects, mentor, others, total: theory + practical + projects + mentor + others, manualProjects: manual.projects ?? null };
}

// Text of one cell of an individual timetable. The same subject of the same semester taught to several sections in
// that period (a combined elective) is written once: "DM IV SEM IT-2 / IT-3". Different subjects stay separate.
function facultyCellText(blocks) {
  const groups = new Map();
  for (const s of blocks) {
    const head = `${courseAbbrOf(s)}${s.semKey ? ' ' + s.semKey + ' SEM' : ''}`;
    const key = `${head}|${batchSuffix(s)}`;
    if (!groups.has(key)) groups.set(key, { head, batch: batchSuffix(s), sections: [] });
    const sec = s.section || '';
    if (!groups.get(key).sections.includes(sec)) groups.get(key).sections.push(sec);
  }
  return [...groups.values()]
    .map((g) => `${g.head}${g.sections.filter(Boolean).length ? ' ' + g.sections.filter(Boolean).sort().join(' / ') : ''}${g.batch}`)
    .join(' / ');
}

const deptName = (f) => String(f.department || '').trim() || 'Department not set';
const deptOf = (f) => deptName(f).toLowerCase();

// The day rows of one faculty member's timetable (also the rows of the master time table)
export function facultyGridRows(meta, mine) {
  return gridRows(meta, mine, (s) => `${courseAbbrOf(s)}${s.semKey ? ' ' + s.semKey + ' SEM ' + (s.section || '') : ''}${batchSuffix(s)}`, { joinBlocks: facultyCellText });
}

function facultySheet(meta, slots, f, settings) {
  const mine = slots.filter((s) => (s.faculty || []).some((x) => idOf(x) === idOf(f)));
  const w = workloadOf(slots, f, settings);
  return {
    name: clean(f.fullName).replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Faculty',
    orientation: 'landscape',
    titles: [
      'CHAITANYA BHARATHI INSTITUTE OF TECHNOLOGY (A)',
      'Department of Information Technology',
      `BE ${meta.semType.toUpperCase()} Semester, AY: ${meta.academicYear}`,
    ],
    infoLine: [`Name: ${clean(f.fullName)}`, f.phone ? `Ph: ${f.phone}` : '', f.group === 'other' && f.department ? `Dept: ${String(f.department).trim()}` : ''],
    ...common(meta),
    rows: facultyGridRows(meta, mine),
    tables: [
      {
        // the WORK LOAD heading and the blank column are merged down over the value row; values are centred
        head: [['WORK LOAD', 1, true], ['Theory:', 1], ['Practical:', 1], ['Projects:', 1], ['', 1, true], ['Mentor:', 1], ['Others:', 1], ['Total:', 1]],
        rows: [[
          { text: '', span: 1, skip: true },
          { text: String(w.theory), span: 1, align: 'center' },
          { text: String(w.practical), span: 1, align: 'center' },
          { text: String(w.projects), span: 1, align: 'center' },
          { text: '', span: 1, skip: true },
          { text: String(w.mentor), span: 1, align: 'center' },
          { text: String(w.others), span: 1, align: 'center' },
          { text: String(w.total), span: 1, bold: true, align: 'center' },
        ]],
        center: true,
      },
    ],
    footerLeft: 'Time table Incharges',
    footer: 'HEAD OF DEPT\nIT',
  };
}

const sectionLabel = (semKey, section) =>
  semKey.startsWith('M.Tech') ? `M.TECH ${semKey.slice(7)} SEM ${section}` : `BE-${semKey} SEM ${section}`;

// Subjects of a lab room: one block per course (code, name, abbreviation) with a row per section and its faculty.
function roomSubjectTable(mine) {
  const courses = new Map();
  for (const s of mine) {
    if (!s.semKey) continue;
    const key = s.courseCode || `${s.subject?._id || ''}|${s.title}`;
    if (!courses.has(key)) {
      courses.set(key, {
        code: s.courseCode || s.subject?.code || '',
        name: s.courseName || courseName(s),
        abbr: courseAbbrOf(s),
        order: s.courseCode ? (findCourse(s.semKey, s.courseCode)?.order ?? 1e6) : 1e6,
        semKey: s.semKey,
        sections: new Map(),
      });
    }
    const c = courses.get(key);
    const sk = `${s.semKey}|${s.section}`;
    if (!c.sections.has(sk)) c.sections.set(sk, { semKey: s.semKey, section: s.section, faculty: new Map() });
    const sec = c.sections.get(sk);
    for (const f of s.faculty || []) {
      const id = idOf(f);
      if (!sec.faculty.has(id)) sec.faculty.set(id, { f, batches: new Set() });
      if (s.batch) sec.faculty.get(id).batches.add(s.batch);
    }
  }
  const rows = [];
  const list = [...courses.values()].sort((a, b) => a.semKey.localeCompare(b.semKey) || a.order - b.order);
  for (const c of list) {
    const secs = [...c.sections.values()].sort((a, b) => String(a.section).localeCompare(String(b.section)));
    secs.forEach((sec, i) => {
      const people = [...sec.faculty.values()];
      const tag = (p) => (people.length > 1 && p.batches.size ? ` (${[...p.batches].sort().join(', ')})` : '');
      rows.push([
        i === 0 ? { text: c.code, span: 1, rowspan: secs.length, align: 'center' } : { skip: true, span: 1 },
        i === 0 ? { text: c.name, span: 1, rowspan: secs.length, align: 'center' } : { skip: true, span: 1 },
        i === 0 ? { text: c.abbr, span: 1, rowspan: secs.length, align: 'center' } : { skip: true, span: 1 },
        { text: sectionLabel(sec.semKey, sec.section).replace(/ (SEM) /, ' $1\n'), span: 1, align: 'center' }, // one column: class on the first line, section below
        { text: people.map((p) => clean(p.f.fullName) + tag(p)).join('\n'), span: 3, bold: true, size: 11 },
        { text: people.map((p) => p.f.phone || '').join('\n'), span: 1, align: 'center' },
      ]);
    });
  }
  return rows;
}

function roomSheet(meta, slots, room, settings = {}) {
  const mine = slots.filter((s) => s.room === room);
  const lab = (settings.labs || []).find((l) => l.room === room) || {};
  const person = (label, p = {}) => [
    [label, p.name || ''],
    ['Email Id', p.email || ''],
    ['Phone Number', p.phone || ''],
  ];
  return {
    name: room.replace(/[\\/*?:[\]]/g, '').slice(0, 31),
    orientation: 'portrait',
    titles: [
      'CHAITANYA BHARATHI INSTITUTE OF TECHNOLOGY',
      'Autonomous and Affiliated to Osmania University',
      'Department of Information Technology',
      `LAB TIME TABLES, ${meta.semType.toUpperCase()} SEM AY: ${meta.academicYear}`,
      room,
    ],
    titleStyles: [
      { color: 'FF3333CC', size: 14 },
      { color: 'FF375623', size: 10.5 },
      { color: 'FFC00000', italic: true, size: 13 },
      { color: 'FF000000', size: 10.5 },
      { color: 'FF000000', size: 10.5 },
    ],
    infoLine: ['', '', settings.wef ? `w.e.f: ${settings.wef}` : ''],
    ...common(meta),
    rows: gridRows(meta, mine, (s) => `${courseAbbrOf(s)} ${s.semKey || ''} SEM ${s.section || ''}${s.batch ? '-' + s.batch : ''}`),
    fixedDay: LAB_DAY_H, // every lab's timetable grid has the same size; only the lists below it vary
    tables: mine.length
      ? [{ head: [['Sub. Code', 1], ['Subject Name', 1], ['Abbrev.', 1], ['Section', 1], ['Name of the Faculty', 3], ['Contact', 1]], rows: roomSubjectTable(mine) }]
      : [],
    details: [
      ...person('Name of the Lab In-charge', lab.incharge),
      null,
      ...person(`Name of the ${lab.staff?.role || 'Lab Programmer'}`, lab.staff),
    ],
    footerLeft: 'Time table Incharges',
    footer: 'HEAD OF DEPT\nIT',
  };
}

function buildSheetsRaw({ type, meta, slots, faculty = [], settings = {}, all, group, dept, semKey, section, id, room, semAll, program, rooms }) {
  if (type === 'class') {
    const mtech = (k) => k.startsWith('M.Tech');
    const pick = meta.classes.filter((c) => (program === 'mtech' ? mtech(c.semKey) : program === 'be' ? !mtech(c.semKey) : true));
    const targets = semAll
      ? (meta.classes.find((c) => c.semKey === semKey)?.sections || []).map((s) => [semKey, s])
      : all
        ? pick.flatMap((c) => c.sections.map((s) => [c.semKey, s]))
        : [[semKey, section]];
    return targets.map(([k, s]) => classSheet(meta, slots, settings, k, s));
  }
  if (type === 'faculty') {
    const busy = new Set(slots.flatMap((s) => (s.faculty || []).map(idOf)));
    // `faculty` arrives already in timetable order; filtering keeps that order.
    let list = all
      ? faculty.filter((f) => busy.has(idOf(f)) && (!group || (f.group || 'it') === group))
      : faculty.filter((f) => idOf(f) === String(id));
    if (all && group === 'other') {
      // service departments: one department, or every department one after the other (alphabetical, timetable order inside)
      if (dept && dept !== 'all') list = list.filter((f) => deptOf(f) === dept.trim().toLowerCase());
      else list = list.map((f, i) => [f, i]).sort((a, b) => deptName(a[0]).localeCompare(deptName(b[0])) || a[1] - b[1]).map((x) => x[0]);
    }
    return list.map((f) => facultySheet(meta, slots, f, settings));
  }
  if (type === 'room') return (all ? (rooms ? meta.labRooms.filter((r) => rooms.includes(r)) : meta.labRooms) : [room]).map((r) => roomSheet(meta, slots, r, settings));
  return [];
}

export function buildSheets(opts) {
  const sheets = buildSheetsRaw(opts);
  const signatures = (opts.settings && opts.settings.signatures) || {};
  sheets.forEach((sh) => {
    // individual timetables keep the two labels but carry no signature pictures; sign === false leaves them out everywhere
    sh.signatures = opts.type === 'faculty' || opts.sign === false ? {} : signatures;
  });
  return sheets;
}
