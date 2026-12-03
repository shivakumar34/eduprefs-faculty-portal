import express from 'express';
import {
  getPreferenceForms,
  getPreferenceForm,
  createPreferenceForm,
  updatePreferenceForm,
  deletePreferenceForm,
  addSubjectsToForm,
  markTeacherSubmitted,
} from '../controllers/preferenceFormController.js';
import { protect, authorize, requireAccess } from '../middleware/auth.js';

const router = express.Router();

// All routes require authentication
router.use(protect);

// Admin only routes
router.route('/').get(getPreferenceForms).post(requireAccess('allocations'), createPreferenceForm);

router.route('/:id').get(getPreferenceForm).put(requireAccess('allocations'), updatePreferenceForm).delete(requireAccess('allocations'), deletePreferenceForm);

router.route('/:id/add-subjects').post(requireAccess('allocations'), addSubjectsToForm);

router.route('/:id/mark-submitted').post(authorize('admin', 'teacher'), markTeacherSubmitted);

export default router;
