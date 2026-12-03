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
import {
  refreshSchemes,
  listSchemes,
  previewScheme,
  commitScheme,
  resetScheme,
  schemeTemplate,
  uploadSchemeFile,
} from '../controllers/timetableSchemeController.js';
import { protect, requireAccess } from '../middleware/auth.js';

const router = express.Router();

router.use(protect);
router.use(refreshSchemes); // schemes uploaded by the admin replace the built-in ones

router.get('/meta', getMeta);
router.get('/slots', getSlots);
router.get('/my', myTimetable);
router.get('/faculty', listFaculty);
router.get('/export', exportTimetable);
router.get('/settings', getSettings);
router.post('/external-faculty', requireAccess('timetable'), addExternalFaculty);
router.get('/scheme', requireAccess('timetable'), schemeCourses);
router.get('/scheme/all', requireAccess('timetable'), listSchemes);
router.get('/scheme/template', requireAccess('timetable'), schemeTemplate);
router.post('/scheme/preview', requireAccess('timetable'), uploadSchemeFile, previewScheme);
router.post('/scheme/commit', requireAccess('timetable'), commitScheme);
router.delete('/scheme/:semKey', requireAccess('timetable'), resetScheme);
router.get('/subjects', requireAccess('timetable'), timetableSubjects);
router.get('/subject-faculty', requireAccess('timetable'), subjectFaculty);
router.get('/template', requireAccess('timetable'), downloadTemplate);
router.post('/import/preview', requireAccess('timetable'), importPreview);
router.post('/import/commit', requireAccess('timetable'), importCommit);
router.get('/faculty/:id/availability', facultyAvailability);

router.put('/faculty-order', requireAccess('timetable'), saveFacultyOrder);
router.delete('/faculty-order', requireAccess('timetable'), resetFacultyOrder);
router.put('/settings', requireAccess('timetable'), saveSettings);
router.post('/place', requireAccess('timetable'), placeBlock);
router.delete('/block/:blockId', requireAccess('timetable'), deleteBlock);

export default router;
