import { AsyncLocalStorage } from 'node:async_hooks';

// Departments the app knows. IT is the original (live) department and is the default everywhere:
// a document or user with no department is IT's. More departments are added here (and in the Department collection).
export const DEPARTMENTS = [
  { code: 'IT', name: 'Information Technology', aliases: ['it', 'information technology'] },
  { code: 'AIDS', name: 'Artificial Intelligence and Data Science', aliases: ['aids', 'ai&ds', 'ai & ds', 'ai and ds', 'ai&data science', 'artificial intelligence and data science', 'csm', 'aiml'] },
  { code: 'EEE', name: 'Electrical and Electronics Engineering', aliases: ['eee', 'electrical and electronics engineering', 'electrical & electronics engineering'] },
];
export const DEFAULT_DEPT = 'IT';
// The built-in list is the starting point; the Departments page (database) extends it while the server runs.
export const BUILT_IN_DEPARTMENTS = DEPARTMENTS.map((d) => ({ ...d, aliases: [...d.aliases] }));

// Replaces the known departments in place (so every importer sees the change). IT can never be removed.
export const setDepartments = (rows) => {
  const list = rows.map((r) => ({ code: String(r.code).toUpperCase(), name: r.name, aliases: (r.aliases || []).map((a) => String(a).trim().toLowerCase().replace(/\s+/g, ' ')), allocationMode: r.allocationMode === 'direct' ? 'direct' : 'preferences', replyTo: String(r.replyTo || '').trim().toLowerCase() }));
  if (!list.some((d) => d.code === DEFAULT_DEPT)) list.unshift(BUILT_IN_DEPARTMENTS.find((d) => d.code === DEFAULT_DEPT));
  DEPARTMENTS.splice(0, DEPARTMENTS.length, ...list);
};

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
export const knownCode = (c) => DEPARTMENTS.find((d) => d.code === String(c || '').trim().toUpperCase())?.code || null;

// "Information Technology", "IT", "AI&DS" ... -> 'IT' | 'AIDS' | 'EEE' | null (unknown / other department)
export const deptCodeOf = (text) => {
  const n = norm(text);
  if (!n) return null;
  return DEPARTMENTS.find((d) => d.code.toLowerCase() === n || d.aliases.includes(n))?.code || null;
};

const store = new AsyncLocalStorage();
export const runInDept = (dept, fn) => store.run({ dept: knownCode(dept) || DEFAULT_DEPT }, fn);
export const currentDept = () => store.getStore()?.dept || DEFAULT_DEPT;

// Which department's data a request works on:
//  - an admin may pick one with the X-Dept header (the college-level view); without it, their own department
//  - everyone else always works in their own department. No department on the user = IT (the original department)
export const resolveDept = (user, headerValue) => {
  const own = deptCodeOf(user?.department) || DEFAULT_DEPT;
  if (user?.role === 'admin') return knownCode(headerValue) || own;
  return own;
};

// The query part for "this department". IT also matches documents written before departments existed.
export const deptFilter = (dept = currentDept()) => (dept === DEFAULT_DEPT ? { $in: [DEFAULT_DEPT, null] } : dept);

// Does this user belong to the department? Admins belong to every one. A user with no department, or with a
// department the app does not list (visiting faculty), stays with IT, exactly as before departments existed.
export const belongsToDept = (u, dept = currentDept()) => {
  if (u?.role === 'admin') return true;
  const code = deptCodeOf(u?.department);
  return dept === DEFAULT_DEPT ? code === null || code === DEFAULT_DEPT : code === dept;
};
export const inDept = (users, dept = currentDept()) => users.filter((u) => belongsToDept(u, dept));

// Department text to store on a new person: blank in IT (as it always was), the department's name elsewhere.
export const deptNameFor = (dept = currentDept()) => (dept === DEFAULT_DEPT ? undefined : DEPARTMENTS.find((d) => d.code === dept)?.name);

// What a department's mails say about themselves: "Dept. of IT", "Dept. of AIDS" (IT keeps its wording)
export const deptMailLabel = (code = currentDept()) => `Dept. of ${knownCode(code) || DEFAULT_DEPT}`;
