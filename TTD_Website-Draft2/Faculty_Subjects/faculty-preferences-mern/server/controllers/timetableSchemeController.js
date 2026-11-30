import multer from 'multer';
import * as XLSX from 'xlsx';
import Subject from '../models/Subject.js';
import TimetableSlot from '../models/TimetableSlot.js';
import TimetableScheme from '../models/TimetableScheme.js';
import { SCHEMES, schemeFor, setSchemeOverrides, isUploaded } from '../services/timetableScheme.js';
import { pdfToLines } from '../services/schemePdf.js';
import { parseSchemeLines, parseSchemeRows, SHEET_COLUMNS } from '../services/schemeParser.js';
import { planSchemeImport, cleanSchemeInput, schemeSheetRows } from '../services/schemeImport.js';

// Classes of the department (BE II-VIII, M.Tech I-IV). A scheme can be kept for any of them.
export const SCHEME_CLASSES = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'M.Tech I', 'M.Tech II', 'M.Tech III', 'M.Tech IV'];

// Uploaded schemes live in the database; every server instance keeps a copy for a few seconds.
let loadedAt = 0;
export const refreshSchemes = async (req, res, next) => {
  try {
    if (Date.now() - loadedAt > 15000) {
      setSchemeOverrides(await TimetableScheme.find().lean());
      loadedAt = Date.now();
    }
    next();
  } catch (e) {
    next(e);
  }
};
const reload = async () => {
  setSchemeOverrides(await TimetableScheme.find().lean());
  loadedAt = Date.now();
};

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } }).single('file');
export const uploadSchemeFile = (req, res, next) =>
  upload(req, res, (err) =>
    err ? res.status(400).json({ success: false, message: err.code === 'LIMIT_FILE_SIZE' ? 'The file is larger than 8 MB' : err.message }) : next()
  );

// @desc   Every class with the scheme now in use (uploaded, built-in or none)
// @route  GET /api/timetable/scheme/all  (admin)
export const listSchemes = async (req, res, next) => {
  try {
    const docs = new Map((await TimetableScheme.find().select('semKey updatedAt fileName source').lean()).map((d) => [d.semKey, d]));
    const data = SCHEME_CLASSES.map((semKey) => {
      const s = schemeFor(semKey);
      const d = docs.get(semKey);
      return {
        semKey,
        regulation: s?.regulation || '',
        courses: s?.courses.length || 0,
        source: d ? 'uploaded' : SCHEMES[semKey] ? 'built-in' : 'none',
        builtIn: !!SCHEMES[semKey],
        updatedAt: d?.updatedAt || null,
        fileName: d?.fileName || '',
      };
    });
    res.json({ success: true, data });
  } catch (e) {
    next(e);
  }
};

// @desc   Read an uploaded scheme (PDF / Excel / CSV) and show what it holds, nothing is saved yet
// @route  POST /api/timetable/scheme/preview  multipart field "file"  (admin)
export const previewScheme = async (req, res, next) => {
  try {
    const f = req.file;
    if (!f) return res.status(400).json({ success: false, message: 'Choose a file to upload' });
    const ext = String(f.originalname.split('.').pop() || '').toLowerCase();
    let parsed;
    if (ext === 'pdf') {
      const lines = await pdfToLines(f.buffer);
      if (!lines.length) return res.status(422).json({ success: false, message: 'No text found in this PDF (a scanned picture?). Upload the Excel template instead.' });
      parsed = parseSchemeLines(lines);
    } else if (['xlsx', 'xls', 'csv'].includes(ext)) {
      const wb = XLSX.read(f.buffer, { type: 'buffer' });
      const rows = wb.SheetNames.flatMap((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: '' }));
      parsed = parseSchemeRows(rows);
    } else {
      return res.status(400).json({ success: false, message: 'Upload a PDF, Excel (.xlsx) or CSV file' });
    }
    const real = parsed.sems.filter((s) => s.semKey);
    if (!real.length) {
      return res.status(422).json({
        success: false,
        message: parsed.sems.flatMap((s) => s.warnings)[0] || 'No semester scheme found in this file. Check that it has the course table, or use the Excel template.',
      });
    }
    const subjects = await Subject.find().select('name code shortName').lean();
    const plan = planSchemeImport({ sems: real }, { existing: (k) => schemeFor(k), subjects });
    const sems = plan.sems.map((s) => ({ ...s, allowed: SCHEME_CLASSES.includes(s.semKey) }));
    const extra = parsed.sems.filter((s) => !s.semKey).flatMap((s) => s.warnings);
    res.json({ success: true, fileName: f.originalname, source: ext === 'pdf' ? 'pdf' : 'excel', data: sems, warnings: extra });
  } catch (e) {
    next(e);
  }
};

