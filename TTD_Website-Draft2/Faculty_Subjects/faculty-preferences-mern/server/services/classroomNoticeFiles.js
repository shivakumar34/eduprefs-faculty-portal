// PDF, Word and Excel versions of the class room notice (see classroomNotice.js for the data).
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType,
  ImageRun, BorderStyle, VerticalAlign, PageOrientation, VerticalMergeType,
} from 'docx';
import { decodeImage, fitInside } from './timetableImages.js';
import { DAY_NAMES, PERIOD_HEADS, electiveTable } from './classroomNotice.js';

const F = { r: 'Times-Roman', b: 'Times-Bold', i: 'Times-Italic', bi: 'Times-BoldItalic' };
const HEAD_BG = '#DCE6F1';
const RED = '#C00000';
const BLUE = '#000099';
const HEADINGS = ['CHAITANYA BHARATHI INSTITUTE OF TECHNOLOGY', 'Autonomous and affiliated to Osmania University', 'Department of Information Technology'];
const LUNCH = 'L\nU\nN\nC\nH\n\nB\nR\nE\nA\nK';

const sigs = (signatures = {}) => ({
  left: [decodeImage(signatures.ttIncharge), decodeImage(signatures.ttIncharge2)].filter(Boolean),
  hod: decodeImage(signatures.hod),
});
const electiveSems = (m) => [...new Set(m.electives.map((t) => t.semKey))];
export const electivesTitle = (m) => {
  const s = electiveSems(m);
  return `Class rooms for ${s.length > 1 ? `${s.slice(0, -1).join(', ')} and ${s[s.length - 1]}` : s[0] || ''} SEM Professional & Open Electives`;
};

