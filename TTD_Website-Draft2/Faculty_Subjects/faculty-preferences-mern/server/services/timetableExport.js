import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { buildSheets, COL_WIDTHS, PERIOD_COL } from './timetableLayout.js';

const thin = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const HEAD_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
const NCOL = COL_WIDTHS.length;

// ---------- Excel ----------
function drawExcel(wb, sh) {
  const ws = wb.addWorksheet(sh.name);
  ws.pageSetup = {
    paperSize: 9,
    orientation: sh.orientation,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    horizontalCentered: true,
  };
  COL_WIDTHS.forEach((w, i) => (ws.getColumn(i + 1).width = w));

  let r = 1;
  sh.titles.forEach((t, i) => {
    ws.mergeCells(r, 1, r, NCOL);
    Object.assign(ws.getCell(r, 1), { value: t });
    ws.getCell(r, 1).font = { bold: true, size: i === 0 ? 14 : 12 };
    ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };
    r += 1;
  });
  // info line: three blocks (cols 1-3, 4-6, 7-8)
  [[1, 3], [4, 6], [7, 8]].forEach(([a, b], i) => {
    if (!sh.infoLine[i]) return;
    ws.mergeCells(r, a, r, b);
    ws.getCell(r, a).value = sh.infoLine[i];
    ws.getCell(r, a).font = { bold: true };
  });
  r += 2;

  const top = r;
  ws.getCell(top, 1).value = 'Period';
  ws.getCell(top + 1, 1).value = 'Day / Time';
  sh.periodHeads.forEach((p) => {
    ws.getCell(top, PERIOD_COL[p.p]).value = p.roman;
    ws.getCell(top + 1, PERIOD_COL[p.p]).value = p.label;
  });
  ws.mergeCells(top, 5, top + 1 + sh.days.length, 5);
  ws.getCell(top, 5).value = 'L U N C H';
  ws.getCell(top, 5).alignment = { textRotation: 90, horizontal: 'center', vertical: 'middle' };
  ws.getCell(top, 5).font = { bold: true };
  for (const rr of [top, top + 1]) {
    for (let c = 1; c <= NCOL; c++) {
      if (c === 5) continue;
      ws.getCell(rr, c).font = { bold: true };
      ws.getCell(rr, c).fill = HEAD_FILL;
      ws.getCell(rr, c).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    }
  }
  sh.rows.forEach((row, d) => {
    const rr = top + 2 + d;
    ws.getRow(rr).height = 48;
    const dc = ws.getCell(rr, 1);
    dc.value = row.day;
    dc.font = { bold: true };
    dc.fill = HEAD_FILL;
    dc.alignment = { horizontal: 'center', vertical: 'middle' };
    row.cells.forEach((cell) => {
      const c0 = PERIOD_COL[cell.p];
      if (cell.span > 1) ws.mergeCells(rr, c0, rr, c0 + cell.span - 1);
      const c = ws.getCell(rr, c0);
      c.value = cell.text;
      c.font = { size: 10 };
      c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });
  });
  const bottom = top + 1 + sh.days.length;
  for (let rr = top; rr <= bottom; rr++) for (let c = 1; c <= NCOL; c++) ws.getCell(rr, c).border = BORDER;
  r = bottom + 2;

  for (const t of sh.tables) {
    let col = 1;
    t.head.forEach(([text, span]) => {
      if (span > 1) ws.mergeCells(r, col, r, col + span - 1);
      ws.getCell(r, col).value = text;
      col += span;
    });
    for (let c = 1; c <= NCOL; c++) {
      ws.getCell(r, c).font = { bold: true };
      ws.getCell(r, c).fill = HEAD_FILL;
      ws.getCell(r, c).border = BORDER;
      ws.getCell(r, c).alignment = { horizontal: t.center ? 'center' : 'left', vertical: 'middle', wrapText: true };
    }
    for (const row of t.rows) {
      r += 1;
      let c0 = 1;
      let lines = 1;
      row.forEach((cell) => {
        if (cell.span > 1) ws.mergeCells(r, c0, r, c0 + cell.span - 1);
        ws.getCell(r, c0).value = cell.text;
        lines = Math.max(lines, String(cell.text).split('\n').length);
        c0 += cell.span;
      });
      ws.getRow(r).height = 15 * lines;
      for (let c = 1; c <= NCOL; c++) {
        ws.getCell(r, c).border = BORDER;
        ws.getCell(r, c).alignment = { vertical: 'middle', wrapText: true, horizontal: t.center ? 'center' : 'left' };
        ws.getCell(r, c).font = { size: 10 };
      }
    }
    r += 2;
  }
  ws.mergeCells(r + 1, 6, r + 1, 8);
  ws.getCell(r + 1, 6).value = sh.footer;
  ws.getCell(r + 1, 6).font = { bold: true };
  ws.getCell(r + 1, 6).alignment = { horizontal: 'right' };
}

export async function buildTimetableWorkbook(opts) {
  const sheets = buildSheets(opts);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'CBIT IT Timetable';
  sheets.forEach((sh) => drawExcel(wb, sh));
  if (!wb.worksheets.length) wb.addWorksheet('No data');
  return wb.xlsx.writeBuffer();
}

