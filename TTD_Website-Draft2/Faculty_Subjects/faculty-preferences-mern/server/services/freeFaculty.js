// "Who is free": a faculty member clicks one of their periods while planning a leave. A 1-hour class is
// asked as one period; a 2- or 3-hour block (a lab, a project review) is asked for all its hours together.
//   slots     timetable slots of the term ({ day, period, blockId, faculty[], kind, semKey, section, title, batch, room })
//   faculty   IT faculty [{ _id, fullName }] in timetable order
const idOf = (f) => String(f?._id || f);

export function freeFacultyForSlot({ slots, faculty, meId, day, period }) {
  const me = String(meId);
  const isMine = (s) => (s.faculty || []).some((f) => idOf(f) === me);
  const mine = slots.filter((s) => s.day === day && s.period === period && isMine(s));
  if (!mine.length) return null;
  const blockIds = new Set(mine.map((s) => s.blockId).filter(Boolean));
  const periods = [...new Set([period, ...slots.filter((s) => s.day === day && isMine(s) && s.blockId && blockIds.has(s.blockId)).map((s) => s.period)])].sort((a, b) => a - b);
  const busy = new Map(); // period -> Set of faculty ids busy then
  const load = new Map(); // faculty id -> periods that day
  for (const s of slots) {
    if (s.day !== day) continue;
    for (const f of s.faculty || []) {
      const id = idOf(f);
      if (!busy.has(s.period)) busy.set(s.period, new Set());
      busy.get(s.period).add(id);
      load.set(id, (load.get(id) || 0) + 1);
    }
  }
  const sections = new Set(mine.filter((s) => s.section !== 'ALL').map((s) => `${s.semKey}|${s.section}`));
  const semKeys = new Set(mine.map((s) => s.semKey));
  const teachesIt = (id) => slots.some((s) => (s.faculty || []).some((f) => idOf(f) === id) && (sections.has(`${s.semKey}|${s.section}`) || (s.section === 'ALL' && semKeys.has(s.semKey))));
  const rows = faculty
    .filter((f) => idOf(f) !== me)
    .map((f) => {
      const id = idOf(f);
      return { id, fullName: f.fullName, teachesSection: teachesIt(id), periodsThatDay: load.get(id) || 0, freePeriods: periods.filter((p) => !(busy.get(p) || new Set()).has(id)) };
    });
  const order = (a, b) => Number(b.teachesSection) - Number(a.teachesSection) || a.periodsThatDay - b.periodsThatDay;
  return {
    periods,
    classes: mine.map((s) => ({ kind: s.kind, title: s.title || s.courseName || s.courseCode || '', semKey: s.semKey, section: s.section, batch: s.batch || '', room: s.room || '' })),
    free: rows.filter((r) => r.freePeriods.length === periods.length).sort(order),
    partial: periods.length > 1 ? rows.filter((r) => r.freePeriods.length > 0 && r.freePeriods.length < periods.length).sort(order) : [],
  };
}
