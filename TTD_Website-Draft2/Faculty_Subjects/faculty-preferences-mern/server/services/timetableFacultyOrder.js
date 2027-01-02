import { sortFacultyByDepartmentOrder, facultyPosition } from './facultyOrder.js';

const idOf = (u) => String(u._id);

// Default department order, then the saved custom order (if any) on top of it:
// people in the saved list come first in that order, anyone not in it (new faculty) follows
// in the default order.
export function orderFaculty(users, customIds = []) {
  const base = sortFacultyByDepartmentOrder(users);
  if (!customIds.length) return base;
  const rank = new Map(customIds.map((id, i) => [String(id), i]));
  const inList = base.filter((u) => rank.has(idOf(u))).sort((a, b) => rank.get(idOf(a)) - rank.get(idOf(b)));
  const rest = base.filter((u) => !rank.has(idOf(u)));
  return [...inList, ...rest];
}

// IT faculty = on the department list, or their department says IT. Everyone else teaches
// IT classes from another department and gets a separate individual-timetable file.
import { deptCodeOf, DEFAULT_DEPT } from './dept.js';

export const isItFaculty = (u) =>
  facultyPosition(u.fullName) >= 0 || /^(it|information technology)$/i.test(String(u.department || '').trim());

// Faculty who belong to the given department (group 'it' in the lists means "own department"; IT keeps its original rule)
export const isDeptFaculty = (u, dept = DEFAULT_DEPT) => (dept === DEFAULT_DEPT ? isItFaculty(u) : deptCodeOf(u.department) === dept);
