// Master time table of the department: one row per faculty member, the whole week across, with the work load
// (academic, projects, mentoring, admin) and the number of free periods at the end. Meant for the notice board.
import ExcelJS from 'exceljs';
import { facultyGridRows, workloadOf } from './timetableLayout.js';

const clean = (n = '') => String(n).replace(/\s+/g, ' ').trim();
const idOf = (v) => String(v && v._id ? v._id : v);
const THIN = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const BUSY = 'FFE8F0FE';
const TAIL = ['Theory', 'Lab', 'Total Academic\nLoad', 'Projects', 'Mentoring', 'Admin /\nOthers', 'Total\nWorkload', 'Free\nPeriods'];

/** One row per faculty: { f, mine, rows (day cells), w (workload), free } */
export function masterRows({ meta, slots, faculty, settings }) {
  const dayIdx = meta.dayIndex || meta.days.map((_, i) => i);
  const perDay = meta.periods.length;
  return faculty.map((f) => {
    const mine = slots.filter((s) => (s.faculty || []).some((x) => idOf(x) === idOf(f)));
    const w = workloadOf(slots, f, settings);
    const busy = new Set(mine.filter((s) => dayIdx.includes(s.day)).map((s) => `${s.day}|${s.period}`));
    return { f, mine, rows: facultyGridRows(meta, mine), w, free: dayIdx.length * perDay - busy.size };
  });
}

export async function buildMasterWorkbook({ meta, rows, academicYear, semType, department = 'Information Technology' }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'EduPrefs';
  const ws = wb.addWorksheet('Master Time Table');
  const nDays = meta.days.length;
  const per = meta.periods.length;
  const lunchAt = meta.lunchAfterPeriod; // 3: periods 1-3, lunch, periods 4-6
  const DAYW = per + 2; // periods + lunch + spacer
  const col = (d, p) => 2 + d * DAYW + (p <= lunchAt ? p - 1 : p); // p is 1-based; lunch takes one column
  const lunchCol = (d) => 2 + d * DAYW + lunchAt;
  const tail0 = 2 + nDays * DAYW; // first tail column
  const last = tail0 + TAIL.length - 1;

  ws.getColumn(1).width = 30;
  for (let d = 0; d < nDays; d++) {
    for (let p = 1; p <= per; p++) ws.getColumn(col(d, p)).width = 15;
    ws.getColumn(lunchCol(d)).width = 4;
    ws.getColumn(2 + d * DAYW + per + 1).width = 1.5;
  }
  ws.getColumn(tail0 - 1).width = 1.5;
  for (let t = 0; t < TAIL.length; t++) ws.getColumn(tail0 + t).width = 12;

  const put = (r, c, v, o = {}) => {
    const x = ws.getCell(r, c);
    x.value = v;
    x.font = { name: 'Cambria', bold: !!o.bold, size: o.size || 12 };
    x.alignment = { horizontal: o.left ? 'left' : 'center', vertical: 'middle', wrapText: true, textRotation: o.rotate };
    if (!o.noBorder) x.border = BORDER;
    if (o.fill) x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: o.fill } };
    return x;
  };
  const title = (r, text, size) => {
    ws.mergeCells(r, 1, r, last);
    put(r, 1, text, { bold: true, size, noBorder: true });
    ws.getRow(r).height = size + 12;
  };
  title(1, 'Chaitanya Bharathi Institute of Technology (Autonomous)', 16);
  title(2, `Department of ${department}`, 13);
  title(3, `Master Time Table for AY: ${academicYear} ${semType} Semester`, 12);

  // headings: day names over the periods, then the period times
  put(5, 1, 'Day', { bold: true, size: 12 });
  put(6, 1, 'Name of the Faculty', { bold: true });
  for (let d = 0; d < nDays; d++) {
    ws.mergeCells(5, col(d, 1), 5, col(d, per));
    // the lunch column sits inside the merged day heading
    put(5, col(d, 1), meta.days[d], { bold: true, size: 12 });
    for (let p = 1; p <= per; p++) put(6, col(d, p), meta.periods[p - 1].label, { bold: true, size: 10 });
    put(6, lunchCol(d), 'L', { bold: true });
  }
  ws.getRow(5).height = 22;
  ws.getRow(6).height = 32;
  ws.mergeCells(5, tail0, 5, last);
  put(5, tail0, 'Work load', { bold: true, size: 12 });
  TAIL.forEach((h, i) => put(6, tail0 + i, h, { bold: true, size: 10 }));

  const first = 7;
  rows.forEach((row, i) => {
    const r = first + i;
    ws.getRow(r).height = 46;
    put(r, 1, `${clean(row.f.fullName)}`, { left: true, bold: true });
    for (let d = 0; d < nDays; d++) {
      const day = row.rows[d];
      const cells = day ? day.cells : [];
      for (let p = 1; p <= per; p++) put(r, col(d, p), null); // borders for the empty ones
      for (const c of cells) {
        if (!c.text) continue;
        const c0 = col(d, c.p);
        const c1 = col(d, c.p + c.span - 1);
        if (c1 > c0) ws.mergeCells(r, c0, r, c1);
        put(r, c0, c.text, { fill: BUSY });
      }
    }
    const w = row.w;
    [w.theory, w.practical, w.theory + w.practical, w.projects, w.mentor, w.others, w.total, row.free].forEach((v, k) => put(r, tail0 + k, v, { bold: k === 6 || k === 7 }));
  });
  const lastRow = first + rows.length - 1;
  if (rows.length) {
    for (let d = 0; d < nDays; d++) {
      ws.mergeCells(first, lunchCol(d), lastRow, lunchCol(d));
      put(first, lunchCol(d), 'LUNCH', { bold: true, rotate: 90 });
    }
  }
  ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 6 }];
  ws.pageSetup = { orientation: 'landscape', paperSize: 8, fitToPage: true, fitToWidth: 1, fitToHeight: 1, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
