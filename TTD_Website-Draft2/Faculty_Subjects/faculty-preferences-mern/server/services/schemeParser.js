// Reads a scheme document (PDF text lines, or an Excel/CSV sheet) into the course lists the timetable uses.
//
//   parseSchemeLines([{ y, text }])  -> { sems: [{ semKey, program, regulation, groups, courses, warnings }] }
//   parseSchemeRows(rows)            -> same, from the rows of an Excel / CSV file
//
// A course: { code, name, abbr, type: core|pe|oe|lab|project, group?, hours, ltp?, credits?, include }
// `include` is false for rows without any contact hours (up-skill certificates), which the timetable never uses.

const ROMANS = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };
const ROMAN_OF = Object.fromEntries(Object.entries(ROMANS).map(([k, v]) => [v, k]));
const CODE_AT_START = /^(\d{2}[A-Z]{2,4}\d{2,3}[A-Z]?)(?:\s+(.*))?$/;
const NUMLIKE = /^(\d+(\.\d+)?|-|–|—|NC|Viva[- ]?Voce)$/i;
const HEAD_RE = /^(professional|program|programme|open)\s+elective\s*[-–—]?\s*(\d+|[IVX]+)(\s+lab(oratory)?)?$/i;
const ELECTIVE_RE = /(professional|program|programme|open)\s+elective\s*[-–—]?\s*(\d+|[IVX]+)/i;
const NOISE_RE = /chaitanya|autonomous|department of|inline with|in line with|regulation|information technology|^L:|^T:|^P:|CIE:|SEE|clock hours|^\s*\d+\s*$|non credits/i;
const STOP = new Set(['and', 'of', 'for', 'to', 'the', 'in', 'using', 'with', 'a', 'an', 'on', '&', '-', '–', 'lab', 'laboratory']);

export const semKeyOf = (program, roman) => (program === 'M.Tech' ? `M.Tech ${roman}` : roman);

export const roman = (v) => {
  const s = String(v ?? '').trim().toUpperCase();
  if (ROMANS[s]) return s;
  const n = parseInt(s, 10);
  return ROMAN_OF[n] || '';
};

// "Database Management Systems Lab" -> "DBMS"-like initials, labs get " LAB"
export function autoAbbr(name, type) {
  const isLab = type === 'lab' && /\blab(oratory)?\s*$/i.test(name);
  const words = String(name)
    .replace(/[()]/g, ' ')
    .split(/[\s/]+/)
    .filter((w) => w && !STOP.has(w.toLowerCase()));
  let a = words.map((w) => (/^[A-Z0-9-]{2,}$/.test(w) ? w : w[0].toUpperCase())).join('');
  if (!a) a = String(name).slice(0, 4).toUpperCase();
  return isLab ? `${a} LAB` : a;
}

export const groupCodeOf = (m) => `${/^open/i.test(m[1]) ? 'OE' : 'PE'}-${String(m[2]).toUpperCase()}`;
const groupTitleFrom = (m) => {
  const kind = /^open/i.test(m[1]) ? 'Open' : /^professional/i.test(m[1]) ? 'Professional' : 'Program';
  return `${kind} Elective – ${String(m[2]).toUpperCase()} (${groupCodeOf(m)})`;
};

// ---- lines -> cells ----------------------------------------------------------------------------------------
// A cell is a run of text without a gap of two spaces; `at` is its character column.
function cellsOf(text) {
  const out = [];
  const re = /\S+(?: \S+)*/g;
  let m;
  while ((m = re.exec(text))) out.push({ s: m[0], at: m.index });
  return out;
}

function parseLine(l) {
  const cells = cellsOf(l.text);
  let tail = [];
  while (cells.length && NUMLIKE.test(cells[cells.length - 1].s)) tail.unshift(cells.pop());
  if (tail.length < 3) {
    cells.push(...tail);
    tail = [];
  }
  let serial = null;
  let code = null;
  let codeAt = -1;
  const rest = [];
  for (const c of cells) {
    if (serial === null && !code && !rest.length && /^\d{1,2}\.?$/.test(c.s)) {
      serial = c.s;
      continue;
    }
    const cm = !code && c.s.match(CODE_AT_START);
    if (cm) {
      code = cm[1];
      codeAt = c.at;
      if (cm[2]) rest.push({ s: cm[2], at: c.at + cm[1].length + 1 });
      continue;
    }
    rest.push(c);
  }
  return { y: l.y, tail: tail.map((t) => t.s), serial, code, codeAt, cells: rest, name: rest.map((c) => c.s).join(' ').trim() };
}

