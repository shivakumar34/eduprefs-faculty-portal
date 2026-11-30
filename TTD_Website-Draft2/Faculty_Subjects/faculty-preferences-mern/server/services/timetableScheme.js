// Course lists (code, name, short name) of the even-semester schemes, exactly as in the scheme documents.
// type: core (theory) | pe / oe (elective option of a group) | lab (practical) | project
// Electives carry their group (PE-I ...); a lab with `group` is the lab of that elective group.
// Courses without any timetable hours (up-skill certificates) are left out on purpose.

const c = (code, name, abbr, type, group) => ({ code, name, abbr, type, ...(group ? { group } : {}) });

export const SCHEMES = {
  II: {
    regulation: 'R26',
    courses: [
      c('26MTC04', 'Linear Algebra', 'LA', 'core'),
      c('26CYC03', 'Biomaterials and Quantum Chemistry', 'BQC', 'core'),
      c('26EEC01', 'Basic Electrical Engineering', 'BEE', 'core'),
      c('26CSC03', 'Data Structures using C', 'DSUC', 'core'),
      c('26CSC05', 'Python Programming', 'PP', 'core'),
      c('26CYC04', 'Biomaterials and Quantum Chemistry Lab', 'BQC LAB', 'lab'),
      c('26MBC02', 'Community Engagement', 'CE', 'lab'),
      c('26CSC04', 'Data Structures using C Lab', 'DSUC LAB', 'lab'),
      c('26CSC06', 'Python Programming Lab', 'PP LAB', 'lab'),
      c('26EEC02', 'Basic Electrical Engineering Lab', 'BEE LAB', 'lab'),
    ],
  },
  IV: {
    regulation: 'R22A',
    groups: { 'PE-I': 'Professional Elective – I (PE-I)' },
    courses: [
      c('22MTC15', 'Probability and Queueing Theory', 'PQT', 'core'),
      c('22CSC11N', 'Database Management Systems', 'DBMS', 'core'),
      c('22ITC08N', 'Enterprise Application Development', 'EAD', 'core'),
      c('22MBC01', 'Engineering Economics & Accountancy', 'EEA', 'core'),
      c('22CEM01', 'Environmental Science', 'ES', 'core'),
      c('22ITE01', 'Data Mining', 'DM', 'pe', 'PE-I'),
      c('22ADE43N', 'Digital Image Processing', 'DIP', 'pe', 'PE-I'),
      c('22ITE03', 'Fundamentals of Cryptography', 'FOC', 'pe', 'PE-I'),
      c('22ITE04N', 'Modern Mobile Application Development', 'MMAD', 'pe', 'PE-I'),
      c('22ITE20', 'Advanced Data Structures', 'ADS', 'pe', 'PE-I'),
      c('22CSC13N', 'Database Management Systems Lab', 'DBMS LAB', 'lab'),
      c('22ITC09N', 'Enterprise Application Development Lab', 'EAD LAB', 'lab'),
      c('22ITC07', 'Mini Project – I', 'MP-I', 'project'),
    ],
  },
  VI: {
    regulation: 'R22A',
    groups: { 'PE-3': 'Professional Elective – 3 (PE-3)' },
    courses: [
      c('22ITC30N', 'Big Data Analytics and Applications', 'BDAA', 'core'),
      c('22CAC08N', 'Deep Learning', 'DL', 'core'),
      c('22CSC24N', 'Compiler Design', 'CD', 'core'),
      c('22ADC61N', 'Artificial Intelligence', 'AI', 'core'),
      c('22EEM01', 'Universal Human Values II: Understanding Harmony', 'UHV-II', 'core'),
      c('22ITE17', 'Serverless Computing', 'SC', 'pe', 'PE-3'),
      c('22CSE09N', 'High Performance Computing', 'HPC', 'pe', 'PE-3'),
      c('22CIE07', 'Ethical Hacking', 'EH', 'pe', 'PE-3'),
      c('22ITE10', 'Scalable Web Application Development', 'SWAD', 'pe', 'PE-3'),
      c('22CAE16N', 'Natural Language Processing', 'NLP', 'pe', 'PE-3'),
      c('22ITC31N', 'Big Data Analytics and Applications Lab', 'BDAA LAB', 'lab'),
      c('22CAC10N', 'Deep Learning Lab', 'DL LAB', 'lab'),
      c('22ITC15', 'Mini Project II', 'MP-II', 'project'),
      c('22EGC03', 'Employability Skills', 'EMP SKILLS', 'lab'),
    ],
  },
  VIII: {
    regulation: 'R22',
    groups: { 'OE-2': 'Open Elective – 2 (OE-2)', 'OE-3': 'Open Elective – 3 (OE-3)' },
    courses: [
      c('22MAO01', 'Fundamentals Of Quantum Computing', 'FQC', 'oe', 'OE-2'),
      c('22MEO04', 'Introduction to Operations Research', 'IOR', 'oe', 'OE-2'),
      c('22EEO02', 'Energy Conservation', 'EC', 'oe', 'OE-2'),
      c('22BTO04', 'Bioinformatics', 'BIO', 'oe', 'OE-2'),
      c('22EGO01', 'Technical Writing Skills', 'TWS', 'oe', 'OE-2'),
      c('22MEO06', 'Principles of Entrepreneurship and Startups', 'PES', 'oe', 'OE-3'),
      c('22ECO02', 'Remote Sensing and GIS', 'RSG', 'oe', 'OE-3'),
      c('22CEO02', 'Disaster Risk Reduction and Management', 'DRRM', 'oe', 'OE-3'),
      c('22BTO05', 'Cognitive Neuroscience', 'CN', 'oe', 'OE-3'),
      c('22EGO03', 'Indian Traditional Knowledge', 'ITK', 'oe', 'OE-3'),
      c('22ITC27', 'Technical Seminar', 'TS', 'project'),
      c('22ITC28', 'Project Part-2', 'PROJECT-2', 'project'),
    ],
  },
  'M.Tech II': {
    regulation: 'R26',
    groups: { 'PE-2': 'Program Elective-2 (PE-2)', 'PE-3': 'Program Elective-3 (PE-3)', 'PE-4': 'Program Elective-4 (PE-4)' },
    courses: [
      c('26ITC105', 'Advanced Robotics', 'AR', 'core'),
      c('26ITC106', 'Deep Learning', 'DL', 'core'),
      c('26ITE111', 'Reinforcement Learning', 'RL', 'pe', 'PE-2'),
      c('26ITE112', 'Computer Vision', 'CV', 'pe', 'PE-2'),
      c('26ITE113', 'Natural Language Processing', 'NLP', 'pe', 'PE-2'),
      c('26ITE114', 'Knowledge Engineering and Expert Systems', 'KEES', 'pe', 'PE-2'),
      c('26ITE115', 'Prompt Engineering', 'PE', 'pe', 'PE-2'),
      c('26ITE116', 'Cognitive Robotics', 'CR', 'pe', 'PE-3'),
      c('26ITE117', 'Cloud Robotics', 'CLR', 'pe', 'PE-3'),
      c('26ITE118', 'Robotics Programming using Python', 'RPP', 'pe', 'PE-3'),
      c('26ITE119', 'Augmented & Virtual Reality', 'AVR', 'pe', 'PE-3'),
      c('26ITE120', 'Cyber Physical Systems', 'CPS', 'pe', 'PE-3'),
      c('26ITE121', 'Block chain Technology', 'BCT', 'pe', 'PE-4'),
      c('26ITE122', 'Generative AI', 'GAI', 'pe', 'PE-4'),
      c('26ITE123', 'Quantum Computing', 'QC', 'pe', 'PE-4'),
      c('26ITE124', 'Advanced Big Data Analytics', 'ABDA', 'pe', 'PE-4'),
      c('26ITE125', 'Unmanned Aerial Vehicles', 'UAV', 'pe', 'PE-4'),
      c('26ITC107', 'Deep Learning Lab', 'DL LAB', 'lab'),
      c('26ITE126', 'Block chain Technology Lab', 'BCT LAB', 'lab', 'PE-4'),
      c('26ITE127', 'Generative AI Lab', 'GAI LAB', 'lab', 'PE-4'),
      c('26ITE128', 'Quantum Computing Lab', 'QC LAB', 'lab', 'PE-4'),
      c('26ITE129', 'Advanced Big Data Analytics Lab', 'ABDA LAB', 'lab', 'PE-4'),
      c('26ITE130', 'Unmanned Aerial Vehicles Lab', 'UAV LAB', 'lab', 'PE-4'),
      c('26ITC108', 'Mini Project', 'MP', 'project'),
    ],
  },
  'M.Tech IV': {
    regulation: 'R26',
    courses: [c('26ITC110', 'Dissertation Phase-II', 'DISSERTATION', 'project')],
  },
};

