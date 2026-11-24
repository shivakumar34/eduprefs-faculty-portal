// "Tentative Subject Allocation" sheet for the department meeting (Excel, prints on A4).
// Pure function: plain data in, exceljs Workbook out.
//
//   Sheet 1 "Subject Allocation"  - S.No | Faculty | Subject 1..N | Total workload
//   Sheet 2 "Subject-wise"        - every subject with its faculty, so gaps are visible
import ExcelJS from 'exceljs';
import { seniorityRank } from './autoAllocation.js';
import { isTeachingFaculty } from './preferenceWorkbook.js';

const NAVY = 'FF1F3864';
const thin = { style: 'thin', color: { argb: 'FF7F7F7F' } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };

export const programTag = (p) => (p === 'M.Tech' ? 'M.Tech' : 'B.E/B.Tech');

// Workload in hours per week. Uses theory + lab hours when the subject has them,
// otherwise falls back to credits (and marks it so the sheet can say so).
export const workloadOf = (s) => {
  const t = Number(s.theoryHours) || 0;
  const l = Number(s.labHours) || 0;
  if (t + l > 0) return { hours: t + l, estimated: false, kind: `${t ? 'T' : ''}${t && l ? '+' : ''}${l ? 'L' : ''}`, split: t && l ? `${t}+${l}` : `${t || l}` };
  return { hours: Number(s.credits) || 0, estimated: true, kind: '', split: '' };
};

const subjectCellText = (s) => {
  const w = workloadOf(s);
  const detail = w.estimated ? `${w.hours} credits*` : `${w.kind} (${w.split} hrs)`;
  return `${programTag(s.program)}\n${s.name}\n${s.code} | Sem ${s.semesterNumber ?? '-'} | ${detail}`;
};

