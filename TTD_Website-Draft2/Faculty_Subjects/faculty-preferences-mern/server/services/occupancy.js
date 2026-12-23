// Class and lab occupancy sheets in the layout of the institute's shared "Classroom Master Time Table":
// columns A DEPT | B Room | C Sem and Section | D..AM = MON..SAT x periods 1..6, data from row 5 down, so the rows
// can be copied and pasted straight into the shared sheet.
import ExcelJS from 'exceljs';
import { classLabel } from './subjectAbbr.js';

const clean = (n = '') => String(n).replace(/\s+/g, ' ').trim();
const DAYS = ['MON DAY', 'TUES DAY', 'WEDNES DAY', 'THURS DAY', 'FRI DAY', 'SATUR DAY'];
const PERIODS = 6;
const sectionLabel = (semKey, section) => (semKey.startsWith('M.Tech') ? `${semKey} ${section}` : `${semKey} ${section}`);

// "B1,B2: label" when the cell holds batches (mentoring, lab groups)
function cellText(entries) {
  const byLabel = new Map();
  for (const e of entries) {
    if (!byLabel.has(e.label)) byLabel.set(e.label, new Set());
    if (e.batch) byLabel.get(e.label).add(e.batch);
  }
  return [...byLabel].map(([label, b]) => (b.size ? `${[...b].sort().join(',')}: ${label}` : label)).join('\n');
}

const emptyGrid = () => Array.from({ length: DAYS.length }, () => Array.from({ length: PERIODS }, () => []));

/**
 * One row per class section: its classroom and what happens in it each period.
 * Labs are in the lab rooms, so they stay out of the classroom rows, except
 *  - a project block (e.g. Project Part-II batches) of the class itself, and
 *  - any lab / project block whose room is a classroom (the lab was not free, or the class has no lessons
 *    that period): it is shown in that classroom's row as well as in the lab sheet.
 */
export function classOccupancyRows({ slots, classes, rooms }) {
  const rows = [];
  for (const c of classes) {
    for (const section of c.sections) {
      rows.push({ dept: 'IT', room: rooms[`${c.semKey}|${section}`] || '', section: sectionLabel(c.semKey, section), semKey: c.semKey, sec: section, grid: emptyGrid() });
    }
  }
  const inRange = (s) => s.day >= 0 && s.day < DAYS.length && s.period >= 1 && s.period <= PERIODS;
  for (const s of slots) {
    if (!inRange(s) || ['external', 'blocked'].includes(s.kind)) continue;
    const work = s.kind === 'lab' || s.kind === 'project';
    for (const row of rows) {
      const own = s.semKey === row.semKey && (s.section === row.sec || s.section === 'ALL');
      const heldHere = work && s.room && row.room && s.room === row.room; // taken in this classroom
      if (!own && !heldHere) continue;
      if (own && s.kind === 'lab' && !heldHere) continue; // an ordinary lab is in the lab room
      const label = s.kind === 'mentoring' ? 'Mentoring' : s.kind === 'activity' ? clean(s.title) : classLabel(s);
      const who = !own && s.semKey ? `${sectionLabel(s.semKey, s.section && s.section !== 'ALL' ? s.section : '')} ` : '';
      row.grid[s.day][s.period - 1].push({ label: `${who}${label}`.trim(), batch: s.batch });
    }
  }
  return rows.map(({ dept, room, section, grid }) => ({ dept, room, section, cells: grid.map((d) => d.map(cellText)) }));
}

/** One row per lab room: which class and subject (and batch) uses it in each period. */
export function labOccupancyRows({ slots, labRooms }) {
  return labRooms.map((room) => {
    const grid = emptyGrid();
    for (const s of slots) {
      if (s.room !== room || (s.kind !== 'lab' && s.kind !== 'project')) continue;
      if (s.day < 0 || s.day >= DAYS.length || s.period < 1 || s.period > PERIODS) continue;
      const cls = s.semKey ? sectionLabel(s.semKey, s.section || '') : '';
      grid[s.day][s.period - 1].push({ label: `${cls} ${classLabel(s)}`.trim(), batch: s.batch });
    }
    return { dept: 'IT', room, section: '', cells: grid.map((d) => d.map(cellText)) };
  });
}

const THIN = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

function addSheet(wb, name, title, firstHead, rows, mergeIf = () => true) {
  const ws = wb.addWorksheet(name);
  ws.getColumn(1).width = 8;
  ws.getColumn(2).width = 24;
  ws.getColumn(3).width = 16;
  for (let c = 4; c <= 3 + DAYS.length * PERIODS; c++) ws.getColumn(c).width = 16;
  const put = (r, c, v, o = {}) => {
    const x = ws.getCell(r, c);
    x.value = v;
    x.font = { name: 'Cambria', bold: !!o.bold, size: o.size || 12 };
    x.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    x.border = BORDER;
    return x;
  };
  ws.mergeCells(2, 4, 2, 3 + DAYS.length * PERIODS);
  put(2, 4, title, { bold: true, size: 12 });
  ws.getRow(2).height = 22;
  put(3, 1, 'Branch', { bold: true }); put(3, 2, 'Block and', { bold: true }); put(3, 3, 'Sem and', { bold: true });
  put(4, 1, 'DEPT', { bold: true }); put(4, 2, firstHead, { bold: true }); put(4, 3, 'Section', { bold: true });
  DAYS.forEach((d, i) => {
    const c0 = 4 + i * PERIODS;
    ws.mergeCells(3, c0, 3, c0 + PERIODS - 1);
    put(3, c0, d, { bold: true });
    for (let p = 0; p < PERIODS; p++) put(4, c0 + p, p + 1, { bold: true });
  });
  rows.forEach((row, i) => {
    const r = 5 + i;
    put(r, 1, row.dept); put(r, 2, row.room); put(r, 3, row.section);
    let lines = 1;
    row.cells.forEach((day, d) => {
      for (let p = 0; p < PERIODS; p++) {
        const t = day[p];
        // consecutive periods of one day holding the same entry (a 3-period lab, a project block) become one cell
        let end = p;
        while (t && mergeIf(t) && end + 1 < PERIODS && day[end + 1] === t) end += 1;
        put(r, 4 + d * PERIODS + p, t || null);
        for (let k = p + 1; k <= end; k++) put(r, 4 + d * PERIODS + k, null);
        if (end > p) ws.mergeCells(r, 4 + d * PERIODS + p, r, 4 + d * PERIODS + end);
        lines = Math.max(lines, String(t).split('\n').length);
        p = end;
      }
    });
    ws.getRow(r).height = Math.max(30, 16 * lines + 4);
  });
  ws.views = [{ state: 'frozen', xSplit: 3, ySplit: 4 }];
  ws.pageSetup = { orientation: 'landscape', paperSize: 8, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

export async function buildOccupancyWorkbook({ academicYear, semType, classRows, labRows }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'EduPrefs';
  const term = `${semType} Semester ${academicYear}`;
  if (classRows) addSheet(wb, 'Class occupancy', `IT Department Classroom Time Table, ${term}`, 'Room', classRows, (t) => /project|seminar|lab|mentoring/i.test(t));
  if (labRows) addSheet(wb, 'Lab occupancy', `IT Department Lab Occupancy, ${term}`, 'Lab', labRows);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