// ---------------------------------------------------------------- PDF
export function buildNoticePdf(model, { signatures } = {}) {
  const sg = sigs(signatures);
  const doc = new PDFDocument({ autoFirstPage: false, size: 'A4' });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const header = (y, w, wefRight = true) => {
    const lines = [[HEADINGS[0], F.b, 15], [HEADINGS[1], F.b, 11], [HEADINGS[2], F.bi, 12.5], [model.title, F.b, 11.5]];
    for (const [t, f, size] of lines) {
      doc.fillColor('#000').font(f).fontSize(size).text(t, 24, y, { width: w, align: 'center' });
      y += size + 4;
    }
    if (wefRight && model.wef) doc.font(F.bi).fontSize(10).text(`w.e.f: ${model.wef}`, 24, y - 2, { width: w, align: 'right' });
    return y + 14;
  };
  const box = (x, y, w, h, text, o = {}) => {
    if (o.fill) doc.rect(x, y, w, h).fill(o.fill);
    doc.lineWidth(o.thick ? 1.2 : 0.6).rect(x, y, w, h).stroke('#000');
    if (text === undefined || text === '') return;
    let size = o.size || 10.5;
    doc.font(o.bold ? F.b : F.r).fontSize(size);
    const tw = w - 8;
    while (size > 5 && doc.heightOfString(String(text), { width: tw, align: o.align || 'center' }) > h - 3) { size -= 0.5; doc.fontSize(size); }
    const th = doc.heightOfString(String(text), { width: tw, align: o.align || 'center' });
    doc.fillColor(o.color || '#000').text(String(text), x + 4, y + Math.max(1.5, (h - th) / 2), { width: tw, align: o.align || 'center' });
    doc.fillColor('#000');
  };
  const foot = (w, pageH) => {
    const y = pageH - 84;
    let x = 28;
    for (const img of sg.left) {
      const sz = fitInside(img, 120, 44);
      doc.image(img.buffer, x, y, { width: sz.width, height: sz.height });
      x += sz.width + 12;
    }
    if (sg.hod) {
      const sz = fitInside(sg.hod, 130, 44);
      doc.image(sg.hod.buffer, 24 + w - sz.width - 4, y, { width: sz.width, height: sz.height });
    }
    doc.fillColor('#000').font(F.bi).fontSize(10.5).text('Time table Incharges', 28, y + 50, { width: w / 2 });
    doc.font(F.b).text('HOD, IT Dept', 24, y + 50, { width: w - 4, align: 'right' });
  };

  // page 1: section -> class room
  doc.addPage({ size: 'A4', margin: { top: 24, left: 24, right: 24, bottom: 0 } });
  let w = doc.page.width - 48;
  let y = header(30, w);
  doc.font(F.b).fontSize(13).text('Class rooms Allotment', 24, y, { width: w });
  y += 26;
  const cw = [70, 210, 170];
  const x0 = 24 + (w - cw.reduce((a, b) => a + b, 0)) / 2;
  const head = (cells, yy, h) => cells.reduce((x, c, i) => { box(x, yy, cw[i], h, c, { fill: HEAD_BG, bold: true, size: 11 }); return x + cw[i]; }, x0);
  head(['S. No', 'Section', 'Allotted\nClass Room'], y, 34);
  y += 34;
  model.sections.forEach((s, i) => {
    let x = x0;
    [String(i + 1), s.label, s.tentative ? 'Tentative (see last page)' : s.room].forEach((c, ci) => { box(x, y, cw[ci], 24, c, { size: 11, bold: ci === 2 }); x += cw[ci]; });
    y += 24;
  });
  foot(w, doc.page.height);

  // electives
  if (model.electives.length) {
    const cols = [30, 90, 155, 135, 70, 67];
    const xs = cols.reduce((a, c) => [...a, a[a.length - 1] + c], [24]);
    const limit = doc.page.height - 100;
    let pageNo = 0;
    const newPage = () => {
      doc.addPage({ size: 'A4', margin: { top: 24, left: 24, right: 24, bottom: 0 } });
      pageNo += 1;
      let yy = header(30, w);
      doc.font(F.b).fontSize(12.5).text(electivesTitle(model), 24, yy, { width: w });
      yy += 22;
      ['S.\nNo', 'Professional /\nOpen Elective', 'Subject', 'Section', 'Day', 'Allotted\nClass Room'].forEach((c, i) => box(xs[i], yy, cols[i], 34, c, { fill: HEAD_BG, bold: true, size: 9.5 }));
      foot(w, doc.page.height);
      return yy + 34;
    };
    y = newPage();
    model.electives.forEach((t, ti) => {
      let segTop = y;
      const flush = (yy) => {
        if (yy > segTop) {
          box(xs[0], segTop, cols[0], yy - segTop, String(ti + 1), { bold: true, size: 10.5 });
          box(xs[1], segTop, cols[1], yy - segTop, t.label.replace(' SEM ', ' SEM\n'), { bold: true, size: 10 });
        }
      };
      for (const sub of t.subjects) {
        // heights: a row is 17pt; a section/subject cell may need more than its rows give
        const rowsH = [];
        for (const g of sub.groups) {
          const hs = g.rows.map(() => 17);
          doc.font(F.b).fontSize(9);
          const need = doc.heightOfString(`${g.title}\n${g.text}`, { width: cols[3] - 8, align: 'center' }) + 6;
          const have = hs.reduce((a, b) => a + b, 0);
          if (need > have) hs[hs.length - 1] += need - have;
          rowsH.push(hs);
        }
        const subH = rowsH.flat().reduce((a, b) => a + b, 0);
        doc.font(F.r).fontSize(10);
        const subNeed = doc.heightOfString(sub.name, { width: cols[2] - 8, align: 'center' }) + 6;
        if (subNeed > subH) rowsH[rowsH.length - 1][rowsH[rowsH.length - 1].length - 1] += subNeed - subH;
        const blockH = rowsH.flat().reduce((a, b) => a + b, 0);
        if (y + blockH > limit) {
          flush(y);
          y = newPage();
          segTop = y;
        }
        box(xs[2], y, cols[2], blockH, sub.name, { size: 10 });
        let yy = y;
        sub.groups.forEach((g, gi) => {
          const gH = rowsH[gi].reduce((a, b) => a + b, 0);
          box(xs[3], yy, cols[3], gH, `${g.title}\n${g.text}`, { bold: true, size: 9 });
          g.rows.forEach((r, ri) => {
            box(xs[4], yy, cols[4], rowsH[gi][ri], r.when, { size: 9.5 });
            box(xs[5], yy, cols[5], rowsH[gi][ri], r.room, { size: 10.5 });
            yy += rowsH[gi][ri];
          });
        });
        y += blockH;
      }
      flush(y);
    });
  }

  // where to sit: one landscape page per section, the class with no fixed room last
  for (const s of model.sit) {
    doc.addPage({ size: 'A4', layout: 'landscape', margin: { top: 24, left: 24, right: 24, bottom: 0 } });
    w = doc.page.width - 48;
    let yy = 24;
    doc.fillColor(BLUE).font(F.b).fontSize(14).text(HEADINGS[0] + ' (A)', 24, yy, { width: w, align: 'center' });
    doc.fillColor(RED).font(F.bi).fontSize(11.5).text(HEADINGS[2], 24, yy + 18, { width: w, align: 'center' });
    doc.fillColor(BLUE).font(F.b).fontSize(11.5).text('Class Time Table with Class Rooms Allotment', 24, yy + 33, { width: w, align: 'center' });
    yy += 54;
    doc.fillColor(RED).font(F.b).fontSize(10.5);
    doc.text(`Class: BE - ${s.semKey} Semester ${s.section}`, 24, yy, { width: w / 3 });
    doc.text(`W.E.F.: ${model.wef}`, 24 + w / 3, yy, { width: w / 3, align: 'center' });
    doc.text(`Room No: ${s.tentative ? 'TENTATIVE' : s.room}`, 24 + (2 * w) / 3, yy, { width: w / 3, align: 'right' });
    yy += 18;
    const dayW = 72;
    const lunchW = 30;
    const pw = (w - dayW - lunchW) / 6;
    const px = (p) => 24 + dayW + p * pw + (p >= 3 ? lunchW : 0);
    box(24, yy, dayW, 16, 'Period', { fill: HEAD_BG, bold: true, size: 9.5, thick: true });
    box(24, yy + 16, dayW, 16, 'Day / Time', { fill: HEAD_BG, bold: true, size: 9, thick: true });
    PERIOD_HEADS.forEach((p, i) => {
      box(px(i), yy, pw, 16, p.roman, { fill: HEAD_BG, bold: true, size: 10, thick: true });
      box(px(i), yy + 16, pw, 16, p.label, { fill: HEAD_BG, bold: true, size: 7.5, thick: true });
    });
    const bodyTop = yy + 32;
    const rowsN = Math.max(1, s.grid.length);
    const dayH = Math.min(62, (doc.page.height - 24 - 100 - bodyTop - 22) / rowsN);
    s.grid.forEach(({ day: d, spans }, di) => {
      const ry = bodyTop + di * dayH;
      box(24, ry, dayW, dayH, DAY_NAMES[d].toUpperCase(), { fill: HEAD_BG, bold: true, size: 10, thick: true, align: 'left' });
      for (const sp of spans) {
        const x = px(sp.p);
        const cwid = sp.span * pw;
        box(x, ry, cwid, dayH, '', { thick: true });
        if (!sp.items.length) continue;
        let size = 9.5;
        const lines = sp.items;
        const textOf = () => lines.map((e) => (e.room ? `${e.text}\n${e.room}` : e.text)).join('\n');
        doc.font(F.b).fontSize(size);
        while (size > 5.5 && doc.heightOfString(textOf(), { width: cwid - 6, align: 'center' }) > dayH - 4) { size -= 0.5; doc.fontSize(size); }
        const th = lines.reduce((a, e) => a + doc.heightOfString(e.room ? `${e.text}\n${e.room}` : e.text, { width: cwid - 6, align: 'center' }), 0);
        let ty = ry + Math.max(2, (dayH - th) / 2);
        for (const e of lines) {
          doc.fillColor('#000').font(F.b).fontSize(size).text(e.text, x + 3, ty, { width: cwid - 6, align: 'center' });
          ty += doc.heightOfString(e.text, { width: cwid - 6, align: 'center' });
          if (e.room) {
            doc.fillColor(RED).font(F.b).fontSize(size).text(`(${e.room})`, x + 3, ty, { width: cwid - 6, align: 'center' });
            ty += doc.heightOfString(`(${e.room})`, { width: cwid - 6, align: 'center' });
          }
        }
        doc.fillColor('#000');
      }
    });
    box(24 + dayW + 3 * pw, bodyTop, lunchW, dayH * rowsN, LUNCH, { fill: HEAD_BG, bold: true, size: 8.5, thick: true });
    doc.fillColor(RED).font(F.bi).fontSize(9.5).text(
      s.note,
      24, bodyTop + dayH * rowsN + 8, { width: w }
    );
    foot(w, doc.page.height);
  }
  doc.end();
  return done;
}

