import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType,
  ImageRun, BorderStyle, VerticalAlign, HeightRule, TabStopType,
} from 'docx';
import { buildSheets, colWidthsFor, PERIOD_COL } from './timetableLayout.js';
import { decodeImage, fitInside } from './timetableImages.js';

// Word version of the timetables (one page per sheet, all sheets in one document), laid out like the
// department's Word lab timetables: coloured titles, grey period header, orange day column, subject table,
// lab in-charge details and the two signatures at the foot.
const FONT = 'Cambria';
const FULL_DAY = { MON: 'MON', TUE: 'TUE', WED: 'WED', THU: 'THU', FRI: 'FRI', SAT: 'SAT' };
const hex = (c) => String(c).slice(-6);
const line = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
const BORDERS = { top: line, bottom: line, left: line, right: line };
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE };
const fill = (c) => ({ type: ShadingType.CLEAR, color: 'auto', fill: c });

const run = (text, o = {}) =>
  new TextRun({ text: String(text), font: FONT, size: Math.round((o.size || 10) * 2), bold: !!o.bold, italics: !!o.italic, color: o.color, underline: o.underline ? {} : undefined });

// text with \n -> separate paragraphs inside a cell
const paras = (text, o = {}) =>
  String(text || '')
    .split('\n')
    .map((t) => new Paragraph({ alignment: o.align || AlignmentType.CENTER, spacing: { before: 20, after: 20 }, children: [run(t, o)] }));

