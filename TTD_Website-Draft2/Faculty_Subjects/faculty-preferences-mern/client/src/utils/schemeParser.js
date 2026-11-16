import { DEPT_CODE_LABEL } from './departments.js';
// Reads a CBIT-style "Scheme of Instruction" PDF (as positioned text items) into subjects.
// Pure functions - no DOM or pdf.js imports - so they can be unit tested in Node.
//
// Input  : pages = [{ items: [{ str, x, y }] }]   (y grows downwards, in PDF points)
// Output : parseScheme(pages)  -> { rows, peLists, warnings, program }
//          buildSubjects(parsed, options) -> subject candidates for the preview screen

const CODE_RE = /^\d{2}[A-Z]{2,4}\d{1,3}[A-Z]?$/;
const NUM_RE = /^(\d+(\.\d+)?|-|NC)$/i;
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };

export const IT_DEPARTMENTS = ['IT', 'CS', 'AD', 'CA', 'CI'];

const toNumber = (s) => (/^\d+$/.test(s) ? Number(s) : ROMAN[String(s).toUpperCase()] ?? null);

// Joins text items that sit on the same visual line (|dy| <= tol) into one line.
const groupLines = (items, tol = 3) => {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= tol) {
      last.items.push(it);
      last.y = (last.y * (last.items.length - 1) + it.y) / last.items.length;
    } else {
      lines.push({ y: it.y, items: [it] });
    }
  }
  return lines.map((l) => {
    l.items.sort((a, b) => a.x - b.x);
    return { y: l.y, x: l.items[0].x, text: l.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim() };
  });
};

// Wrapped titles are vertically centred on their row. Split the ordered title lines into one
// consecutive group per anchor so the group centres sit as close as possible to the anchors.
const assignLines = (lines, anchorYs) => {
  const n = lines.length;
  const m = anchorYs.length;
  if (m === 0) return [];
  if (n < m) {
    // Fewer lines than rows: give each line to its nearest anchor.
    const out = anchorYs.map(() => []);
    lines.forEach((l) => {
      let best = 0;
      anchorYs.forEach((a, i) => {
        if (Math.abs(a - l.y) < Math.abs(anchorYs[best] - l.y)) best = i;
      });
      out[best].push(l);
    });
    return out;
  }
  const cost = (from, to, k) => {
    const centre = (lines[from].y + lines[to - 1].y) / 2;
    return Math.abs(centre - anchorYs[k]);
  };
  const INF = 1e9;
  const f = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(INF));
  const back = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  f[0][0] = 0;
  for (let k = 1; k <= m; k += 1) {
    for (let j = k; j <= n; j += 1) {
      for (let i = k - 1; i < j; i += 1) {
        if (f[k - 1][i] >= INF) continue;
        const c = f[k - 1][i] + cost(i, j, k - 1);
        if (c < f[k][j]) {
          f[k][j] = c;
          back[k][j] = i;
        }
      }
    }
  }
  const groups = new Array(m);
  let j = n;
  for (let k = m; k >= 1; k -= 1) {
    const i = back[k][j];
    groups[k - 1] = lines.slice(i, j);
    j = i;
  }
  return groups;
};

const joinTitle = (group) => group.map((l) => l.text).join(' ').replace(/\s+/g, ' ').trim();

