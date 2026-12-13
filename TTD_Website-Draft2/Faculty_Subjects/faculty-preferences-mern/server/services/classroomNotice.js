// Class room notice for students: which room each section sits in, where the electives are held, and for every
// section a day x period grid that shows the room of each period. Built from the class timetables (slots) and the
// class rooms saved in the term settings. Only BE classes are listed, as in the department's earlier notices.
import { classLabel } from './subjectAbbr.js';

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const PERIOD_HEADS = [
  { n: 1, roman: 'I', label: '9:10 To 10:10 AM' },
  { n: 2, roman: 'II', label: '10:10 To 11:10 AM' },
  { n: 3, roman: 'III', label: '11:15 AM To 12:15 PM' },
  { n: 4, roman: 'IV', label: '1:00 To 2:00 PM' },
  { n: 5, roman: 'V', label: '2:00 To 3:00 PM' },
  { n: 6, roman: 'VI', label: '3:05 To 4:05 PM' },
];

const clean = (s = '') => String(s).replace(/\s+/g, ' ').trim();
export const isTentative = (room) => !clean(room) || /tentative/i.test(room);
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };
const semNo = (k) => ROMAN[k] || 0;

// "(BE-VIII SEM IT-1,2&3)"
export function sectionsText(semKey, secs) {
  const nums = secs.map((s) => String(s).replace(/^IT-/, ''));
  const list = nums.length > 1 ? `${nums.slice(0, -1).join(',')}&${nums[nums.length - 1]}` : nums[0];
  return `(BE-${semKey} SEM IT-${list})`;
}

// "VIII SEM Professional Elective - 3" / "VIII SEM Open Elective - 2" from a group such as 'PE-3' or 'OE-II'
function groupLabel(semKey, group = '') {
  const m = /^(PE|OE)[\s-]*(.*)$/i.exec(clean(group));
  if (!m) return `${semKey} SEM ${clean(group) || 'Elective'}`;
  const kind = m[1].toUpperCase() === 'PE' ? 'Professional Elective' : 'Open Elective';
  const num = ROMAN[m[2].toUpperCase()] || m[2];
  return `${semKey} SEM ${kind}${num ? ` - ${num}` : ''}`;
}

// What one section's elective periods look like: "All 3 Hours" in one room, or a room for each day.
function whenRows(entries) {
  const rooms = new Set(entries.map((e) => e.room));
  if (rooms.size === 1) return [{ when: `All ${entries.length} Hours`, room: entries[0].room }];
  const byDay = new Map();
  for (const e of [...entries].sort((a, b) => a.day - b.day)) {
    if (!byDay.has(e.day)) byDay.set(e.day, new Set());
    byDay.get(e.day).add(e.room);
  }
  return [...byDay].map(([d, r]) => ({ when: DAY_NAMES[d], room: [...r].join(' / ') }));
}

function electiveTypes({ be, slots, rooms, scheme, includeAll }) {
  const secsOf = new Map(be.map((c) => [c.semKey, c.sections]));
  const subjects = new Map(); // `${semKey}|${group}|${subjectKey}` -> { semKey, group, name, perSection }
  const seen = new Set(); // codes and titles of the electives that have periods
  for (const s of slots) {
    if (s.kind !== 'elective' || !secsOf.has(s.semKey) || s.day < 0 || s.day > 5) continue;
    seen.add(`${s.semKey}|${(s.courseCode || '').toUpperCase()}`);
    seen.add(`${s.semKey}|${clean(s.title).toUpperCase()}`);
    const key = `${s.semKey}|${clean(s.group)}|${s.courseCode || clean(s.title)}`;
    if (!subjects.has(key)) {
      const name = clean(s.courseName || s.title);
      subjects.set(key, { semKey: s.semKey, group: clean(s.group), name: s.courseCode ? `${name}\n(${s.courseCode})` : name, perSection: new Map() });
    }
    const sub = subjects.get(key);
    for (const sec of s.section === 'ALL' || !s.section ? secsOf.get(s.semKey) : [s.section]) {
      if (!sub.perSection.has(sec)) sub.perSection.set(sec, []);
      sub.perSection.get(sec).push({ day: s.day, room: clean(s.room) || clean(rooms[`${s.semKey}|${sec}`]) || 'TBA' });
    }
  }
  const types = new Map(); // `${semKey}|${group}` -> { label, subjects[] }
  for (const sub of subjects.values()) {
    // sections with the same rooms on the same days are one line: "SECTION-1 (BE-VIII SEM IT-1,2&3)"
    const bySig = new Map();
    for (const [sec, entries] of sub.perSection) {
      const rows = whenRows(entries);
      const sig = JSON.stringify(rows);
      if (!bySig.has(sig)) bySig.set(sig, { secs: [], rows });
      bySig.get(sig).secs.push(sec);
    }
    const groups = [...bySig.values()]
      .sort((a, b) => a.secs[0].localeCompare(b.secs[0], undefined, { numeric: true }))
      .map((g, i) => ({ title: `SECTION-${i + 1}`, text: sectionsText(sub.semKey, g.secs.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))), rows: g.rows }));
    const tk = `${sub.semKey}|${sub.group}`;
    if (!types.has(tk)) types.set(tk, { semKey: sub.semKey, group: sub.group, label: groupLabel(sub.semKey, sub.group), subjects: [] });
    types.get(tk).subjects.push({ name: sub.name, groups });
  }
  // Electives of the scheme that have no period in the class timetable yet
  const missing = [];
  for (const c of be) {
    for (const co of scheme?.(c.semKey)?.courses || []) {
      if (!['pe', 'oe'].includes(co.type)) continue;
      if (seen.has(`${c.semKey}|${String(co.code).toUpperCase()}`) || seen.has(`${c.semKey}|${clean(co.abbr).toUpperCase()}`) || seen.has(`${c.semKey}|${clean(co.name).toUpperCase()}`)) continue;
      missing.push({ semKey: c.semKey, group: co.group || '', label: groupLabel(c.semKey, co.group), name: co.name, code: co.code, sections: c.sections });
    }
  }
  if (includeAll) {
    for (const m of missing) {
      const tk = `${m.semKey}|${m.group}`;
      if (!types.has(tk)) types.set(tk, { semKey: m.semKey, group: m.group, label: m.label, subjects: [] });
      types.get(tk).subjects.push({ name: `${m.name}\n(${m.code})`, groups: [{ title: 'SECTION-1', text: sectionsText(m.semKey, m.sections), rows: [{ when: 'Not allotted yet', room: 'TBA' }] }] });
    }
  }
  return { missing, list: [...types.values()]
    .sort((a, b) => semNo(b.semKey) - semNo(a.semKey) || a.group.localeCompare(b.group, undefined, { numeric: true }))
    .map((t) => ({ ...t, subjects: t.subjects.sort((a, b) => a.name.localeCompare(b.name)) })) };
}