// ---- name fragments -> the row they belong to ---------------------------------------------------------------
// A course name is often wrapped around its row (part above, part below). Each loose text line goes to the
// nearest row; when two rows are equally near, the row that is missing a half (or has no name on its own line)
// takes it, otherwise the upper row (a continuation).
function attach(frags, anchors) {
  const dist = (a, y) => Math.min(...a.ys.map((v) => Math.abs(v - y)));
  const ties = [];
  const put = (f, a) => {
    (f.y < Math.min(...a.ys) ? a.tops : a.bottoms).push(f);
  };
  for (const f of frags) {
    const cand = f.anchors || anchors;
    if (!cand.length) continue;
    const ds = cand.map((a) => dist(a, f.y));
    const best = Math.min(...ds);
    if (best > 4) continue;
    const near = cand.filter((_, i) => Math.abs(ds[i] - best) < 0.05);
    if (near.length === 1) put(f, near[0]);
    else ties.push({ f, near });
  }
  for (const { f, near } of ties) {
    const need = (a) => (a.ys[0] > f.y ? a.bottoms.length - a.tops.length : a.tops.length - a.bottoms.length) - (a.hasText ? 1 : 0);
    near.sort((a, b) => need(b) - need(a) || Number(a.hasText) - Number(b.hasText) || a.ys[0] - b.ys[0]);
    put(f, near[0]);
  }
}

const tidy = (s) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/\s*([–—])\s*/g, ' $1 ')
    .replace(/\s+-\s+/g, ' - ')
    .replace(/(\w)-\s+(?=\w)/g, '$1-')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();

const nameOf = (a) => tidy([...a.tops, ...a.pieces, ...a.bottoms].sort((p, q) => p.y - q.y).map((p) => p.text).join(' '));

// two courses of one class must not share a short name: the second one takes two letters of its first word
export function uniqueAbbrs(courses) {
  const seen = new Set();
  courses.forEach((c) => {
    if (seen.has(c.abbr)) {
      const words = String(c.name).split(/\s+/).filter((w) => !STOP.has(w.toLowerCase()));
      const alt = `${(words[0] || '').slice(0, 2).toUpperCase()}${words.slice(1).map((w) => w[0].toUpperCase()).join('')}${/ LAB$/.test(c.abbr) ? ' LAB' : ''}`;
      if (alt && !seen.has(alt)) c.abbr = alt;
    }
    seen.add(c.abbr);
  });
}

