import User from '../models/User.js';
import { cleanAccess, cleanLabs, cleanResponsibilities } from '../services/access.js';
import Allocation from '../models/Allocation.js';
import Preference from '../models/Preference.js';
import PreferenceForm from '../models/PreferenceForm.js';
import bcrypt from 'bcryptjs';
import { inDept, deptNameFor } from '../services/dept.js';

const DEFAULT_PASSWORD = process.env.DEFAULT_TEACHER_PASSWORD || 'cbitit@123';

// @desc    Create an office account (steno, lab operator): not faculty, download-only access (Admin only)
// @route   POST /api/users/create-staff
export const createStaff = async (req, res, next) => {
  try {
    const { email, fullName, designation, phone, password, access, labs } = req.body;
    const facultyId = String(req.body.facultyId || '').trim().toUpperCase();
    if (!email || !fullName) return res.status(400).json({ success: false, message: 'Name and email are required' });
    const taken = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (taken) return res.status(400).json({ success: false, message: 'Email already exists' });
    if (facultyId && (await User.findOne({ facultyId }))) return res.status(400).json({ success: false, message: `Faculty ID already exists: ${facultyId}` });
    const viewOnly = cleanAccess(access).filter((a) => a === 'timetableView' || a === 'allocationsView'); // never more than download
    const user = await User.create({
      email,
      fullName,
      designation: designation || 'Office staff',
      department: deptNameFor(),
      phone,
      ...(facultyId ? { facultyId } : {}),
      role: 'staff',
      access: viewOnly,
      labs: cleanLabs(labs),
      password: password || DEFAULT_PASSWORD,
      isFirstLogin: !password,
    });
    res.status(201).json({ success: true, data: { _id: user._id, email: user.email, fullName: user.fullName, role: user.role, access: user.access, labs: user.labs, designation: user.designation, phone: user.phone, facultyId: user.facultyId } });
  } catch (error) {
    next(error);
  }
};

