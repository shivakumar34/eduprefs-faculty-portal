import express from 'express';
import {
  getUsers,
  getUser,
  updateUser,
  deleteUser,
  createTeacher,
  createStaff,
  togglePreferenceEdit,
  bulkUploadTeachers,
  resetDefaultPasswords,
  resetTeacherPassword,
} from '../controllers/userController.js';
import { protect, requireAccess, authorize } from '../middleware/auth.js';

const router = express.Router();

// All routes require authentication and the Teachers area (admin, or a teacher who was given it)
router.use(protect, requireAccess('users'));

router.route('/').get(getUsers);

router.route('/create-teacher').post(createTeacher);

router.route('/create-staff').post(authorize('admin'), createStaff); // only an admin makes office accounts

router.route('/bulk-upload').post(bulkUploadTeachers);

router.route('/reset-default-passwords').post(resetDefaultPasswords);

router.route('/:id/reset-password').post(resetTeacherPassword);

router.route('/:id/toggle-preference-edit').put(togglePreferenceEdit);

router
  .route('/:id')
  .get(getUser)
  .put(updateUser)
  .delete(deleteUser);

export default router;
