// Pure allocation engine (no database access) so it can be unit tested.
//
// Rules
//  1. Preferences are honoured rank by rank across ALL subjects (every rank-1 request is
//     considered before any rank-2 request), so the outcome does not depend on the order
//     in which subjects happen to be listed.
//  2. Ties on the same rank are broken by seniority (Professor > Associate > Assistant),
//     then by the teacher's current load, then by earlier submission, then by name.
//  3. A teacher never exceeds `maxSubjectsPerTeacher` within one semester type (Odd/Even);
//     a subject never gets more than `teachersPerSubject` teachers.
//  4. Allocations that already exist (e.g. made manually) are kept and counted towards
//     the limits; only subjects without an allocation are filled.

export const seniorityRank = (designation = '') => {
  const d = String(designation).toLowerCase();
  if (d.includes('assistant')) return 3;
  if (d.includes('associate')) return 2;
  if (d.includes('professor')) return 1;
  return 4;
};

export const computeAllocations = ({
  subjects,
  preferences,
  existingAllocations = [],
  teachersPerSubject = 1,
  maxSubjectsPerTeacher = 1,
}) => {
  const subjectById = new Map(subjects.map((s) => [String(s._id), s]));
  const need = new Map();
  const assigned = new Map(); // subjectId -> Set(teacherId)
  const load = new Map(); // `${teacherId}|${semester}` -> count

  const loadKey = (teacherId, subjectId) =>
    `${teacherId}|${subjectById.get(String(subjectId))?.semester || ''}`;

  for (const s of subjects) {
    need.set(String(s._id), teachersPerSubject);
    assigned.set(String(s._id), new Set());
  }

  for (const a of existingAllocations) {
    const sid = String(a.subject);
    if (!need.has(sid)) continue;
    const tid = String(a.teacher);
    need.set(sid, need.get(sid) - 1);
    assigned.get(sid).add(tid);
    const key = loadKey(tid, sid);
    load.set(key, (load.get(key) || 0) + 1);
  }

  const candidates = [];
  for (const pref of preferences) {
    const teacher = pref.teacher;
    if (!teacher) continue;
    const tid = String(teacher._id);
    for (const p of pref.preferences) {
      const sid = String(p.subject?._id || p.subject);
      if (!need.has(sid)) continue;
      candidates.push({
        subjectId: sid,
        teacherId: tid,
        rank: p.rank,
        seniority: seniorityRank(teacher.designation),
        submittedAt: pref.submittedAt ? new Date(pref.submittedAt).getTime() : 0,
        name: teacher.fullName || '',
      });
    }
  }

  const isValid = (c) =>
    need.get(c.subjectId) > 0 &&
    !assigned.get(c.subjectId).has(c.teacherId) &&
    (load.get(loadKey(c.teacherId, c.subjectId)) || 0) < maxSubjectsPerTeacher;

  const isBetter = (a, b) => {
    if (!b) return true;
    if (a.rank !== b.rank) return a.rank < b.rank;
    if (a.seniority !== b.seniority) return a.seniority < b.seniority;
    const la = load.get(loadKey(a.teacherId, a.subjectId)) || 0;
    const lb = load.get(loadKey(b.teacherId, b.subjectId)) || 0;
    if (la !== lb) return la < lb;
    if (a.submittedAt !== b.submittedAt) return a.submittedAt < b.submittedAt;
    return a.name.localeCompare(b.name) < 0;
  };

  const assignments = [];
  for (;;) {
    let best = null;
    for (const c of candidates) {
      if (isValid(c) && isBetter(c, best)) best = c;
    }
    if (!best) break;
    need.set(best.subjectId, need.get(best.subjectId) - 1);
    assigned.get(best.subjectId).add(best.teacherId);
    const key = loadKey(best.teacherId, best.subjectId);
    load.set(key, (load.get(key) || 0) + 1);
    assignments.push({ subject: best.subjectId, teacher: best.teacherId, rank: best.rank });
  }

  const unallocatedSubjectIds = [...need.entries()]
    .filter(([sid, n]) => n === teachersPerSubject && assigned.get(sid).size === 0)
    .map(([sid]) => sid);

  return { assignments, unallocatedSubjectIds };
};
