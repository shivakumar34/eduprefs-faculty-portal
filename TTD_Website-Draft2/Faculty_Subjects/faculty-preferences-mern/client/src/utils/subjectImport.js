import { parseDeptList } from './departments.js';
import * as XLSX from 'xlsx';
import { normTitle } from './schemeParser.js';

export const TEMPLATE_HEADERS = [
  'Code',
  'Subject Name',
  'Credits',
  'Semester No (1-8)',
  'Program (B.E/B.Tech or M.Tech)',
  'Type (Core / Professional Elective / Project Work)',
  'PE Group (electives only)',
  'Description',
  'Offered To (other departments, comma separated)',
];

export const downloadSubjectTemplate = () => {
  const rows = [
    TEMPLATE_HEADERS,
    ['22ITC30N', 'Big Data Analytics and Applications & Lab', 4.5, 6, 'B.E/B.Tech', 'Core', '', 'Lab code: 22ITC31N', ''],
    ['22ITE17', 'Serverless Computing', 3, 6, 'B.E/B.Tech', 'Professional Elective', 'Professional Elective - 3', '', ''],
    ['22ITC15', 'Mini Project II', 1, 6, 'B.E/B.Tech', 'Project Work', '', '', 'EEE, Biotechnology'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 44 }, { wch: 8 }, { wch: 16 }, { wch: 28 }, { wch: 44 }, { wch: 28 }, { wch: 28 }, { wch: 36 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Subjects');
  XLSX.writeFile(wb, 'Subjects_Import_Template.xlsx');
};

const findCol = (headers, ...needles) =>
  headers.findIndex((h) => needles.some((n) => String(h).toLowerCase().includes(n)));

// Excel / CSV -> candidate subjects (same shape as buildSubjects output)
export const subjectsFromSheet = async (file) => {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  if (grid.length < 2) return { subjects: [], warnings: ['The sheet has no data rows'] };

  const headers = grid[0];
  const col = {
    code: findCol(headers, 'code'),
    name: findCol(headers, 'name', 'subject', 'title'),
    credits: findCol(headers, 'credit'),
    sem: findCol(headers, 'sem'),
    program: findCol(headers, 'program'),
    type: findCol(headers, 'type'),
    pe: findCol(headers, 'pe group', 'group'),
    desc: findCol(headers, 'desc'),
    dept: findCol(headers, 'offered', 'department'),
  };
  const warnings = [];
  if (col.code < 0 || col.name < 0) {
    return { subjects: [], warnings: ['Could not find the "Code" and "Subject Name" columns. Use the template.'] };
  }

  const subjects = [];
  grid.slice(1).forEach((r, i) => {
    const code = String(r[col.code] ?? '').trim().toUpperCase();
    const name = String(r[col.name] ?? '').trim();
    if (!code && !name) return;
    const sem = Number(r[col.sem]);
    const type = String(r[col.type] ?? '');
    const professionalElective = /elective/i.test(type);
    const notes = [];
    if (!code || !name) notes.push('Code and name are required');
    if (!(sem >= 1 && sem <= 8)) notes.push('Semester must be 1-8');
    const peGroupName = professionalElective ? String(r[col.pe] ?? '').trim() : '';
    if (professionalElective && !peGroupName) notes.push('PE group missing');
    subjects.push({
      code,
      name,
      credits: r[col.credits] === '' ? 3 : Number(r[col.credits]),
      semesterNumber: sem || null,
      semester: sem ? (sem % 2 === 1 ? 'Odd' : 'Even') : '',
      program: /m\.?\s*tech/i.test(String(r[col.program] ?? '')) ? 'M.Tech' : 'B.E/B.Tech',
      professionalElective,
      peGroupName,
      projectWork: /project/i.test(type),
      description: String(r[col.desc] ?? '').trim(),
      offeredTo: col.dept >= 0 ? parseDeptList(r[col.dept]) : [],
      notes,
      selected: notes.length === 0,
      sourceRow: { page: `row ${i + 2}` },
    });
  });
  return { subjects, warnings };
};

// Flags subjects that already exist (same code, same lab code, or same name in the same semester).
export const markExisting = (subjects, existingSubjects) => {
  const byCode = new Map(existingSubjects.map((s) => [String(s.code).toUpperCase(), s]));
  const byName = new Map(existingSubjects.map((s) => [`${normTitle(s.name)}|${s.semesterNumber}`, s]));
  return subjects.map((s) => {
    const notes = [...s.notes];
    let selected = s.selected;
    const hit = byCode.get(String(s.code).toUpperCase());
    const labHit = s.labCode && byCode.get(String(s.labCode).toUpperCase());
    const nameHit = byName.get(`${normTitle(s.name)}|${s.semesterNumber}`);
    if (hit) {
      notes.push('Already exists');
      selected = false;
    } else if (labHit) {
      notes.push(`Lab code already used by ${labHit.code}`);
      selected = false;
    } else if (nameHit) {
      notes.push(`Similar subject exists (${nameHit.code})`);
      selected = false;
    }
    return { ...s, notes, selected, exists: Boolean(hit) };
  });
};

export const toPayload = (s) => ({
  code: s.code,
  name: s.name,
  credits: s.credits,
  semesterNumber: s.semesterNumber,
  semester: s.semester,
  program: s.program,
  professionalElective: s.professionalElective,
  peGroupName: s.peGroupName,
  projectWork: s.projectWork,
  description: s.description,
  offeredTo: Array.isArray(s.offeredTo) ? s.offeredTo : [],
});
