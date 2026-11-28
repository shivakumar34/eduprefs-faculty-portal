// Short names for the timetable grid: DBMS, DAA, JP ... and "<short> LAB" for the lab part.
import { KNOWN_ABBR } from './subjectAbbrData.js';

const STOP = new Set(['and', 'of', 'to', 'for', 'the', 'in', 'with', 'using', 'a', 'an', 'on', '&', 'lab', 'laboratory']);
const WORDS = { database: 'DB' };

// "Database Management Systems" -> DBMS, "Design and Analysis of Algorithms" -> DAA
export function acronym(name = '') {
  const words = String(name)
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^A-Za-z0-9&\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w.toLowerCase()));
  return words.map((w) => WORDS[w.toLowerCase()] || (w === w.toUpperCase() ? w : w[0].toUpperCase())).join('');
}

const hasLab = (s) => /\blab\b/i.test(s);

// kind: 'theory' | 'elective' | 'project' | 'lab'
export function subjectAbbr(subject, kind = 'theory') {
  if (!subject) return '';
  const code = String(subject.code || '').toUpperCase();
  let base = String(subject.shortName || '').trim() || KNOWN_ABBR[code] || acronym(subject.name);
  if (kind === 'lab' && !hasLab(base)) base = `${base} LAB`;
  return base;
}

// What a grid cell shows. A label the coordinator typed by hand is kept; the default (subject name) becomes the short name.
export function gridLabel(slot) {
  const s = slot.subject;
  if (!s || !['theory', 'lab', 'elective', 'project'].includes(slot.kind)) return slot.title;
  const t = String(slot.title || '').trim().toLowerCase();
  const name = String(s.name || '').trim().toLowerCase();
  const isDefault = t === name || t === `${name} lab` || t === subjectAbbr(s, slot.kind).toLowerCase();
  return isDefault ? subjectAbbr(s, slot.kind) : slot.title;
}

// Short name of the course a slot is for. Scheme slots carry the course; a short name typed on the
// Subjects page for the matching subject wins, so changing it there updates every timetable.
export function courseAbbrOf(slot) {
  if (!slot.courseCode) return gridLabel(slot);
  const typed = String(slot.subject?.shortName || '').trim();
  if (typed && ['theory', 'lab', 'elective', 'project'].includes(slot.kind)) {
    return slot.kind === 'lab' && !hasLab(typed) ? `${typed} LAB` : typed;
  }
  return slot.courseAbbr || slot.title;
}

// What the class timetable cell shows. BE electives show the group (PE-I) because several options run in
// that period; M.Tech electives show the option itself.
export function classLabel(slot) {
  if (slot.group && slot.courseCode && !String(slot.semKey || '').startsWith('M.Tech')) {
    if (slot.kind === 'elective') return slot.group;
    if (slot.kind === 'lab') return `${slot.group} LAB`;
  }
  return courseAbbrOf(slot);
}
