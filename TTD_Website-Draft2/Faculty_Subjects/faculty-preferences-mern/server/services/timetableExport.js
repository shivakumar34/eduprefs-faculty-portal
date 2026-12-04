import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { buildSheets, colWidthsFor, PERIOD_COL } from './timetableLayout.js';
import { decodeImage, fitInside } from './timetableImages.js';

// Look of the department's existing timetables: Cambria, dark-blue/red titles, light-blue header cells.
const FONT = 'Cambria';
const BLUE = 'FF000099';
const RED = 'FFC00000';
const thin = { style: 'thin', color: { argb: 'FF000000' } };
const med = { style: 'medium', color: { argb: 'FF000000' } };
const THIN_BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const MED_BORDER = { top: med, left: med, bottom: med, right: med };
const HEAD_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE6F1' } };
const NCOL = 8;
const FULL_DAY = { MON: 'MONDAY', TUE: 'TUESDAY', WED: 'WEDNESDAY', THU: 'THURSDAY', FRI: 'FRIDAY', SAT: 'SATURDAY' };
const STACKED_LUNCH = 'L\nU\nN\nC\nH\n\nB\nR\nE\nA\nK';

// A4 in points and the margins used for printing (inches), so the sheet can be sized to fill it.
const PAGE = { portrait: { w: 595.3, h: 841.9 }, landscape: { w: 841.9, h: 595.3 } };
const MARGIN_IN = { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5 };
const SIGN_BOX = { w: 175, h: 64 }; // px, max size of a signature picture

// Excel column width units -> points
const unitPts = (u) => (7 * u + 5) * 0.75;

// ---------- Excel ----------
const LINE_H = 15.5; // points per text line at 12pt

// Number of text lines a cell needs (Excel does not auto-size merged cells).
function linesFor(cell, widths, c0) {
  const units = widths.slice(c0, c0 + cell.span).reduce((a, b) => a + b, 0);
  const perLine = Math.max(4, units * 0.95);
  return String(cell.text || '')
    .split('\n')
    .reduce((a, part) => a + Math.max(1, Math.ceil(part.length / perLine)), 0);
}

// Row heights of a table. A cell merged down several rows may need more room than its rows give.
function tableHeights(rows, widths) {
  const h = rows.map((row) => {
    let c0 = 0;
    let lines = 1;
    for (const cell of row) {
      if (!cell.skip && !(cell.rowspan > 1)) lines = Math.max(lines, linesFor(cell, widths, c0));
      c0 += cell.span;
    }
    return Math.max(19, lines * LINE_H + 5);
  });
  rows.forEach((row, i) => {
    let c0 = 0;
    for (const cell of row) {
      if (cell.rowspan > 1) {
        const need = linesFor(cell, widths, c0) * LINE_H + 5;
        const have = h.slice(i, i + cell.rowspan).reduce((a, b) => a + b, 0);
        if (need > have) h[i + cell.rowspan - 1] += need - have;
      }
      c0 += cell.span;
    }
  });
  return h;
}

