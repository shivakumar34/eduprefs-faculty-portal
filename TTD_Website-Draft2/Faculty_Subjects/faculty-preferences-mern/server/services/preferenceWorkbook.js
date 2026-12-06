// Builds the "Faculty Preference Workbook" (Excel) used by the HOD for manual allocation.
// Pure function: takes plain data in, returns an exceljs Workbook (no database access).
//
// Sheets
//   Summary       - headline numbers, demand per subject, subjects nobody chose, pending faculty
//   Subject-wise  - for every subject: who chose it as 1st / 2nd / 3rd (/ other) preference
//   Faculty-wise  - for every faculty (and semester group): their 1st / 2nd / 3rd preference
//   Raw Data      - one row per (faculty, subject, rank) for filtering / pivoting
import ExcelJS from 'exceljs';
import { seniorityRank } from './autoAllocation.js';

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
const HEADER_FONT = { bold: true, color: { argb: 'FFFFFFFF' } };
const ALT_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F5FA' } };
const WARN_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };

export const isTeachingFaculty = (designation = '') => /professor/i.test(designation);

const ordinal = (n) => ({ 1: '1st', 2: '2nd', 3: '3rd' }[n] || `${n}th`);

const subjectType = (s) => {
  if (s.projectWork) return 'Project Work';
  if (s.professionalElective) return s.peGroupName ? `Prof. Elective (${s.peGroupName})` : 'Prof. Elective';
  return 'Core';
};

const subjectLabel = (s) => (s ? `${s.code} - ${s.name}` : '(deleted subject)');

const facultyLabel = (t) => `${t.fullName}${t.facultyId ? ` (${t.facultyId})` : ''}`;

const bySeniorityThenName = (a, b) =>
  seniorityRank(a.designation) - seniorityRank(b.designation) ||
  (a.fullName || '').localeCompare(b.fullName || '');

const styleHeader = (row) => {
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  row.height = 28;
};

const finishSheet = (ws, headerRowNumber, widths) => {
  ws.columns.forEach((col, i) => {
    col.width = widths[i] || 16;
  });
  ws.views = [{ state: 'frozen', ySplit: headerRowNumber }];
  ws.autoFilter = {
    from: { row: headerRowNumber, column: 1 },
    to: { row: headerRowNumber, column: ws.columnCount },
  };
  for (let r = headerRowNumber + 1; r <= ws.rowCount; r += 1) {
    const row = ws.getRow(r);
    row.alignment = { vertical: 'top', wrapText: true };
    if ((r - headerRowNumber) % 2 === 0) {
      row.eachCell({ includeEmpty: true }, (c) => {
        if (!c.fill || c.fill.type !== 'pattern') c.fill = ALT_FILL;
      });
    }
  }
};

