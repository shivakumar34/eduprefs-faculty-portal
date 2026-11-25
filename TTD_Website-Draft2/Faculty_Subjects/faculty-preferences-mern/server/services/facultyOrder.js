// Fixed department order of the IT faculty (from the department faculty list, 02-11-2026).
// Used for every printed/downloaded sheet so it matches the order used in meetings.
// To change it, edit this list: names are matched loosely (titles, dots and spacing are ignored,
// and "V. Srikanth" matches "Vaskula Srikanth" because surname and first initial agree).
import { seniorityRank } from './autoAllocation.js';

export const FACULTY_ORDER = [
  'Dr. Kolikipogu Ramakrishna',
  'Dr. M. Venu Gopalachari',
  'Dr. Suresh Pabboju',
  'Dr. Ramu Kuchipudi',
  'Dr. N. Sudhakar Yadav',
  'Dr. Sagar Gujjunoori',
  'Dr. V. Prashanthi',
  'Dr. R M Krishna Sureddi',
  'Dr. B. Veera Jyothi',
  'Dr. P. Ramesh Babu',
  'Dr. D. Jayaram',
  'Dr. K.Sugamya',
  'Dr. A.Sirisha',
  'Mrs. E. Rama Lakshmi',
  'Dr. T. Prathima',
  'Mrs. K. Swathi',
  'Mr.V.Santhosh',
  'Mr. K.Gangadhara Rao',
  'Dr. B. Harish Goud',
  'Mr. G. Srikanth',
  'Mr. R. Sai Venkat',
  'Mr. R. Govardhan Reddy',
  'Mr. N. Shiva Kumar',
  'Ms. T. Madhuri',
  'Dr. Pragathi Priyadarshinee',
  'Mr. V. Srikanth',
  'Mrs. Palamakula Swathi',
  'Mrs. B. Swathi',
  'Ms. Shaima Karim',
  'Mr. R. Venkatesh',
  'Mrs. A. Chethana',
  'Ms. D. Srivalli',
];

// Relieved / moved to another department: left out of the allocation sheets and the template.
// (Their portal accounts are untouched. Remove an account on the Teachers page if wanted.)
export const RELIEVED_FACULTY = [
  'Dr. T. Satyanarayana Murthy',
  'Dr. U. Sai Ram',
  'Dr. B. Swathi Sowmya',
  'Ms. P. Kiranmaie',
];

const tokens = (name = '') =>
  String(name)
    .toLowerCase()
    .replace(/\b(dr|mr|mrs|ms|prof)\b\.?/g, ' ')
    .replace(/[.,]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

const squash = (name) => tokens(name).join('');
// same words in any order: "Ramakrishna Kolikipogu" = "Kolikipogu Ramakrishna"
const bag = (name) => tokens(name).sort().join('');

const parsed = FACULTY_ORDER.map((n) => {
  const t = tokens(n);
  return { squash: squash(n), bag: bag(n), initial: t[0]?.[0], last: t[t.length - 1] };
});

// position in the department list, or -1 when the name is not in it
export const facultyPosition = (name) => {
  const s = squash(name);
  let i = parsed.findIndex((p) => p.squash === s);
  if (i >= 0) return i;
  i = parsed.findIndex((p) => p.bag === bag(name));
  if (i >= 0) return i;
  const t = tokens(name);
  const initial = t[0]?.[0];
  const last = t[t.length - 1];
  const candidates = parsed.map((p, idx) => ({ p, idx })).filter(({ p }) => p.last === last && p.initial === initial);
  return candidates.length === 1 ? candidates[0].idx : -1;
};

// Department order first; anyone not in the list follows, by designation then name.
export const sortFacultyByDepartmentOrder = (list) =>
  list.slice().sort((a, b) => {
    const pa = facultyPosition(a.fullName);
    const pb = facultyPosition(b.fullName);
    if (pa >= 0 && pb >= 0) return pa - pb;
    if (pa >= 0) return -1;
    if (pb >= 0) return 1;
    return seniorityRank(a.designation) - seniorityRank(b.designation) || (a.fullName || '').localeCompare(b.fullName || '');
  });

const relievedBags = RELIEVED_FACULTY.map((n) => tokens(n).sort().join(''));
export const isRelieved = (name) => relievedBags.includes(tokens(name).sort().join(''));