// ---------------------------------------------------------------- Word
const FONT = 'Cambria';
const line = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
const BORDERS = { top: line, bottom: line, left: line, right: line };
const fill = (c) => ({ type: ShadingType.CLEAR, color: 'auto', fill: c });
const run = (t, o = {}) => new TextRun({ text: String(t), font: FONT, size: Math.round((o.size || 10) * 2), bold: !!o.bold, italics: !!o.italic, color: o.color });
const paras = (text, o = {}) => String(text ?? '').split('\n').map((t) => new Paragraph({ alignment: o.align || AlignmentType.CENTER, spacing: { before: 20, after: 20 }, children: [run(t, o)] }));
const cell = (text, w, o = {}) => new TableCell({
  width: { size: w, type: WidthType.DXA }, borders: BORDERS, verticalAlign: VerticalAlign.CENTER, columnSpan: o.span, rowSpan: o.rowSpan,
  verticalMerge: o.vmerge ? VerticalMergeType.CONTINUE : undefined,
  shading: o.fill ? fill(o.fill) : undefined,
  children: o.children || paras(text, o),
});

const titleParas = (m, withWef = true) => [
  new Paragraph({ alignment: AlignmentType.CENTER, children: [run(HEADINGS[0], { size: 15, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [run(HEADINGS[1], { size: 11, bold: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [run(HEADINGS[2], { size: 12.5, bold: true, italic: true })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [run(m.title, { size: 11.5, bold: true })] }),
  ...(withWef && m.wef ? [new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 120 }, children: [run(`w.e.f: ${m.wef}`, { size: 10, bold: true, italic: true })] })] : [new Paragraph({ children: [] })]),
];

function footParas(sg, width) {
  const img = (i, box) => { const sz = fitInside(i, box[0], box[1]); return new ImageRun({ data: i.buffer, type: i.ext === 'png' ? 'png' : 'jpg', transformation: { width: Math.round(sz.width), height: Math.round(sz.height) } }); };
  const nb = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const NO = { top: nb, bottom: nb, left: nb, right: nb };
  const half = Math.floor(width / 2);
  return [new Table({
    width: { size: width, type: WidthType.DXA }, columnWidths: [half, width - half],
    rows: [new TableRow({ children: [
      new TableCell({ width: { size: half, type: WidthType.DXA }, borders: NO, children: [
        new Paragraph({ children: sg.left.flatMap((i) => [img(i, [110, 42]), run('   ')]) }),
        new Paragraph({ children: [run('Time table Incharges', { bold: true, italic: true })] }),
      ] }),
      new TableCell({ width: { size: width - half, type: WidthType.DXA }, borders: NO, children: [
        new Paragraph({ alignment: AlignmentType.RIGHT, children: sg.hod ? [img(sg.hod, [120, 42])] : [] }),
        new Paragraph({ alignment: AlignmentType.RIGHT, children: [run('HOD, IT Dept', { bold: true })] }),
      ] }),
    ] })],
  })];
}

export async function buildNoticeDocx(model, { signatures } = {}) {
  const sg = sigs(signatures);
  const sections = [];
  const portrait = { page: { size: { width: 11906, height: 16838 }, margin: { top: 700, bottom: 700, left: 700, right: 700 } } };
  const pw = 11906 - 1400;

  const cw = [1100, 3800, 3200];
  const t1 = new Table({
    width: { size: cw.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: cw, alignment: AlignmentType.CENTER,
    rows: [
      new TableRow({ children: ['S. No', 'Section', 'Allotted\nClass Room'].map((c, i) => cell(c, cw[i], { fill: 'DCE6F1', bold: true, size: 11 })) }),
      ...model.sections.map((s, i) => new TableRow({ height: { value: 440, rule: 'atLeast' }, children: [String(i + 1), s.label, s.tentative ? 'Tentative (see last page)' : s.room].map((c, ci) => cell(c, cw[ci], { size: 11, bold: ci === 2 })) })),
    ],
  });
  sections.push({
    properties: portrait,
    children: [...titleParas(model), new Paragraph({ spacing: { after: 160 }, children: [run('Class rooms Allotment', { size: 13, bold: true })] }), t1, new Paragraph({ children: [] }), ...footParas(sg, pw)],
  });

  if (model.electives.length) {
    const ec = [500, 1500, 2700, 2400, 1900, 1500];
    const flat = electiveTable(model);
    const rows = [new TableRow({ tableHeader: true, children: ['S.\nNo', 'Professional /\nOpen Elective', 'Subject', 'Section', 'Day', 'Allotted\nClass Room'].map((c, i) => cell(c, ec[i], { fill: 'DCE6F1', bold: true, size: 9.5 })) })];
    flat.forEach((r) => {
      const cells = [];
      if (r.typeSpan) cells.push(cell(String(r.typeNo), ec[0], { rowSpan: r.typeSpan, bold: true }));
      if (r.typeSpan) cells.push(cell(r.type.replace(' SEM ', ' SEM\n'), ec[1], { rowSpan: r.typeSpan, bold: true, size: 9.5 }));
      if (r.subjectSpan) cells.push(cell(r.subject, ec[2], { rowSpan: r.subjectSpan, size: 10 }));
      if (r.sectionSpan) cells.push(cell(r.section, ec[3], { rowSpan: r.sectionSpan, bold: true, size: 9 }));
      cells.push(cell(r.when, ec[4], { size: 9.5 }), cell(r.room, ec[5], { size: 10.5 }));
      rows.push(new TableRow({ cantSplit: true, height: { value: 360, rule: 'atLeast' }, children: cells }));
    });
    sections.push({
      properties: portrait,
      children: [...titleParas(model), new Paragraph({ spacing: { after: 120 }, children: [run(electivesTitle(model), { size: 12.5, bold: true })] }),
        new Table({ width: { size: ec.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: ec, rows }), new Paragraph({ children: [] }), ...footParas(sg, pw)],
    });
  }

  const lw = 16838 - 1000;
  const dayW = 1550;
  const lunchW = 500;
  const pcol = Math.floor((lw - dayW - lunchW) / 6);
  for (const s of model.sit) {
    const colsW = [dayW, pcol, pcol, pcol, lunchW, pcol, pcol, pcol];
    const head = (labels, sz) => new TableRow({ children: [cell(sz ? 'Day / Time' : 'Period', dayW, { fill: 'DCE6F1', bold: true, size: 9.5 }),
      ...labels.slice(0, 3).map((l) => cell(l, pcol, { fill: 'DCE6F1', bold: true, size: sz || 10 })),
      new TableCell({ width: { size: lunchW, type: WidthType.DXA }, borders: BORDERS, rowSpan: 2 + s.grid.length, shading: fill('DCE6F1'), verticalAlign: VerticalAlign.CENTER, children: paras(LUNCH, { bold: true, size: 8.5 }) }),
      ...labels.slice(3).map((l) => cell(l, pcol, { fill: 'DCE6F1', bold: true, size: sz || 10 }))] });
    const headNoLunch = (labels, sz) => new TableRow({ children: [cell('Day / Time', dayW, { fill: 'DCE6F1', bold: true, size: 9.5 }), ...labels.slice(0, 3).map((l) => cell(l, pcol, { fill: 'DCE6F1', bold: true, size: sz })), ...labels.slice(3).map((l) => cell(l, pcol, { fill: 'DCE6F1', bold: true, size: sz }))] });
    const body = s.grid.map(({ day: d, spans }) => {
      const left = spans.filter((x) => x.p < 3);
      const right = spans.filter((x) => x.p >= 3);
      const mk = (sp) => cell('', pcol * sp.span, { span: sp.span, children: sp.items.length ? sp.items.flatMap((e) => [...paras(e.text, { bold: true, size: 9 }), ...(e.room ? paras(`(${e.room})`, { bold: true, size: 9, color: 'C00000' }) : [])]) : [new Paragraph({ children: [] })] });
      return new TableRow({ height: { value: 900, rule: 'atLeast' }, children: [cell(DAY_NAMES[d].toUpperCase(), dayW, { fill: 'DCE6F1', bold: true, size: 10, align: AlignmentType.LEFT }), ...left.map(mk), ...right.map(mk)] });
    });
    const rows = [head(PERIOD_HEADS.map((p) => p.roman)), headNoLunch(PERIOD_HEADS.map((p) => p.label), 7.5), ...body];
    sections.push({
      properties: { page: { size: { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE }, margin: { top: 500, bottom: 500, left: 500, right: 500 } } },
      children: [
        new Paragraph({ alignment: AlignmentType.CENTER, children: [run(HEADINGS[0] + ' (A)', { size: 14, bold: true, color: '000099' })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [run(HEADINGS[2], { size: 11.5, bold: true, italic: true, color: 'C00000' })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [run('Class Time Table with Class Rooms Allotment', { size: 11.5, bold: true, color: '000099' })] }),
        new Paragraph({ spacing: { before: 80, after: 80 }, children: [run(`Class: BE - ${s.semKey} Semester ${s.section}        W.E.F.: ${model.wef}        Room No: ${s.tentative ? 'TENTATIVE' : s.room}`, { size: 10.5, bold: true, color: 'C00000' })] }),
        new Table({ width: { size: colsW.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: colsW, rows }),
        new Paragraph({ spacing: { before: 80 }, children: [run(s.note, { size: 9.5, italic: true, color: 'C00000' })] }),
        ...footParas(sg, lw),
      ],
    });
  }
  return Packer.toBuffer(new Document({ sections }));
}

// ---------------------------------------------------------------- Excel
export async function buildNoticeXlsx(model) {
  const wb = new ExcelJS.Workbook();
  const thin = { style: 'thin', color: { argb: 'FF000000' } };
  const B = { top: thin, left: thin, bottom: thin, right: thin };
  const HEAD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE6F1' } };
  const style = (c, o = {}) => {
    c.font = { name: FONT, size: o.size || 11, bold: !!o.bold, color: o.red ? { argb: 'FFC00000' } : undefined };
    c.alignment = { horizontal: o.left ? 'left' : 'center', vertical: 'middle', wrapText: true };
    c.border = B;
    if (o.fill) c.fill = HEAD;
  };
  const titles = (ws, cols) => {
    [HEADINGS[0], HEADINGS[1], HEADINGS[2], model.title].forEach((t, i) => {
      ws.mergeCells(i + 1, 1, i + 1, cols);
      const c = ws.getCell(i + 1, 1);
      c.value = t;
      c.font = { name: FONT, size: i === 0 ? 15 : 12, bold: true, italic: i === 2 };
      c.alignment = { horizontal: 'center' };
    });
    return 6;
  };

  const ws1 = wb.addWorksheet('Class Rooms', { pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws1.columns = [{ width: 8 }, { width: 30 }, { width: 30 }];
  let r = titles(ws1, 3);
  ['S. No', 'Section', 'Allotted Class Room'].forEach((h, i) => { ws1.getCell(r, i + 1).value = h; style(ws1.getCell(r, i + 1), { bold: true, fill: true }); });
  model.sections.forEach((s, i) => {
    r += 1;
    [i + 1, s.label, s.tentative ? 'Tentative (see last sheet)' : s.room].forEach((v, ci) => { ws1.getCell(r, ci + 1).value = v; style(ws1.getCell(r, ci + 1), { bold: ci === 2 }); });
  });

  if (model.electives.length) {
    const ws2 = wb.addWorksheet('Elective Rooms', { pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    ws2.columns = [{ width: 6 }, { width: 18 }, { width: 34 }, { width: 28 }, { width: 14 }, { width: 14 }];
    let y = titles(ws2, 6);
    ws2.mergeCells(y - 1, 1, y - 1, 6);
    ws2.getCell(y - 1, 1).value = electivesTitle(model);
    ws2.getCell(y - 1, 1).font = { name: FONT, size: 12, bold: true };
    ['S. No', 'Professional / Open Elective', 'Subject', 'Section', 'Day', 'Allotted Class Room'].forEach((h, i) => { ws2.getCell(y, i + 1).value = h; style(ws2.getCell(y, i + 1), { bold: true, fill: true, size: 10 }); });
    for (const row of electiveTable(model)) {
      y += 1;
      const vals = [row.typeNo, row.type, row.subject, row.section, row.when, row.room];
      vals.forEach((v, i) => {
        const c = ws2.getCell(y, i + 1);
        const own = (i <= 1 && row.typeSpan) || (i === 2 && row.subjectSpan) || (i === 3 && row.sectionSpan) || i >= 4;
        if (own) c.value = v;
        style(c, { bold: i === 0 || i === 1 || i === 3, size: 10 });
        const span = i <= 1 ? row.typeSpan : i === 2 ? row.subjectSpan : i === 3 ? row.sectionSpan : 0;
        if (span > 1) ws2.mergeCells(y, i + 1, y + span - 1, i + 1);
      });
      ws2.getRow(y).height = 30;
    }
  }

  for (const s of model.sit) {
    const name = `${s.semKey} ${s.section}`.replace(/[\\/*?:[\]]/g, '').slice(0, 31);
    const ws = wb.addWorksheet(name, { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1, paperSize: 9 } });
    ws.columns = [{ width: 14 }, ...[1, 2, 3].map(() => ({ width: 24 })), { width: 6 }, ...[1, 2, 3].map(() => ({ width: 24 }))];
    let y = titles(ws, 8);
    ws.mergeCells(y - 1, 1, y - 1, 8);
    ws.getCell(y - 1, 1).value = `Class: BE - ${s.semKey} Semester ${s.section}      W.E.F.: ${model.wef}      Room No: ${s.tentative ? 'TENTATIVE' : s.room}`;
    ws.getCell(y - 1, 1).font = { name: FONT, size: 11, bold: true, color: { argb: 'FFC00000' } };
    const col = (p) => 2 + p + (p >= 3 ? 1 : 0);
    ws.getCell(y, 1).value = 'Period';
    ws.getCell(y + 1, 1).value = 'Day / Time';
    style(ws.getCell(y, 1), { bold: true, fill: true });
    style(ws.getCell(y + 1, 1), { bold: true, fill: true, size: 9 });
    PERIOD_HEADS.forEach((p, i) => {
      ws.getCell(y, col(i)).value = p.roman;
      ws.getCell(y + 1, col(i)).value = p.label;
      style(ws.getCell(y, col(i)), { bold: true, fill: true });
      style(ws.getCell(y + 1, col(i)), { bold: true, fill: true, size: 9 });
    });
    const top = y + 2;
    s.grid.forEach(({ day: d, spans }, di) => {
      const ry = top + di;
      ws.getRow(ry).height = 62;
      ws.getCell(ry, 1).value = DAY_NAMES[d].toUpperCase();
      style(ws.getCell(ry, 1), { bold: true, fill: true, left: true });
      for (const sp of spans) {
        const c = ws.getCell(ry, col(sp.p));
        if (sp.span > 1) ws.mergeCells(ry, col(sp.p), ry, col(sp.p + sp.span - 1));
        c.value = sp.items.map((e) => (e.room ? `${e.text}\n(${e.room})` : e.text)).join('\n');
        style(c, { bold: true, size: 10 });
        for (let k = 1; k < sp.span; k++) ws.getCell(ry, col(sp.p + k)).border = B;
      }
    });
    ws.mergeCells(y, 5, top + Math.max(1, s.grid.length) - 1, 5);
    ws.getCell(y, 5).value = LUNCH;
    style(ws.getCell(y, 5), { bold: true, fill: true, size: 9 });
    ws.getCell(top + 7, 1).value = s.note;
    ws.getCell(top + 7, 1).font = { name: FONT, size: 10, italic: true, color: { argb: 'FFC00000' } };
  }
  return wb.xlsx.writeBuffer();
}
