// PDF -> text lines for the scheme parser. Every line keeps its vertical position (`y`, in line heights) and the
// text is padded with spaces so a character column roughly matches the horizontal position on the page, like
// `pdftotext -layout`. Cells of a table are therefore separated by two or more spaces.

const CHAR_W = 4.6; // points per character column
const LINE_H = 10; // points per line

export async function pdfToLines(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
  const lines = [];
  let pageTop = 0;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const { height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items
      .filter((i) => i.str && i.str.trim())
      .map((i) => ({ s: i.str, x: i.transform[4], y: height - i.transform[5], w: i.width }));
    // group items into lines by y (items of one line differ by a fraction of a point)
    items.sort((a, b) => a.y - b.y || a.x - b.x);
    const groups = [];
    for (const it of items) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(it.y - g.y) <= 3) g.items.push(it);
      else groups.push({ y: it.y, items: [it] });
    }
    for (const g of groups) {
      g.items.sort((a, b) => a.x - b.x);
      let text = '';
      let prevEnd = null; // right edge of the previous item, in points
      for (const it of g.items) {
        const col = Math.round(it.x / CHAR_W);
        let pad;
        if (prevEnd === null) pad = col;
        else if (it.x - prevEnd > 7) pad = Math.max(2, col - text.length); // a gap between cells
        else pad = it.x - prevEnd > 0.3 || /^\s|\s$/.test(it.s) ? 1 : 0; // words of one cell
        text += ' '.repeat(Math.max(pad, 0)) + it.s.trim();
        prevEnd = it.x + it.w;
      }
      lines.push({ y: pageTop + g.y / LINE_H, text });
    }
    pageTop += height / LINE_H + 4;
  }
  return lines;
}

// Lines from the text of `pdftotext -layout` (used by the tests): one line = one y step, a form feed starts a page.
export function linesFromLayoutText(text) {
  const out = [];
  let y = 0;
  for (const raw of String(text).split('\n')) {
    if (raw.includes('\f')) y += 4;
    const t = raw.replace(/\f/g, '');
    if (t.trim()) out.push({ y, text: t });
    y += 1;
  }
  return out;
}