// ---- one semester block ---------------------------------------------------------------------------------------
function parseBlock(lines) {
  const warnings = [];
  const groups = {};
  const parsed = lines.map(parseLine);
  const isTotal = (l) => /^\s*TOTAL\b/i.test(l.text);
  const totalAt = parsed.findIndex((_, i) => isTotal(lines[i]));
  const markAt = lines.findIndex((l) => /^\s*(THEORY|PRACTICALS?)\s*$/.test(l.text));
  const tableEnd = totalAt < 0 ? lines.length : totalAt;
  const table = markAt < 0 ? [] : parsed.slice(markAt, tableEnd);

  let section = null;
  const codeLines = [];
  const nLines = [];
  const loose = [];
  for (let i = 0; i < table.length; i++) {
    const p = table[i];
    const marker = lines[markAt + i].text.trim().match(/^(THEORY|PRACTICALS?)$/);
    if (marker) {
      section = marker[1] === 'THEORY' ? 'theory' : 'practical';
      continue;
    }
    p.section = section;
    if (p.code) codeLines.push(p);
    else if (p.tail.length) nLines.push(p);
    else if (p.name && !/^Viva[- ]?Voce$/i.test(p.name)) loose.push(p);
  }

  // a code on a line of its own takes the line with the numbers next to it
  const claimed = new Set();
  for (const c of codeLines.filter((x) => !x.tail.length)) {
    const n = nLines
      .filter((x) => !claimed.has(x) && Math.abs(x.y - c.y) <= 2.2 && !ELECTIVE_RE.test(x.name))
      .sort((a, b) => Math.abs(a.y - c.y) - Math.abs(b.y - c.y))[0];
    if (n) {
      claimed.add(n);
      c.n = n;
    }
  }
  const rows = [
    ...codeLines.map((c) => ({ code: c, n: c.n, section: c.section })),
    ...nLines.filter((x) => !claimed.has(x)).map((n) => ({ code: null, n, section: n.section })),
  ];
  const anchors = rows.map((r) => {
    const own = [r.code, r.n].filter(Boolean);
    const pieces = own.filter((l) => l.name).map((l) => ({ y: l.y, text: l.name }));
    return { r, ys: own.map((l) => l.y), pieces, hasText: pieces.length > 0, tops: [], bottoms: [] };
  });
  attach(
    loose.map((l) => ({ y: l.y, text: l.name })),
    anchors
  );

  const theory = [];
  const practical = [];
  anchors.forEach((a) => {
    const { code, n } = a.r;
    const name = nameOf(a);
    const tail = (code?.tail.length ? code.tail : n?.tail) || [];
    const hm = name.match(ELECTIVE_RE);
    if (!code && hm) {
      // "Professional Elective – I" row: names the group, its courses are listed below the table
      const g = groupCodeOf(hm);
      if (!/\blab\b/i.test(name)) groups[g] = groupTitleFrom(hm);
      else if (!groups[g]) groups[g] = groupTitleFrom(hm);
      return;
    }
    if (!code) {
      if (name) warnings.push(`Row without a course code ignored: ${name}`);
      return;
    }
    // tail = [L T P/D] [duration] CIE SEE credits; the duration (or the T column) can be missing
    const head = tail.slice(0, Math.max(0, tail.length - 3));
    const hoursTokens = head.length >= 4 ? head.slice(0, 3) : head.length === 3 ? head.slice(0, 2) : head;
    const num = (t) => (/^\d+(\.\d+)?$/.test(t) ? Number(t) : 0);
    const hours = hoursTokens.reduce((s, t) => s + num(t), 0);
    const ltp =
      hoursTokens.length === 3
        ? hoursTokens.map((t) => num(t)).join('-')
        : hoursTokens.length === 2
          ? `${num(hoursTokens[0])}-0-${num(hoursTokens[1])}`
          : undefined;
    const credits = tail.length ? tail[tail.length - 1] : '';
    const practicalRow = a.r.section === 'practical';
    const type = practicalRow ? (/project|seminar|dissertation|internship/i.test(name) ? 'project' : 'lab') : 'core';
    const c = { code: code.code, name, type, hours, ...(ltp ? { ltp } : {}), credits, include: hours > 0 };
    if (!name) warnings.push(`${code.code}: course name not found`);
    (practicalRow ? practical : theory).push(c);
  });

  // ---- elective lists under the table ----
  const list = parsed.slice(Math.max(totalAt, 0) + (totalAt >= 0 ? 1 : lines.length));
  const entries = [];
  const fragsAll = [];
  let heads = [];
  list.forEach((p, i) => {
    const text = lines[Math.max(totalAt, 0) + 1 + i].text;
    if (NOISE_RE.test(text.trim()) && !p.code) return;
    const cells = cellsOf(text);
    const hs = cells.map((c) => ({ c, m: c.s.match(HEAD_RE) })).filter((x) => x.m);
    if (hs.length && hs.length === cells.length) {
      heads = hs.map(({ c, m }) => ({ at: c.at, group: groupCodeOf(m), lab: !!m[3], title: groupTitleFrom(m) }));
      heads.forEach((h) => {
        if (!groups[h.group]) groups[h.group] = h.title;
      });
      return;
    }
    let any = false;
    cells.forEach((c, k) => {
      const m = c.s.match(CODE_AT_START);
      if (m) {
        any = true;
        const next = cells[k + 1] && !CODE_AT_START.test(cells[k + 1].s) ? cells[k + 1] : null;
        const text1 = m[2] || next?.s || '';
        entries.push({
          code: m[1],
          at: c.at,
          nameAt: m[2] ? c.at + m[1].length + 2 : next ? next.at : null,
          ys: [p.y],
          pieces: text1 ? [{ y: p.y, text: text1 }] : [],
          hasText: !!text1,
          tops: [],
          bottoms: [],
          heads,
        });
        if (next && !m[2]) cells[k + 1] = { s: '', at: next.at };
      }
    });
    cells.forEach((c) => {
      if (c.s && !CODE_AT_START.test(c.s) && !(c.s === '') && !any) fragsAll.push({ y: p.y, text: c.s, at: c.at });
      else if (c.s && !CODE_AT_START.test(c.s) && any && !entries.some((e) => e.nameAt === c.at && e.ys[0] === p.y)) fragsAll.push({ y: p.y, text: c.s, at: c.at });
    });
  });
  // columns of the list: entries whose code columns are close belong together
  const cols = [];
  [...entries].sort((a, b) => a.at - b.at).forEach((e) => {
    const col = cols[cols.length - 1];
    if (col && e.at - col.maxAt <= 30) {
      col.items.push(e);
      col.maxAt = Math.max(col.maxAt, e.at);
    } else cols.push({ items: [e], maxAt: e.at });
  });
  cols.forEach((col) => {
    const known = col.items.filter((e) => e.nameAt !== null).map((e) => e.nameAt).sort((a, b) => a - b);
    col.nameAt = known.length ? known[Math.floor(known.length / 2)] : Math.min(...col.items.map((e) => e.at)) + 12;
  });
  const colOf = (at) => cols.reduce((best, c) => (Math.abs(c.nameAt - at) < Math.abs(best.nameAt - at) ? c : best), cols[0]);
  const byCol = new Map(cols.map((c) => [c, []]));
  cols.forEach((c) => c.items.forEach((e) => byCol.get(c).push(e)));
  fragsAll.forEach((f) => {
    if (!cols.length) return;
    const col = colOf(f.at);
    if (Math.abs(col.nameAt - f.at) > 25) return;
    (f.anchors = f.anchors || byCol.get(col));
  });
  attach(
    fragsAll.filter((f) => f.anchors),
    entries
  );
  const electives = [];
  const eLabs = [];
  entries.forEach((e) => {
    const col = cols.find((c) => c.items.includes(e));
    const heading = e.heads.length <= 1 ? e.heads[0] : e.heads.reduce((b, h) => (Math.abs(h.at - col.nameAt) < Math.abs(b.at - col.nameAt) ? h : b));
    const name = nameOf(e);
    if (!heading) {
      warnings.push(`${e.code} ${name}: listed without an elective heading, ignored`);
      return;
    }
    const open = heading.group.startsWith('OE');
    const c = { code: e.code, name, type: heading.lab ? 'lab' : open ? 'oe' : 'pe', group: heading.group, hours: 1, include: true };
    (heading.lab ? eLabs : electives).push(c);
  });

  const projects = practical.filter((c) => c.type === 'project');
  const labs = practical.filter((c) => c.type !== 'project');
  const seen = new Set();
  const courses = [...theory, ...electives, ...labs, ...eLabs, ...projects].filter((c) => {
    if (seen.has(c.code)) {
      warnings.push(`${c.code} appears twice, the first one is kept`);
      return false;
    }
    seen.add(c.code);
    return true;
  });
  courses.forEach((c) => {
    c.abbr = autoAbbr(c.name, c.type);
    c.abbrAuto = true;
  });
  uniqueAbbrs(courses);
  return { groups, courses, warnings };
}

