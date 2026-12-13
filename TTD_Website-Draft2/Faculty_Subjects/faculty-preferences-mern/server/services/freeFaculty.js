// "Who is free": for one faculty member planning a leave on a weekday, each period they have that day
// with the IT faculty who have nothing in that period, so a substitute can be asked.
//   slots     timetable slots of the term ({ day, period, faculty[], kind, semKey, section, title, batch, room })
//   faculty   IT faculty [{ _id, fullName }] in timetable order
const idOf = (f) => String(f?._id || f);

export function freeFacultyForDay({ slots, faculty, meId, day, periods }) {
  const me = String(meId);
  const busy = new Map(); // "day|period" -> Set of faculty ids
  const loadThatDay = new Map(); // faculty id -> periods that day
  for (const s of slots) {
    for (const f of s.faculty || []) {
      const id = idOf(f);
      if (!busy.has(`${s.day}|${s.period}`)) busy.set(`${s.day}|${s.period}`, new Set());
      busy.get(`${s.day}|${s.period}`).add(id);
      if (s.day === day) loadThatDay.set(id, (loadThatDay.get(id) || 0) + 1);
    }
  }
  const mine = slots.filter((s) => s.day === day && (s.faculty || []).some((f) => idOf(f) === me));
  const out = [];
  for (const p of periods) {
    const here = mine.filter((s) => s.period === p);
    if (!here.length) continue;
    const taken = busy.get(`${day}|${p}`) || new Set();
    const sections = new Set(here.filter((s) => s.section !== 'ALL').map((s) => `${s.semKey}|${s.section}`));
    const semKeys = new Set(here.map((s) => s.semKey));
    // faculty who already teach this section (they know the class) come first, then the lightest day
    const teachesIt = (id) => slots.some((s) => (s.faculty || []).some((f) => idOf(f) === id) && (sections.has(`${s.semKey}|${s.section}`) || (s.section === 'ALL' && semKeys.has(s.semKey))));
    const free = faculty
      .filter((f) => idOf(f) !== me && !taken.has(idOf(f)))
      .map((f) => ({ id: idOf(f), fullName: f.fullName, teachesSection: teachesIt(idOf(f)), periodsThatDay: loadThatDay.get(idOf(f)) || 0 }))
      .sort((a, b) => Number(b.teachesSection) - Number(a.teachesSection) || a.periodsThatDay - b.periodsThatDay);
    out.push({
      period: p,
      classes: here.map((s) => ({ kind: s.kind, title: s.title || s.courseName || s.courseCode || '', semKey: s.semKey, section: s.section, batch: s.batch || '', room: s.room || '' })),
      free,
    });
  }
  return out;
}
