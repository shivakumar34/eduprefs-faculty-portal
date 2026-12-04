// Who may manage what. `role: 'admin'` can manage everything and is the only one who can grant access.
// A teacher can be given areas on top of the faculty work: they stay in every faculty list and keep their own
// subjects, preferences and timetable.

export const AREAS = {
  timetable: 'Timetable: allot periods, settings, signatures, schemes, import and download all timetables',
  allocations: 'Subject allocation: subjects, preference forms, submissions and allocating subjects to faculty',
  users: 'Teachers: add, edit, reset passwords and delete teachers',
  // Download-only areas for office staff and lab operators: they can see and download, never change anything
  timetableClassLab: 'Website in-charge: view and download all class and lab timetables, and their own individual timetable',
  timetableView: 'Timetable (download only): view and download class, individual and lab timetables',
  allocationsView: 'Subject allocation (download only): download the allocation and preference reports',
};

export const hasAccess = (user, area) => !!user && (user.role === 'admin' || (Array.isArray(user.access) && user.access.includes(area)));

// May open the timetable and download from it (full access or download-only)
export const canViewTimetable = (user) => hasAccess(user, 'timetable') || hasAccess(user, 'timetableView');

// Lab operators are limited to the labs they were assigned; null = not limited
export const labScope = (user) =>
  user && user.role === 'staff' && !hasAccess(user, 'timetable') && Array.isArray(user.labs) && user.labs.length ? user.labs : null;

export const cleanLabs = (list) => [...new Set((Array.isArray(list) ? list : []).map((x) => String(x).trim()).filter(Boolean))].slice(0, 30);

// Keeps only known areas, no duplicates
export const cleanAccess = (list) => [...new Set((Array.isArray(list) ? list : []).map((x) => String(x).trim()).filter((x) => AREAS[x]))];

// Free-text roles: trimmed, no blanks or duplicates, at most 12 of 80 characters
export const cleanResponsibilities = (list) => [
  ...new Set((Array.isArray(list) ? list : []).map((x) => String(x).replace(/\s+/g, ' ').trim().slice(0, 80)).filter(Boolean)),
].slice(0, 12);
