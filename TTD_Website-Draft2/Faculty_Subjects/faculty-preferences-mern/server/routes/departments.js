import express from 'express';
import { protect } from '../middleware/auth.js';
import { DEPARTMENTS } from '../services/dept.js';

const router = express.Router();

// @desc   Departments the app knows, the one this request works in, and whether the user may switch (admins)
// @route  GET /api/departments
router.get('/', protect, (req, res) => {
  res.json({ success: true, data: { departments: DEPARTMENTS.map(({ code, name }) => ({ code, name })), current: req.dept, canSwitch: req.user.role === 'admin' } });
});

export default router;