// ---- whole document ---------------------------------------------------------------------------------------------
export function parseSchemeLines(lines) {
  const head = lines
    .map((l, i) => ({ i, m: l.text.match(/\bSEMESTER\s*[–—-]?\s*([IVX]+|\d)\b/i) }))
    .filter((x) => x.m && /^\s*SEMESTER/i.test(lines[x.i].text));
  const sems = [];
  head.forEach((h, k) => {
    const end = k + 1 < head.length ? head[k + 1].i : lines.length;
    const before = lines.slice(Math.max(0, h.i - 9), h.i).map((l) => l.text).join('\n');
    const after = lines.slice(h.i, h.i + 3).map((l) => l.text).join('\n');
    const program = /M\.?\s?TECH/i.test(before) ? 'M.Tech' : 'BE';
    const rm = (before.match(/\bR[-\s]?(\d{2}[A-Z]?)\b(?!\w)/g) || []).pop() || (after.match(/\bR[-\s]?(\d{2}[A-Z]?)\b(?!\w)/) || [])[0] || '';
    const regulation = rm.replace(/[-\s]/g, '');
    const rom = roman(h.m[1]);
    if (!rom) return;
    // text of the previous block's tail (document header of this semester) is not part of this block's table
    const blockStart = h.i + 1;
    // the next semester's page header (its all-capitals title) is not part of this block
    let nextHeaderStart = end;
    if (k + 1 < head.length) {
      for (let j = Math.max(blockStart, end - 9); j < end; j++) {
        if (/CHAITANYA BHARATHI INSTITUTE OF TECHNOLOGY/.test(lines[j].text)) {
          nextHeaderStart = j;
          break;
        }
      }
    }
    const block = lines.slice(blockStart, nextHeaderStart);
    const r = parseBlock(block);
    sems.push({ semKey: semKeyOf(program, rom), program, regulation, ...r });
  });
  return { sems };
}

