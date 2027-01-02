import express from 'express';
import {
  getSubjects,
  getSubject,
  createSubject,
  updateSubject,
  deleteSubject,
  getPeGroups,
  bulkCreateSubjects,
  listFromDept,
  copyFromDept,
} from '../controllers/subjectController.js';
import { protect, requireAccess } from '../middleware/auth.js';

const router = express.Router();

// PE groups route must be before /:id to avoid conflict
router.get('/pe-groups', protect, getPeGroups);

// Bulk import must be before /:id
router.get('/from/:dept', protect, requireAccess('allocations'), listFromDept);
router.post('/copy', protect, requireAccess('allocations'), copyFromDept);
router.post('/bulk', protect, requireAccess('allocations'), bulkCreateSubjects);

router
  .route('/')
  .get(protect, getSubjects)
  .post(protect, requireAccess('allocations'), createSubject);

router
  .route('/:id')
  .get(protect, getSubject)
  .put(protect, requireAccess('allocations'), updateSubject)
  .delete(protect, requireAccess('allocations'), deleteSubject);

export default router;