function buildSection(sh) {
  const landscape = sh.orientation === 'landscape';
  const pageW = landscape ? 16838 : 11906;
  const margin = 560;
  const total = pageW - margin * 2;
  const units = colWidthsFor(sh.orientation);
  const sum = units.reduce((a, b) => a + b, 0);
  const cw = units.map((u) => Math.round((u / sum) * total));
  const wOf = (c0, span) => cw.slice(c0, c0 + span).reduce((a, b) => a + b, 0); // c0 is 0-based
  const isRoom = /LAB TIME TABLES/.test(sh.titles?.[3] || '');
  const HEAD = isRoom ? 'D0CECE' : 'DCE6F1';
  const SIDE = isRoom ? 'F8CBAD' : 'DCE6F1';

  const children = [];
  const defaults = [{ color: 'FF000099', size: 14 }, { color: 'FFC00000', italic: true, size: 12 }, { color: 'FF000099', size: 12 }];
  sh.titles.forEach((t, i) => {
    const st = sh.titleStyles?.[i] || defaults[i] || {};
    children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 20 }, children: [run(t, { bold: true, italic: st.italic, size: st.size || 12, color: hex(st.color || 'FF000000') })] }));
  });
  if (sh.infoLine.some(Boolean)) {
    children.push(new Paragraph({
      tabStops: [{ type: TabStopType.CENTER, position: Math.round(total / 2) }, { type: TabStopType.RIGHT, position: total }],
      spacing: { after: 60 },
      children: [run(sh.infoLine[0] || '', { bold: true, size: 10.5, color: 'C00000' }), run(`\t${sh.infoLine[1] || ''}`, { bold: true, size: 10.5, color: 'C00000' }), run(`\t${sh.infoLine[2] || ''}`, { bold: true, size: 10.5, color: 'C00000', italic: true })],
    }));
  }

  // ---- grid ----
  const cell = (text, c0, span, o = {}) =>
    new TableCell({
      width: { size: wOf(c0, span), type: WidthType.DXA },
      columnSpan: span > 1 ? span : undefined,
      rowSpan: o.rowSpan,
      verticalAlign: VerticalAlign.CENTER,
      shading: o.fill ? fill(o.fill) : undefined,
      borders: BORDERS,
      children: paras(text, o),
    });
  const gridRows = [];
  gridRows.push(new TableRow({ children: [
    cell('Period', 0, 1, { bold: true, fill: HEAD, size: 10 }),
    ...sh.periodHeads.slice(0, 3).map((p) => cell(p.roman, PERIOD_COL[p.p] - 1, 1, { bold: true, fill: HEAD, size: 10 })),
    cell('12:15 to 1:00 PM', 4, 1, { bold: true, fill: SIDE, size: 7, rowSpan: 2 }),
    ...sh.periodHeads.slice(3).map((p) => cell(p.roman, PERIOD_COL[p.p] - 1, 1, { bold: true, fill: HEAD, size: 10 })),
  ] }));
  gridRows.push(new TableRow({ children: [
    cell('Day / Time', 0, 1, { bold: true, fill: HEAD, size: 9 }),
    ...sh.periodHeads.slice(0, 3).map((p) => cell(p.label, PERIOD_COL[p.p] - 1, 1, { bold: true, fill: HEAD, size: 8.5 })),
    ...sh.periodHeads.slice(3).map((p) => cell(p.label, PERIOD_COL[p.p] - 1, 1, { bold: true, fill: HEAD, size: 8.5 })),
  ] }));
  const rowH = landscape ? 800 : 640;
  const totalLines = sh.rows.reduce((a, r) => a + (r.lines ? r.lines.length : 1), 0);
  let first = true;
  sh.rows.forEach((row) => {
    const lines = row.lines || [row.cells];
    lines.forEach((cells, li) => {
      const before = cells.filter((c) => PERIOD_COL[c.p] < 5);
      const after = cells.filter((c) => PERIOD_COL[c.p] > 5);
      const grid = (c) => cell(c.text, PERIOD_COL[c.p] - 1, c.span, { bold: false, size: c.text.length > 24 ? 8.5 : 10, rowSpan: c.rowspan > 1 ? c.rowspan : undefined });
      gridRows.push(new TableRow({
        height: { value: lines.length > 1 ? Math.round((rowH * 1.3) / lines.length) : rowH, rule: HeightRule.ATLEAST },
        children: [
          ...(li === 0 ? [cell(FULL_DAY[row.day] || row.day, 0, 1, { bold: true, fill: SIDE, size: 10, align: AlignmentType.LEFT, rowSpan: lines.length > 1 ? lines.length : undefined })] : []),
          ...before.map(grid),
          ...(first ? [cell('LUNCH', 4, 1, { bold: true, fill: SIDE, size: 9, rowSpan: totalLines })] : []),
          ...after.map(grid),
        ],
      }));
      first = false;
    });
  });
  children.push(new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: cw, rows: gridRows }));
  children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));

  // ---- tables below the grid ----
  for (const t of sh.tables) {
    const rows = [];
    if (t.band) {
      rows.push(new TableRow({ children: [cell(t.band, 0, 8, { bold: true, fill: HEAD, size: 10 })] }));
    }
    let c0 = 0;
    rows.push(new TableRow({ tableHeader: true, children: t.head.map(([text, span, down]) => { const c = cell(text, c0, span, { bold: true, fill: 'D9E1F2', size: 10, rowSpan: down ? 2 : undefined }); c0 += span; return c; }) }));
    for (const row of t.rows) {
      let x = 0;
      const cells = [];
      for (const c of row) {
        if (c.heading) {
          cells.push(cell(c.text, 0, 8, { bold: true, fill: 'D9E1F2', size: 10 }));
        } else if (!c.skip) {
          cells.push(new TableCell({
            width: { size: wOf(x, c.span), type: WidthType.DXA },
            columnSpan: c.span > 1 ? c.span : undefined,
            rowSpan: c.rowspan > 1 ? c.rowspan : undefined,
            verticalAlign: VerticalAlign.CENTER,
            shading: c.rowspan > 1 && c.align === 'center' && isRoom && x === 0 ? fill('F8CBAD') : undefined,
            borders: BORDERS,
            children: paras(c.text, { align: c.align === 'center' ? AlignmentType.CENTER : AlignmentType.LEFT, bold: c.bold, underline: c.link, size: c.size || 9.5 }),
          }));
        }
        x += c.span;
      }
      rows.push(new TableRow({ children: cells }));
    }
    children.push(new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: cw, rows }));
    children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
  }

  // ---- lab in-charge / programmer ----
  for (const d of sh.details || []) {
    if (!d) { children.push(new Paragraph({ spacing: { after: 60 }, children: [] })); continue; }
    children.push(new Paragraph({
      tabStops: [{ type: TabStopType.LEFT, position: 3900 }],
      spacing: { after: 10 },
      children: [run(d[0], { bold: true, italic: true, size: 11.5, color: 'C00000' }), run(`\t:   ${d[1]}`, { bold: true, size: 11.5, color: '375623' })],
    }));
  }

  // ---- signatures: Time Table in-charge left, HOD right ----
  const sigL = decodeImage(sh.signatures?.ttIncharge);
  const sigL2 = decodeImage(sh.signatures?.ttIncharge2);
  const sigR = decodeImage(sh.signatures?.hod);
  const pic = (img, align) => {
    if (Array.isArray(img)) {
      const list = img.filter(Boolean);
      if (list.length > 1) {
        return new Paragraph({ alignment: align, spacing: { before: 300 }, children: list.map((im) => { const size = fitInside(im, 110, 58); return new ImageRun({ type: im.ext === 'png' ? 'png' : 'jpg', data: im.buffer, transformation: { width: Math.round(size.width), height: Math.round(size.height) } }); }).flatMap((r, i) => (i ? [run('   '), r] : [r])) });
      }
      img = list[0];
    }
    if (!img) return new Paragraph({ spacing: { before: 400 }, children: [] });
    const size = fitInside(img, 160, 58);
    return new Paragraph({ alignment: align, spacing: { before: 300 }, children: [new ImageRun({ type: img.ext === 'png' ? 'png' : 'jpg', data: img.buffer, transformation: { width: Math.round(size.width), height: Math.round(size.height) } })] });
  };
  const half = Math.round(total / 2);
  const sigCell = (img, label, align) =>
    new TableCell({
      width: { size: half, type: WidthType.DXA },
      borders: NO_BORDERS,
      children: [pic(img, align), ...String(label).split('\n').map((t) => new Paragraph({ alignment: align, children: [run(t, { bold: true, size: 10.5 })] }))],
    });
  children.push(new Table({
    width: { size: total, type: WidthType.DXA },
    columnWidths: [half, total - half],
    borders: { ...NO_BORDERS, insideHorizontal: NONE, insideVertical: NONE },
    rows: [new TableRow({ cantSplit: true, children: [sigCell([sigL, sigL2], sh.footerLeft || 'Time table Incharges', AlignmentType.LEFT), sigCell(sigR, sh.footer, AlignmentType.RIGHT)] })],
  }));

  return {
    properties: { page: { size: { width: 11906, height: 16838, orientation: landscape ? 'landscape' : 'portrait' }, margin: { top: 500, bottom: 500, left: margin, right: margin } } },
    children,
  };
}

export async function buildTimetableDocx(opts) {
  const sheets = buildSheets(opts);
  const doc = new Document({
    creator: 'CBIT IT Timetable',
    styles: { default: { document: { run: { font: FONT, size: 20 } } } },
    sections: sheets.length ? sheets.map(buildSection) : [{ children: [new Paragraph('No timetable data.')] }],
  });
  return Packer.toBuffer(doc);
}
