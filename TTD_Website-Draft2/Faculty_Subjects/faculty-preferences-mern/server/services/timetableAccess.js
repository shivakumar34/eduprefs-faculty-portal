// What a teacher (non-admin) login may see: their own individual timetable, and the class
// timetables of classes they are involved in (they teach it, take a lab with another faculty,
// or are named class in-charge / mentor in the settings). Admins see everything.

const TITLES = new Set(['dr', 'mr', 'mrs', 'ms', 'prof', 'professor', 'sri', 'smt']);

const tokens = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z\s.]/g, ' ')
    .split(/[\s.]+/)
    .filter((t) => t && !TITLES.has(t));

// "Mr. G. Srikanth" matches "Gaddam Srikanth" but not "V. Srikanth"; an initial matches a word starting with it.
export function sameName(a, b) {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length) return false;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const used = new Set();
  return short.every((t) => {
    const i = long.findIndex((l, idx) => !used.has(idx) && (l === t || (t.length === 1 && l.startsWith(t)) || (l.length === 1 && t.startsWith(l))));
    if (i < 0) return false;
    used.add(i);
    return true;
  });
}

export const samePerson = (user, p) =>
  !!p &&
  ((p.email && user.email && String(p.email).trim().toLowerCase() === String(user.email).trim().toLowerCase()) ||
    sameName(user.fullName, p.name));

// Classes ("III|IT-1") the user is involved in. A common elective (section ALL) involves every section.
export function myClassKeys(user, slots, settings, classes) {
  const keys = new Set();
  const uid = String(user._id);
  for (const s of slots) {
    if (!(s.faculty || []).some((f) => String(f?._id || f) === uid)) continue;
    if (s.section === 'ALL') {
      classes.filter((c) => c.semKey === s.semKey).forEach((c) => c.sections.forEach((sec) => keys.add(`${c.semKey}|${sec}`)));
    } else keys.add(`${s.semKey}|${s.section}`);
  }
  for (const c of settings?.classes || []) {
    if (samePerson(user, c.classIncharge) || (c.mentors || []).some((m) => samePerson(user, m))) keys.add(`${c.semKey}|${c.section}`);
  }
  return keys;
}

// Slots a teacher may see: everything in their classes plus their own slots (e.g. a lab for another class).
export function visibleSlots(user, slots, keys) {
  const uid = String(user._id);
  return slots.filter(
    (s) =>
      keys.has(`${s.semKey}|${s.section}`) ||
      (s.section === 'ALL' && [...keys].some((k) => k.startsWith(`${s.semKey}|`))) ||
      (s.faculty || []).some((f) => String(f?._id || f) === uid)
  );
}

export const restrictClasses = (classes, keys) =>
  classes.map((c) => ({ ...c, sections: c.sections.filter((s) => keys.has(`${c.semKey}|${s}`)) })).filter((c) => c.sections.length);