export const parseScheme = (pages) => {
  const rows = [];
  const peLists = [];
  const warnings = [];
  let currentSem = null;
  let program = 'B.E/B.Tech';

  pages.forEach((page, pageIndex) => {
    const items = (page.items || [])
      .map((i) => ({ ...i, str: String(i.str).trim() }))
      .filter((i) => i.str);
    if (items.length === 0) return;
    const lines = groupLines(items);

    if (lines.slice(0, 12).some((l) => /M\.?\s*Tech|M\.\s*E\./i.test(l.text))) program = 'M.Tech';

    const semLine = lines.find((l) => /SEMESTER\s*[–—-]?\s*([IVX]+|\d)\b/i.test(l.text));
    if (semLine) {
      const m = semLine.text.match(/SEMESTER\s*[–—-]?\s*([IVX]+|\d)\b/i);
      currentSem = toNumber(m[1]);
    }

    const codeItems = items.filter((i) => CODE_RE.test(i.str));
    if (codeItems.length === 0) return;
    const codeMinX = Math.min(...codeItems.map((i) => i.x));
    const codeMaxX = Math.max(...codeItems.map((i) => i.x));

    const anchors = items
      .filter((i) => /^\d{1,2}\.?$/.test(i.str) && i.x < codeMinX - 8)
      .sort((a, b) => a.y - b.y);

    // ---------- elective list page (codes + titles, no serial numbers) ----------
    if (anchors.length === 0) {
      const headers = lines.filter((l) => /^Professional\s+Elective\s*[–—-]?\s*([IVX]+|\d+)\s*$/i.test(l.text));
      headers.forEach((h, hi) => {
        const group = toNumber(h.text.match(/([IVX]+|\d+)\s*$/i)[1]);
        const yEnd = headers[hi + 1] ? headers[hi + 1].y : Infinity;
        const secCodes = codeItems.filter((c) => c.y > h.y && c.y < yEnd).sort((a, b) => a.y - b.y);
        if (secCodes.length === 0) return;
        const maxX = Math.max(...secCodes.map((c) => c.x));
        const lastY = secCodes[secCodes.length - 1].y;
        const titleItems = items.filter(
          (i) => i.x >= maxX + 40 && i.y > h.y && i.y < yEnd && i.y <= lastY + 25 && !CODE_RE.test(i.str)
        );
        const groups = assignLines(groupLines(titleItems), secCodes.map((c) => c.y));
        peLists.push({
          group,
          page: pageIndex + 1,
          options: secCodes.map((c, i) => ({ code: c.str, title: joinTitle(groups[i] || []) })),
        });
      });
      return;
    }

    // ---------- scheme table page ----------
    const numericNearAnchor = items.filter(
      (i) => NUM_RE.test(i.str) && i.x > codeMaxX + 60 && anchors.some((a) => Math.abs(a.y - i.y) <= 8)
    );
    const numStartX = numericNearAnchor.length ? Math.min(...numericNearAnchor.map((i) => i.x)) : Infinity;
    const lastAnchor = anchors[anchors.length - 1];
    const totalItem = items.find((i) => /^total$/i.test(i.str) && i.y > lastAnchor.y);
    const yLimit = totalItem ? totalItem.y - 3 : lastAnchor.y + 40;

    const titleItems = items.filter(
      (i) =>
        i.x >= codeMaxX + 35 &&
        i.x < numStartX - 3 &&
        i.y > anchors[0].y - 25 &&
        i.y < yLimit &&
        !/^(THEORY|PRACTICALS?)$/i.test(i.str) &&
        !CODE_RE.test(i.str)
    );
    const groups = assignLines(groupLines(titleItems), anchors.map((a) => a.y));

    anchors.forEach((a, idx) => {
      const code =
        codeItems
          .filter((c) => Math.abs(c.y - a.y) <= 12)
          .sort((p, q) => Math.abs(p.y - a.y) - Math.abs(q.y - a.y))[0]?.str || null;
      const credit = items
        .filter((i) => NUM_RE.test(i.str) && i.x > numStartX - 3 && Math.abs(i.y - a.y) <= 8)
        .sort((p, q) => q.x - p.x)[0];
      const creditsRaw = credit ? credit.str : null;
      const title = joinTitle(groups[idx] || []);
      const nc = /^NC$/i.test(creditsRaw || '');
      const credits = creditsRaw && !nc && creditsRaw !== '-' ? Number(creditsRaw) : nc ? 0 : null;
      if (!title) warnings.push(`Page ${pageIndex + 1}: row ${a.str} has no title`);
      rows.push({
        sem: currentSem,
        sNo: a.str.replace('.', ''),
        code,
        title,
        credits,
        nc,
        page: pageIndex + 1,
      });
    });
  });

  return { rows, peLists, warnings, program };
};

