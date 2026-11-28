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
  downloadTemplate,
  importPreview,
  importCommit,
  saveFacultyOrder,
  subjectFaculty,
  addExternalFaculty,
  schemeCourses,
  timetableSubjects,
  resetFacultyOrder,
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
router.post('/external-faculty', authorize('admin'), addExternalFaculty);
router.get('/scheme', authorize('admin'), schemeCourses);
router.get('/subjects', authorize('admin'), timetableSubjects);
router.get('/subject-faculty', authorize('admin'), subjectFaculty);
router.get('/template', authorize('admin'), downloadTemplate);
router.post('/import/preview', authorize('admin'), importPreview);
router.post('/import/commit', authorize('admin'), importCommit);
router.get('/faculty/:id/availability', facultyAvailability);

router.put('/faculty-order', authorize('admin'), saveFacultyOrder);
router.delete('/faculty-order', authorize('admin'), resetFacultyOrder);
router.put('/settings', authorize('admin'), saveSettings);
router.post('/place', authorize('admin'), placeBlock);
router.delete('/block/:blockId', authorize('admin'), deleteBlock);

export default router;