// ---------- PDF ----------
// A4, one page per sheet, everything scaled down together if it would not fit.
function pdfPage(doc, sh) {
  const landscape = sh.orientation === 'landscape';
  doc.addPage({ size: 'A4', layout: sh.orientation, margin: 24 });
  const pageW = doc.page.width - 48;
  const pageH = doc.page.height - 48;
  const totalUnits = COL_WIDTHS.reduce((a, b) => a + b, 0);
  const colX = [0];
  COL_WIDTHS.forEach((w) => colX.push(colX[colX.length - 1] + (w / totalUnits) * pageW));
  const xOf = (c) => 24 + colX[c - 1]; // 1-based start of column c
  const wOf = (c, span) => colX[c - 1 + span] - colX[c - 1];

  // Natural heights, then one scale factor for height
  const titleH = 16 * sh.titles.length;
  const infoH = 18;
  const headH = 15;
  const dayH = landscape ? 62 : 50;
  const rowH = (row) => 14 * Math.max(1, ...row.map((c) => String(c.text).split('\n').length));
  const tablesH = sh.tables.reduce((a, t) => a + headH + t.rows.reduce((s, row) => s + rowH(row), 0) + 12, 0);
  const natural = titleH + infoH + 2 * headH + sh.days.length * dayH + 14 + tablesH + 40;
  const k = Math.min(1, pageH / natural);

  let y = 24;
  sh.titles.forEach((t, i) => {
    doc.font('Helvetica-Bold').fontSize((i === 0 ? 13 : 10.5) * Math.max(k, 0.8)).text(t, 24, y, { width: pageW, align: 'center' });
    y += 16 * k;
  });
  doc.font('Helvetica-Bold').fontSize(9);
  [[1, 3], [4, 3], [7, 2]].forEach(([c, span], i) => {
    if (sh.infoLine[i]) doc.text(sh.infoLine[i], xOf(c), y + 2, { width: wOf(c, span) });
  });
  y += infoH * k;

  const cell = (c, span, yy, h, text, opts = {}) => {
    const x = xOf(c);
    const w = wOf(c, span);
    if (opts.fill) doc.rect(x, yy, w, h).fillAndStroke('#D9E1F2', '#000');
    else doc.rect(x, yy, w, h).stroke('#000');
    const lines = String(text || '');
    let size = (opts.size || 8.5) * Math.max(k, 0.75);
    doc.fillColor('#000').font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
    // shrink long single-line labels so they are not clipped
    if (!lines.includes('\n')) {
      while (size > 5 && doc.widthOfString(lines) > w - 6) {
        size -= 0.5;
        doc.fontSize(size);
      }
    }
    const th = doc.heightOfString(lines, { width: w - 6, align: opts.align || 'center' });
    const ty = opts.top ? yy + 3 : yy + Math.max(2, (h - th) / 2);
    doc.text(lines, x + 3, ty, { width: w - 6, height: h - 2, align: opts.align || 'center', ellipsis: true });
  };

  const hh = headH * k;
  const gridTop = y;
  cell(1, 1, y, hh, 'Period', { fill: true, bold: true });
  sh.periodHeads.forEach((p) => cell(PERIOD_COL[p.p], 1, y, hh, p.roman, { fill: true, bold: true }));
  y += hh;
  cell(1, 1, y, hh, 'Day / Time', { fill: true, bold: true });
  sh.periodHeads.forEach((p) => cell(PERIOD_COL[p.p], 1, y, hh, p.label, { fill: true, bold: true }));
  y += hh;
  const bodyTop = y;
  sh.rows.forEach((row) => {
    const h = dayH * k;
    cell(1, 1, y, h, row.day, { fill: true, bold: true });
    row.cells.forEach((c) => cell(PERIOD_COL[c.p], c.span, y, h, c.text));
    y += h;
  });
  // lunch column
  doc.rect(xOf(5), gridTop, wOf(5, 1), y - gridTop).stroke('#000');
  doc.save();
  doc.rotate(-90, { origin: [xOf(5) + wOf(5, 1) / 2, (gridTop + y) / 2] });
  doc.font('Helvetica-Bold').fontSize(8).text('L U N C H', xOf(5) + wOf(5, 1) / 2 - 30, (gridTop + y) / 2 - 4, { width: 60, align: 'center' });
  doc.restore();
  y += 14 * k;

  for (const t of sh.tables) {
    let col = 1;
    const h0 = headH * k;
    t.head.forEach(([text, span]) => {
      cell(col, span, y, h0, text, { fill: true, bold: true, align: t.center ? 'center' : 'left' });
      col += span;
    });
    y += h0;
    for (const row of t.rows) {
      const h = rowH(row) * k;
      let c0 = 1;
      row.forEach((c) => {
        cell(c0, c.span, y, h, c.text, { align: t.center ? 'center' : 'left', size: 8 });
        c0 += c.span;
      });
      y += h;
    }
    y += 12 * k;
  }
  doc.font('Helvetica-Bold').fontSize(9).text(sh.footer, xOf(6), y + 14 * k, { width: wOf(6, 3), align: 'right' });
}

export function buildTimetablePdf(opts) {
  const sheets = buildSheets(opts);
  const doc = new PDFDocument({ autoFirstPage: false, size: 'A4' });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  if (!sheets.length) {
    doc.addPage({ size: 'A4' });
    doc.text('No timetable data.');
  }
  sheets.forEach((sh) => pdfPage(doc, sh));
  doc.end();
  return done;
}