// Day x period grid of one section: each cell is a list of { text, room } (several for batches)
function sitGrid({ slots, semKey, section, room }) {
  const cells = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => []));
  for (const s of slots) {
    if (s.semKey !== semKey || !(s.section === section || s.section === 'ALL')) continue;
    if (s.day < 0 || s.day > 5 || s.period < 1 || s.period > 6) continue;
    if (['external', 'blocked'].includes(s.kind)) continue;
    const label = s.kind === 'mentoring' ? 'MENTORING' : s.kind === 'activity' ? clean(s.title).toUpperCase() : classLabel(s);
    // Lessons of a class with a fixed room show no room (it is the room of the class); only another room is written.
    // A tentative class shows the room of every period; activities have no room.
    const r = clean(s.room);
    const tent = isTentative(room);
    const own = s.kind === 'activity' ? '' : ['theory', 'mentoring'].includes(s.kind) && !tent ? (r && r !== room ? r : '') : r || (tent ? 'TBA' : '');
    cells[s.day][s.period - 1].push({ text: `${label}${s.batch ? ` (${s.batch})` : ''}`, room: own, key: s.blockId });
  }
  const text = (list) => list.map((e) => (e.room ? `${e.text}\n${e.room}` : e.text)).join('\n');
  // one line of spans per day: neighbouring periods (not across lunch) with the same text are merged
  // Days without any period (e.g. a final-year class that has only three days of lessons) are left out.
  return cells.flatMap((day, d) => {
    if (day.every((c) => !c.length)) return [];
    const out = [];
    for (let p = 0; p < 6; p++) {
      const t = text(day[p]);
      const prev = out[out.length - 1];
      const sameSide = prev && (prev.p + prev.span <= 3) === (p < 3);
      if (prev && t && prev.text === t && prev.p + prev.span === p && sameSide) prev.span += 1;
      else out.push({ p, span: 1, text: t, items: day[p] });
    }
    return [{ day: d, spans: out }];
  });
}

export function noticeModel({ classes, slots, rooms, semType, academicYear, wef, scheme, includeAll = false }) {
  const be = classes.filter((c) => !String(c.semKey).startsWith('M.Tech'));
  const sections = [];
  for (const c of [...be].sort((a, b) => semNo(a.semKey) - semNo(b.semKey))) {
    for (const sec of c.sections) {
      const room = clean(rooms[`${c.semKey}|${sec}`]);
      sections.push({ semKey: c.semKey, section: sec, label: `BE-${c.semKey} SEM ${sec}`, room, tentative: isTentative(room) });
    }
  }
  const el = electiveTypes({ be, slots, rooms, scheme, includeAll });
  const sit = [...sections.filter((s) => !s.tentative), ...sections.filter((s) => s.tentative)].map((s) => ({
    ...s,
    grid: sitGrid({ slots, semKey: s.semKey, section: s.section, room: s.room }),
    note: s.tentative
      ? 'The class room of this section is tentative: sit in the room written in red below each subject.'
      : `All periods are in ${s.room} unless another room is written in red (labs, electives).`,
  }));
  return { semType, academicYear, wef: wef || '', title: `BE ${String(semType).toUpperCase()} Semester, AY: ${academicYear}`, sections, electives: el.list, missingElectives: el.missing, sit };
}

// Electives as a flat table (type | subject | section | day | room) with row spans, for Word and Excel
export function electiveTable(model) {
  const rows = [];
  model.electives.forEach((t, ti) => {
    const first = rows.length;
    t.subjects.forEach((sub) => {
      const sFirst = rows.length;
      sub.groups.forEach((g) => {
        const gFirst = rows.length;
        g.rows.forEach((r) => rows.push({ typeNo: ti + 1, type: t.label, subject: sub.name, section: `${g.title}\n${g.text}`, when: r.when, room: r.room }));
        rows[gFirst].sectionSpan = rows.length - gFirst;
      });
      rows[sFirst].subjectSpan = rows.length - sFirst;
    });
    rows[first].typeSpan = rows.length - first;
  });
  return rows;
}