// Schemes uploaded by the admin replace the built-in one of their class. The controller refreshes them from the
// database (setSchemeOverrides); everything below reads through `scheme()` so both kinds behave the same.
let overrides = {};
export const setSchemeOverrides = (docs = []) => {
  overrides = Object.fromEntries(
    docs.map((d) => [d.semKey, { regulation: d.regulation || '', groups: d.groups || {}, courses: (d.courses || []).map((c) => ({ ...c })) }])
  );
};
const scheme = (semKey) => overrides[semKey] || SCHEMES[semKey] || null;
export const isUploaded = (semKey) => !!overrides[semKey];
export const schemeFor = (semKey) => scheme(semKey);

export function findCourse(semKey, code) {
  const s = scheme(semKey);
  const i = s ? s.courses.findIndex((x) => x.code === code) : -1;
  return i < 0 ? null : { ...s.courses[i], order: i, groupTitle: s.groups?.[s.courses[i].group] };
}

// Same course across semesters (e.g. DL in M.Tech) must be looked up with the class, so slots keep the code only.
export function groupTitleOf(semKey, group) {
  return scheme(semKey)?.groups?.[group] || group || '';
}

// Words dropped when matching a scheme course with an EduPrefs subject that merges theory and lab
// ("Database Management Systems & Lab", "... + LAB", "... and Lab").
export const baseName = (name = '') =>
  String(name)
    .toLowerCase()
    .replace(/[&+]/g, ' ')
    .replace(/\b(and\s+lab|lab|laboratory)\b/g, ' ')
    .replace(/\band\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// Courses of a class, each with the EduPrefs subject it matches (by name or code), for faculty suggestions.
export function courseList(semKey, subjects = []) {
  const s = scheme(semKey);
  if (!s) return null;
  const byName = new Map();
  const byCode = new Map();
  subjects.forEach((x) => {
    byName.set(baseName(x.name), x);
    if (x.code) byCode.set(String(x.code).trim().toUpperCase(), x);
  });
  const courses = s.courses.map((x, order) => {
    const match = byCode.get(x.code.toUpperCase()) || byName.get(baseName(x.name));
    return { ...x, order, groupTitle: s.groups?.[x.group] || '', subjectId: match ? String(match._id) : null, shortName: match?.shortName || '' };
  });
  return { regulation: s.regulation, groups: s.groups || {}, courses };
}

// Slots allotted before the scheme catalogue carry no course. Match them to one by short name, subject
// code or subject name so the timetable still prints the scheme code and exact name.
export function inferCourse(slot) {
  if (slot.courseCode || !['theory', 'lab', 'elective', 'project'].includes(slot.kind)) return slot;
  const s = scheme(slot.semKey);
  if (!s) return slot;
  const types = { theory: ['core'], elective: ['pe', 'oe'], lab: ['lab', 'project'], project: ['project', 'lab'] }[slot.kind];
  const pool = s.courses.filter((c) => types.includes(c.type));
  const title = String(slot.title || '').trim().toUpperCase();
  const typed = String(slot.subject?.shortName || '').trim().toUpperCase();
  const code = String(slot.subject?.code || '').trim().toUpperCase();
  const base = baseName(slot.subject?.name);
  const hit =
    pool.find((c) => c.abbr.toUpperCase() === title) ||
    pool.find((c) => typed && (c.abbr.toUpperCase() === typed || c.abbr.toUpperCase() === `${typed} LAB`) && (slot.kind !== 'lab' || /LAB/.test(c.abbr))) ||
    pool.find((c) => code && c.code.toUpperCase() === code) ||
    pool.find((c) => base && baseName(c.name) === base);
  return hit ? { ...slot, courseCode: hit.code, courseName: hit.name, courseAbbr: hit.abbr, group: slot.group || hit.group } : slot;
}
