// Allocation sheet (Excel) support for manual allocation by the HOD.
//
//   buildAllocationTemplate(...)  -> exceljs Workbook: one row per faculty, subject columns
//                                    grouped by program + semester, each cell a dropdown that only
//                                    offers the subjects of that group. Existing allocations are pre-filled.
//   planAllocationImport(...)     -> validates the uploaded rows and works out exactly what would change
//                                    (add / remove / unchanged) plus warnings. Pure: no database access.
//
// Both are used by the preview and commit endpoints, so what the admin reviews is what gets saved.
import ExcelJS from 'exceljs';
import { seniorityRank } from './autoAllocation.js';
import { isTeachingFaculty } from './preferenceWorkbook.js';

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
const HEADER_FONT = { bold: true, color: { argb: 'FFFFFFFF' } };
const GROUP_FILLS = ['FF2E75B6', 'FF548235', 'FFC55A11', 'FF7030A0', 'FF1F7A8C', 'FF9C5700'];
const FIXED_COLUMNS = ['Faculty ID', 'Faculty name', 'Email', 'Designation'];
const FIRST_DATA_ROW = 3;

export const subjectLabel = (s) => `${s.code} - ${s.name}`;
const extraLabel = (s) => `${s.code} - ${s.name} (${s.program} Sem ${s.semesterNumber ?? '?'})`;

// "22ITE01 - Data Mining" -> "22ITE01"
export const codeFromCell = (text) => {
  const m = String(text ?? '').trim().match(/^([A-Za-z0-9]+)/);
  return m ? m[1].toUpperCase() : '';
};

const programOrder = (p) => (p === 'M.Tech' ? 1 : 0);

