import express from 'express';
import { protect, authorize } from '../middleware/auth.js';
import Department from '../models/Department.js';
import User from '../models/User.js';
import Subject from '../models/Subject.js';
import Allocation from '../models/Allocation.js';
import Preference from '../models/Preference.js';
import PreferenceForm from '../models/PreferenceForm.js';
import TimetableSlot from '../models/TimetableSlot.js';
import TimetableChange from '../models/TimetableChange.js';
import TimetableSettings from '../models/TimetableSettings.js';
import TimetableFacultyOrder from '../models/TimetableFacultyOrder.js';
import TimetableScheme from '../models/TimetableScheme.js';
import { DEPARTMENTS, DEFAULT_DEPT, deptCodeOf } from '../services/dept.js';
import { loadDepartments } from '../services/deptStore.js';

// '' = none; null = not an email
const cleanReply = (v) => { const t = String(v ?? '').trim().toLowerCase(); return !t ? '' : /^\S+@\S+\.\S+$/.test(t) ? t : null; };

const router = express.Router();

const spell = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
// the words that mean this department when typed in a teacher's department field
const aliasesFor = (code, name, extra) => [...new Set([spell(code), spell(name), ...(Array.isArray(extra) ? extra : String(extra || '').split(',')).map(spell)].filter(Boolean))];

// @desc   Departments the app knows, the one this request works in, and whether the user may switch (admins)
// @route  GET /api/departments
router.get('/', protect, async (req, res, next) => {
  try {
    await loadDepartments().catch(() => {}); // pick up changes made on another instance
    res.json({ success: true, data: { departments: DEPARTMENTS.map(({ code, name, aliases, allocationMode, replyTo }) => ({ code, name, aliases, allocationMode, replyTo: replyTo || '' })), current: req.dept, canSwitch: req.user.role === 'admin' } });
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
    const replyTo = cleanReply(req.body.replyTo);
    if (replyTo === null) return res.status(400).json({ success: false, message: 'Reply address must be a valid email, or blank' });
    await Department.create({ code, name, aliases, replyTo, allocationMode: req.body.allocationMode === 'direct' ? 'direct' : 'preferences' });
    await loadDepartments();
    res.status(201).json({ success: true, data: DEPARTMENTS.map(({ code: c, name: n, aliases: a, allocationMode: m, replyTo: r }) => ({ code: c, name: n, aliases: a, allocationMode: m, replyTo: r || '' })) });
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
    const allocationMode = req.body.allocationMode === 'direct' ? 'direct' : req.body.allocationMode === 'preferences' ? 'preferences' : d.allocationMode || 'preferences';
    const replyTo = req.body.replyTo === undefined ? d.replyTo || '' : cleanReply(req.body.replyTo);
    if (replyTo === null) return res.status(400).json({ success: false, message: 'Reply address must be a valid email, or blank' });
    await Department.findOneAndUpdate({ code }, { name, aliases, allocationMode, replyTo }, { upsert: true, setDefaultsOnInsert: true });
    await loadDepartments();
    res.json({ success: true, data: DEPARTMENTS.map(({ code: c, name: n, aliases: a, allocationMode: m, replyTo: r }) => ({ code: c, name: n, aliases: a, allocationMode: m, replyTo: r || '' })), note: code === DEFAULT_DEPT ? 'IT is the original department and cannot be removed' : undefined });
  } catch (e) {
    next(e);
  }
});

// @desc   Delete a department (admin). Only an empty one: nothing may be filed under it, so no data is ever lost. IT cannot be deleted.
// @route  DELETE /api/departments/:code
router.delete('/:code', protect, authorize('admin'), async (req, res, next) => {
  try {
    const code = String(req.params.code).toUpperCase();
    if (code === DEFAULT_DEPT) return res.status(400).json({ success: false, message: 'IT is the original department and cannot be deleted' });
    if (!DEPARTMENTS.some((d) => d.code === code)) return res.status(404).json({ success: false, message: 'No such department' });
    const mine = { dept: code };
    const counts = await Promise.all([
      User.find({ role: { $ne: 'admin' } }).select('department').lean().then((us) => us.filter((u) => deptCodeOf(u.department) === code).length),
      ...[
        ['subjects', Subject], ['allocations', Allocation], ['preferences', Preference], ['preference forms', PreferenceForm],
        ['timetable periods', TimetableSlot], ['timetable changes', TimetableChange], ['timetable settings', TimetableSettings],
        ['faculty orders', TimetableFacultyOrder], ['schemes', TimetableScheme],
      ].map(([label, M]) => M.countDocuments(mine).setOptions({ allDepts: true }).then((n) => n)),
    ]);
    const labels = ['teachers and staff', 'subjects', 'allocations', 'preferences', 'preference forms', 'timetable periods', 'timetable changes', 'timetable settings', 'faculty orders', 'schemes'];
    const used = counts.map((n, i) => (n ? `${n} ${labels[i]}` : null)).filter(Boolean);
    if (used.length) return res.status(409).json({ success: false, message: `${code} still has ${used.join(', ')}. Delete or move those first.` });
    await Department.deleteOne({ code });
    await loadDepartments();
    res.json({ success: true, data: DEPARTMENTS.map(({ code: c, name: n, aliases: a, allocationMode: m, replyTo: r }) => ({ code: c, name: n, aliases: a, allocationMode: m, replyTo: r || '' })) });
  } catch (e) {
    next(e);
  }
});

export default router;
