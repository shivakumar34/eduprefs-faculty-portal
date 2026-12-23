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
  exportMailPack,
  getFreeFaculty,
  mailStatus,
  mailRecipients,
  mailSend,
  pendingChanges,
  dashboardTimetable,
  notifyChange,
  dismissChanges,
  saveMySender,
  deleteMySender,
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
  getWorkload,
  exportWorkload,
  workloadTemplate,
  previewWorkload,
  commitWorkload,
  setWorkloadExcluded,
  exportMasterTimeTable,
  exportOccupancy,
  getClassroomNotice,
  exportClassroomNotice,
  getCourseCoordinators,
  getFirstYearLabs,
  firstYearLabsFromTimetable,
  saveFirstYearLabs,
  exportFirstYearLabs,
  exportCourseCoordinators,
  saveCourseCoordinator,
  saveManualCourse,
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
router.get('/free-faculty', getFreeFaculty);
router.get('/export', exportTimetable);
router.get('/export/mail-pack', requireAccess('timetable', 'timetableView'), exportMailPack);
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

// Department workload sheet: view / download for the coordinator and download-only staff; the upload changes data
router.get('/workload', requireAccess('timetable', 'timetableView'), getWorkload);
router.get('/workload/export', requireAccess('timetable', 'timetableView'), exportWorkload);
router.get('/workload/template', requireAccess('timetable'), workloadTemplate);
router.post('/workload/preview', requireAccess('timetable'), uploadSchemeFile, previewWorkload);
router.get('/course-coordinators', requireAccess('timetable', 'timetableView'), getCourseCoordinators);
router.get('/course-coordinators/export', requireAccess('timetable', 'timetableView'), exportCourseCoordinators);
router.get('/first-year-labs', requireAccess('timetable', 'timetableView'), getFirstYearLabs);
router.get('/first-year-labs/from-timetable', requireAccess('timetable'), firstYearLabsFromTimetable);
router.get('/first-year-labs/export', requireAccess('timetable', 'timetableView'), exportFirstYearLabs);
router.post('/first-year-labs/export', requireAccess('timetable', 'timetableView'), exportFirstYearLabs);
router.put('/first-year-labs', requireAccess('timetable'), saveFirstYearLabs);
router.post('/course-coordinators/entry', requireAccess('timetable'), saveCourseCoordinator);
router.post('/course-coordinators/manual', requireAccess('timetable'), saveManualCourse);
router.get('/mail/status', requireAccess('timetable'), mailStatus);
router.get('/mail/recipients', requireAccess('timetable'), mailRecipients);
router.put('/mail/my-sender', requireAccess('timetable'), saveMySender);
router.delete('/mail/my-sender', requireAccess('timetable'), deleteMySender);
router.post('/mail/send', requireAccess('timetable'), mailSend);
router.get('/dashboard', dashboardTimetable);
router.get('/changes', requireAccess('timetable'), pendingChanges);
router.post('/changes/notify', requireAccess('timetable'), notifyChange);
router.post('/changes/dismiss', requireAccess('timetable'), dismissChanges);
router.get('/classroom-notice', requireAccess('timetable', 'timetableView'), getClassroomNotice);
router.get('/classroom-notice/export', requireAccess('timetable', 'timetableView'), exportClassroomNotice);
router.get('/occupancy/export', requireAccess('timetable', 'timetableView'), exportOccupancy);
router.get('/workload/master', requireAccess('timetable', 'timetableView'), exportMasterTimeTable);
router.post('/workload/exclude', requireAccess('timetable'), setWorkloadExcluded);
router.post('/workload/commit', requireAccess('timetable'), commitWorkload);

router.put('/faculty-order', requireAccess('timetable'), saveFacultyOrder);
router.delete('/faculty-order', requireAccess('timetable'), resetFacultyOrder);
router.put('/settings', requireAccess('timetable'), saveSettings);
router.post('/place', requireAccess('timetable'), placeBlock);
router.delete('/block/:blockId', requireAccess('timetable'), deleteBlock);

export default router;
