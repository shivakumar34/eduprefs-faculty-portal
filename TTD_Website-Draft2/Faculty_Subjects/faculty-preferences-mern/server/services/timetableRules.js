// Pure clash/rule checks for timetable placement. No database access here so the rules
// can be unit tested and reused by the API.
//
// An entry is one period of one class:
//   { day: 0-5 (Mon-Sat), period: 1-6, kind, title, faculty: [ids], semKey, section,
//     batch, room, subject, blockId }
//
// Rules agreed with the timetable coordinator:
//   HARD  - a faculty member can only be in one place per period (a blocked slot = busy)
//   HARD  - a faculty member can be allotted at most MAX_PERIODS_PER_DAY periods a day
//           (a full 6-period day only as one theory + labs, or all labs, with a warning)
//   HARD  - no two theory / elective periods in a row for a faculty member (lunch in between is fine)
//   HARD  - a class/batch and a room can only hold one entry per period
//           (except electives: several elective subjects run in the same period for the same class,
//           each with its own faculty and room)
//   HARD  - a multi-period block must stay inside one half of the day (no crossing lunch)
//   SOFT  - a theory subject should be placed in period 1 at most once a week per section

export const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const PERIODS_PER_DAY = 6;
export const LUNCH_AFTER_PERIOD = 3;
export const MAX_PERIODS_PER_DAY = 5;

const ALL_SECTIONS = 'ALL'; // e.g. electives that run at the same time for every section

const idOf = (v) => (v == null ? '' : String(v));

export function sharesFaculty(a, b) {
  const setB = new Set((b.faculty || []).map(idOf));
  return (a.faculty || []).some((f) => setB.has(idOf(f)));
}

function sameClassScope(a, b) {
  if (!a.semKey || !b.semKey || a.semKey !== b.semKey) return false;
  return a.section === b.section || a.section === ALL_SECTIONS || b.section === ALL_SECTIONS;
}

const batchNo = (x) => (String(x).match(/(\d)$/) || [])[1] || x;

// Two entries in the same class overlap unless they are different batches of the same class.
export function classesOverlap(a, b) {
  if (!sameClassScope(a, b)) return false;
  if (!a.batch || !b.batch) return true;
  // 3-batch labs are B1-B3; 2-batch labs are short form + 1 or 2 (EMP1, EMP2). The two systems split the class
  // differently, so they always clash; inside one system, only the same number (EMP1 vs XYZ1) clashes.
  const three = (x) => /^B\d$/.test(x);
  if (three(a.batch) !== three(b.batch)) return true;
  return batchNo(a.batch) === batchNo(b.batch);
}

const slotName = (e) => `${DAYS[e.day]} period ${e.period}`;
const describe = (e) => e.title || e.kind || 'another entry';

/**
 * Check proposed entries against the entries already placed.
 * @param {object[]} existing  entries already in the timetable
 * @param {object[]} proposed  entries about to be placed (e.g. 3 periods for a lab)
 * @param {object}   [opts]    { ignoreBlockId } to leave out the block being moved/edited
 * @returns {{errors: object[], warnings: object[]}}
 */