// Groups subjects by program + semester number, in a stable, readable order.
export const groupSubjects = (subjects) => {
  const map = new Map();
  for (const s of subjects) {
    const key = `${s.program}|${s.semesterNumber ?? 0}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        program: s.program,
        semesterNumber: s.semesterNumber ?? 0,
        title: `${s.program} - Sem ${s.semesterNumber ?? '?'}`,
        subjects: [],
      });
    }
    map.get(key).subjects.push(s);
  }
  const groups = [...map.values()];
  groups.sort((a, b) => programOrder(a.program) - programOrder(b.program) || a.semesterNumber - b.semesterNumber);
  groups.forEach((g) => g.subjects.sort((a, b) => a.code.localeCompare(b.code)));
  return groups;
};

const colName = (n) => {
  let s = '';
  let x = n;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
};

export const buildAllocationTemplate = ({
  subjects,
  teachers,
  allocations = [],
  formName = '',
  academicYear = '',
  slotsPerGroup = 3,
  extraSubjects = [],
}) => {
  const groups = groupSubjects(subjects);
  const extraIds = new Set(extraSubjects.map((s) => String(s._id)));
  if (extraSubjects.length) {
    groups.push({
      key: 'extra',
      program: '',
      semesterNumber: 99,
      title: 'Other subjects (not in form)',
      subjects: [...extraSubjects].sort(
        (a, b) => programOrder(a.program) - programOrder(b.program) || (a.semesterNumber || 0) - (b.semesterNumber || 0) || a.code.localeCompare(b.code)
      ),
    });
  }
  const faculty = teachers
    .filter((t) => isTeachingFaculty(t.designation))
    .sort(
      (a, b) =>
        seniorityRank(a.designation) - seniorityRank(b.designation) ||
        (a.fullName || '').localeCompare(b.fullName || '')
    );

  const subjectById = new Map([...subjects, ...extraSubjects].map((s) => [String(s._id), s]));
  const groupOf = (s) =>
    extraIds.has(String(s._id))
      ? groups.find((g) => g.key === 'extra')
      : groups.find((g) => g.key === `${s.program}|${s.semesterNumber ?? 0}`);

  // existing allocations per teacher per group (so the sheet starts from the current state)
  const existing = new Map(); // teacherId -> groupKey -> [subject]
  let maxInGroup = 0;
  for (const a of allocations) {
    const s = subjectById.get(String(a.subject?._id || a.subject));
    if (!s) continue;
    const tid = String(a.teacher?._id || a.teacher);
    const g = groupOf(s);
    if (!existing.has(tid)) existing.set(tid, new Map());
    const per = existing.get(tid);
    if (!per.has(g.key)) per.set(g.key, []);
    per.get(g.key).push(s);
    maxInGroup = Math.max(maxInGroup, per.get(g.key).length);
  }
  const slots = Math.max(slotsPerGroup, maxInGroup);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'EduPrefs';

  // ---------- Subject list (also feeds the dropdowns) ----------
  const lists = wb.addWorksheet('Subject list');
  groups.forEach((g, gi) => {
    const c = gi + 1;
    const head = lists.getCell(1, c);
    head.value = g.title;
    head.fill = HEADER_FILL;
    head.font = HEADER_FONT;
    g.subjects.forEach((s, i) => {
      lists.getCell(i + 2, c).value = g.key === 'extra' ? extraLabel(s) : subjectLabel(s);
    });
    lists.getColumn(c).width = 52;
    g.range = `'Subject list'!$${colName(c)}$2:$${colName(c)}$${Math.max(2, g.subjects.length + 1)}`;
  });
  lists.views = [{ state: 'frozen', ySplit: 1 }];

  // ---------- Allocation sheet ----------
  const ws = wb.addWorksheet('Allocation', { views: [{ state: 'frozen', xSplit: 2, ySplit: 2 }] });
  FIXED_COLUMNS.forEach((h, i) => {
    ws.mergeCells(1, i + 1, 2, i + 1);
    ws.getCell(1, i + 1).value = h;
  });
  let col = FIXED_COLUMNS.length + 1;
  const groupColumns = [];
  groups.forEach((g, gi) => {
    const start = col;
    ws.mergeCells(1, start, 1, start + slots - 1);
    ws.getCell(1, start).value = g.title;
    ws.getCell(1, start).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GROUP_FILLS[gi % GROUP_FILLS.length] } };
    for (let k = 0; k < slots; k += 1) {
      ws.getCell(2, start + k).value = `Subject ${k + 1}`;
      ws.getColumn(start + k).width = 34;
    }
    groupColumns.push({ group: g, start });
    col += slots;
  });
  [1, 2].forEach((r) =>
    ws.getRow(r).eachCell((cell) => {
      if (!cell.fill || cell.fill.pattern !== 'solid') cell.fill = HEADER_FILL;
      cell.font = HEADER_FONT;
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    })
  );
  [14, 30, 34, 22].forEach((w, i) => (ws.getColumn(i + 1).width = w));

  faculty.forEach((t, i) => {
    const r = FIRST_DATA_ROW + i;
    ws.getCell(r, 1).value = t.facultyId || '';
    ws.getCell(r, 2).value = t.fullName;
    ws.getCell(r, 3).value = t.email || '';
    ws.getCell(r, 4).value = t.designation || '';
    for (let c = 1; c <= 4; c += 1) ws.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F5FA' } };
    const per = existing.get(String(t._id));
    groupColumns.forEach(({ group, start }) => {
      const cur = per?.get(group.key) || [];
      for (let k = 0; k < slots; k += 1) {
        const cell = ws.getCell(r, start + k);
        if (cur[k]) cell.value = group.key === 'extra' ? extraLabel(cur[k]) : subjectLabel(cur[k]);
        cell.dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: [group.range],
          showErrorMessage: true,
          errorStyle: 'stop',
          errorTitle: 'Not in this list',
          error: `Pick a subject from the dropdown (${group.title}).`,
        };
      }
    });
  });

  // ---------- Instructions ----------
  const info = wb.addWorksheet('Instructions');
  [
    [`Allocation sheet - ${formName}`.trim()],
    [academicYear ? `Academic year ${academicYear}` : ''],
    [''],
    ['How to fill'],
    ['1. Go to the "Allocation" sheet. Each row is one faculty member.'],
    ['2. Subject columns are grouped by program and semester. Click a cell and choose the subject from the dropdown.'],
    ['   Subjects added by the HOD that are not in the preference form are in the last group, "Other subjects (not in form)". A subject must already exist in the Subjects page (add it there first if it is new).'],
    ['3. A faculty can have as many subjects as needed (use Subject 1, Subject 2, ... in any group). Leave unused cells empty.'],
    ['4. Do not change the first four columns (Faculty ID, name, email, designation) - they identify the faculty.'],
    ['5. Upload this file on the Allocate Subjects page. You will see a preview first; nothing is saved until you confirm.'],
    [''],
    ['Note: the sheet starts with the current allocations. Clearing a cell and uploading removes that allocation (shown in red in the preview).'],
  ].forEach((r) => info.addRow(r));
  info.getColumn(1).width = 120;
  info.getRow(1).font = { bold: true, size: 14 };
  info.getRow(4).font = { bold: true };

  wb.views = [{ activeTab: 1 }];
  return wb;
};

// ------------------------------------------------------------------------------------------------

const norm = (x) => String(x ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * rows: [{ row, facultyId, email, name, entries: ['22ITE01 - Data Mining', ...] }]
 * subjects: subjects of the form (with _id, code, name, credits, semesterNumber, program)
 * teachers: all teacher users
 * existingAllocations: allocations of the academic year ({ _id, subject, teacher })
 * form: { teachersPerSubject, maxSubjectsPerTeacher }
 */
export const planAllocationImport = ({ rows, subjects: formSubjects, extraSubjects = [], teachers, existingAllocations, form = {} }) => {
  const errors = [];
  const warnings = [];
  const subjects = [...formSubjects, ...extraSubjects]; // everything that may be allocated
  const extraIds = new Set(extraSubjects.map((s) => String(s._id)));
  const subjectByCode = new Map(subjects.map((s) => [String(s.code).toUpperCase(), s]));
  const formSubjectIds = new Set(subjects.map((s) => String(s._id)));

  const byEmail = new Map();
  const byFacultyId = new Map();
  const byName = new Map();
  for (const t of teachers) {
    if (t.email) byEmail.set(norm(t.email), t);
    if (t.facultyId) byFacultyId.set(String(t.facultyId).trim().toUpperCase(), t);
    if (t.fullName) byName.set(norm(t.fullName), t);
  }

  // existing allocations restricted to this form's subjects
  const existingByTeacher = new Map(); // teacherId -> Map(subjectId -> allocationId)
  for (const a of existingAllocations) {
    const sid = String(a.subject?._id || a.subject);
    if (!formSubjectIds.has(sid)) continue;
    const tid = String(a.teacher?._id || a.teacher);
    if (!existingByTeacher.has(tid)) existingByTeacher.set(tid, new Map());
    existingByTeacher.get(tid).set(sid, String(a._id));
  }

  const add = [];
  const remove = [];
  let unchanged = 0;
  const perFaculty = [];
  const desiredByTeacher = new Map();
  const seenTeachers = new Set();

  for (const r of rows) {
    const entries = (r.entries || []).map((e) => String(e ?? '').trim()).filter(Boolean);
    const hasIdentity = Boolean(String(r.email || '').trim() || String(r.facultyId || '').trim() || String(r.name || '').trim());
    if (!hasIdentity && entries.length === 0) continue; // empty row

    const t =
      (r.email && byEmail.get(norm(r.email))) ||
      (r.facultyId && byFacultyId.get(String(r.facultyId).trim().toUpperCase())) ||
      (r.name && byName.get(norm(r.name))) ||
      null;
    if (!t) {
      errors.push({ row: r.row, message: `Faculty not found: ${r.name || r.email || r.facultyId || '(blank)'}` });
      continue;
    }
    const tid = String(t._id);
    if (seenTeachers.has(tid)) {
      errors.push({ row: r.row, message: `${t.fullName} appears more than once in the sheet` });
      continue;
    }
    seenTeachers.add(tid);

    const desired = new Map(); // subjectId -> subject
    let rowOk = true;
    for (const raw of entries) {
      const code = codeFromCell(raw);
      const s = subjectByCode.get(code);
      if (!s) {
        errors.push({ row: r.row, message: `${t.fullName}: "${raw}" is not a known subject (add it on the Subjects page first)` });
        rowOk = false;
        continue;
      }
      if (desired.has(String(s._id))) {
        warnings.push({ row: r.row, message: `${t.fullName}: ${s.code} listed twice (counted once)` });
        continue;
      }
      desired.set(String(s._id), s);
      if (extraIds.has(String(s._id)) && !(existingByTeacher.get(String(t._id))?.has(String(s._id)))) {
        warnings.push({ row: r.row, message: `${t.fullName}: ${s.code} is not in this preference form (added by HOD)` });
      }
    }
    if (!rowOk) continue;

    desiredByTeacher.set(tid, desired);
    const cur = existingByTeacher.get(tid) || new Map();
    const added = [];
    const removed = [];
    for (const [sid, s] of desired) {
      if (cur.has(sid)) unchanged += 1;
      else {
        add.push({ teacherId: tid, subjectId: sid });
        added.push(s);
      }
    }
    for (const [sid, allocId] of cur) {
      if (!desired.has(sid)) {
        const s = subjects.find((x) => String(x._id) === sid);
        remove.push({ allocationId: allocId, teacherId: tid, subjectId: sid });
        removed.push(s);
      }
    }
    perFaculty.push({
      teacherId: tid,
      name: t.fullName,
      facultyId: t.facultyId || '',
      subjects: [...desired.values()].map((s) => ({ code: s.code, name: s.name, credits: s.credits })),
      credits: [...desired.values()].reduce((n, s) => n + (Number(s.credits) || 0), 0),
      added: added.map((s) => s.code),
      removed: removed.filter(Boolean).map((s) => s.code),
    });
    const max = Number(form.maxSubjectsPerTeacher) || 0;
    if (max && desired.size > max) {
      warnings.push({ row: r.row, message: `${t.fullName} has ${desired.size} subjects (form limit per faculty is ${max})` });
    }
  }

  // result per subject after the import
  const finalCount = new Map(subjects.map((s) => [String(s._id), 0]));
  const formList = formSubjects;
  for (const [tid, cur] of existingByTeacher) {
    if (desiredByTeacher.has(tid)) continue; // replaced by the sheet
    for (const sid of cur.keys()) finalCount.set(sid, (finalCount.get(sid) || 0) + 1);
  }
  for (const desired of desiredByTeacher.values()) {
    for (const sid of desired.keys()) finalCount.set(sid, (finalCount.get(sid) || 0) + 1);
  }
  const need = Number(form.teachersPerSubject) || 1;
  const uncovered = [];
  for (const s of formList) {
    const n = finalCount.get(String(s._id)) || 0;
    if (n === 0) uncovered.push({ code: s.code, name: s.name, semesterNumber: s.semesterNumber, program: s.program });
    else if (n > need) warnings.push({ message: `${s.code} - ${s.name} has ${n} faculty (form expects ${need})` });
  }

  return {
    errors,
    warnings,
    add,
    remove,
    perFaculty,
    uncovered,
    totals: { faculty: perFaculty.length, add: add.length, remove: remove.length, unchanged },
  };
};
