import Subject from '../models/Subject.js';
import { knownCode, currentDept, deptFilter } from '../services/dept.js';

// @desc    Get all subjects
// @route   GET /api/subjects
// @access  Private
export const getSubjects = async (req, res, next) => {
  try {
    const subjects = await Subject.find().sort({ name: 1 }).lean();

    res.status(200).json({
      success: true,
      count: subjects.length,
      data: subjects,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single subject
// @route   GET /api/subjects/:id
// @access  Private
export const getSubject = async (req, res, next) => {
  try {
    const subject = await Subject.findById(req.params.id).lean();

    if (!subject) {
      return res.status(404).json({
        success: false,
        message: 'Subject not found',
      });
    }

    res.status(200).json({
      success: true,
      data: subject,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create new subject
// @route   POST /api/subjects
// @access  Private/Admin
export const createSubject = async (req, res, next) => {
  try {
    const subject = await Subject.create(req.body);

    res.status(201).json({
      success: true,
      data: subject,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update subject
// @route   PUT /api/subjects/:id
// @access  Private/Admin
export const updateSubject = async (req, res, next) => {
  try {
    const subject = await Subject.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });

    if (!subject) {
      return res.status(404).json({
        success: false,
        message: 'Subject not found',
      });
    }

    res.status(200).json({
      success: true,
      data: subject,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete subject
// @route   DELETE /api/subjects/:id
// @access  Private/Admin
export const deleteSubject = async (req, res, next) => {
  try {
    const subject = await Subject.findById(req.params.id);

    if (!subject) {
      return res.status(404).json({
        success: false,
        message: 'Subject not found',
      });
    }

    await subject.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Subject deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get distinct PE group names grouped by semester
// @route   GET /api/subjects/pe-groups
// @access  Private
export const getPeGroups = async (req, res, next) => {
  try {
    const peSubjects = await Subject.find({
      professionalElective: true,
      peGroupName: { $ne: '' },
    }).select('peGroupName semesterNumber semester').lean();

    // Group by semesterNumber
    const grouped = {};
    peSubjects.forEach((s) => {
      const key = s.semesterNumber || 'Uncategorized';
      if (!grouped[key]) grouped[key] = new Set();
      grouped[key].add(s.peGroupName);
    });

    // Convert sets to arrays
    const result = {};
    Object.entries(grouped).forEach(([sem, names]) => {
      result[sem] = Array.from(names).sort();
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create many subjects at once (bulk import from scheme PDF / Excel)
// @route   POST /api/subjects/bulk
// @body    { subjects: [{ code, name, credits, semesterNumber, semester, program,
//                         professionalElective, peGroupName, projectWork, description }] }
// @access  Private/Admin
// Existing codes are skipped (never overwritten); invalid rows are reported, valid rows saved.
export const bulkCreateSubjects = async (req, res, next) => {
  try {
    const { subjects } = req.body;
    if (!Array.isArray(subjects) || subjects.length === 0) {
      return res.status(400).json({ success: false, message: 'No subjects provided' });
    }
    if (subjects.length > 500) {
      return res.status(400).json({ success: false, message: 'Too many subjects in one import (max 500)' });
    }

    const pick = (s) => ({
      code: String(s.code || '').trim().toUpperCase(),
      name: String(s.name || '').trim(),
      description: s.description ? String(s.description).trim() : undefined,
      credits: s.credits === '' || s.credits == null ? undefined : Number(s.credits),
      semesterNumber: s.semesterNumber ? Number(s.semesterNumber) : undefined,
      semester: s.semester || (s.semesterNumber ? (Number(s.semesterNumber) % 2 ? 'Odd' : 'Even') : undefined),
      program: s.program,
      professionalElective: Boolean(s.professionalElective),
      peGroupName: s.professionalElective ? String(s.peGroupName || '').trim() : '',
      projectWork: Boolean(s.projectWork),
    });
    const cleaned = subjects.map(pick);

    const codes = cleaned.map((s) => s.code).filter(Boolean);
    const existing = new Set(
      (await Subject.find({ code: { $in: codes } }).select('code').lean()).map((s) => s.code)
    );

    const created = [];
    const skipped = [];
    const errors = [];
    const seen = new Set();

    for (const s of cleaned) {
      if (!s.code || !s.name) {
        errors.push({ code: s.code || '(none)', message: 'Code and name are required' });
        continue;
      }
      if (existing.has(s.code) || seen.has(s.code)) {
        skipped.push(s.code);
        continue;
      }
      seen.add(s.code);
      try {
        const doc = new Subject(s);
        await doc.validate();
        created.push(doc);
      } catch (err) {
        errors.push({ code: s.code, message: err.message });
      }
    }

    if (created.length > 0) {
      await Subject.insertMany(created, { ordered: false });
    }

    res.status(201).json({
      success: true,
      createdCount: created.length,
      skipped,
      errors,
      message: `${created.length} subject(s) added, ${skipped.length} already existed, ${errors.length} had errors.`,
    });
  } catch (error) {
    next(error);
  }
};

const otherDeptSubjects = (from, ids) =>
  Subject.find({ dept: deptFilter(from), ...(ids ? { _id: { $in: ids } } : {}) })
    .setOptions({ allDepts: true })
    .sort({ semesterNumber: 1, name: 1 })
    .lean();

// @desc    Subjects of another department, marked with the ones this department already has (by code)
// @route   GET /api/subjects/from/:dept
export const listFromDept = async (req, res, next) => {
  try {
    const from = knownCode(req.params.dept);
    if (!from) return res.status(404).json({ success: false, message: 'No such department' });
    if (from === currentDept()) return res.status(400).json({ success: false, message: 'That is this department' });
    const [theirs, mine] = await Promise.all([otherDeptSubjects(from), Subject.find().select('code').lean()]);
    const have = new Set(mine.map((s) => s.code));
    res.json({ success: true, data: theirs.map((s) => ({ _id: s._id, code: s.code, name: s.name, credits: s.credits, semesterNumber: s.semesterNumber, semester: s.semester, program: s.program, exists: have.has(s.code) })) });
  } catch (error) {
    next(error);
  }
};

// @desc    Copy chosen subjects of another department into this one (common courses). Codes this department already has are skipped.
// @route   POST /api/subjects/copy   body: { from: 'IT', ids: [subjectId, ...] }
export const copyFromDept = async (req, res, next) => {
  try {
    const from = knownCode(req.body.from);
    if (!from) return res.status(404).json({ success: false, message: 'No such department' });
    if (from === currentDept()) return res.status(400).json({ success: false, message: 'That is this department' });
    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
    if (!ids.length) return res.status(400).json({ success: false, message: 'Pick at least one subject' });
    const source = await otherDeptSubjects(from, ids);
    const have = new Set((await Subject.find({ code: { $in: source.map((s) => s.code) } }).select('code').lean()).map((s) => s.code));
    const fresh = source.filter((s) => !have.has(s.code)).map(({ _id, createdAt, updatedAt, __v, dept, ...rest }) => rest);
    if (fresh.length) await Subject.insertMany(fresh);
    res.json({ success: true, copied: fresh.length, skipped: source.length - fresh.length });
  } catch (error) {
    next(error);
  }
};
