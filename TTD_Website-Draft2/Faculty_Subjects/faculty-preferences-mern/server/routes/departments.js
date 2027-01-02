import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import Department from '../models/Department.js';
import { DEPARTMENTS, DEFAULT_DEPT } from '../services/dept.js';
import { loadDepartments } from '../services/deptStore.js';

const router = express.Router();

const spell = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
// the words that mean this department when typed in a teacher's department field
const aliasesFor = (code, name, extra) => [...new Set([spell(code), spell(name), ...(Array.isArray(extra) ? extra : String(extra || '').split(',')).map(spell)].filter(Boolean))];

// @desc   Departments the app knows, the one this request works in, and whether the user may switch (admins)
// @route  GET /api/departments
router.get('/', protect, async (req, res, next) => {
  try {
    await loadDepartments().catch(() => {}); // pick up changes made on another instance
    res.json({ success: true, data: { departments: DEPARTMENTS.map(({ code, name, aliases }) => ({ code, name, aliases })), current: req.dept, canSwitch: req.user.role === 'admin' } });
  } catch (e) {
    next(e);
  }
});

// @desc   Add a department (admin)
// @route  POST /api/departments   body: { code, name, aliases? }
router.post('/', protect, authorize('admin'), async (req, res, next) => {
  try {
    const code = String(req.body.code || '').trim().toUpperCase();
    const name = String(req.body.name || '').trim();
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(code)) return res.status(400).json({ success: false, message: 'Short code: 2-10 letters or digits, starting with a letter (for example CSE)' });
    if (!name) return res.status(400).json({ success: false, message: 'Department name is required' });
    const aliases = aliasesFor(code, name, req.body.aliases);
    const clash = DEPARTMENTS.find((d) => d.code === code || d.aliases.some((a) => aliases.includes(a)));
    if (clash) return res.status(409).json({ success: false, message: `Already used by ${clash.code} (${clash.name})` });
    await Department.create({ code, name, aliases });
    await loadDepartments();
    res.status(201).json({ success: true, data: DEPARTMENTS.map(({ code: c, name: n, aliases: a }) => ({ code: c, name: n, aliases: a })) });
  } catch (e) {
    next(e);
  }
});

// @desc   Rename a department or change its spellings (admin). The code never changes: data is filed under it.
// @route  PUT /api/departments/:code   body: { name?, aliases? }
router.put('/:code', protect, authorize('admin'), async (req, res, next) => {
  try {
    const code = String(req.params.code).toUpperCase();
    const d = DEPARTMENTS.find((x) => x.code === code);
    if (!d) return res.status(404).json({ success: false, message: 'No such department' });
    const name = String(req.body.name ?? d.name).trim();
    if (!name) return res.status(400).json({ success: false, message: 'Department name is required' });
    const aliases = aliasesFor(code, name, req.body.aliases ?? d.aliases);
    const clash = DEPARTMENTS.find((x) => x.code !== code && x.aliases.some((a) => aliases.includes(a)));
    if (clash) return res.status(409).json({ success: false, message: `A spelling is already used by ${clash.code} (${clash.name})` });
    await Department.findOneAndUpdate({ code }, { name, aliases }, { upsert: true, setDefaultsOnInsert: true });
    await loadDepartments();
    res.json({ success: true, data: DEPARTMENTS.map(({ code: c, name: n, aliases: a }) => ({ code: c, name: n, aliases: a })), note: code === DEFAULT_DEPT ? 'IT is the original department and cannot be removed' : undefined });
  } catch (e) {
    next(e);
  }
});

export default router;