function drawExcel(wb, sh, ctx = {}) {
  const widths = colWidthsFor(sh.orientation);
  const ws = ctx.ws || wb.addWorksheet(sh.name);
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
  const availH = ctx.availH || page.h - (MARGIN_IN.top + MARGIN_IN.bottom) * 72;
  const sheetW = widths.reduce((a, w) => a + unitPts(w), 0);
  const scale = Math.min(1, availW / sheetW);

  const heights = sh.tables.map((t) => tableHeights(t.rows, widths));
  const sig = { left: decodeImage(sh.signatures?.ttIncharge), left2: decodeImage(sh.signatures?.ttIncharge2), right: decodeImage(sh.signatures?.hod) };
  const titleH = sh.titles.map(() => 19);
  const fixed =
    titleH.reduce((a, b) => a + b, 0) +
    19 + // info line
    4 + // gap
    40 + // two header rows
    10 + // gap after grid
    sh.tables.reduce((a, t, ti) => a + (t.band ? 19 : 0) + 20 + heights[ti].reduce((x, y) => x + y, 0) + 8, 0) +
    (sig.left || sig.left2 || sig.right ? SIGN_BOX.h * 0.75 + 4 : 10) + // signature row
    34 + // label rows
    (sh.details || []).length * 19;
  // a day whose lab batches differ in length takes two (shorter) lines
  const SPLIT_DAY = 1.3;
  const dayUnits = sh.rows.reduce((a, r) => a + (r.lines ? SPLIT_DAY : 1), 0) || sh.days.length;
  const lineCount = sh.rows.reduce((a, r) => a + (r.lines ? r.lines.length : 1), 0) || sh.days.length;
  const dayH = sh.fixedDay || Math.max(36, Math.min(landscape ? 100 : 110, (availH / scale - fixed) / dayUnits));

  const style = (cell, o = {}) => {
    cell.font = { name: FONT, size: o.size || 12, bold: !!o.bold, italic: !!o.italic, underline: !!o.underline, color: o.color ? { argb: o.color } : undefined };
    cell.alignment = { horizontal: o.align || 'center', vertical: 'middle', wrapText: o.wrap !== false };
  };

  // ---- titles ----
  let r = ctx.row || 1;
  const titleStyle = [{ color: BLUE }, { color: RED, italic: true }, { color: BLUE }];
  sh.titles.forEach((t, i) => {
    ws.mergeCells(r, 1, r, NCOL);
    ws.getCell(r, 1).value = t;
    const ts = sh.titleStyles?.[i];
    style(ws.getCell(r, 1), { bold: true, size: ts?.size || 13, ...(ts ? { color: ts.color, italic: ts.italic } : titleStyle[i] || {}) });
    ws.getRow(r).height = titleH[i];
    r += 1;
  });
  [[1, 3], [4, 6], [7, 8]].forEach(([a, b], i) => {
    if (!sh.infoLine[i]) return;
    ws.mergeCells(r, a, r, b);
    ws.getCell(r, a).value = sh.infoLine[i];
    style(ws.getCell(r, a), { bold: true, size: 11.5, color: RED, align: i === 0 ? 'left' : i === 1 ? 'center' : 'right', wrap: false });
  });
  ws.getRow(r).height = 19;
  ws.getRow(r + 1).height = 4;
  r += 2;

  // ---- grid ----
  const top = r;
  ws.getRow(top).height = 20;
  ws.getRow(top + 1).height = 20;
  ws.getCell(top, 1).value = 'Period';
  ws.getCell(top + 1, 1).value = 'Day / Time';
  sh.periodHeads.forEach((p) => {
    ws.getCell(top, PERIOD_COL[p.p]).value = p.roman;
    ws.getCell(top + 1, PERIOD_COL[p.p]).value = p.label;
  });
  ws.mergeCells(top, 5, top + 1, 5);
  ws.getCell(top, 5).value = '12:15 to 1:00 PM';
  for (const rr of [top, top + 1]) {
    for (let c = 1; c <= NCOL; c++) {
      style(ws.getCell(rr, c), { bold: true, size: rr === top + 1 && c !== 1 && c !== 5 ? 10 : c === 5 ? 8 : 11 });
      ws.getCell(rr, c).fill = HEAD_FILL;
    }
  }
  const bottom = top + 1 + lineCount;
  ws.mergeCells(top + 2, 5, bottom, 5);
  ws.getCell(top + 2, 5).value = STACKED_LUNCH;
  style(ws.getCell(top + 2, 5), { bold: true, size: 12 });
  ws.getCell(top + 2, 5).fill = HEAD_FILL;

  let rr = top + 2;
  sh.rows.forEach((row) => {
    const lines = row.lines || [row.cells];
    const lineH = lines.length > 1 ? (dayH * SPLIT_DAY) / lines.length : dayH;
    lines.forEach((_, li) => (ws.getRow(rr + li).height = lineH));
    if (lines.length > 1) ws.mergeCells(rr, 1, rr + lines.length - 1, 1);
    const dc = ws.getCell(rr, 1);
    dc.value = FULL_DAY[row.day] || row.day;
    style(dc, { bold: true, size: 10.5, align: 'left', wrap: false });
    dc.fill = HEAD_FILL;
    lines.forEach((cells, li) => {
      cells.forEach((cell) => {
        const c0 = PERIOD_COL[cell.p];
        const r2 = rr + li + (cell.rowspan > 1 ? cell.rowspan - 1 : 0);
        if (cell.span > 1 || r2 > rr + li) ws.mergeCells(rr + li, c0, r2, c0 + cell.span - 1);
        const c = ws.getCell(rr + li, c0);
        c.value = cell.text;
        const long = cell.text.includes('\n') || cell.text.length > 24;
        style(c, { bold: true, size: long ? 10.5 : 12.5 });
      });
    });
    rr += lines.length;
  });
  for (let rr = top; rr <= bottom; rr++) for (let c = 1; c <= NCOL; c++) ws.getCell(rr, c).border = MED_BORDER;
  ws.getRow(bottom + 1).height = 10;
  r = bottom + 2;

  // ---- tables ----
  const outline = (r1, r2) => {
    for (let rr = r1; rr <= r2; rr++) {
      for (let c = 1; c <= NCOL; c++) {
        const cell = ws.getCell(rr, c);
        cell.border = {
          top: rr === r1 ? med : thin,
          bottom: rr === r2 ? med : thin,
          left: c === 1 ? med : thin,
          right: c === NCOL ? med : thin,
        };
      }
    }
  };

  sh.tables.forEach((t, ti) => {
    const start = r;
    if (t.band) {
      ws.mergeCells(r, 1, r, NCOL);
      ws.getCell(r, 1).value = t.band;
      for (let c = 1; c <= NCOL; c++) ws.getCell(r, c).fill = HEAD_FILL;
      style(ws.getCell(r, 1), { bold: true });
      ws.getRow(r).height = 19;
      r += 1;
    }
    ws.getRow(r).height = t.head.some(([x, sp]) => String(x).length > sp * 11) ? 34 : 20;
    let col = 1;
    t.head.forEach(([text, span, down]) => {
      if (span > 1 || down) ws.mergeCells(r, col, r + (down ? 1 : 0), col + span - 1);
      ws.getCell(r, col).value = text;
      col += span;
    });
    for (let c = 1; c <= NCOL; c++) {
      style(ws.getCell(r, c), { bold: true, align: t.center ? 'center' : 'center' });
      ws.getCell(r, c).fill = HEAD_FILL;
    }
    t.rows.forEach((row, ri) => {
      r += 1;
      let c0 = 1;
      row.forEach((cell) => {
        if (cell.heading) {
          ws.mergeCells(r, 1, r, NCOL);
        } else if (!cell.skip) {
          const down = cell.rowspan > 1 ? cell.rowspan - 1 : 0;
          if (cell.span > 1 || down) ws.mergeCells(r, c0, r + down, c0 + cell.span - 1);
        }
        if (!cell.skip) {
          ws.getCell(r, c0).value = cell.text;
          style(ws.getCell(r, c0), {
            bold: cell.heading || cell.bold,
            underline: cell.link,
            align: cell.heading ? 'center' : cell.align || 'left',
            size: cell.size || (cell.rowspan > 1 && cell.span === 2 ? 11 : 12),
          });
          if (cell.heading) for (let c = 1; c <= NCOL; c++) ws.getCell(r, c).fill = HEAD_FILL;
        }
        c0 += cell.span;
      });
      ws.getRow(r).height = heights[ti][ri];
    });
    outline(start, r);
    r += 1;
    ws.getRow(r).height = 8;
    r += 1;
  });

  // ---- details (lab in-charge / programmer) ----
  for (const d of sh.details || []) {
    if (!d) {
      ws.getRow(r).height = 10;
    } else {
      ws.mergeCells(r, 1, r, 3);
      ws.mergeCells(r, 4, r, NCOL);
      ws.getCell(r, 1).value = d[0];
      ws.getCell(r, 4).value = `:   ${d[1]}`;
      style(ws.getCell(r, 1), { bold: true, italic: true, color: RED, align: 'left', wrap: false });
      style(ws.getCell(r, 4), { bold: true, color: 'FF375623', align: 'left', wrap: false });
      ws.getRow(r).height = 19;
    }
    r += 1;
  }
  if (sh.details?.length) { ws.getRow(r).height = 8; r += 1; }

  // ---- signatures: Time Table in-charge on the left, HOD on the right ----
  const signRow = r;
  const labelRow = r + 1;
  ws.getRow(signRow).height = sig.left || sig.left2 || sig.right ? SIGN_BOX.h * 0.75 + 4 : 10;
  ws.getRow(labelRow).height = 34;
  ws.mergeCells(labelRow, 1, labelRow, 3);
  ws.getCell(labelRow, 1).value = sh.footerLeft || 'Time table Incharges';
  style(ws.getCell(labelRow, 1), { bold: true, align: 'left' });
  ws.mergeCells(labelRow, 6, labelRow, 8);
  ws.getCell(labelRow, 6).value = sh.footer;
  style(ws.getCell(labelRow, 6), { bold: true, align: 'right' });

  const place = (img, colIndex, maxW = SIGN_BOX.w) => {
    if (!img) return;
    const size = fitInside(img, maxW, SIGN_BOX.h);
    const id = wb.addImage({ buffer: img.buffer, extension: img.ext });
    ws.addImage(id, { tl: { col: colIndex, row: signRow - 1 + 0.05 }, ext: size });
  };
  // two Time Table members share the left side, side by side: the second starts right after the first picture
  const lefts = [sig.left, sig.left2].filter(Boolean);
  const colPx = (i) => (ws.getColumn(i).width || 8.43) * 7 + 5;
  const colAtPx = (px) => { let c = 0; let left = px; while (left > colPx(c + 1) && c < 7) { left -= colPx(c + 1); c += 1; } return c + left / colPx(c + 1); };
  const leftBox = lefts.length > 1 ? 140 : SIGN_BOX.w;
  let x = 8;
  lefts.forEach((img) => {
    place(img, colAtPx(x), leftBox);
    x += fitInside(img, leftBox, SIGN_BOX.h).width + 16;
  });
  place(sig.right, 6.0);
  return labelRow + 2;
}

