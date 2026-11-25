import express from 'express';
import {
  getMeta,
  getSlots,
  placeBlock,
  deleteBlock,
  facultyAvailability,
  myTimetable,
  listFaculty,
  exportTimetable,
  getSettings,
  saveSettings,
} from '../controllers/timetableController.js';
import { protect, authorize } from '../middleware/auth.js';

const router = express.Router();

router.use(protect);

router.get('/meta', getMeta);
router.get('/slots', getSlots);
router.get('/my', myTimetable);
router.get('/faculty', listFaculty);
router.get('/export', exportTimetable);
router.get('/settings', getSettings);
router.get('/faculty/:id/availability', facultyAvailability);

router.put('/settings', authorize('admin'), saveSettings);
router.post('/place', authorize('admin'), placeBlock);
router.delete('/block/:blockId', authorize('admin'), deleteBlock);

export default router;
