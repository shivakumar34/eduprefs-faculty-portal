import express from 'express';
import {
  getAllPreferences,
  getPreference,
  getMyPreference,
  savePreference,
  deletePreference,
  exportPreferenceWorkbook,
} from '../controllers/preferenceController.js';
import { protect, requireAccess } from '../middleware/auth.js';

const router = express.Router();

router.get('/my/preference', protect, getMyPreference);
router.post('/', protect, savePreference);
router.get('/', protect, requireAccess('allocations'), getAllPreferences);
// Admin-only Excel download (subject-wise / faculty-wise preference workbook)
router.get('/export/workbook', protect, requireAccess('allocations', 'allocationsView'), exportPreferenceWorkbook);
router.get('/:teacherId', protect, getPreference);
router.delete('/:id', protect, deletePreference);

export default router;