// ---------------------------------------------------------------------------------------

const deptOf = (code) => (code.match(/^\d{2}([A-Z]{2})/) || [])[1] || '';
export const normTitle = (t) =>
  t.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const LAB_RE = /\s*[-–]?\s*\blab(oratory)?\.?$/i;
const PROJECT_RE = /^(mini|major|minor)?\s*project\b/i;

export const buildSubjects = (parsed, options = {}) => {
  const { program = parsed.program, mergeLabs = true, itDepartments = IT_DEPARTMENTS } = options;
  const warnings = [...parsed.warnings];
  const out = [];
  const used = new Set();

  const base = (sem) => ({
    semesterNumber: sem,
    semester: sem ? (sem % 2 === 1 ? 'Odd' : 'Even') : '',
    program,
    professionalElective: false,
    peGroupName: '',
    projectWork: false,
    description: '',
    notes: [],
    selected: true,
  });

  const courseRows = parsed.rows.filter((r) => r.code);

  // pair labs with their theory course (same semester, same title apart from "Lab")
  const labToTheory = new Map();
  if (mergeLabs) {
    courseRows.forEach((lab) => {
      if (!LAB_RE.test(lab.title)) return;
      const stem = normTitle(lab.title.replace(LAB_RE, ''));
      const theory = courseRows.find(
        (t) => t !== lab && t.sem === lab.sem && !LAB_RE.test(t.title) && normTitle(t.title) === stem
      );
      if (theory) labToTheory.set(lab, theory);
    });
  }
  const mergedLabByTheory = new Map([...labToTheory.entries()].map(([lab, th]) => [th, lab]));

  parsed.rows.forEach((r) => {
    if (!r.code) {
      const pe = r.title.match(/professional\s+elective\s*[–—-]?\s*([IVX]+|\d+)/i);
      if (pe) {
        const group = toNumber(pe[1]);
        const list = parsed.peLists.find((p) => p.group === group);
        if (!list) {
          warnings.push(`Professional Elective - ${group} (semester ${r.sem}): no list of electives found in the PDF`);
          return;
        }
        list.options.forEach((o) => {
          out.push({
            ...base(r.sem),
            code: o.code,
            name: o.title,
            credits: r.credits || 3,
            professionalElective: true,
            peGroupName: `Professional Elective - ${group}`,
            sourceRow: r,
          });
        });
      } else if (r.title) {
        warnings.push(`Skipped "${r.title}" (semester ${r.sem}): no course code and no subject list`);
      }
      return;
    }

    if (labToTheory.has(r)) return; // merged into its theory course
    const s = { ...base(r.sem), code: r.code, name: r.title, credits: r.credits ?? 3, sourceRow: r };
    const lab = mergedLabByTheory.get(r);
    if (lab) {
      s.name = `${r.title} & Lab`;
      s.credits = (r.credits || 0) + (lab.credits || 0);
      s.description = `Lab code: ${lab.code}`;
      s.labCode = lab.code;
      used.add(lab.code);
    }
    if (PROJECT_RE.test(r.title)) s.projectWork = true;

    const dept = deptOf(r.code);
    if (r.nc || (r.credits !== null && r.credits < 1)) {
      s.selected = false;
      s.notes.push('Non-credit / certification course');
    } else if (!itDepartments.includes(dept)) {
      s.selected = false;
      s.notes.push(`Offered by another department (${dept})`);
      s.offeredTo = [DEPT_CODE_LABEL[dept] || dept];
    }
    out.push(s);
  });

  out.sort((a, b) => (a.semesterNumber || 0) - (b.semesterNumber || 0));
  return { subjects: out, warnings };
};