// ---- Excel / CSV ----------------------------------------------------------------------------------------------------
export const SHEET_COLUMNS = ['Program', 'Semester', 'Regulation', 'Code', 'Course Name', 'Short Name', 'Type', 'Elective Group', 'Group Title', 'Hours per Week', 'Credits'];

const TYPE_ALIASES = {
  core: 'core', theory: 'core', t: 'core',
  pe: 'pe', 'professional elective': 'pe', 'program elective': 'pe', elective: 'pe',
  oe: 'oe', 'open elective': 'oe',
  lab: 'lab', practical: 'lab', p: 'lab',
  project: 'project', seminar: 'project', dissertation: 'project',
};

export function parseSchemeRows(rows) {
  const key = (r, ...names) => {
    for (const n of names) {
      const k = Object.keys(r).find((x) => x.toLowerCase().replace(/[^a-z]/g, '') === n);
      if (k !== undefined && String(r[k]).trim() !== '') return String(r[k]).trim();
    }
    return '';
  };
  const map = new Map();
  const warnings = [];
  rows.forEach((r, i) => {
    const code = key(r, 'code', 'coursecode');
    const name = key(r, 'coursename', 'name', 'title', 'titleofthecourse');
    if (!code && !name) return;
    const prog = /m\.?\s?tech/i.test(key(r, 'program', 'programme')) ? 'M.Tech' : 'BE';
    const sem = roman(key(r, 'semester', 'sem'));
    if (!sem) {
      warnings.push(`Row ${i + 2}: semester missing or not understood (${code || name})`);
      return;
    }
    const k = semKeyOf(prog, sem);
    if (!map.has(k)) map.set(k, { semKey: k, program: prog, regulation: '', groups: {}, courses: [], warnings: [] });
    const s = map.get(k);
    s.regulation = s.regulation || key(r, 'regulation', 'reg');
    const typeRaw = key(r, 'type', 'category').toLowerCase();
    const group = key(r, 'electivegroup', 'group').toUpperCase();
    let type = TYPE_ALIASES[typeRaw];
    if (!type) {
      type = group ? (group.startsWith('OE') ? 'oe' : 'pe') : /\blab\b/i.test(name) ? 'lab' : 'core';
      if (typeRaw) s.warnings.push(`${code}: type "${typeRaw}" not understood, taken as ${type}`);
    }
    if (group && key(r, 'grouptitle', 'title2')) s.groups[group] = key(r, 'grouptitle');
    else if (group && !s.groups[group]) s.groups[group] = group;
    const hours = Number(key(r, 'hoursperweek', 'hours', 'periods')) || 0;
    const typed = key(r, 'shortname', 'abbr', 'abbreviation');
    s.courses.push({
      abbrAuto: !typed,
      code,
      name,
      type,
      ...(group ? { group } : {}),
      abbr: key(r, 'shortname', 'abbr', 'abbreviation') || autoAbbr(name, type),
      hours: hours || 1,
      credits: key(r, 'credits'),
      include: !/^(no|n|false|0)$/i.test(key(r, 'include')),
    });
  });
  const sems = [...map.values()];
  if (warnings.length) sems.push({ semKey: '', program: '', regulation: '', groups: {}, courses: [], warnings });
  return { sems: sems.filter((s) => s.semKey || s.warnings.length) };
}