export async function buildTimetableWorkbook(opts) {
  const sheets = buildSheets(opts);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'CBIT IT Timetable';
  // Individual timetables of all faculty: two to a page (one above the other)
  if (opts.type === 'faculty' && sheets.length > 1) {
    const half = (PAGE.portrait.h - (MARGIN_IN.top + MARGIN_IN.bottom) * 72) / 2 - 6;
    for (let i = 0; i < sheets.length; i += 2) {
      const a = { ...sheets[i], orientation: 'portrait' };
      const b = sheets[i + 1] && { ...sheets[i + 1], orientation: 'portrait' };
      const ws = wb.addWorksheet(`${i / 2 + 1}. ${a.name}${b ? ' & ' + b.name : ''}`.slice(0, 31).replace(/[\\/*?:[\]]/g, ''));
      const next = drawExcel(wb, a, { ws, availH: half });
      if (b) drawExcel(wb, b, { ws, row: next + 1, availH: half });
    }
  } else sheets.forEach((sh) => drawExcel(wb, sh));
  if (!wb.worksheets.length) wb.addWorksheet('No data');
  return wb.xlsx.writeBuffer();
}

// ---------- PDF ----------
// A4, one page per sheet, same look as the Excel. Row heights are stretched so the page is filled; if the
// content is too long to fit, everything is scaled down together.
const F = { r: 'Times-Roman', b: 'Times-Bold', i: 'Times-Italic', bi: 'Times-BoldItalic' };

function pdfPage(doc, sh, ctx = {}) {
  const widths = colWidthsFor(sh.orientation);
  const landscape = sh.orientation === 'landscape';
  if (!ctx.keep) doc.addPage({ size: 'A4', layout: sh.orientation, margin: { top: 24, left: 24, right: 24, bottom: 0 } });
  const pageW = doc.page.width - 48;
  const pageH = ctx.h || doc.page.height - 48 - 4;
  const totalUnits = widths.reduce((a, b) => a + b, 0);
  const colX = [0];
  widths.forEach((w) => colX.push(colX[colX.length - 1] + (w / totalUnits) * pageW));
  const xOf = (c) => 24 + colX[c - 1];
  const wOf = (c, span) => colX[c - 1 + span] - colX[c - 1];

  const TBL_FONT = 10;
  const textH = (text, width, size, font) => {
    doc.font(font).fontSize(size);
    return doc.heightOfString(String(text) || ' ', { width: width - 8 });
  };
  // heights of a table's rows (a cell merged down several rows may need more than its rows give)
  const rowHeights = (rows, k) => {
    const h = rows.map((row) => {
      let c0 = 1;
      let m = 0;
      for (const c of row) {
        if (!c.skip && !(c.rowspan > 1) && !c.heading) m = Math.max(m, textH(c.text, wOf(c0, c.span), TBL_FONT * k, c.bold ? F.b : F.r));
        c0 += c.span;
      }
      return Math.max(15 * k, m + 6 * k);
    });
    rows.forEach((row, i) => {
      let c0 = 1;
      for (const c of row) {
        if (c.rowspan > 1) {
          const need = textH(c.text, wOf(c0, c.span), TBL_FONT * k, F.r) + 6 * k;
          const have = h.slice(i, i + c.rowspan).reduce((a, b) => a + b, 0);
          if (need > have) h[i + c.rowspan - 1] += need - have;
        }
        c0 += c.span;
      }
    });
    return h;
  };

  const sigL = decodeImage(sh.signatures?.ttIncharge);
  const sigL2 = decodeImage(sh.signatures?.ttIncharge2);
  const sigR = decodeImage(sh.signatures?.hod);
  const SIGN_H = sigL || sigL2 || sigR ? 46 : 12;

  const natural = (k) => {
    const tables = sh.tables.reduce(
      (a, t) => a + (t.band ? 16 * k : 0) + 16 * k + rowHeights(t.rows, k).reduce((x, y) => x + y, 0) + 8 * k,
      0
    );
    return 17 * sh.titles.length * k + (sh.details || []).length * 15 * k + 20 * k + 14 + 2 * 16 * k + 10 * k + tables + (SIGN_H + 42) * k + 4;
  };
  const minDay = sh.fixedDay || 30;
  let k = 1;
  while (k > 0.5 && natural(k) + sh.days.length * minDay * k > pageH) k -= 0.02;
  const fixed = natural(k);
  const dayUnits = sh.rows.reduce((a, r) => a + (r.lines ? 1.3 : 1), 0) || sh.days.length;
  const dayH = sh.fixedDay ? sh.fixedDay * k : Math.max(minDay * k, Math.min(landscape ? 95 : 110, (pageH - fixed) / dayUnits));
  const hh = 16 * k;

  const colorOf = { blue: '#000099', red: '#C00000', black: '#000' };
  let y = ctx.top ?? 24;
  const titleFont = [F.b, F.bi, F.b];
  const titleColor = [colorOf.blue, colorOf.red, colorOf.blue];
  const hex = (c) => '#' + String(c).slice(-6);
  sh.titles.forEach((t, i) => {
    const ts = sh.titleStyles?.[i];
    const col = ts ? hex(ts.color) : titleColor[i] || '#000';
    const fnt = ts ? (ts.italic ? F.bi : F.b) : titleFont[i] || F.b;
    doc.fillColor(col).font(fnt).fontSize((ts?.size ? ts.size : i === 0 ? 14 : 12) * k).text(t, 24, y, { width: pageW, align: 'center' });
    y += 17 * k;
  });
  doc.fillColor(colorOf.red).font(F.b).fontSize(10.5 * k);
  [[1, 3, 'left'], [4, 3, 'center'], [7, 2, 'right']].forEach(([c, span, al], i) => {
    if (sh.infoLine[i]) doc.text(sh.infoLine[i], xOf(c), y + 2, { width: wOf(c, span), align: al });
  });
  y += 20 * k;

  const cell = (c, span, yy, h, text, opts = {}) => {
    const x = xOf(c);
    const w = wOf(c, span);
    if (opts.fill) doc.rect(x, yy, w, h).fill('#DCE6F1');
    doc.lineWidth(opts.thick ? 1.2 : 0.6).rect(x, yy, w, h).stroke('#000');
    const lines = String(text || '');
    let size = (opts.size || 10) * k;
    doc.fillColor('#000').font(opts.bold ? F.b : F.r).fontSize(size);
    if (!lines.includes('\n') && !opts.wrap) {
      while (size > 5 && doc.widthOfString(lines) > w - 10) {
        size -= 0.5;
        doc.fontSize(size);
      }
    }
    const th = doc.heightOfString(lines, { width: w - 8, align: opts.align || 'center' });
    const ty = opts.top ? yy + 3 : yy + Math.max(2, (h - th) / 2);
    doc.text(lines, x + 4, ty, { width: w - 8, height: h - 2, align: opts.align || 'center', underline: !!opts.underline });
  };

  const gridTop = y;
  cell(1, 1, y, hh, 'Period', { fill: true, bold: true, size: 10, thick: true });
  sh.periodHeads.forEach((p) => cell(PERIOD_COL[p.p], 1, y, hh, p.roman, { fill: true, bold: true, size: 10.5, thick: true }));
  cell(5, 1, y, hh * 2, '12:15 to 1:00 PM', { fill: true, bold: true, size: 6.5, wrap: true, thick: true });
  y += hh;
  cell(1, 1, y, hh, 'Day / Time', { fill: true, bold: true, size: 9, thick: true });
  sh.periodHeads.forEach((p) => cell(PERIOD_COL[p.p], 1, y, hh, p.label, { fill: true, bold: true, size: 8, thick: true }));
  y += hh;
  const bodyTop = y;
  sh.rows.forEach((row) => {
    const lines = row.lines || [row.cells];
    const lineH = lines.length > 1 ? (dayH * 1.3) / lines.length : dayH;
    cell(1, 1, y, lineH * lines.length, FULL_DAY[row.day] || row.day, { fill: true, bold: true, size: 10, align: 'left', thick: true });
    lines.forEach((cells, li) => {
      cells.forEach((c) => {
        const long = c.text.includes('\n') || c.text.length > 24;
        cell(PERIOD_COL[c.p], c.span, y + li * lineH, lineH * (c.rowspan > 1 ? c.rowspan : 1), c.text, { wrap: true, bold: true, size: long ? 9.5 : 11.5, thick: true });
      });
    });
    y += lineH * lines.length;
  });
  cell(5, 1, bodyTop, y - bodyTop, STACKED_LUNCH, { fill: true, bold: true, size: 11, wrap: true, thick: true });
  y += 10 * k;

  for (const t of sh.tables) {
    const heights = rowHeights(t.rows, k);
    const t0 = y;
    if (t.band) {
      cell(1, 8, y, 16 * k, t.band, { fill: true, bold: true, size: 10.5 });
      y += 16 * k;
    }
    let col = 1;
    t.head.forEach(([text, span, down]) => {
      cell(col, span, y, 16 * k + (down ? heights[0] : 0), text, { fill: true, bold: true, size: 10 });
      col += span;
    });
    y += 16 * k;
    t.rows.forEach((row, ri) => {
      let c0 = 1;
      row.forEach((c) => {
        if (c.heading) {
          cell(1, 8, y, heights[ri], c.text, { fill: true, bold: true, size: 10.5 });
        } else if (!c.skip) {
          const h = c.rowspan > 1 ? heights.slice(ri, ri + c.rowspan).reduce((a, b) => a + b, 0) : heights[ri];
          cell(c0, c.span, y, h, c.text, { align: c.align || 'left', size: c.size || TBL_FONT, wrap: true, bold: c.bold, underline: c.link });
        }
        c0 += c.span;
      });
      y += heights[ri];
    });
    doc.lineWidth(1.2).rect(xOf(1), t0, pageW, y - t0).stroke('#000');
    y += 8 * k;
  }

  for (const d of sh.details || []) {
    if (d) {
      doc.fillColor('#C00000').font(F.bi).fontSize(11 * k).text(d[0], xOf(1) + 4, y, { width: wOf(1, 3) });
      doc.fillColor('#375623').font(F.b).fontSize(11 * k).text(`:   ${d[1]}`, xOf(4), y, { width: wOf(4, 5) });
    }
    y += (d ? 15 : 8) * k;
  }
  y += 6 * k;

  // signatures: Time Table in-charge left, HOD right
  const sy = y + 2;
  const lefts = [sigL, sigL2].filter(Boolean);
  const leftBox = lefts.length > 1 ? Math.min(150, (wOf(1, 3) - 16) / 2) : 150;
  let lx = xOf(1) + 4;
  lefts.forEach((img) => {
    const size = fitInside(img, leftBox, SIGN_H * k); // drawn at its own size, the second right after the first
    doc.image(img.buffer, lx, sy, { width: size.width, height: size.height });
    lx += size.width + 14;
  });
  if (sigR) doc.image(sigR.buffer, xOf(6) + wOf(6, 3) - 154, sy, { fit: [150, SIGN_H * k], align: 'right' });
  doc.fillColor('#000').font(F.b).fontSize(10.5 * k);
  doc.text(sh.footerLeft || 'Time table Incharges', xOf(1) + 4, sy + SIGN_H * k + 4, { width: wOf(1, 3), align: 'left' });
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
  if (opts.type === 'faculty' && sheets.length > 1) {
    // two individual timetables per A4 page
    const h = (842 - 48) / 2 - 8;
    for (let i = 0; i < sheets.length; i += 2) {
      pdfPage(doc, { ...sheets[i], orientation: 'portrait' }, { h });
      if (sheets[i + 1]) pdfPage(doc, { ...sheets[i + 1], orientation: 'portrait' }, { keep: true, top: 24 + h + 12, h });
    }
  } else sheets.forEach((sh) => pdfPage(doc, sh));
  doc.end();
  return done;
}