// @desc   Save the checked scheme(s); each replaces the scheme of its class
// @route  POST /api/timetable/scheme/commit  body { sems[], fileName, source }  (admin)
export const commitScheme = async (req, res, next) => {
  try {
    const { docs, errors } = cleanSchemeInput(req.body.sems, SCHEME_CLASSES);
    if (errors.length) return res.status(400).json({ success: false, message: errors.join('. '), errors });
    const source = ['pdf', 'excel'].includes(req.body.source) ? req.body.source : 'manual';
    const fileName = String(req.body.fileName || '').slice(0, 200);
    for (const d of docs) {
      await TimetableScheme.findOneAndUpdate({ semKey: d.semKey }, { ...d, source, fileName, updatedBy: req.user._id }, { upsert: true, new: true, setDefaultsOnInsert: true });
    }
    await reload();
    // slots already placed whose course is no longer in the scheme keep printing as they were; tell the admin
    const orphan = [];
    for (const d of docs) {
      const codes = d.courses.map((c) => c.code);
      const n = await TimetableSlot.countDocuments({ semKey: d.semKey, courseCode: { $exists: true, $nin: [...codes, '', null] } });
      if (n) orphan.push({ semKey: d.semKey, slots: n });
    }
    res.json({ success: true, saved: docs.map((d) => ({ semKey: d.semKey, courses: d.courses.length })), orphan });
  } catch (e) {
    next(e);
  }
};

// @desc   Go back to the built-in scheme of a class
// @route  DELETE /api/timetable/scheme/:semKey  (admin)
export const resetScheme = async (req, res, next) => {
  try {
    const semKey = String(req.params.semKey || '');
    if (!SCHEME_CLASSES.includes(semKey)) return res.status(400).json({ success: false, message: 'Unknown class' });
    await TimetableScheme.deleteOne({ semKey });
    await reload();
    res.json({ success: true, builtIn: !!SCHEMES[semKey], uploaded: isUploaded(semKey) });
  } catch (e) {
    next(e);
  }
};

// @desc   Excel template filled with the schemes now in use: edit it and upload it again
// @route  GET /api/timetable/scheme/template  (admin)
export const schemeTemplate = async (req, res, next) => {
  try {
    const entries = SCHEME_CLASSES.map((semKey) => ({ semKey, scheme: schemeFor(semKey) })).filter((e) => e.scheme);
    const rows = schemeSheetRows(entries);
    const ws = XLSX.utils.json_to_sheet(rows, { header: SHEET_COLUMNS });
    ws['!cols'] = [8, 9, 11, 12, 46, 14, 9, 14, 34, 14, 9].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Scheme');
    const help = [
      ['How to fill'],
      ['One row per course. Program: BE or M.Tech. Semester: II, IV, VI ... Type: core, pe (professional/program elective), oe (open elective), lab, project.'],
      ['Electives need Elective Group (PE-I, PE-3, OE-2 ...); Group Title is the full name printed under the timetable. A lab of an elective group takes the same group with Type lab.'],
      ['Short Name is printed in the timetable grid. Leave it empty to get one made from the initials.'],
      ['Courses without contact hours (up-skill certificates) are not needed.'],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(help), 'Help');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="scheme-template.xlsx"');
    res.send(buffer);
  } catch (e) {
    next(e);
  }
};