// @desc    Create teacher (Admin only)
// @route   POST /api/users/create-teacher
// @access  Private/Admin
export const createTeacher = async (req, res, next) => {
  try {
    const { email, fullName, facultyId, department, designation, phone, password } = req.body;

    // Check if facultyId already exists (only if provided)
    if (facultyId) {
      const existingUser = await User.findOne({ facultyId });
      if (existingUser) {
        return res.status(400).json({
          success: false,
          message: 'Faculty ID already exists',
        });
      }
    }

    // Check if email already exists
    const existingEmail = await User.findOne({ email });
    if (existingEmail) {
      return res.status(400).json({
        success: false,
        message: 'Email already exists',
      });
    }

    // Create teacher with default password if not provided
    const teacherData = {
      email,
      fullName,
      department: department || deptNameFor(),
      designation,
      phone,
      role: 'teacher',
      password: password || DEFAULT_PASSWORD, // Default password, changed on first login
      isFirstLogin: !password, // If admin didn't set password, mark as first login
    };

    // Only set facultyId if provided
    if (facultyId) {
      teacherData.facultyId = facultyId;
    }

    const teacher = await User.create(teacherData);

    res.status(201).json({
      success: true,
      data: teacher,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Toggle teacher preference edit permission
// @route   PUT /api/users/:id/toggle-preference-edit
// @access  Private/Admin
export const togglePreferenceEdit = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    if (user.role !== 'teacher') {
      return res.status(400).json({
        success: false,
        message: 'This action is only for teachers',
      });
    }

    user.canEditPreferences = !user.canEditPreferences;
    await user.save();

    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all users/teachers
// @route   GET /api/users
// @access  Private/Admin
export const getUsers = async (req, res, next) => {
  try {
    const users = inDept(await User.find().sort({ createdAt: -1 }).lean());

    res.status(200).json({
      success: true,
      count: users.length,
      data: users,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single user
// @route   GET /api/users/:id
// @access  Private/Admin
export const getUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).lean();

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

// Someone who only has the Teachers area must not touch accounts that hold more power than their own
// (an admin, or a teacher who was given access): only an admin manages those.
const outranks = (req, target) => req.user.role !== 'admin' && (target.role === 'admin' || (target.access || []).length > 0);
const FORBIDDEN = { success: false, message: 'Only an admin can change this person (they have admin access)' };

// @desc    Update user
// @route   PUT /api/users/:id
// @access  Private/Admin
export const updateUser = async (req, res, next) => {
  try {
    const target = await User.findById(req.params.id);
    if (target && outranks(req, target)) return res.status(403).json(FORBIDDEN);
    const { fullName, email, role, department, designation, phone, facultyId, access, responsibilities, labs } = req.body;
    const set = { fullName, email, department, designation, phone, facultyId };
    // Who is an admin, what each person may manage and their roles are changed by an admin only: someone who
    // was given the Teachers area could otherwise make themselves admin.
    if (req.user.role === 'admin') {
      set.role = target?.role === 'staff' ? 'staff' : role; // an office account never turns into faculty by an edit
      if (labs !== undefined) set.labs = cleanLabs(labs);
      if (access !== undefined) {
        set.access = cleanAccess(access);
        if (target?.role === 'staff') set.access = set.access.filter((a) => a === 'timetableView' || a === 'allocationsView'); // office accounts stay download-only
      }
      if (responsibilities !== undefined) set.responsibilities = cleanResponsibilities(responsibilities);
    } else if (role !== undefined || access !== undefined || responsibilities !== undefined || labs !== undefined) {
      return res.status(403).json({ success: false, message: 'Only an admin can change roles and access' });
    }
    if (set.facultyId === '') delete set.facultyId; // a blank ID never replaces a stored one (unique index)
    Object.keys(set).forEach((k) => set[k] === undefined && delete set[k]); // only change what was sent

    const user = await User.findByIdAndUpdate(
      req.params.id,
      set,
      { new: true, runValidators: true }
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete user
// @route   DELETE /api/users/:id
// @access  Private/Admin
export const deleteUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { replacementTeacherId } = req.body; // Optional: If provided, reassign subjects

    // Check if user exists
    const user = await User.findById(id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    if (outranks(req, user)) return res.status(403).json(FORBIDDEN);

    // Prevent deletion of admin users
    if (user.role === 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Cannot delete admin users',
      });
    }

    // Check if teacher has any subject allocations
    const allocations = await Allocation.find({ teacher: id }).populate('subject');

    // If teacher has allocations and no replacement provided, return allocation info
    if (allocations.length > 0 && !replacementTeacherId) {
      return res.status(200).json({
        success: false,
        requiresReplacement: true,
        message: `This teacher is assigned ${allocations.length} subject(s). Please select a replacement teacher.`,
        allocations: allocations.map(alloc => ({
          id: alloc._id,
          subjectName: alloc.subject.name,
          subjectCode: alloc.subject.code,
          academicYear: alloc.academicYear,
        })),
      });
    }

    // If replacement teacher is provided, validate and reassign
    if (replacementTeacherId) {
      const replacementTeacher = await User.findById(replacementTeacherId);
      if (!replacementTeacher) {
        return res.status(400).json({
          success: false,
          message: 'Replacement teacher not found',
        });
      }

      if (replacementTeacher.role !== 'teacher') {
        return res.status(400).json({
          success: false,
          message: 'Replacement must be a teacher',
        });
      }

      // Reassign all allocations to replacement teacher
      await Allocation.updateMany(
        { teacher: id },
        { teacher: replacementTeacherId }
      );
    }

    // Delete the user's preferences (cascade cleanup)
    await Preference.deleteMany({ teacher: id });

    // Remove user from any PreferenceForm's submittedTeachers array
    await PreferenceForm.updateMany(
      { submittedTeachers: id },
      { $pull: { submittedTeachers: id } }
    );

    // Delete the user
    await user.deleteOne();

    res.status(200).json({
      success: true,
      message: 'User deleted successfully',
      reassignedCount: allocations.length,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Bulk create teachers from Excel
// @route   POST /api/users/bulk-upload
// @access  Private/Admin
export const bulkUploadTeachers = async (req, res, next) => {
  try {
    if (!req.body || !Array.isArray(req.body.teachers)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request format. Expected array of teachers.',
      });
    }

    const teachers = req.body.teachers;
    const results = {
      success: [],
      errors: [],
    };

    for (let index = 0; index < teachers.length; index++) {
      const row = index + 2; // Excel row (accounting for header)
      const { email, fullName, facultyId, department, designation, phone, password } = teachers[index];

      // Validation — require email + fullName, facultyId is optional
      if (!email || !fullName) {
        results.errors.push({
          row,
          message: 'Missing required fields: email, fullName',
        });
        continue;
      }

      // Email format validation
      if (!/^\S+@\S+\.\S+$/.test(email)) {
        results.errors.push({
          row,
          message: `Invalid email format: ${email}`,
        });
        continue;
      }

      // Check if facultyId already exists (only if provided)
      if (facultyId) {
        const existingFacultyId = await User.findOne({ facultyId });
        if (existingFacultyId) {
          results.errors.push({
            row,
            message: `Faculty ID already exists: ${facultyId}`,
          });
          continue;
        }
      }

      // Check if email already exists
      const existingEmail = await User.findOne({ email });
      if (existingEmail) {
        results.errors.push({
          row,
          message: `Email already exists: ${email}`,
        });
        continue;
      }

      // Create teacher
      try {
        const teacherData = {
          email,
          fullName,
          department: department || deptNameFor() || '',
          designation: designation || '',
          phone: phone || '',
          role: 'teacher',
          password: password || DEFAULT_PASSWORD,
          isFirstLogin: !password,
        };

        // Only set facultyId if provided
        if (facultyId) {
          teacherData.facultyId = facultyId;
        }

        const newTeacher = await User.create(teacherData);
        results.success.push({
          row,
          facultyId: newTeacher.facultyId,
          email: newTeacher.email,
          fullName: newTeacher.fullName,
        });
      } catch (err) {
        results.errors.push({
          row,
          message: `Database error: ${err.message}`,
        });
      }
    }

    res.status(200).json({
      success: true,
      totalProcessed: teachers.length,
      successCount: results.success.length,
      errorCount: results.errors.length,
      data: results,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Reset every teacher who has not yet set their own password back to the default password
// @route   POST /api/users/reset-default-passwords
// @access  Private/Admin
export const resetDefaultPasswords = async (req, res, next) => {
  try {
    const teachers = await User.find({ role: 'teacher', isFirstLogin: true });
    for (const t of teachers) {
      t.password = DEFAULT_PASSWORD;
      t.isFirstLogin = true;
      await t.save();
    }
    res.status(200).json({ success: true, count: teachers.length });
  } catch (error) {
    next(error);
  }
};

// @desc    Reset one teacher's password to the default; they must choose a new one at next login
// @route   POST /api/users/:id/reset-password
// @access  Private/Admin
export const resetTeacherPassword = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    if (user.role !== 'teacher' && user.role !== 'staff') {
      return res.status(400).json({ success: false, message: 'Only faculty and office staff passwords can be reset here' });
    }
    if (outranks(req, user)) return res.status(403).json(FORBIDDEN);
    user.password = DEFAULT_PASSWORD;
    user.isFirstLogin = true;
    await user.save();
    res.status(200).json({ success: true, message: 'Password reset to the default password' });
  } catch (error) {
    next(error);
  }
};