export const buildPreferenceWorkbook = ({
  subjects,
  preferences,
  teachers,
  allocations = [],
  title = 'Faculty Preferences',
  academicYear = '',
  generatedAt = new Date(),
}) => {
  const subjectById = new Map(subjects.map((s) => [String(s._id), s]));
  const teacherById = new Map(teachers.map((t) => [String(t._id), t]));

  // ---- flatten preferences to (teacher, subject, rank, group) rows --------------------
  const rows = [];
  for (const pref of preferences) {
    const tid = String(pref.teacher?._id || pref.teacher);
    const teacher = teacherById.get(tid) || pref.teacher;
    if (!teacher || typeof teacher !== 'object' || !teacher.fullName) continue;
    for (const p of pref.preferences || []) {
      const subject = subjectById.get(String(p.subject?._id || p.subject));
      if (!subject) continue; // subject not part of this export (e.g. other form) or deleted
      rows.push({
        teacher,
        subject,
        rank: p.rank,
        program: p.program || subject.program,
        semester: subject.semesterNumber ?? p.semester ?? '',
        peGroupName: p.peGroupName || subject.peGroupName || '',
        submittedAt: pref.submittedAt,
      });
    }
  }

  const submittedIds = new Set(rows.map((r) => String(r.teacher._id)));
  const teachingFaculty = teachers
    .filter((t) => t.role !== 'admin' && (isTeachingFaculty(t.designation) || submittedIds.has(String(t._id))))
    .sort(bySeniorityThenName);
  const pending = teachingFaculty.filter((t) => !submittedIds.has(String(t._id)));

  const allocatedBySubject = new Map();
  for (const a of allocations) {
    const t = teacherById.get(String(a.teacher));
    if (!t) continue;
    const key = String(a.subject);
    allocatedBySubject.set(key, [...(allocatedBySubject.get(key) || []), t]);
  }

  const sortedSubjects = [...subjects].sort(
    (a, b) =>
      (a.program || '').localeCompare(b.program || '') ||
      (a.semesterNumber || 0) - (b.semesterNumber || 0) ||
      (a.name || '').localeCompare(b.name || '')
  );

  // per-subject buckets
  const bucket = new Map(sortedSubjects.map((s) => [String(s._id), { 1: [], 2: [], 3: [], other: [] }]));
  for (const r of rows) {
    const b = bucket.get(String(r.subject._id));
    (b[r.rank] && r.rank <= 3 ? b[r.rank] : b.other).push(r);
  }
  const names = (list) =>
    list
      .map((r) => r.teacher)
      .sort(bySeniorityThenName)
      .map(facultyLabel)
      .join('\n');
  const namesWithRank = (list) =>
    [...list]
      .sort((a, b) => a.rank - b.rank || bySeniorityThenName(a.teacher, b.teacher))
      .map((r) => `${facultyLabel(r.teacher)} [${ordinal(r.rank)}]`)
      .join('\n');

  const wb = new ExcelJS.Workbook();
  wb.creator = 'CBIT eSutra';
  wb.created = generatedAt;

  // ================= Summary =================
  const sum = wb.addWorksheet('Summary');
  sum.addRow([title]).font = { bold: true, size: 16 };
  sum.addRow([
    `Academic year: ${academicYear || '-'}   |   Generated: ${generatedAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`,
  ]);
  sum.addRow([]);
  const stat = (label, value) => {
    const r = sum.addRow([label, value]);
    r.getCell(1).font = { bold: true };
    return r;
  };
  const noPref = sortedSubjects.filter((s) => {
    const b = bucket.get(String(s._id));
    return b[1].length + b[2].length + b[3].length + b.other.length === 0;
  });
  stat('Faculty (teaching) in system', teachingFaculty.length);
  stat('Faculty who submitted preferences', teachingFaculty.length - pending.length);
  stat('Faculty yet to submit', pending.length);
  stat('Subjects in this export', sortedSubjects.length);
  stat('Subjects with at least one preference', sortedSubjects.length - noPref.length);
  const nobodyRow = stat('Subjects nobody has chosen', noPref.length);
  if (noPref.length) nobodyRow.getCell(2).fill = WARN_FILL;
  stat('Total preference entries', rows.length);
  sum.addRow([]);

  sum.addRow(['SUBJECT DEMAND (most 1st preferences first)']).font = { bold: true, size: 12 };
  const demandHeaderRow = sum.rowCount + 1;
  styleHeader(
    sum.addRow(['Code', 'Subject', 'Program', 'Sem', '1st pref', '2nd pref', '3rd pref', 'Other', 'Total', 'Allocated'])
  );
  [...sortedSubjects]
    .sort((a, b) => {
      const ba = bucket.get(String(a._id));
      const bb = bucket.get(String(b._id));
      return bb[1].length - ba[1].length || bb[2].length - ba[2].length || bb[3].length - ba[3].length;
    })
    .forEach((s) => {
      const b = bucket.get(String(s._id));
      const total = b[1].length + b[2].length + b[3].length + b.other.length;
      const row = sum.addRow([
        s.code,
        s.name,
        s.program,
        s.semesterNumber ?? '',
        b[1].length,
        b[2].length,
        b[3].length,
        b.other.length,
        total,
        (allocatedBySubject.get(String(s._id)) || []).map((t) => t.fullName).join(', '),
      ]);
      if (total === 0) row.eachCell((c) => (c.fill = WARN_FILL));
    });
  sum.addRow([]);

  sum.addRow(['FACULTY YET TO SUBMIT']).font = { bold: true, size: 12 };
  if (pending.length === 0) sum.addRow(['None - everyone has submitted']);
  pending.forEach((t) => sum.addRow([t.facultyId || '', t.fullName, t.designation || '', t.email || '']));
  sum.columns.forEach((c, i) => (c.width = [34, 46, 14, 8, 10, 10, 10, 8, 8, 34][i] || 12));
  sum.views = [{ state: 'normal' }];
  void demandHeaderRow;

  // ================= Subject-wise =================
  const sw = wb.addWorksheet('Subject-wise');
  styleHeader(
    sw.addRow([
      'S.No', 'Code', 'Subject', 'Program', 'Sem', 'Type', 'Offered to',
      '1st Preference', '2nd Preference', '3rd Preference', 'Other (4th+)',
      'Total opted', 'Currently allocated', 'Final allocation (fill)',
    ])
  );
  sortedSubjects.forEach((s, i) => {
    const b = bucket.get(String(s._id));
    sw.addRow([
      i + 1, s.code, s.name, s.program, s.semesterNumber ?? '', subjectType(s),
      (s.offeredTo || []).join(', '),
      names(b[1]), names(b[2]), names(b[3]), namesWithRank(b.other),
      b[1].length + b[2].length + b[3].length + b.other.length,
      (allocatedBySubject.get(String(s._id)) || []).map(facultyLabel).join('\n'),
      '',
    ]);
  });
  finishSheet(sw, 1, [6, 12, 36, 12, 6, 18, 16, 34, 34, 34, 28, 11, 30, 26]);

  // ================= Faculty-wise =================
  const fw = wb.addWorksheet('Faculty-wise');
  styleHeader(
    fw.addRow([
      'S.No', 'Faculty ID', 'Faculty name', 'Designation', 'Program', 'Sem', 'Group',
      '1st Preference', '2nd Preference', '3rd Preference', 'Other (4th+)', 'Submitted on',
    ])
  );
  let sno = 0;
  for (const t of teachingFaculty) {
    const mine = rows.filter((r) => String(r.teacher._id) === String(t._id));
    if (mine.length === 0) {
      sno += 1;
      const row = fw.addRow([sno, t.facultyId || '', t.fullName, t.designation || '', '', '', '', 'Not submitted', '', '', '', '']);
      row.eachCell((c) => (c.fill = WARN_FILL));
      continue;
    }
    const groups = new Map();
    for (const r of mine) {
      const key = `${r.program}|${r.semester}|${r.peGroupName}`;
      groups.set(key, [...(groups.get(key) || []), r]);
    }
    const ordered = [...groups.values()].sort(
      (a, b) =>
        String(a[0].program).localeCompare(String(b[0].program)) ||
        Number(a[0].semester || 0) - Number(b[0].semester || 0) ||
        String(a[0].peGroupName).localeCompare(String(b[0].peGroupName))
    );
    for (const g of ordered) {
      sno += 1;
      const at = (rank) =>
        g.filter((r) => r.rank === rank).map((r) => subjectLabel(r.subject)).join('\n');
      const other = g
        .filter((r) => r.rank > 3)
        .sort((a, b) => a.rank - b.rank)
        .map((r) => `${subjectLabel(r.subject)} [${ordinal(r.rank)}]`)
        .join('\n');
      const when = g[0].submittedAt ? new Date(g[0].submittedAt) : null;
      fw.addRow([
        sno, t.facultyId || '', t.fullName, t.designation || '',
        g[0].program, g[0].semester, g[0].peGroupName || '',
        at(1), at(2), at(3), other,
        when ? when.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '',
      ]);
    }
  }
  finishSheet(fw, 1, [6, 12, 28, 20, 14, 6, 14, 38, 38, 38, 30, 14]);

  // ================= Raw data =================
  const raw = wb.addWorksheet('Raw Data');
  styleHeader(raw.addRow(['Faculty ID', 'Faculty name', 'Designation', 'Program', 'Sem', 'Rank', 'Subject code', 'Subject', 'Submitted on']));
  [...rows]
    .sort(
      (a, b) =>
        bySeniorityThenName(a.teacher, b.teacher) ||
        String(a.program).localeCompare(String(b.program)) ||
        Number(a.semester || 0) - Number(b.semester || 0) ||
        a.rank - b.rank
    )
    .forEach((r) =>
      raw.addRow([
        r.teacher.facultyId || '', r.teacher.fullName, r.teacher.designation || '',
        r.program, r.semester, r.rank, r.subject.code, r.subject.name,
        r.submittedAt ? new Date(r.submittedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '',
      ])
    );
  finishSheet(raw, 1, [12, 28, 20, 16, 6, 6, 14, 44, 14]);

  return wb;
};
