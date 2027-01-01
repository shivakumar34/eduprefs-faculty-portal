import { decodeImage, fitInside } from './timetableImages.js';
// Department workload sheet (one row per faculty member), in the layout of the department's
// "Faculty Work Load Distribution" sheet: the courses of every semester as "ABBR (hours)", then
// Academic load (theory + lab), Projects, Mentoring, Admin / other load and the Total.
// The numbers are the same ones the individual timetables print (workloadOf), so both always agree.
import ExcelJS from 'exceljs';
import { courseAbbrOf } from './subjectAbbr.js';
import { workloadOf } from './timetableLayout.js';

const idOf = (v) => String(v && v._id ? v._id : v);

// Semester columns of each term: [key, heading, kinds of columns]
export const TERM_COLUMNS = {
  Odd: [
    { key: 'I', title: '1st Semester(B.E/B.Tech)', cols: ['Theory', 'Lab'] },
    { key: 'III', title: '3rd Semester(B.E/B.Tech)', cols: ['Theory', 'Lab'] },
    { key: 'V', title: '5th Semester(B.E/B.Tech)', cols: ['Theory', 'Lab'] },
    { key: 'VII', title: '7th Semester(B.E/B.Tech)', cols: ['Theory', 'Lab', 'Project/\nOthers'] },
    { key: 'M.Tech I', title: '1st Semester (M.E/M.Tech)', cols: ['Theory', 'Lab'] },
    { key: 'M.Tech III', title: '3rd Semester (M.E/M.Tech)', cols: ['Theory', 'seminar/\nProject'] },
  ],
  Even: [
    { key: 'II', title: '2nd Semester(B.E/B.Tech)', cols: ['Theory', 'Lab'] },
    { key: 'IV', title: '4th Semester(B.E/B.Tech)', cols: ['Theory', 'Lab'] },
    { key: 'VI', title: '6th Semester(B.E/B.Tech)', cols: ['Theory', 'Lab'] },
    { key: 'VIII', title: '8th Semester(B.E/B.Tech)', cols: ['Theory', 'Lab', 'Project/\nOthers'] },
    { key: 'M.Tech II', title: '2nd Semester (M.E/M.Tech)', cols: ['Theory', 'Lab'] },
    { key: 'M.Tech IV', title: '4th Semester (M.E/M.Tech)', cols: ['Theory', 'seminar/\nProject'] },
  ],
};
const FIRST_YEAR = { Odd: 'I', Even: 'II' };
const ORDINAL = { Odd: '1st, 3rd, 5th, 7th Semesters of B.E/B.Tech and 1st & 3rd Semester of M.E/M.Tech', Even: '2nd, 4th, 6th, 8th Semesters of B.E/B.Tech and 2nd & 4th Semester of M.E/M.Tech' };

// "ABBR (hours)" per course; a combined class (one period for two sections) counts once
function coursesOf(mine, pick) {
  const seen = new Map(); // label -> Set of day-period
  for (const s of mine.filter(pick)) {
    const label = String(courseAbbrOf(s) || s.title || '').trim();
    if (!seen.has(label)) seen.set(label, new Set());
    seen.get(label).add(`${s.day}-${s.period}`);
  }
  return [...seen.entries()].map(([label, periods]) => `${label}(${periods.size})`).join('\n');
}

export function workloadRows({ slots, faculty, settings = {}, semType }) {
  const columns = TERM_COLUMNS[semType] || TERM_COLUMNS.Odd;
  const known = new Set(columns.map((c) => c.key));
  return faculty.map((f, i) => {
    const mine = slots.filter((s) => (s.faculty || []).some((x) => idOf(x) === idOf(f)));
    const semOf = (s) => {
      const k = s.semKey || FIRST_YEAR[semType]; // first-year / other-department periods carry no class
      return known.has(k) ? k : null;
    };
    const cells = {};
    for (const c of columns) {
      const inSem = mine.filter((s) => semOf(s) === c.key);
      const isLab = (s) => s.kind === 'lab' || (s.kind === 'external' && /\blab\b/i.test(s.title || ''));
      const isProject = (s) => s.kind === 'project';
      cells[c.key] = [
        coursesOf(inSem, (s) => !isLab(s) && !isProject(s) && s.kind !== 'mentoring'),
        coursesOf(inSem, isLab),
        coursesOf(inSem, isProject),
      ];
    }
    const w = workloadOf(slots, f, settings);
    const academic = w.theory + w.practical;
    return {
      id: idOf(f),
      sno: i + 1,
      name: String(f.fullName || '').trim(),
      designation: String(f.designation || '').trim(),
      cells,
      theory: w.theory,
      practical: w.practical,
      academic,
      projects: w.projects,
      manualProjects: w.manualProjects,
      mentor: w.mentor,
      others: w.others,
      total: academic + w.projects + w.mentor + w.others,
    };
  });
}

