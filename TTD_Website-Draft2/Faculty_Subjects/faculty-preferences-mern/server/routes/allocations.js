import express from 'express';
import {
  getAllocations,
  getMyAllocations,
  getSubjectsWithPreferences,
  allocateSubjects,
  allocateManual,
  autoAllocate,
  deleteAllocation,
  removeMultipleAllocations,
  downloadAllocationTemplate,
  previewAllocationImport,
  commitAllocationImport,
  publishAllocations,
  downloadAllocationReport,
  listDeptTeachers,
} from '../controllers/allocationController.js';
import { protect, requireAccess } from '../middleware/auth.js';

const router = express.Router();

router.use(protect);

router.route('/').get(requireAccess('allocations', 'allocationsView'), getAllocations);

router.route('/my-subjects').get(getMyAllocations);
router.route('/teachers').get(requireAccess('allocations'), listDeptTeachers);

router
  .route('/subjects-preferences')
  .get(requireAccess('allocations'), getSubjectsWithPreferences);

router.route('/allocate').post(requireAccess('allocations'), allocateSubjects);
router.route('/allocate-manual').post(requireAccess('allocations'), allocateManual);

router.route('/auto-allocate/:formId').post(requireAccess('allocations'), autoAllocate);

router.route('/template/:formId').get(requireAccess('allocations'), downloadAllocationTemplate);
router.route('/import/:formId/preview').post(requireAccess('allocations'), previewAllocationImport);
router.route('/import/:formId/commit').post(requireAccess('allocations'), commitAllocationImport);

router.route('/report/:formId').get(requireAccess('allocations', 'allocationsView'), downloadAllocationReport);
router.route('/publish/:formId').post(requireAccess('allocations'), publishAllocations);

router.route('/remove-multiple').post(requireAccess('allocations'), removeMultipleAllocations);

router.route('/:id').delete(requireAccess('allocations'), deleteAllocation);

export default router;
