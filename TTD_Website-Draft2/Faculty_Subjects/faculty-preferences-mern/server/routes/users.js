import express from 'express';
import {
  getUsers,
  getUser,
  updateUser,
  deleteUser,
  createTeacher,
  togglePreferenceEdit,
  bulkUploadTeachers,
  resetDefaultPasswords,
  resetTeacherPassword,
} from '../controllers/userController.js';
import { protect, authorize } from '../middleware/auth.js';

const router = express.Router();

// All routes require authentication and admin role
router.use(protect, authorize('admin'));

router.route('/').get(getUsers);

router.route('/create-teacher').post(createTeacher);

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
