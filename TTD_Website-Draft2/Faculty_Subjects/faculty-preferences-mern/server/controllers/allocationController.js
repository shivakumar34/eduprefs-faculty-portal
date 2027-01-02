import Allocation from '../models/Allocation.js';
import Subject from '../models/Subject.js';
import Preference from '../models/Preference.js';
import PreferenceForm from '../models/PreferenceForm.js';
import { getAcademicYear } from '../utils/academicYear.js';
import { computeAllocations } from '../services/autoAllocation.js';
import User from '../models/User.js';
import { inDept } from '../services/dept.js';
import { buildAllocationReport } from '../services/allocationReport.js';
import { buildAllocationTemplate, planAllocationImport } from '../services/allocationSheet.js';

// @desc    Get all allocations
// @route   GET /api/allocations
// @access  Private/Admin
export const getAllocations = async (req, res, next) => {
  try {
    const { academicYear } = req.query;
    const filter = academicYear ? { academicYear } : {};

    const allocations = await Allocation.find(filter)
      .populate('subject', 'name code credits semester semesterNumber program professionalElective peGroupName projectWork')
      .populate('teacher', 'fullName email department designation facultyId')
      .populate('allocatedBy', 'fullName email')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: allocations.length,
      data: allocations,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get teacher's allocated subjects
// @route   GET /api/allocations/my-subjects
// @access  Private/Teacher
export const getMyAllocations = async (req, res, next) => {
  try {
    const allocations = await Allocation.find({ teacher: req.user.id, published: { $ne: false } })
      .populate('subject', 'name code credits semester semesterNumber program description professionalElective peGroupName projectWork')
      .populate('allocatedBy', 'fullName')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: allocations.length,
      data: allocations,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get subjects with preference rankings (for allocation)
// @route   GET /api/allocations/subjects-preferences
// @access  Private/Admin
export const getSubjectsWithPreferences = async (req, res, next) => {
  try {
    const subjects = await Subject.find().sort({ program: 1, name: 1 }).lean();
    const preferences = await Preference.find()
      .populate('teacher', 'fullName email department designation facultyId')
      .populate('preferences.subject')
      .lean();

    const subjectsWithPreferences = subjects.map((subject) => {
      const teacherPreferences = [];

      preferences.forEach((pref) => {
        pref.preferences.forEach((p) => {
          if (p.subject._id.toString() === subject._id.toString()) {
            teacherPreferences.push({
              teacher: pref.teacher,
              rank: p.rank,
              program: p.program,
            });
          }
        });
      });

      // Sort by rank (1, 2, 3)
      teacherPreferences.sort((a, b) => a.rank - b.rank);

      return {
        ...subject,
        teacherPreferences,
      };
    });

    res.status(200).json({
      success: true,
      data: subjectsWithPreferences,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Allocate subjects to teachers
// @route   POST /api/allocations/allocate
// @access  Private/Admin
export const allocateSubjects = async (req, res, next) => {
  try {
    const { allocations, academicYear } = req.body;
    const year = academicYear || getAcademicYear();

    if (!allocations || allocations.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No allocations provided',
      });
    }

    const existing = await Allocation.find({ academicYear: year });

    // Removed logic that required all subjects to be allocated simultaneously

    const seenSubjects = new Set();
    for (const alloc of allocations) {
      if (!alloc.subjectId || !alloc.teacherId) {
        return res.status(400).json({
          success: false,
          message: 'Each allocation must include subjectId and teacherId',
        });
      }
      const subjectId = String(alloc.subjectId);
      if (seenSubjects.has(subjectId)) {
        return res.status(400).json({
          success: false,
          message: 'Each subject can only be allocated once per academic year',
        });
      }
      if (existing.some((e) => String(e.subject) === subjectId)) {
        return res.status(409).json({
          success: false,
          message: 'Cannot change subjects that are already allocated for this academic year',
        });
      }
      seenSubjects.add(subjectId);
    }

    // Create new allocations
    const allocationPromises = allocations.map((alloc) =>
      Allocation.create({
        subject: alloc.subjectId,
        teacher: alloc.teacherId,
        allocatedBy: req.user.id,
        academicYear: year,
      })
    );

    await Promise.all(allocationPromises);

    // Fetch and return all allocations
    const savedAllocations = await Allocation.find({ academicYear: year })
      .populate('subject', 'name code credits semester semesterNumber program professionalElective peGroupName projectWork')
      .populate('teacher', 'fullName email department designation facultyId')
      .populate('allocatedBy', 'fullName')
      .lean();

    res.status(201).json({
      success: true,
      data: savedAllocations,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Manually allocate a teacher to a subject (supports multiple teachers per subject)
// @route   POST /api/allocations/allocate-manual
// @access  Private/Admin
export const allocateManual = async (req, res, next) => {
  try {
    const { subjectId, teacherId, academicYear, published } = req.body;
    const year = academicYear || getAcademicYear();

    if (!subjectId || !teacherId) {
      return res.status(400).json({
        success: false,
        message: 'subjectId and teacherId are required',
      });
    }

    // Check if THIS specific teacher is already allocated to THIS subject
    const existing = await Allocation.findOne({ subject: subjectId, teacher: teacherId, academicYear: year });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'This teacher is already allocated to this subject',
      });
    }

    const allocation = await Allocation.create({
      subject: subjectId,
      teacher: teacherId,
      allocatedBy: req.user._id,
      academicYear: year,
      ...(published === true ? { published: true } : {}), // direct assignment in a department without preference forms is visible at once
    });

    res.status(201).json({
      success: true,
      data: allocation,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Automatic allocation based on preferences
// @route   POST /api/allocations/auto-allocate/:formId
// @body    { academicYear?, dryRun?: boolean, overwrite?: boolean }
//          dryRun    - return the proposed allocation without saving anything
//          overwrite - discard existing allocations of this form's subjects (this academic
//                      year only) and allocate from scratch. Default: keep them.
// @access  Private/Admin
export const autoAllocate = async (req, res, next) => {
  try {
    const { formId } = req.params;
    const year = req.body.academicYear || getAcademicYear();
    const dryRun = req.body.dryRun === true;
    const overwrite = req.body.overwrite === true;

    const form = await PreferenceForm.findById(formId);
    if (!form) {
      return res.status(404).json({ success: false, message: 'Preference form not found' });
    }

    const subjectIds = form.subjects.flatMap((s) => s.subjectIds.map((id) => id._id || id));
    const subjects = await Subject.find({ _id: { $in: subjectIds } }).lean();

    const preferences = await Preference.find({ 'preferences.subject': { $in: subjectIds } })
      .populate('teacher', 'fullName facultyId email designation role')
      .lean();

    if (preferences.length === 0) {
      return res.status(400).json({ success: false, message: 'No preferences found for this form' });
    }

    const existingAllocations = overwrite
      ? []
      : await Allocation.find({ subject: { $in: subjectIds }, academicYear: year }).lean();

    const { assignments, unallocatedSubjectIds } = computeAllocations({
      subjects,
      preferences: preferences.filter((p) => p.teacher && p.teacher.role !== 'admin'),
      existingAllocations,
      teachersPerSubject: form.teachersPerSubject || 1,
      maxSubjectsPerTeacher: form.maxSubjectsPerTeacher || 1,
    });

    const subjectMap = new Map(subjects.map((s) => [String(s._id), s]));
    const teacherMap = new Map(preferences.map((p) => [String(p.teacher._id), p.teacher]));
    const describe = (a) => ({
      subject: subjectMap.get(a.subject),
      teacher: teacherMap.get(a.teacher),
      rank: a.rank,
    });

    if (dryRun) {
      return res.status(200).json({
        success: true,
        dryRun: true,
        message: `Preview: ${assignments.length} new assignment(s), ${unallocatedSubjectIds.length} subject(s) with no teacher.`,
        data: assignments.map(describe),
        unallocated: unallocatedSubjectIds.map((id) => subjectMap.get(id)),
      });
    }

    if (overwrite) {
      await Allocation.deleteMany({ subject: { $in: subjectIds }, academicYear: year });
    }

    if (assignments.length > 0) {
      await Allocation.insertMany(
        assignments.map((a) => ({
          subject: a.subject,
          teacher: a.teacher,
          allocatedBy: req.user._id,
          academicYear: year,
        }))
      );
    }

    const allFormAllocations = await Allocation.find({
      subject: { $in: subjectIds },
      academicYear: year,
    });
    form.allocations = allFormAllocations.map((a) => a._id);
    await form.save();

    const result = await Allocation.find({ _id: { $in: allFormAllocations.map((a) => a._id) } })
      .populate('subject', 'name code semester')
      .populate('teacher', 'fullName facultyId email')
      .populate('allocatedBy', 'fullName');

    res.status(201).json({
      success: true,
      message: `Allocation completed. ${assignments.length} new assignment(s) created; ${unallocatedSubjectIds.length} subject(s) still have no teacher.`,
      allocatedCount: allFormAllocations.length,
      data: result,
      unallocated: unallocatedSubjectIds.map((id) => subjectMap.get(id)),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete allocation
// @route   DELETE /api/allocations/:id
// @access  Private/Admin
export const deleteAllocation = async (req, res, next) => {
  try {
    const allocation = await Allocation.findById(req.params.id);
    if (!allocation) {
      return res.status(404).json({
        success: false,
        message: 'Allocation not found',
      });
    }

    await allocation.deleteOne();

    res.status(200).json({
      success: true,
      data: {},
      message: 'Allocation removed'
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Remove multiple allocations by subject ID
// @route   POST /api/allocations/remove-multiple
// @access  Private/Admin
export const removeMultipleAllocations = async (req, res, next) => {
  try {
    const { subjectIds } = req.body;
    
    if (!subjectIds || !Array.isArray(subjectIds) || subjectIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No subject IDs provided',
      });
    }

    const result = await Allocation.deleteMany({ subject: { $in: subjectIds } });

    res.status(200).json({
      success: true,
      message: `${result.deletedCount} allocations removed successfully`,
    });
  } catch (error) {
    next(error);
  }
};

// ---------------------------------------------------------------------------------------------
// Allocation sheet (Excel) for manual allocation: template download, preview, confirm.
// ---------------------------------------------------------------------------------------------
const loadFormContext = async (formId, academicYear) => {
  const form = await PreferenceForm.findById(formId).lean();
  if (!form) return null;
  const ids = form.subjects.flatMap((g) => g.subjectIds.map((x) => x._id || x));
  const [subjects, extraSubjects, teachers, allocations] = await Promise.all([
    Subject.find({ _id: { $in: ids } }).lean(),
    Subject.find({ _id: { $nin: ids } }).lean(),
    User.find({ role: 'teacher' }).select('fullName email designation facultyId department').lean().then(inDept),
    Allocation.find({ academicYear }).lean(),
  ]);
  return { form, subjects, extraSubjects, teachers, allocations };
};

// @desc    Download the allocation template (faculty rows, subject dropdowns, current allocations prefilled)
// @route   GET /api/allocations/template/:formId
// @access  Private/Admin
export const downloadAllocationTemplate = async (req, res, next) => {
  try {
    const academicYear = req.query.academicYear || getAcademicYear();
    const ctx = await loadFormContext(req.params.formId, academicYear);
    if (!ctx) return res.status(404).json({ success: false, message: 'Preference form not found' });

    const wb = buildAllocationTemplate({
      subjects: ctx.subjects,
      extraSubjects: ctx.extraSubjects,
      teachers: ctx.teachers,
      allocations: ctx.allocations,
      formName: ctx.form.name,
      academicYear,
    });
    const buffer = await wb.xlsx.writeBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="Allocation_Template.xlsx"');
    res.send(Buffer.from(buffer));
  } catch (error) {
    next(error);
  }
};

const labelled = (ctx, plan) => {
  const subj = new Map([...ctx.subjects, ...ctx.extraSubjects].map((s) => [String(s._id), s]));
  const teach = new Map(ctx.teachers.map((t) => [String(t._id), t]));
  return {
    add: plan.add.map((a) => ({
      teacher: teach.get(a.teacherId)?.fullName,
      code: subj.get(a.subjectId)?.code,
      subject: subj.get(a.subjectId)?.name,
    })),
    remove: plan.remove.map((a) => ({
      teacher: teach.get(a.teacherId)?.fullName,
      code: subj.get(a.subjectId)?.code,
      subject: subj.get(a.subjectId)?.name,
    })),
  };
};

// @desc    Check an uploaded allocation sheet and show exactly what would change. Saves nothing.
// @route   POST /api/allocations/import/:formId/preview
// @body    { rows: [{ row, facultyId, email, name, entries: [] }], academicYear? }
// @access  Private/Admin
export const previewAllocationImport = async (req, res, next) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, message: 'The sheet has no faculty rows' });
    }
    const academicYear = req.body.academicYear || getAcademicYear();
    const ctx = await loadFormContext(req.params.formId, academicYear);
    if (!ctx) return res.status(404).json({ success: false, message: 'Preference form not found' });

    const plan = planAllocationImport({
      rows,
      subjects: ctx.subjects,
      extraSubjects: ctx.extraSubjects,
      teachers: ctx.teachers,
      existingAllocations: ctx.allocations,
      form: ctx.form,
    });
    res.status(200).json({
      success: true,
      data: {
        errors: plan.errors,
        warnings: plan.warnings,
        totals: plan.totals,
        perFaculty: plan.perFaculty,
        uncovered: plan.uncovered,
        changes: labelled(ctx, plan),
        canConfirm: plan.errors.length === 0 && plan.totals.add + plan.totals.remove > 0,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Apply an uploaded allocation sheet after the admin has reviewed the preview
// @route   POST /api/allocations/import/:formId/commit
// @body    { rows, academicYear?, confirm: true }
// @access  Private/Admin
export const commitAllocationImport = async (req, res, next) => {
  try {
    const { rows, confirm } = req.body;
    if (confirm !== true) {
      return res.status(400).json({ success: false, message: 'Confirmation required. Review the preview and confirm.' });
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, message: 'The sheet has no faculty rows' });
    }
    const academicYear = req.body.academicYear || getAcademicYear();
    const ctx = await loadFormContext(req.params.formId, academicYear);
    if (!ctx) return res.status(404).json({ success: false, message: 'Preference form not found' });

    // Recompute on the server so what is saved is exactly what passes validation now.
    const plan = planAllocationImport({
      rows,
      subjects: ctx.subjects,
      extraSubjects: ctx.extraSubjects,
      teachers: ctx.teachers,
      existingAllocations: ctx.allocations,
      form: ctx.form,
    });
    if (plan.errors.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'The sheet still has errors. Nothing was saved.',
        errors: plan.errors,
      });
    }

    let removed = 0;
    if (plan.remove.length > 0) {
      const r = await Allocation.deleteMany({ _id: { $in: plan.remove.map((x) => x.allocationId) } });
      removed = r.deletedCount || 0;
    }
    let added = 0;
    if (plan.add.length > 0) {
      const docs = plan.add.map((a) => ({
        subject: a.subjectId,
        teacher: a.teacherId,
        allocatedBy: req.user._id,
        academicYear,
      }));
      try {
        const inserted = await Allocation.insertMany(docs, { ordered: false });
        added = inserted.length;
      } catch (err) {
        // duplicates (e.g. saved twice) are skipped; anything else is a real failure
        if (err.code === 11000 || err.writeErrors) added = err.insertedDocs?.length ?? 0;
        else throw err;
      }
    }
    res.status(200).json({
      success: true,
      message: `Allocation saved: ${added} added, ${removed} removed`,
      data: { added, removed, unchanged: plan.totals.unchanged },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Publish (or hide again) the allocations of a form so faculty can see them
// @route   POST /api/allocations/publish/:formId
// @body    { publish: true|false, academicYear? }
// @access  Private/Admin
export const publishAllocations = async (req, res, next) => {
  try {
    const publish = req.body.publish !== false;
    const academicYear = req.body.academicYear || getAcademicYear();
    const form = await PreferenceForm.findById(req.params.formId).lean();
    if (!form) return res.status(404).json({ success: false, message: 'Preference form not found' });

    // the form's subjects plus anything else allocated this year (HOD-added subjects)
    const formIds = form.subjects.flatMap((g) => g.subjectIds.map((x) => x._id || x));
    const r = await Allocation.updateMany(
      { academicYear, ...(req.body.onlyFormSubjects ? { subject: { $in: formIds } } : {}) },
      { $set: { published: publish } }
    );
    res.status(200).json({
      success: true,
      message: publish
        ? `Published ${r.modifiedCount} allocation(s). Faculty can now see them.`
        : `Hidden ${r.modifiedCount} allocation(s) from faculty.`,
      data: { changed: r.modifiedCount },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Download the allocation sheet shown in department meetings (Excel, A4)
// @route   GET /api/allocations/report/:formId
// @access  Private/Admin
export const downloadAllocationReport = async (req, res, next) => {
  try {
    const academicYear = req.query.academicYear || getAcademicYear();
    const form = await PreferenceForm.findById(req.params.formId).lean();
    if (!form) return res.status(404).json({ success: false, message: 'Preference form not found' });
    const ids = form.subjects.flatMap((g) => g.subjectIds.map((x) => x._id || x));
    const [allocations, teachers] = await Promise.all([
      Allocation.find({ academicYear }).populate('subject').lean(),
      User.find({ role: 'teacher' }).select('fullName designation facultyId department').lean().then(inDept),
    ]);
    // form subjects (so unallocated ones show up) plus any HOD-added subject that got allocated
    const formSubjects = await Subject.find({ _id: { $in: ids } }).lean();
    const known = new Set(formSubjects.map((s) => String(s._id)));
    const extra = allocations.map((a) => a.subject).filter((s) => s && !known.has(String(s._id)));
    const subjects = [...formSubjects, ...extra.filter((s, i) => extra.findIndex((x) => String(x._id) === String(s._id)) === i)];

    const wb = buildAllocationReport({
      subjects,
      teachers,
      allocations,
      academicYear,
      semesterType: /even/i.test(form.name) ? 'Even' : /odd/i.test(form.name) ? 'Odd' : (form.subjects?.[0]?.semester || 'Odd'),
    });
    const buffer = await wb.xlsx.writeBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Subject_Allocation_${academicYear}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (error) {
    next(error);
  }
};

// @desc    Teachers of this department to pick from when assigning subjects directly
// @route   GET /api/allocations/teachers
export const listDeptTeachers = async (req, res, next) => {
  try {
    const teachers = inDept(await User.find({ role: 'teacher' }).select('fullName designation facultyId department').sort({ fullName: 1 }).lean());
    res.json({ success: true, data: teachers.map(({ _id, fullName, designation, facultyId }) => ({ _id, fullName, designation, facultyId })) });
  } catch (error) {
    next(error);
  }
};