export const buildAllocationReport = ({ subjects, teachers, allocations, academicYear = '', semesterType = 'Odd', title = '' }) => {
  const subjectById = new Map(subjects.map((s) => [String(s._id), s]));
  const byTeacher = new Map();
  const bySubject = new Map();
  for (const a of allocations) {
    const s = subjectById.get(String(a.subject?._id || a.subject)) || a.subject;
    if (!s || !s.name) continue;
    const tid = String(a.teacher?._id || a.teacher);
    if (!byTeacher.has(tid)) byTeacher.set(tid, []);
    byTeacher.get(tid).push(s);
    const sid = String(s._id);
    if (!bySubject.has(sid)) bySubject.set(sid, []);
    bySubject.get(sid).push(tid);
  }
  const faculty = teachers
    .filter((t) => isTeachingFaculty(t.designation) || byTeacher.has(String(t._id)))
    .sort(
      (a, b) =>
        seniorityRank(a.designation) - seniorityRank(b.designation) || (a.fullName || '').localeCompare(b.fullName || '')
    );
  const teacherById = new Map(teachers.map((t) => [String(t._id), t]));

  const wb = new ExcelJS.Workbook();
  wb.creator = 'EduPrefs';
  const slots = Math.max(3, ...[...byTeacher.values()].map((l) => l.length));
  const lastCol = 2 + slots + 1;

  // ---------- Sheet 1 ----------
  const ws = wb.addWorksheet('Subject Allocation', {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const banner = (row, text, size, bold = true) => {
    ws.mergeCells(row, 1, row, lastCol);
    const c = ws.getCell(row, 1);
    c.value = text;
    c.font = { bold, size, color: { argb: NAVY } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(row).height = size + 10;
  };
  banner(1, 'CHAITANYA BHARATHI INSTITUTE OF TECHNOLOGY (A)', 16);
  banner(2, 'Department of Information Technology', 13);
  banner(3, title || `Tentative Subject Allocation, ${semesterType.toUpperCase()} SEM AY: ${academicYear}`, 12);

  const head = ['S.No', 'Name of the faculty', ...Array.from({ length: slots }, (_, i) => `Subject - ${i + 1}`), 'Total workload (hrs)'];
  head.forEach((h, i) => {
    const c = ws.getCell(4, i + 1);
    c.value = h;
    c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    c.border = BORDER;
  });
  ws.getRow(4).height = 32;
  ws.getColumn(1).width = 6;
  ws.getColumn(2).width = 28;
  for (let k = 0; k < slots; k += 1) ws.getColumn(3 + k).width = 34;
  ws.getColumn(lastCol).width = 14;

  let estimatedUsed = false;
  const first = 5;
  faculty.forEach((t, i) => {
    const r = first + i;
    const list = (byTeacher.get(String(t._id)) || []).slice().sort(
      (a, b) => (a.program === 'M.Tech') - (b.program === 'M.Tech') || (a.semesterNumber || 0) - (b.semesterNumber || 0) || a.name.localeCompare(b.name)
    );
    ws.getCell(r, 1).value = i + 1;
    ws.getCell(r, 2).value = t.fullName;
    let total = 0;
    list.forEach((s, k) => {
      ws.getCell(r, 3 + k).value = subjectCellText(s);
      const w = workloadOf(s);
      total += w.hours;
      if (w.estimated) estimatedUsed = true;
    });
    ws.getCell(r, lastCol).value = list.length ? total : 0;
    for (let c = 1; c <= lastCol; c += 1) {
      const cell = ws.getCell(r, c);
      cell.border = BORDER;
      cell.alignment = { vertical: 'middle', horizontal: c === 2 || (c > 2 && c < lastCol) ? 'left' : 'center', wrapText: true };
      if (i % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F7FB' } };
    }
    ws.getCell(r, 2).font = { bold: true };
    ws.getCell(r, lastCol).font = { bold: true, size: 12 };
    // BE rows in one colour, M.Tech in another so the programs stand out on a projector
    list.forEach((s, k) => {
      if (s.program === 'M.Tech') ws.getCell(r, 3 + k).font = { color: { argb: 'FF7030A0' } };
    });
    ws.getRow(r).height = Math.max(54, 18 * Math.max(1, list.some((s) => s.name.length > 34) ? 4 : 3));
  });

  const lastRow = first + faculty.length - 1;
  const avgRow = lastRow + 1;
  ws.mergeCells(avgRow, 1, avgRow, lastCol - 1);
  ws.getCell(avgRow, 1).value = 'Average workload';
  ws.getCell(avgRow, 1).alignment = { horizontal: 'right' };
  ws.getCell(avgRow, 1).font = { bold: true };
  ws.getCell(avgRow, lastCol).value = faculty.length ? { formula: `ROUND(AVERAGE(${String.fromCharCode(64 + lastCol)}${first}:${String.fromCharCode(64 + lastCol)}${lastRow}),1)` } : 0;
  ws.getCell(avgRow, lastCol).font = { bold: true };
  ws.getCell(avgRow, lastCol).alignment = { horizontal: 'center' };
  for (let c = 1; c <= lastCol; c += 1) ws.getCell(avgRow, c).border = BORDER;

  const notes = [
    'T = theory, L = lab. Hours are per week per section; workload = sum of the faculty member\'s subject hours.',
    estimatedUsed ? '* Theory/lab hours are not set for this subject, so its credits are counted in the total. Set hours on the Subjects page for an exact workload.' : '',
    'Tentative allocation, subject to approval by the HOD.',
  ].filter(Boolean);
  notes.forEach((n, i) => {
    ws.mergeCells(avgRow + 2 + i, 1, avgRow + 2 + i, lastCol);
    const c = ws.getCell(avgRow + 2 + i, 1);
    c.value = n;
    c.font = { italic: true, size: 10, color: { argb: 'FF444444' } };
    c.alignment = { wrapText: true, vertical: 'top' };
  });
  ws.pageSetup.printTitlesRow = '4:4';
  ws.headerFooter.oddFooter = '&LDepartment of IT, CBIT&CPage &P of &N&R&D';

  // ---------- Sheet 2 ----------
  const sw = wb.addWorksheet('Subject-wise', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const cols = [['S.No', 6], ['Program', 14], ['Sem', 6], ['Code', 14], ['Subject name', 44], ['Hrs/week', 10], ['Faculty allocated', 60], ['No.', 6]];
  cols.forEach(([h, w], i) => {
    const c = sw.getCell(1, i + 1);
    c.value = h;
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    sw.getColumn(i + 1).width = w;
  });
  const rows = subjects
    .slice()
    .sort((a, b) => (a.program === 'M.Tech') - (b.program === 'M.Tech') || (a.semesterNumber || 0) - (b.semesterNumber || 0) || a.name.localeCompare(b.name));
  rows.forEach((s, i) => {
    const names = (bySubject.get(String(s._id)) || []).map((id) => teacherById.get(id)?.fullName).filter(Boolean);
    const w = workloadOf(s);
    const vals = [i + 1, programTag(s.program), s.semesterNumber ?? '', s.code, s.name, w.estimated ? `${w.hours}*` : w.hours, names.join(', ') || 'NOT ALLOCATED', names.length];
    vals.forEach((v, c) => {
      const cell = sw.getCell(i + 2, c + 1);
      cell.value = v;
      cell.border = BORDER;
      cell.alignment = { vertical: 'middle', wrapText: true, horizontal: c === 4 || c === 6 ? 'left' : 'center' };
      if (!names.length) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE9E7' } };
    });
  });
  return wb;
};
