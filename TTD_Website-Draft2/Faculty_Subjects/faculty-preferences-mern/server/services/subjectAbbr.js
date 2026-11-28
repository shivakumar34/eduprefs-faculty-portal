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
