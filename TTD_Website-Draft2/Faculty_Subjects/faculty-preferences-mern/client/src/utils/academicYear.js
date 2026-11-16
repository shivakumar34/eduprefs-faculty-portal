// Keep in sync with server/utils/academicYear.js
// The academic year starts in July: Jul-Dec belong to "<year>-<year+1>" (odd semester),
// Jan-Jun belong to "<year-1>-<year>" (even semester of the same academic year).
export const getAcademicYear = (date = new Date()) => {
  const year = date.getFullYear();
  const startYear = date.getMonth() >= 6 ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
};