export function checkPlacement(existing, proposed, opts = {}) {
  const errors = [];
  const warnings = [];
  const others = opts.ignoreBlockId
    ? existing.filter((e) => e.blockId !== opts.ignoreBlockId)
    : existing;

  // Structure of the block itself
  const periods = proposed.map((p) => p.period).sort((a, b) => a - b);
  for (const p of proposed) {
    if (p.day < 0 || p.day >= DAYS.length || p.period < 1 || p.period > PERIODS_PER_DAY) {
      errors.push({ code: 'bad-slot', message: `Invalid slot (${p.day}, ${p.period}).` });
    }
  }
  if (periods.length > 1) {
    const sameDay = proposed.every((p) => p.day === proposed[0].day);
    const consecutive = periods.every((p, i) => i === 0 || p === periods[i - 1] + 1);
    if (!sameDay || !consecutive) {
      errors.push({ code: 'not-consecutive', message: 'A block must be consecutive periods on one day.' });
    } else if (periods[0] <= LUNCH_AFTER_PERIOD && periods[periods.length - 1] > LUNCH_AFTER_PERIOD) {
      errors.push({ code: 'crosses-lunch', message: 'A block cannot run across the lunch break.' });
    }
  }

  for (const p of proposed) {
    for (const e of others) {
      if (e.day !== p.day || e.period !== p.period) continue;

      const sameElective =
        p.kind === 'elective' && e.kind === 'elective' && p.semKey && p.semKey === e.semKey && p.section !== e.section &&
        ((p.courseCode && p.courseCode === e.courseCode) || (!p.courseCode && p.title && p.title === e.title));
      if (sharesFaculty(p, e) && sameElective) {
        // the same elective taught to two sections at once: a combined class, so confirm instead of refusing
        warnings.push({
          code: 'combined-elective',
          day: p.day,
          period: p.period,
          message: `Combined class: the same faculty also take ${describe(e)} for ${e.semKey} ${e.section} on ${slotName(p)}. Fine if these sections sit together for this elective.`,
        });
      } else if (sharesFaculty(p, e)) {
        errors.push({
          code: 'faculty-busy',
          day: p.day,
          period: p.period,
          message: `Faculty already busy on ${slotName(p)}: ${describe(e)}${e.semKey ? ` (${e.semKey} ${e.section || ''})` : ''}.`,
          with: e,
        });
      }
      if (classesOverlap(p, e) && p.kind === 'elective' && e.kind === 'theory') {
        // An elective allotted earlier as plain theory: allowed (parallel electives) but confirm it.
        warnings.push({
          code: 'elective-parallel',
          day: p.day,
          period: p.period,
          message: `${p.semKey} ${p.section} already has "${describe(e)}" (Theory) on ${slotName(p)}. Fine if both are parallel electives; otherwise remove one.`,
        });
      } else if (classesOverlap(p, e) && !(p.kind === 'elective' && e.kind === 'elective')) {
        errors.push({
          code: 'class-busy',
          day: p.day,
          period: p.period,
          message: `${p.semKey} ${p.section}${p.batch ? ' ' + p.batch : ''} already has "${describe(e)}" on ${slotName(p)}.${['theory', 'elective'].includes(p.kind) && ['theory', 'elective'].includes(e.kind) ? ' If these are parallel electives, set Type to Elective.' : ''}`,
          with: e,
        });
      }
      if (p.room && e.room && p.room === e.room) {
        errors.push({
          code: 'room-busy',
          day: p.day,
          period: p.period,
          message: `Room ${p.room} is already used on ${slotName(p)} by "${describe(e)}".`,
          with: e,
        });
      }
    }
  }

  // Max periods per day for each faculty member (blocked/external slots count as periods).
  // A combined class (same elective for two sections in one period) is one period of the faculty, not two.
  const facultyIds = new Set(proposed.flatMap((p) => (p.faculty || []).map(idOf)));
  for (const fid of facultyIds) {
    const mineOf = (list) => list.filter((e) => (e.faculty || []).map(idOf).includes(fid));
    const periodsOf = (day) => {
      const m = new Map(); // period -> is it only lab work
      for (const e of [...mineOf(others), ...mineOf(proposed)].filter((x) => x.day === day)) {
        m.set(e.period, (m.get(e.period) ?? true) && e.kind === 'lab');
      }
      return m;
    };
    for (const day of new Set(mineOf(proposed).map((p) => p.day))) {
      const periods = periodsOf(day);
      const total = periods.size;
      if (total > MAX_PERIODS_PER_DAY) {
        // All six periods in a day are allowed only when at most one of them is not a lab
        // (one theory + labs, or all labs); even then the coordinator is asked to confirm.
        const notLab = [...periods.values()].filter((onlyLab) => !onlyLab).length;
        if (total === PERIODS_PER_DAY && notLab <= 1) {
          warnings.push({
            code: 'six-periods',
            day,
            message: `A faculty member would have all ${PERIODS_PER_DAY} periods on ${DAYS[day]} (${notLab ? 'one theory and labs' : 'all labs'}). Allowed, but please confirm.`,
          });
        } else {
          errors.push({
            code: 'max-per-day',
            day,
            message: `This would give a faculty member ${total} periods on ${DAYS[day]} (maximum ${MAX_PERIODS_PER_DAY}; all ${PERIODS_PER_DAY} only as one theory plus labs, or all labs).`,
          });
        }
      }
    }
  }

  // Faculty must not get two theory / elective periods one after the other (lunch in between is fine).
  // Theory then lab, or lab then theory, is fine.
  const blockLen = new Map();
  for (const x of [...others, ...proposed]) if (x.blockId) blockLen.set(x.blockId, (blockLen.get(x.blockId) || 0) + 1);
  // other-department periods count as theory only when they are single periods (longer blocks are labs / practicals)
  const theoryLike = (e) =>
    e.kind === 'theory' || e.kind === 'elective' || (e.kind === 'external' && !/\blab\b/i.test(e.title || '') && (blockLen.get(e.blockId) || 1) === 1);
  const proposedSet = new Set(proposed);
  const reported = new Set();
  for (const fid of facultyIds) {
    const mine = [...others, ...proposed].filter((e) => (e.faculty || []).map(idOf).includes(fid) && theoryLike(e));
    for (const p of proposed) {
      if (!theoryLike(p) || !(p.faculty || []).map(idOf).includes(fid)) continue;
      for (const e of mine) {
        if (e === p || e.day !== p.day || Math.abs(e.period - p.period) !== 1) continue;
        if (e.blockId && e.blockId === p.blockId) continue; // periods of one block
        const lo = Math.min(e.period, p.period);
        if (lo === LUNCH_AFTER_PERIOD) continue; // lunch break in between
        const key = `${fid}-${p.day}-${lo}`;
        if (reported.has(key)) continue;
        reported.add(key);
        errors.push({
          code: 'consecutive-theory',
          day: p.day,
          period: p.period,
          message: `Faculty would have two theory / elective periods in a row on ${DAYS[p.day]} (periods ${lo} and ${lo + 1}: ${describe(e)} and ${describe(p)}). A lab can follow a theory, but not another theory.`,
        });
      }
    }
  }

  // Soft rule: theory in period 1 only once a week for a given subject and section
  for (const p of proposed) {
    if (p.kind !== 'theory' || p.period !== 1) continue;
    const already = others.some(
      (e) =>
        e.kind === 'theory' &&
        e.period === 1 &&
        e.day !== p.day &&
        e.semKey === p.semKey &&
        e.section === p.section &&
        idOf(e.subject) === idOf(p.subject) &&
        p.subject
    );
    if (already) {
      warnings.push({
        code: 'period1-repeat',
        day: p.day,
        period: 1,
        message: `${describe(p)} is already in period 1 on another day this week. Try to keep it to one first period a week.`,
      });
    }
  }

  return { errors, warnings };
}

/** Periods taken per faculty per day, for the workload/availability panel. */
export function facultyLoadByDay(entries, facultyId) {
  const out = Array(DAYS.length).fill(0);
  const seen = new Set(); // a combined class (two sections, one period) is one period
  for (const e of entries) {
    if ((e.faculty || []).map(idOf).includes(idOf(facultyId)) && !seen.has(`${e.day}-${e.period}`)) {
      seen.add(`${e.day}-${e.period}`);
      out[e.day] += 1;
    }
  }
  return out;
}

/** Slots (day, period) where the given faculty has nothing and is under the daily cap. */
export function freeSlotsForFaculty(entries, facultyId) {
  const busy = new Set(
    entries
      .filter((e) => (e.faculty || []).map(idOf).includes(idOf(facultyId)))
      .map((e) => `${e.day}-${e.period}`)
  );
  const load = facultyLoadByDay(entries, facultyId);
  const free = [];
  for (let d = 0; d < DAYS.length; d++) {
    if (load[d] >= MAX_PERIODS_PER_DAY) continue;
    for (let p = 1; p <= PERIODS_PER_DAY; p++) {
      if (!busy.has(`${d}-${p}`)) free.push({ day: d, period: p });
    }
  }
  return free;
}
