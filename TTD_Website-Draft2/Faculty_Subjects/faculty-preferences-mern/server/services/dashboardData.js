// Timetable facts for the dashboard: a faculty member's day, and what the Timetable In-charge should look at.
const idOf = (f) => String(f?._id || f);
const mine = (s, id) => (s.faculty || []).some((f) => idOf(f) === String(id));

// "1:00-2:00" -> [780, 840] minutes from midnight (hours before 9 are afternoon)
export const periodRange = (label) => {
  const [a, b] = String(label).split('-').map((t) => {
    const [h, m] = t.split(':').map(Number);
    return (h < 8 ? h + 12 : h) * 60 + (m || 0);
  });
  return [a, b];
};

// Which period is on now (or null), and the next one that starts later today
export const periodNow = (periods, minutes) => {
  let current = null;
  let next = null;
  for (const p of periods) {
    const [a, b] = periodRange(p.label);
    if (minutes >= a && minutes < b) current = p.n;
    else if (a > minutes && next == null) next = p.n;
  }
  return { current, next };
};

// A faculty member's periods on one day, consecutive periods of a block joined into one row
export const dayFor = ({ slots, meId, day, periods }) => {
  const todays = slots.filter((s) => s.day === day && mine(s, meId)).sort((a, b) => a.period - b.period);
  const blocks = [];
  for (const s of todays) {
    const last = blocks[blocks.length - 1];
    if (last && last.blockId === s.blockId && s.period === last.to + 1) { last.to = s.period; continue; }
    if (last && last.from === s.period) continue; // two sections combined in one period
    const cls = s.kind === 'external'
      ? [s.serviceDept, s.serviceSem && `${s.serviceSem} Sem`, s.serviceSection].filter(Boolean).join(' ')
      : [s.semKey && `${s.semKey} Sem`, s.section, s.batch].filter(Boolean).join(' ');
    blocks.push({ blockId: s.blockId, from: s.period, to: s.period, title: s.title, kind: s.kind, cls, room: s.room || '' });
  }
  return blocks.map((b) => ({ ...b, time: `${periods[b.from - 1].label.split('-')[0]}-${periods[b.to - 1].label.split('-')[1]}` }));
};

export const weekLoad = (slots, meId, days = 6) => {
  const seen = new Set();
  const out = Array(days).fill(0);
  for (const s of slots) {
    if (mine(s, meId) && !seen.has(`${s.day}-${s.period}`)) { seen.add(`${s.day}-${s.period}`); out[s.day] += 1; }
  }
  return out;
};

// For the in-charge. `faculty` = IT faculty still in service; `tentative` = class labels with no room yet.
export const attention = ({ slots, faculty, day, periodCount, maxPerDay, tentative }) => {
  const noPeriods = [];
  const heavy = [];
  for (const f of faculty) {
    const load = weekLoad(slots, f._id);
    if (!load.some(Boolean)) noPeriods.push(f.fullName);
    load.forEach((n, d) => { if (n >= maxPerDay) heavy.push({ name: f.fullName, day: d, n }); });
  }
  const freeToday = day == null ? [] : Array.from({ length: periodCount }, (_, i) => ({
    period: i + 1,
    names: faculty.filter((f) => !slots.some((s) => s.day === day && s.period === i + 1 && mine(s, f._id))).map((f) => f.fullName),
  }));
  return { noPeriods, heavy, tentative, freeToday };
};

// Subjects given to a faculty member in subject allocation that have none of their periods in the timetable yet.
// allocations: [{ subjectId, code, name, semesterNumber, teacherId, teacherName }]
export const notPlaced = ({ allocations, slots, semType }) => {
  const odd = semType !== 'Even';
  return allocations
    .filter((a) => !a.semesterNumber || (a.semesterNumber % 2 === 1) === odd)
    .filter((a) => !slots.some((s) => mine(s, a.teacherId) && ((s.subject && idOf(s.subject) === String(a.subjectId)) || (s.courseCode && s.courseCode === a.code))))
    .map((a) => ({ subject: a.name, code: a.code, teacher: a.teacherName }));
};

// Per class: how many of the scheme's courses (an elective group counts once) have at least one period in the timetable
export const completion = ({ classes, slots, scheme }) => {
  const out = [];
  for (const c of classes) {
    const courses = scheme(c.semKey)?.courses || [];
    if (!courses.length) continue;
    const keyOf = (x) => (x.group ? `g:${x.group}:${x.type === 'lab' ? 'lab' : 'th'}` : x.code);
    const all = new Set(courses.map(keyOf));
    for (const sec of c.sections) {
      const have = slots.filter((s) => s.semKey === c.semKey && (s.section === sec || s.section === 'ALL'));
      const done = new Set();
      for (const x of courses) {
        if (have.some((s) => (x.group ? s.group === x.group && (x.type === 'lab') === (s.kind === 'lab') : s.courseCode === x.code))) done.add(keyOf(x));
      }
      out.push({ label: `${c.semKey} Sem ${sec}`, done: done.size, total: all.size });
    }
  }
  return out;
};

const clean = (n = '') => String(n).replace(/\s+/g, ' ').trim();

// The courses a faculty member teaches this semester (from the course-coordinator blocks), with the sections they take,
// periods per week and the department / college level coordinators.
export const mySubjects = ({ blocks, slots, meId, myName }) => {
  const name = clean(myName).toLowerCase();
  const out = [];
  for (const b of blocks) {
    for (const r of b.rows) {
      const secs = Object.entries(r.sections || {}).filter(([, names]) => names.some((n) => clean(n).toLowerCase().startsWith(name))).map(([sec]) => sec);
      if (!secs.length) continue;
      const seen = new Set();
      for (const s of slots) {
        if (!mine(s, meId) || s.semKey !== r.semKey) continue;
        const code = s.courseCode || s.subject?.code || '';
        if (r.code ? code === r.code : clean(s.title) === clean(r.title).replace(/ \(.*\)$/, '') || clean(s.title) === clean(r.title)) seen.add(`${s.day}-${s.period}`);
      }
      out.push({ semKey: r.semKey, code: r.code, title: r.title, type: r.type, group: r.group, sections: secs.filter((x) => x !== 'ALL'), periods: seen.size, dept: r.dept || null, college: r.college || null });
    }
  }
  return out;
};

// Every faculty member, period by period, for one day: what they are doing, or free (null).
export const departmentToday = ({ slots, faculty, day, periodCount, nowPeriod }) => {
  if (day == null) return { rows: [], teachingNow: 0, freeNow: 0, freeNowNames: [] };
  const rows = faculty.map((f) => {
    const cells = Array.from({ length: periodCount }, (_, i) => {
      const s = slots.find((x) => x.day === day && x.period === i + 1 && mine(x, f._id));
      if (!s) return null;
      const cls = s.kind === 'external'
        ? [s.serviceDept, s.serviceSem && `${s.serviceSem} Sem`, s.serviceSection].filter(Boolean).join(' ')
        : [s.semKey && `${s.semKey} Sem`, s.section, s.batch].filter(Boolean).join(' ');
      return { title: s.title, kind: s.kind, cls, room: s.room || '' };
    });
    return { id: String(f._id), name: f.fullName, cells, busy: cells.filter(Boolean).length };
  });
  const teachingNow = nowPeriod ? rows.filter((r) => r.cells[nowPeriod - 1]).length : 0;
  const freeNowNames = nowPeriod ? rows.filter((r) => !r.cells[nowPeriod - 1]).map((r) => r.name) : [];
  return { rows, teachingNow, freeNow: freeNowNames.length, freeNowNames };
};