const THIN = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

function addTermSheet(wb, { academicYear, semType, rows, department, signatures }) {
  const columns = TERM_COLUMNS[semType];
  const ws = wb.addWorksheet(`${semType} Semester`);
  const semCols = columns.reduce((n, c) => n + c.cols.length, 0);
  const lastCol = 2 + semCols + 5; // S.No, name, semesters, Academic, Projects, Mentoring, Admin, Total
  ws.addRow([]);
  ws.getCell('A1').value = 'Chaitanya bharathi Institute of Technology (A),Hyderabad';
  ws.getCell('A2').value = `Workload allotment for ${semType.toUpperCase()} Semester (${ORDINAL[semType]}) of the Academic Year ${academicYear}`;
  ws.getCell('A3').value = `Name of the Department:  ${department}`;
  ws.mergeCells(1, 1, 1, lastCol);
  ws.mergeCells(2, 1, 2, lastCol);
  ws.mergeCells(3, 1, 3, lastCol);
  [1, 2, 3].forEach((r) => {
    ws.getRow(r).getCell(1).font = { name: 'Cambria', bold: true, size: r === 1 ? 14 : 12 };
    ws.getRow(r).getCell(1).alignment = { horizontal: r === 3 ? 'left' : 'center', vertical: 'middle', wrapText: true };
  });
  ws.getRow(2).height = 32;

  // header rows 4 and 5
  ws.getCell(4, 1).value = 'S.No';
  ws.getCell(4, 2).value = 'Name of the Faculty with Designation';
  ws.mergeCells(4, 1, 5, 1);
  ws.mergeCells(4, 2, 5, 2);
  let c = 3;
  const colOf = {}; // semKey -> first column
  for (const sem of columns) {
    colOf[sem.key] = c;
    ws.getCell(4, c).value = sem.title;
    ws.mergeCells(4, c, 4, c + sem.cols.length - 1);
    sem.cols.forEach((t, i) => { ws.getCell(5, c + i).value = t; });
    c += sem.cols.length;
  }
  const tail = ['Total Academic Load\n(Theory + Lab)', 'Project Load', 'Mentoring Load', 'Admin / Other Responsibilities', 'Total Workload'];
  tail.forEach((t, i) => {
    ws.getCell(4, c + i).value = t;
    ws.mergeCells(4, c + i, 5, c + i);
  });
  const tailStart = c;
  for (let r = 4; r <= 5; r++) {
    for (let k = 1; k <= lastCol; k++) {
      const cell = ws.getCell(r, k);
      cell.font = { name: 'Cambria', bold: true, size: 12 };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = BORDER;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
    }
  }
  ws.getRow(4).height = 34;
  ws.getRow(5).height = 34;

  rows.forEach((row, i) => {
    const r = 6 + i;
    ws.getCell(r, 1).value = row.sno;
    ws.getCell(r, 2).value = row.designation ? `${row.name}\n${row.designation}` : row.name;
    for (const sem of columns) {
      const [theory, lab, project] = row.cells[sem.key];
      const base = colOf[sem.key];
      ws.getCell(r, base).value = theory || null;
      if (sem.cols.length === 3) {
        ws.getCell(r, base + 1).value = lab || null;
        ws.getCell(r, base + 2).value = project || null;
      } else if (/seminar/.test(sem.cols[1])) {
        ws.getCell(r, base + 1).value = [lab, project].filter(Boolean).join('\n') || null;
      } else {
        ws.getCell(r, base + 1).value = lab || null;
      }
    }
    const L = (k) => ws.getColumn(k).letter;
    ws.getCell(r, tailStart).value = row.academic;
    ws.getCell(r, tailStart + 1).value = row.projects;
    ws.getCell(r, tailStart + 2).value = row.mentor;
    ws.getCell(r, tailStart + 3).value = row.others;
    ws.getCell(r, tailStart + 4).value = { formula: `SUM(${L(tailStart)}${r}:${L(tailStart + 3)}${r})`, result: row.total };
    for (let k = 1; k <= lastCol; k++) {
      const cell = ws.getCell(r, k);
      cell.border = BORDER;
      cell.font = { name: 'Cambria', size: 12, bold: k > tailStart + 3 || k === tailStart };
      cell.alignment = { horizontal: k === 2 ? 'left' : 'center', vertical: 'middle', wrapText: true };
    }
    const lines = Math.max(2, ...Array.from({ length: lastCol }, (_, k) => String(ws.getCell(r, k + 1).value?.formula ? '' : ws.getCell(r, k + 1).value ?? '').split('\n').length));
    ws.getRow(r).height = Math.min(95, 16 * lines + 4);
  });

  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 30;
  for (let k = 3; k < tailStart; k++) ws.getColumn(k).width = 14;
  for (let k = tailStart; k <= lastCol; k++) ws.getColumn(k).width = 15;
  ws.views = [{ state: 'frozen', xSplit: 2, ySplit: 5 }];

  // signatures: Time Table in-charge(s) on the left, HOD on the right (only the ones chosen)
  const sig = {
    tt1: decodeImage(signatures?.ttIncharge),
    tt2: decodeImage(signatures?.ttIncharge2),
    hod: decodeImage(signatures?.hod),
  };
  if (signatures) {
    const signRow = 6 + rows.length + 1;
    const labelRow = signRow + 1;
    const H = 52;
    ws.getRow(signRow).height = (sig.tt1 || sig.tt2 || sig.hod ? H : 10) * 0.75 + 4;
    ws.getRow(labelRow).height = 24;
    ws.mergeCells(labelRow, 2, labelRow, 4);
    ws.getCell(labelRow, 2).value = 'Time Table In-charges';
    ws.mergeCells(labelRow, lastCol - 2, labelRow, lastCol);
    ws.getCell(labelRow, lastCol - 2).value = 'Head of the Department';
    ws.getCell(labelRow, 2).font = { bold: true, size: 11 };
    ws.getCell(labelRow, lastCol - 2).font = { bold: true, size: 11 };
    ws.getCell(labelRow, 2).alignment = { horizontal: 'left', vertical: 'middle' };
    ws.getCell(labelRow, lastCol - 2).alignment = { horizontal: 'right', vertical: 'middle' };
    const put = (img, col0, maxW) => {
      if (!img) return;
      const size = fitInside(img, maxW, H);
      const id = wb.addImage({ buffer: img.buffer, extension: img.ext });
      ws.addImage(id, { tl: { col: col0, row: signRow - 1 + 0.05 }, ext: size });
    };
    // second member goes in the next column so the two never overlap (columns C.. are 14 wide)
    put(sig.tt1, 1.1, 150);
    put(sig.tt2, 3.4, 150);
    put(sig.hod, lastCol - 1.9, 170);
  }
  ws.pageSetup = { orientation: 'landscape', paperSize: 8, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
}

/** terms = [{ semType, rows }] (one sheet each) */
export async function buildWorkloadWorkbook({ academicYear, terms, department = 'Information Technology', signatures }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'EduPrefs';
  for (const t of terms) addTermSheet(wb, { academicYear, semType: t.semType, rows: t.rows, department, signatures: signatures ? signatures[t.semType] : undefined });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---- admin / project load upload ------------------------------------------------------------

const TITLES = /^(dr|mr|mrs|ms|miss|prof|er|shri|smt|sri)\b\.?/i;
export const nameKey = (s) => {
  let t = String(s || '').split('\n')[0].trim().toLowerCase();
  for (let i = 0; i < 3; i++) t = t.replace(TITLES, '').trim();
  return t.replace(/[^a-z]/g, '');
};

const cellText = (c) => {
  const v = c?.value;
  if (v == null) return '';
  if (typeof v === 'object') return String(v.richText ? v.richText.map((x) => x.text).join('') : v.result ?? v.text ?? '');
  return String(v);
};
const cellNum = (c) => {
  const t = cellText(c).trim();
  if (t === '') return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

/** Reads the department's sheet (or our template): finds the name, project and admin / other columns by their headings. */
export async function parseWorkloadUpload(buffer, faculty) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('The file has no sheet');
  let header = null;
  for (let r = 1; r <= Math.min(ws.rowCount, 12) && !header; r++) {
    const cols = {};
    ws.getRow(r).eachCell((cell, c) => {
      const t = cellText(cell).toLowerCase();
      if (!t) return;
      if (cols.name == null && /name/.test(t) && /faculty/.test(t)) cols.name = c;
      else if (cols.email == null && /e-?mail/.test(t)) cols.email = c;
      else if (cols.projects == null && /project/.test(t) && !/total|incl/.test(t)) cols.projects = c;
      else if (cols.others == null && /(other|admin)/.test(t) && !/total|incl/.test(t)) cols.others = c;
    });
    if (cols.name != null && (cols.projects != null || cols.others != null)) header = { row: r, ...cols };
  }
  if (!header) throw new Error('Could not find the "Name of the Faculty" and "Project" / "Other Responsibilities" (admin) columns. Use the template.');

  const byKey = new Map();
  const byEmail = new Map();
  for (const f of faculty) {
    byKey.set(nameKey(f.fullName), f);
    if (f.email) byEmail.set(String(f.email).toLowerCase(), f);
  }
  const out = [];
  for (let r = header.row + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const raw = cellText(row.getCell(header.name)).trim();
    if (!raw) continue;
    const projects = header.projects ? cellNum(row.getCell(header.projects)) : undefined;
    const others = header.others ? cellNum(row.getCell(header.others)) : undefined;
    if (projects === undefined && others === undefined) continue; // nothing to apply (e.g. a sub-heading row)
    const email = header.email ? cellText(row.getCell(header.email)).trim().toLowerCase() : '';
    const hit = (email && byEmail.get(email)) || byKey.get(nameKey(raw)) || null;
    out.push({
      row: r,
      name: raw.split('\n')[0].trim(),
      facultyId: hit ? idOf(hit) : null,
      facultyName: hit ? hit.fullName : null,
      projects: Number.isNaN(projects) ? undefined : projects,
      others: Number.isNaN(others) ? undefined : others,
      invalid: Number.isNaN(projects) || Number.isNaN(others),
    });
  }
  return out;
}

/** Template: every faculty member with the current project and admin load. */
export async function buildWorkloadTemplate({ academicYear, semType, rows, faculty }) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Admin and project load');
  ws.addRow([`Admin and project load, ${semType} semester, Academic Year ${academicYear}. Fill the two last columns (hours per week) and upload this file. Leave a cell blank to keep the current value.`]);
  ws.mergeCells('A1:E1');
  ws.getRow(1).font = { name: 'Cambria', bold: true };
  ws.getRow(1).alignment = { wrapText: true, vertical: 'middle' };
  ws.getRow(1).height = 34;
  ws.addRow(['S.No', 'Name of the Faculty', 'Email', 'Project Guiding', 'Other Responsibilities (Admin)']);
  const head = ws.getRow(2);
  head.font = { name: 'Cambria', bold: true };
  head.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } }; c.border = BORDER; c.alignment = { horizontal: 'center', wrapText: true }; });
  const email = new Map(faculty.map((f) => [idOf(f), f.email || '']));
  rows.forEach((r, i) => {
    const row = ws.addRow([i + 1, r.name, email.get(r.id) || '', r.manualProjects ?? '', r.others || '']);
    row.eachCell((c) => { c.border = BORDER; });
  });
  ws.columns = [{ width: 6 }, { width: 34 }, { width: 32 }, { width: 16 }, { width: 22 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
