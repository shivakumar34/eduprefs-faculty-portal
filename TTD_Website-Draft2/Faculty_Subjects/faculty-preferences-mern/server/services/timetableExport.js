import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { buildSheets, colWidthsFor, PERIOD_COL } from './timetableLayout.js';
import { decodeImage, fitInside } from './timetableImages.js';

const thin = { style: 'thin', color: { argb: 'FF000000' } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const HEAD_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
const NCOL = 8;

// A4 in points and the margins used for printing (inches), so the sheet can be sized to fill it.
const PAGE = { portrait: { w: 595.3, h: 841.9 }, landscape: { w: 841.9, h: 595.3 } };
const MARGIN_IN = { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5 };
const SIGN_BOX = { w: 150, h: 46 }; // px, max size of a signature picture

// Excel column width units -> points
const unitPts = (u) => (7 * u + 5) * 0.75;

// ---------- Excel ----------
// Rough number of text lines a cell needs, to give table rows enough height (Excel does not
// auto-size merged cells).
function tableRowHeight(row, widths) {
  let c0 = 0;
  let lines = 1;
  for (const cell of row) {
    const units = widths.slice(c0, c0 + cell.span).reduce((a, b) => a + b, 0);
    const perLine = Math.max(4, units * 1.1);
    const n = String(cell.text)
      .split('\n')
      .reduce((a, part) => a + Math.max(1, Math.ceil(part.length / perLine)), 0);
    lines = Math.max(lines, n);
    c0 += cell.span;
  }
  return Math.max(17, lines * 12.5 + 4);
}

function drawExcel(wb, sh) {
  const widths = colWidthsFor(sh.orientation);
  const ws = wb.addWorksheet(sh.name);
  const landscape = sh.orientation === 'landscape';

  ws.pageSetup = {
    paperSize: 9,
    orientation: sh.orientation,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    margins: { ...MARGIN_IN, header: 0.2, footer: 0.2 },
    horizontalCentered: true,
  };
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));

  // ---- decide row heights so the sheet fills the page ----
  const page = PAGE[sh.orientation] || PAGE.portrait;
  const availW = page.w - (MARGIN_IN.left + MARGIN_IN.right) * 72;
  const availH = page.h - (MARGIN_IN.top + MARGIN_IN.bottom) * 72;
  const sheetW = widths.reduce((a, w) => a + unitPts(w), 0);
  const scale = Math.min(1, availW / sheetW);

  const tableHeights = sh.tables.map((t) => t.rows.map((row) => tableRowHeight(row, widths)));
  const sig = { left: decodeImage(sh.signatures?.ttIncharge), right: decodeImage(sh.signatures?.hod) };
  const titleH = [22, ...sh.titles.slice(1).map(() => 18)].slice(0, sh.titles.length);
  const fixed =
    titleH.reduce((a, b) => a + b, 0) +
    18 + // info line
    8 + // gap
    36 + // two header rows
    10 + // gap after grid
    sh.tables.reduce((a, t, ti) => a + 18 + tableHeights[ti].reduce((x, y) => x + y, 0) + 10, 0) +
    (SIGN_BOX.h * 0.75 + 4) + // signature row
    20; // label row
  const dayH = Math.max(34, Math.min(landscape ? 95 : 105, (availH / scale - fixed) / sh.days.length));

  // ---- draw ----
  let r = 1;
  sh.titles.forEach((t, i) => {
    ws.mergeCells(r, 1, r, NCOL);
    ws.getCell(r, 1).value = t;
    ws.getCell(r, 1).font = { bold: true, size: i === 0 ? 15 : 12 };
    ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(r).height = titleH[i];
    r += 1;
  });
  [[1, 3], [4, 6], [7, 8]].forEach(([a, b], i) => {
    if (!sh.infoLine[i]) return;
    ws.mergeCells(r, a, r, b);
    ws.getCell(r, a).value = sh.infoLine[i];
    ws.getCell(r, a).font = { bold: true, size: 10 };
    ws.getCell(r, a).alignment = { vertical: 'middle' };
  });
  ws.getRow(r).height = 18;
  ws.getRow(r + 1).height = 8;
  r += 2;

  const top = r;
  ws.getRow(top).height = 18;
  ws.getRow(top + 1).height = 18;
  ws.getCell(top, 1).value = 'Period';
  ws.getCell(top + 1, 1).value = 'Day / Time';
  sh.periodHeads.forEach((p) => {
    ws.getCell(top, PERIOD_COL[p.p]).value = p.roman;
    ws.getCell(top + 1, PERIOD_COL[p.p]).value = p.label;
  });
  ws.mergeCells(top, 5, top + 1 + sh.days.length, 5);
  ws.getCell(top, 5).value = 'L U N C H';
  ws.getCell(top, 5).alignment = { textRotation: 90, horizontal: 'center', vertical: 'middle' };
  ws.getCell(top, 5).font = { bold: true, size: 10 };
  for (const rr of [top, top + 1]) {
    for (let c = 1; c <= NCOL; c++) {
      if (c === 5) continue;
      ws.getCell(rr, c).font = { bold: true, size: 10 };
      ws.getCell(rr, c).fill = HEAD_FILL;
      ws.getCell(rr, c).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    }
  }
  sh.rows.forEach((row, d) => {
    const rr = top + 2 + d;
    ws.getRow(rr).height = dayH;
    const dc = ws.getCell(rr, 1);
    dc.value = row.day;
    dc.font = { bold: true, size: 10 };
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
  ws.getRow(bottom + 1).height = 10;
  r = bottom + 2;

  sh.tables.forEach((t, ti) => {
    ws.getRow(r).height = 18;
    let col = 1;
    t.head.forEach(([text, span]) => {
      if (span > 1) ws.mergeCells(r, col, r, col + span - 1);
      ws.getCell(r, col).value = text;
      col += span;
    });
    for (let c = 1; c <= NCOL; c++) {
      ws.getCell(r, c).font = { bold: true, size: 9.5 };
      ws.getCell(r, c).fill = HEAD_FILL;
      ws.getCell(r, c).border = BORDER;
      ws.getCell(r, c).alignment = { horizontal: t.center ? 'center' : 'left', vertical: 'middle', wrapText: true };
    }
    t.rows.forEach((row, ri) => {
      r += 1;
      let c0 = 1;
      row.forEach((cell) => {
        if (cell.span > 1) ws.mergeCells(r, c0, r, c0 + cell.span - 1);
        ws.getCell(r, c0).value = cell.text;
        c0 += cell.span;
      });
      ws.getRow(r).height = tableHeights[ti][ri];
      const isHeading = !!row[0]?.heading;
      for (let c = 1; c <= NCOL; c++) {
        ws.getCell(r, c).border = BORDER;
        ws.getCell(r, c).alignment = { vertical: 'middle', wrapText: true, horizontal: isHeading || t.center ? 'center' : 'left' };
        ws.getCell(r, c).font = { size: 9.5, bold: isHeading };
        if (isHeading) ws.getCell(r, c).fill = HEAD_FILL;
      }
    });
    r += 1;
    ws.getRow(r).height = 10;
    r += 1;
  });

  // ---- signatures: Time Table in-charge on the left, HOD on the right ----
  const signRow = r;
  const labelRow = r + 1;
  ws.getRow(signRow).height = SIGN_BOX.h * 0.75 + 4;
  ws.getRow(labelRow).height = 20;
  ws.mergeCells(labelRow, 1, labelRow, 3);
  ws.getCell(labelRow, 1).value = sh.footerLeft || 'Time Table Incharges';
  ws.getCell(labelRow, 1).font = { bold: true, size: 10 };
  ws.getCell(labelRow, 1).alignment = { horizontal: 'left', vertical: 'middle' };
  ws.mergeCells(labelRow, 6, labelRow, 8);
  ws.getCell(labelRow, 6).value = sh.footer;
  ws.getCell(labelRow, 6).font = { bold: true, size: 10 };
  ws.getCell(labelRow, 6).alignment = { horizontal: 'right', vertical: 'middle' };

  const place = (img, colIndex) => {
    if (!img) return;
    const size = fitInside(img, SIGN_BOX.w, SIGN_BOX.h);
    const id = wb.addImage({ buffer: img.buffer, extension: img.ext });
    ws.addImage(id, { tl: { col: colIndex, row: signRow - 1 + 0.05 }, ext: size });
  };
  place(sig.left, 0.1);
  place(sig.right, 6.0);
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
// A4, one page per sheet. Row heights are stretched so the page is filled; if the content is too
// long to fit, everything is scaled down together.
function pdfPage(doc, sh) {
  const widths = colWidthsFor(sh.orientation);
  const landscape = sh.orientation === 'landscape';
  doc.addPage({ size: 'A4', layout: sh.orientation, margin: 24 });
  const pageW = doc.page.width - 48;
  const pageH = doc.page.height - 48;
  const totalUnits = widths.reduce((a, b) => a + b, 0);
  const colX = [0];
  widths.forEach((w) => colX.push(colX[colX.length - 1] + (w / totalUnits) * pageW));
  const xOf = (c) => 24 + colX[c - 1];
  const wOf = (c, span) => colX[c - 1 + span] - colX[c - 1];

  const TBL_FONT = 8.5;
  const tableRowH = (row, k) => {
    doc.font('Helvetica').fontSize(TBL_FONT * k);
    let h = 0;
    let c0 = 1;
    for (const c of row) {
      h = Math.max(h, doc.heightOfString(String(c.text) || ' ', { width: wOf(c0, c.span) - 8 }));
      c0 += c.span;
    }
    return h + 7 * k;
  };

  const sigL = decodeImage(sh.signatures?.ttIncharge);
  const sigR = decodeImage(sh.signatures?.hod);
  const SIGN_H = 40;

  // heights at scale 1
  const natural = (k) => {
    const tables = sh.tables.reduce((a, t) => a + 15 * k + t.rows.reduce((s, row) => s + tableRowH(row, k), 0) + 10 * k, 0);
    return 18 * sh.titles.length * k + 20 * k + 2 * 15 * k + 12 * k + tables + (SIGN_H + 22) * k + 4;
  };
  const minDay = 30;
  let k = 1;
  while (k > 0.55 && natural(k) + sh.days.length * minDay * k > pageH) k -= 0.02;
  const fixed = natural(k);
  const dayH = Math.max(minDay * k, Math.min(landscape ? 95 : 110, (pageH - fixed) / sh.days.length));
  const hh = 15 * k;

  let y = 24;
  sh.titles.forEach((t, i) => {
    doc.font('Helvetica-Bold').fontSize((i === 0 ? 14 : 11) * k).text(t, 24, y, { width: pageW, align: 'center' });
    y += 18 * k;
  });
  doc.font('Helvetica-Bold').fontSize(9.5 * k);
  [[1, 3], [4, 3], [7, 2]].forEach(([c, span], i) => {
    if (sh.infoLine[i]) doc.text(sh.infoLine[i], xOf(c), y + 3, { width: wOf(c, span) });
  });
  y += 20 * k;

  const cell = (c, span, yy, h, text, opts = {}) => {
    const x = xOf(c);
    const w = wOf(c, span);
    if (opts.fill) doc.rect(x, yy, w, h).fillAndStroke('#D9E1F2', '#000');
    else doc.rect(x, yy, w, h).stroke('#000');
    const lines = String(text || '');
    let size = (opts.size || 9.5) * k;
    doc.fillColor('#000').font(opts.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
    if (!lines.includes('\n')) {
      while (size > 5 && doc.widthOfString(lines) > w - 6 && !opts.wrap) {
        size -= 0.5;
        doc.fontSize(size);
      }
    }
    const th = doc.heightOfString(lines, { width: w - 8, align: opts.align || 'center' });
    const ty = opts.top ? yy + 3 : yy + Math.max(2, (h - th) / 2);
    doc.text(lines, x + 4, ty, { width: w - 8, height: h - 2, align: opts.align || 'center' });
  };

  const gridTop = y;
  cell(1, 1, y, hh, 'Period', { fill: true, bold: true, size: 9 });
  sh.periodHeads.forEach((p) => cell(PERIOD_COL[p.p], 1, y, hh, p.roman, { fill: true, bold: true }));
  y += hh;
  cell(1, 1, y, hh, 'Day / Time', { fill: true, bold: true, size: 8.5 });
  sh.periodHeads.forEach((p) => cell(PERIOD_COL[p.p], 1, y, hh, p.label, { fill: true, bold: true, size: 9 }));
  y += hh;
  sh.rows.forEach((row) => {
    cell(1, 1, y, dayH, row.day, { fill: true, bold: true });
    row.cells.forEach((c) => cell(PERIOD_COL[c.p], c.span, y, dayH, c.text, { wrap: true }));
    y += dayH;
  });
  doc.rect(xOf(5), gridTop, wOf(5, 1), y - gridTop).stroke('#000');
  doc.save();
  doc.rotate(-90, { origin: [xOf(5) + wOf(5, 1) / 2, (gridTop + y) / 2] });
  doc.font('Helvetica-Bold').fontSize(8).text('L U N C H', xOf(5) + wOf(5, 1) / 2 - 30, (gridTop + y) / 2 - 4, { width: 60, align: 'center' });
  doc.restore();
  y += 12 * k;

  for (const t of sh.tables) {
    let col = 1;
    t.head.forEach(([text, span]) => {
      cell(col, span, y, hh, text, { fill: true, bold: true, size: 9, align: t.center ? 'center' : 'left' });
      col += span;
    });
    y += hh;
    for (const row of t.rows) {
      const h = tableRowH(row, k);
      let c0 = 1;
      row.forEach((c) => {
        cell(c0, c.span, y, h, c.text, c.heading ? { align: 'center', fill: true, bold: true, size: TBL_FONT } : { align: t.center ? 'center' : 'left', size: TBL_FONT, wrap: true });
        c0 += c.span;
      });
      y += h;
    }
    y += 10 * k;
  }

  // signatures: Time Table in-charge left, HOD right
  const sy = y + 2;
  if (sigL) doc.image(sigL.buffer, xOf(1) + 4, sy, { fit: [150, SIGN_H * k] });
  if (sigR) doc.image(sigR.buffer, xOf(6) + wOf(6, 3) - 154, sy, { fit: [150, SIGN_H * k], align: 'right' });
  doc.fillColor('#000').font('Helvetica-Bold').fontSize(9.5 * k);
  doc.text(sh.footerLeft || 'Time Table Incharges', xOf(1) + 4, sy + SIGN_H * k + 4, { width: wOf(1, 3), align: 'left' });
  doc.text(sh.footer, xOf(6), sy + SIGN_H * k + 4, { width: wOf(6, 3) - 4, align: 'right' });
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
