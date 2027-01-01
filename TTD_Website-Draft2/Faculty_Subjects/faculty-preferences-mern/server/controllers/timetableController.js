import { subjectAbbr } from '../services/subjectAbbr.js';
import JSZip from 'jszip';
import { freeFacultyForSlot } from '../services/freeFaculty.js';
import { packFor, mailText } from '../services/mailPack.js';
import { decryptSecret, encryptSecret, canRemember, cleanMailbox } from '../services/mailSecrets.js';
import { sendMail, mailConfigured, mailFrom, publicSenders } from '../services/mailer.js';
import { hasAccess, canViewTimetable, labScope } from '../services/access.js';
import { workloadOf } from '../services/timetableLayout.js';
import { findCourse, courseList, inferCourse, schemeFor } from '../services/timetableScheme.js';
import { sameName } from '../services/timetableAccess.js';
import { myClassKeys, visibleSlots, restrictClasses } from '../services/timetableAccess.js';
import crypto from 'crypto';
import TimetableSlot from '../models/TimetableSlot.js';
import User from '../models/User.js';
import TimetableSettings from '../models/TimetableSettings.js';
import { masterRows, buildMasterWorkbook } from '../services/masterTimeTable.js';
import { DEFAULT_COORDINATORS, withDefaultRooms, withDefaultLabs } from '../services/timetableDefaults.js';
import { buildTimetableWorkbook, buildTimetablePdf } from '../services/timetableExport.js';
import { classOccupancyRows, labOccupancyRows, buildOccupancyWorkbook } from '../services/occupancy.js';
import { courseBlocks, withCoordinators, buildCoordinatorWorkbook } from '../services/courseCoordinators.js';
import { workloadRows, buildWorkloadWorkbook, buildWorkloadTemplate, parseWorkloadUpload } from '../services/workloadSheet.js';
import { noticeModel } from '../services/classroomNotice.js';
import { buildNoticePdf, buildNoticeDocx, buildNoticeXlsx } from '../services/classroomNoticeFiles.js';
import { timetableFileBase } from '../services/timetableFileName.js';
import { buildTimetableDocx } from '../services/timetableDocx.js';
import Subject from '../models/Subject.js';
import Allocation from '../models/Allocation.js';
import TimetableFacultyOrder from '../models/TimetableFacultyOrder.js';
import { orderFaculty, isItFaculty } from '../services/timetableFacultyOrder.js';
import { SUBJECT_HINTS, firstYearFromSlots, labsState, cleanLabs, buildFirstYearLabsWorkbook } from '../services/firstYearLabs.js';
import { isRelieved } from '../services/facultyOrder.js';
import { diffBlocks, changeMailText } from '../services/changeLog.js';
import { dayFor, weekLoad, periodNow, attention, notPlaced, completion, mySubjects, departmentToday } from '../services/dashboardData.js';
import { isTentative } from '../services/classroomNotice.js';
import TimetableChange from '../models/TimetableChange.js';
import { planImport, buildTemplate } from '../services/timetableImport.js';
import { isValidSignature } from '../services/timetableImages.js';
import { getAcademicYear } from '../utils/academicYear.js';
import {
  checkPlacement,
  freeSlotsForFaculty,
  facultyLoadByDay,
  DAYS,
  PERIODS_PER_DAY,
  LUNCH_AFTER_PERIOD,
  MAX_PERIODS_PER_DAY,
} from '../services/timetableRules.js';

// Defaults that match the existing CBIT-IT timetables. Kept here so they can move into a
// settings screen later without touching the clients.
const META = {
  days: DAYS,
  periods: [
    { n: 1, label: '9:10-10:10' },
    { n: 2, label: '10:10-11:10' },
    { n: 3, label: '11:15-12:15' },
    { n: 4, label: '1:00-2:00' },
    { n: 5, label: '2:00-3:00' },
    { n: 6, label: '3:05-4:05' },
  ],
  periodsPerDay: PERIODS_PER_DAY,
  lunchAfterPeriod: LUNCH_AFTER_PERIOD,
  maxPeriodsPerDay: MAX_PERIODS_PER_DAY,
  // 3-batch labs use B1-B3; 2-batch labs use the lab's short form plus 1 or 2 (EMP1, EMP2), typed in the dialog
  batches: ['B1', 'B2', 'B3'],
  labRooms: ['IT-LAB-1 (L-103)', 'IT-LAB-2 (L-104)', 'IT-LAB-3 (L-106)', 'IT-LAB-4 (L-107)', 'IT-LAB-5 (L-108)', 'IT-LAB-6 (L-404)', 'IT-LAB-7', 'IT-LAB-8 (L-403)'],
  mentoringTitles: ['MENTORING', 'B.E MENTORING', 'M.TECH MENTORING'],
  activityTitles: ['LIBRARY', 'SPORTS', 'MENTORING', 'CLUB ACTIVITY', 'PLACEMENT ACTIVITY', 'PROGRAMMING ACTIVITY', 'PROJECT SEMINARS'],
};

const CLASSES = {
  Odd: [
    { semKey: 'I', sections: ['IT-1', 'IT-2', 'IT-3', 'EEE-1', 'EEE-2', 'BIO-1', 'BIO-2', 'CHEM', 'CIVIL'] }, // IT plus the service sections (EEE, Biotech, Chemistry) whose labs our faculty take; first year: the class timetable belongs to Humanities; shown only when asked for
    { semKey: 'III', sections: ['IT-1', 'IT-2', 'IT-3'] },
    { semKey: 'V', sections: ['IT-1', 'IT-2', 'IT-3'] },
    { semKey: 'VII', sections: ['IT-1', 'IT-2', 'IT-3'] },
    { semKey: 'M.Tech I', sections: ['AI&ROB'] },
    { semKey: 'M.Tech III', sections: ['AI&ROB'] },
  ],
  Even: [
    { semKey: 'II', sections: ['IT-1', 'IT-2', 'IT-3', 'EEE-1', 'EEE-2', 'BIO-1', 'BIO-2', 'CHEM', 'CIVIL'] },
    { semKey: 'IV', sections: ['IT-1', 'IT-2', 'IT-3'] },
    { semKey: 'VI', sections: ['IT-1', 'IT-2', 'IT-3'] },
    { semKey: 'VIII', sections: ['IT-1', 'IT-2', 'IT-3'] },
    { semKey: 'M.Tech II', sections: ['AI&ROB'] },
    { semKey: 'M.Tech IV', sections: ['AI&ROB'] },
  ],
};

// First year (Sem I in Odd, Sem II in Even) is taught by the Humanities department, so the class-level menus leave it
// out unless 'Include first year' is ticked (firstYear=1). Our faculty's first-year periods stay in their own
// timetables, the workload and the master timetable either way.
const FIRST_YEAR_KEY = { Odd: 'I', Even: 'II' };
export const wantFirstYear = (q) => String(q?.firstYear) === '1';
export const classesFor = (semType, includeFirst) => CLASSES[semType].filter((c) => includeFirst || c.semKey !== FIRST_YEAR_KEY[semType]);

const buildMeta = (q) => {
  const sc = scope(q);
  return { ...META, ...sc, classes: classesFor(sc.semType, wantFirstYear(q)) };
};

const scope = (q) => ({
  academicYear: q.academicYear || getAcademicYear(),
  semType: q.semType === 'Even' ? 'Even' : 'Odd',
});

const plain = (s) => ({
  ...s,
  faculty: (s.faculty || []).map((f) => (f && f._id ? String(f._id) : String(f))),
  subject: s.subject && s.subject._id ? String(s.subject._id) : s.subject ? String(s.subject) : null,
});

// Remember which faculty an edit touched (for "Notify faculty of changes"). Never blocks the edit itself.
const logChanges = async (sc, before, after, by) => {
  try {
    const rows = diffBlocks(before, after);
    return rows.length ? await TimetableChange.insertMany(rows.map((r) => ({ ...sc, ...r, by }))) : [];
  } catch (e) {
    console.error('change log failed:', e.message);
    return [];
  }
};

// The in-charge ticked "mail the affected faculty" on this edit: send now, using their saved mailbox if they have one,
// otherwise the server's default sender. Never fails the edit; the result says who could not be mailed.
const notifyNow = async (sc, docs, req) => {
  const out = { sent: 0, failed: [] };
  if (!docs.length) return out;
  try {
    const me = await User.findById(req.user._id).select('+mailSender').lean();
    const custom = me?.mailSender?.passEnc ? await customFor(req, { sender: 'me' }) : null;
    if (!custom && !mailConfigured()) return { ...out, failed: ['mail is not set up on the server'] };
    const users = await User.find({ _id: { $in: [...new Set(docs.map((d) => String(d.faculty)))] } }).select('fullName email').lean();
    for (const u of users) {
      const mine = docs.filter((d) => String(d.faculty) === String(u._id));
      try {
        if (!/^\S+@\S+\.\S+$/.test(u.email || '')) throw new Error('no email');
        await sendMail({
          to: u.email,
          subject: `Change in your timetable ${sc.academicYear} ${sc.semType} semester - Dept. of IT`,
          text: changeMailText(u.fullName, mine, { portalUrl: process.env.CLIENT_URL || 'https://eduprefs.vercel.app' }),
          replyTo: req.user?.email,
          custom,
        });
        await TimetableChange.updateMany({ _id: { $in: mine.map((m) => m._id) } }, { $set: { notifiedAt: new Date() } });
        out.sent += 1;
      } catch (e) {
        out.failed.push(u.fullName);
      }
    }
  } catch (e) {
    out.failed.push(e.message);
  }
  return out;
};

const loadScope = async (sc) =>
  (
    await TimetableSlot.find(sc)
      .populate('faculty', 'fullName department phone email')
      .populate('subject', 'name code shortName')
      .lean()
  ).map(inferCourse); // slots allotted before the scheme catalogue get their scheme course by name/code

// @route GET /api/timetable/meta
// Teachers (non-admin) only get their own timetable and the classes they are involved in.
const classLabAccess = (req) => hasAccess(req.user, 'timetableClassLab'); // every class and lab timetable, but individual ones only their own
const isTeacher = (req) => !canViewTimetable(req.user); // download-only office accounts see everything, like the coordinator
const teacherKeys = async (req, sc) => {
  const [slots, settings] = await Promise.all([loadScope(sc), loadSettings(sc)]);
  return myClassKeys(req.user, slots, settings, CLASSES[sc.semType]);
};
const deny = (res) => res.status(403).json({ success: false, message: 'You can only view your own timetable and the classes you are involved in' });

export const getMeta = async (req, res, next) => {
  try {
    const q = { ...req.query };
    if (!q.academicYear) {
      // No term asked for: open the one worked on last, else the current AY
      const last = await TimetableSlot.findOne().sort({ updatedAt: -1 }).select('academicYear semType').lean();
      if (last) { q.academicYear = last.academicYear; q.semType = last.semType; }
    }
    const meta = buildMeta(q);
    meta.classRooms = Object.fromEntries((await loadSettings(scope(q))).classes.filter((c) => c.room).map((c) => [`${c.semKey}|${c.section}`, c.room]));
    if (isTeacher(req) && !classLabAccess(req)) meta.classes = restrictClasses(meta.classes, await teacherKeys(req, scope(q)));
    const ls = labScope(req.user); // a lab operator sees only the assigned labs
    if (ls) { meta.labRooms = meta.labRooms.filter((r) => ls.includes(r)); meta.classes = []; }
    res.json({ success: true, data: meta });
  } catch (e) {
    next(e);
  }
};

// @desc   All slots for an academic year + semester type (everybody logged in can view)
// @route  GET /api/timetable/slots
export const getSlots = async (req, res, next) => {
  try {
    const sc = scope(req.query);
    let slots = await loadScope(sc);
    if (isTeacher(req) && !classLabAccess(req)) slots = visibleSlots(req.user, slots, await teacherKeys(req, sc));
    const ls = labScope(req.user);
    if (ls) slots = slots.filter((s) => ls.includes(s.room));
    res.json({ success: true, count: slots.length, data: slots });
  } catch (e) {
    next(e);
  }
};

// @desc   Place a class, a lab block (any number of periods), or a blocked/external slot
// @route  POST /api/timetable/place   (admin)
// body: { day, startPeriod, count, kind, title, subject, faculty[], semKey, section, batch, room,
//         force, replaceBlockId, academicYear, semType }
export const placeBlock = async (req, res, next) => {
  try {
    const sc = scope(req.body);
    const { day, startPeriod, kind, title, subject, semKey, section, batch, room, force, replaceBlockId } = req.body;
    const course = req.body.courseCode && semKey ? findCourse(semKey, String(req.body.courseCode)) : null;
    const count = Math.max(1, Math.min(PERIODS_PER_DAY, Number(req.body.count) || 1));
    const faculty = (req.body.faculty || []).map(String);

    if (!title || !kind || day == null || !startPeriod) {
      return res.status(400).json({ success: false, message: 'day, startPeriod, kind and title are required' });
    }
    const needsClass = ['theory', 'lab', 'project', 'elective', 'activity', 'mentoring'].includes(kind);
    if (needsClass && (!semKey || !section)) {
      return res.status(400).json({ success: false, message: 'Choose the semester and section' });
    }
    if (['external', 'blocked'].includes(kind) && faculty.length === 0) {
      return res.status(400).json({ success: false, message: 'Choose the faculty member whose slot is blocked' });
    }

    const blockId = replaceBlockId || crypto.randomUUID();
    const proposed = Array.from({ length: count }, (_, i) => ({
      ...sc,
      day: Number(day),
      period: Number(startPeriod) + i,
      kind,
      title: String(title).trim(),
      subject: subject || undefined,
      courseCode: course?.code,
      courseName: course?.name,
      courseAbbr: course?.abbr,
      group: String(req.body.group || '').trim() || course?.group,
      faculty,
      semKey: needsClass ? semKey : undefined,
      section: needsClass ? section : undefined,
      serviceSem: kind === 'external' ? String(req.body.serviceSem || '').trim().slice(0, 12) || undefined : undefined,
      serviceDept: kind === 'external' ? String(req.body.serviceDept || '').trim().slice(0, 40) || undefined : undefined,
      serviceSection: kind === 'external' ? String(req.body.serviceSection || '').trim().slice(0, 20) || undefined : undefined,
      batch: batch || undefined,
      room: room || undefined,
      blockId,
    }));

    const existing = (await TimetableSlot.find(sc).lean()).map(plain);
    const { errors, warnings } = checkPlacement(existing, proposed, { ignoreBlockId: replaceBlockId });

    if (errors.length) {
      return res.status(409).json({ success: false, blocked: true, errors, warnings, message: errors[0].message });
    }
    if (warnings.length && !force) {
      return res.status(409).json({ success: false, needsConfirm: true, errors: [], warnings, message: warnings[0].message });
    }

    const before = replaceBlockId ? existing.filter((x) => x.blockId === replaceBlockId) : [];
    if (replaceBlockId) await TimetableSlot.deleteMany({ ...sc, blockId: replaceBlockId });
    const created = await TimetableSlot.insertMany(proposed.map((p) => ({ ...p, createdBy: req.user._id })));
    const logged = await logChanges(sc, before, created.map((c) => plain(c.toObject())), req.user._id);
    const mailed = req.body.notify ? await notifyNow(sc, logged, req) : undefined;
    res.status(201).json({ success: true, blockId, count: created.length, warnings, mailed });
  } catch (e) {
    next(e);
  }
};

// @route DELETE /api/timetable/block/:blockId   (admin)
export const deleteBlock = async (req, res, next) => {
  try {
    const old = (await TimetableSlot.find({ blockId: req.params.blockId }).lean()).map(plain);
    const r = await TimetableSlot.deleteMany({ blockId: req.params.blockId });
    let mailed;
    if (old.length) {
      const sc = { academicYear: old[0].academicYear, semType: old[0].semType };
      const logged = await logChanges(sc, old, [], req.user._id);
      if (req.query.notify === '1') mailed = await notifyNow(sc, logged, req);
    }
    res.json({ success: true, deleted: r.deletedCount, mailed });
  } catch (e) {
    next(e);
  }
};

// @desc   Day-wise load and free slots for one faculty member
// @route  GET /api/timetable/faculty/:id/availability
export const facultyAvailability = async (req, res, next) => {
  try {
    if ((isTeacher(req) && String(req.user._id) !== req.params.id) || labScope(req.user)) return deny(res);
    const sc = scope(req.query);
    const entries = (await TimetableSlot.find(sc).lean()).map(plain);
    const settings = await loadSettings(sc);
    res.json({
      success: true,
      data: {
        workload: workloadOf(entries, { _id: req.params.id }, settings),
        loadByDay: facultyLoadByDay(entries, req.params.id),
        free: freeSlotsForFaculty(entries, req.params.id),
      },
    });
  } catch (e) {
    next(e);
  }
};

// @route GET /api/timetable/my   (logged-in faculty sees their own individual timetable)
export const myTimetable = async (req, res, next) => {
  try {
    const sc = scope(req.query);
    const slots = await TimetableSlot.find({ ...sc, faculty: req.user._id })
      .populate('faculty', 'fullName')
      .populate('subject', 'name code shortName')
      .lean();
    res.json({ success: true, data: slots });
  } catch (e) {
    next(e);
  }
};

const orderedFaculty = async (select) => {
  const [users, saved] = await Promise.all([
    User.find({ role: 'teacher' }).select(select).lean(),
    TimetableFacultyOrder.findOne({ key: 'default' }).lean(),
  ]);
  return orderFaculty(users, saved?.ids || []).map((u) => ({ ...u, group: isItFaculty(u) ? 'it' : 'other' }));
};

// @desc   Faculty directory for the timetable pickers, in the timetable order
// @route  GET /api/timetable/faculty
export const listFaculty = async (req, res, next) => {
  try {
    if (labScope(req.user)) return res.json({ success: true, data: [], custom: false });
    if (isTeacher(req)) {
      const me = (await orderedFaculty('fullName department phone email')).filter((u) => String(u._id) === String(req.user._id));
      return res.json({ success: true, data: me, custom: false });
    }
    res.json({ success: true, data: await orderedFaculty('fullName department phone email'), custom: !!(await TimetableFacultyOrder.exists({ key: 'default' })) });
  } catch (e) {
    next(e);
  }
};

// @desc   Who is already allotted to each subject in the EduPrefs allocation (suggestions for the timetable)
// @route  GET /api/timetable/subject-faculty  (admin)  -> { data: { <subjectId>: [teacherId, ...] } }
export const subjectFaculty = async (req, res, next) => {
  try {
    const rows = await Allocation.find({ academicYear: scope(req.query).academicYear }).select('subject teacher').lean();
    const map = {};
    for (const r of rows) (map[String(r.subject)] ||= []).push(String(r.teacher));
    res.json({ success: true, data: map });
  } catch (e) {
    next(e);
  }
};

// @desc   Add a faculty member from another department (e.g. Mathematics for PQT) so they can be allotted
//         and get an individual timetable. They have no usable login (random password) and are not
//         listed as department teaching staff on the allocation sheets.
// @route  POST /api/timetable/external-faculty  (admin) body: { fullName, department, email?, phone? }
// @desc   Subjects with the short name used in the grid (for the allot dialog)
// @route  GET /api/timetable/subjects  (admin)
export const timetableSubjects = async (req, res, next) => {
  try {
    const rows = await Subject.find().sort({ semesterNumber: 1, name: 1 }).lean();
    res.json({ success: true, data: rows.map((s) => ({ ...s, abbr: subjectAbbr(s, 'theory') })) });
  } catch (e) {
    next(e);
  }
};

// @desc   Scheme courses of a class (exact code and name), each linked to the matching EduPrefs subject
// @route  GET /api/timetable/scheme?semKey=IV  (admin)
export const schemeCourses = async (req, res, next) => {
  try {
    const subjects = await Subject.find().select('name code shortName').lean();
    const data = courseList(String(req.query.semKey || ''), subjects);
    res.json({ success: true, data: data || { regulation: '', groups: {}, courses: [] } });
  } catch (e) {
    next(e);
  }
};

export const addExternalFaculty = async (req, res, next) => {
  try {
    const fullName = String(req.body.fullName || '').trim();
    const department = String(req.body.department || '').trim();
    if (!fullName || !department) return res.status(400).json({ success: false, message: 'Name and department are required' });
    const existing = (await User.find({ role: 'teacher' }).select('fullName department phone email designation').lean()).find(
      (u) => sameName(u.fullName, fullName) && String(u.department || '').trim().toLowerCase() === department.toLowerCase()
    );
    if (existing) {
      // Adding the same person again with an email / phone fills those in (for visiting faculty only)
      const mail = String(req.body.email || '').trim().toLowerCase();
      const phone = String(req.body.phone || '').trim();
      if ((mail || phone) && existing.designation === 'Visiting Faculty') {
        if (mail && mail !== existing.email && (await User.exists({ email: mail, _id: { $ne: existing._id } }))) {
          return res.status(409).json({ success: false, message: 'That email is already used by someone else' });
        }
        const upd = await User.findByIdAndUpdate(existing._id, { ...(mail ? { email: mail } : {}), ...(phone ? { phone } : {}) }, { new: true }).select('fullName department phone email').lean();
        return res.json({ success: true, data: upd, existed: true, updated: true });
      }
      return res.json({ success: true, data: existing, existed: true });
    }
    const slug = `${fullName}.${department}`.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
    const email = String(req.body.email || '').trim().toLowerCase() || `${slug}@external.invalid`;
    if (await User.exists({ email })) return res.status(409).json({ success: false, message: 'That email is already used by someone else' });
    const user = await User.create({
      fullName,
      department,
      email,
      phone: String(req.body.phone || '').trim() || undefined,
      designation: 'Visiting Faculty',
      role: 'teacher',
      password: crypto.randomBytes(16).toString('hex'),
    });
    res.status(201).json({ success: true, data: { _id: user._id, fullName, department, phone: user.phone, email } });
  } catch (e) {
    next(e);
  }
};

// @route PUT /api/timetable/faculty-order   (admin) body: { ids: [userId, ...] }
export const saveFacultyOrder = async (req, res, next) => {
  try {
    const ids = (req.body.ids || []).map(String);
    await TimetableFacultyOrder.findOneAndUpdate({ key: 'default' }, { $set: { ids } }, { upsert: true, setDefaultsOnInsert: true });
    res.json({ success: true });
  } catch (e) {
    next(e);
  }
};

// @route DELETE /api/timetable/faculty-order   (admin) back to the default department order
export const resetFacultyOrder = async (req, res, next) => {
  try {
    await TimetableFacultyOrder.deleteOne({ key: 'default' });
    res.json({ success: true });
  } catch (e) {
    next(e);
  }
};

const loadSettings = async (sc) => {
  const saved = await TimetableSettings.findOne(sc).lean();
  if (saved) {
    // A term that has its own settings but no signature yet uses the latest signature uploaded for any term
    let signatures = saved.signatures || {};
    if (!signatures.ttIncharge || !signatures.hod) {
      const docs = await TimetableSettings.find({ $or: [{ 'signatures.ttIncharge': { $gt: '' } }, { 'signatures.hod': { $gt: '' } }] }).sort({ updatedAt: -1 }).lean();
      signatures = {
        ttIncharge: signatures.ttIncharge || docs.find((d) => d.signatures?.ttIncharge)?.signatures.ttIncharge || '',
        // the second member's signature follows only when the first one is also being carried over (a new term)
        ttIncharge2: signatures.ttIncharge2 || (signatures.ttIncharge ? '' : docs.find((d) => d.signatures?.ttIncharge2)?.signatures.ttIncharge2 || ''),
        hod: signatures.hod || docs.find((d) => d.signatures?.hod)?.signatures.hod || '',
      };
    }
    return {
      wef: saved.wef || '',
      coordinators: saved.coordinators?.length ? saved.coordinators : DEFAULT_COORDINATORS,
      classes: withDefaultRooms(saved.classes || [], sc.semType),
      signatures,
      workload: saved.workload || [],
      workloadExclude: saved.workloadExclude || [],
      courseCoordinators: saved.courseCoordinators || [],
      manualCourses: saved.manualCourses || [],
      firstYearLabs: saved.firstYearLabs,
      labs: withDefaultLabs(saved.labs || []),
    };
  }
  // First time for this year/semester: start from the in-charges and signatures last saved
  // (department-wide only; w.e.f., rooms, class in-charges and mentors change every semester).
  const previous = await TimetableSettings.findOne({}).sort({ updatedAt: -1 }).lean();
  return {
    wef: '',
    coordinators: previous?.coordinators?.length ? previous.coordinators : DEFAULT_COORDINATORS,
    classes: withDefaultRooms([], sc.semType),
    workload: [],
    courseCoordinators: [],
    manualCourses: [],
    labs: withDefaultLabs(previous?.labs || []),
    signatures: previous?.signatures || {},
  };
};

// @route GET /api/timetable/settings
export const getSettings = async (req, res, next) => {
  try {
    const sc = scope(req.query);
    const data = await loadSettings(sc);
    const ls = labScope(req.user);
    if (ls) { data.classes = []; data.labs = (data.labs || []).filter((l) => ls.includes(l.room)); }
    if (isTeacher(req) && !classLabAccess(req)) {
      const keys = await teacherKeys(req, sc);
      data.classes = (data.classes || []).filter((c) => keys.has(`${c.semKey}|${c.section}`));
    }
    res.json({ success: true, data });
  } catch (e) {
    next(e);
  }
};

// @route PUT /api/timetable/settings   (admin) body: any of { wef, coordinators[], classes[], signatures }
// Only the fields sent are changed, so the signature card and the details card save independently.
export const saveSettings = async (req, res, next) => {
  try {
    const sc = scope(req.body);
    const { wef, coordinators, classes, signatures, workloadEntry, labEntry } = req.body;
    const set = {};
    if (wef !== undefined) set.wef = wef || '';
    if (coordinators !== undefined) set.coordinators = coordinators || [];
    if (classes !== undefined) set.classes = classes || [];
    if (signatures !== undefined) {
      const clean = {};
      for (const k of ['ttIncharge', 'ttIncharge2', 'hod']) {
        const v = signatures?.[k] || '';
        if (v && !isValidSignature(v)) {
          return res.status(400).json({ success: false, message: 'Signature must be a PNG or JPEG image under 500 KB' });
        }
        clean[k] = v;
      }
      set.signatures = clean;
    }
    if (workloadEntry?.faculty) {
      // one faculty member's hand-entered project / admin hours; blank clears the value
      const cur = (await TimetableSettings.findOne(sc).select('workload').lean())?.workload || [];
      const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? undefined : Math.max(0, Number(v)));
      const entry = { faculty: workloadEntry.faculty, projects: num(workloadEntry.projects), others: num(workloadEntry.others) };
      set.workload = [...cur.filter((w) => String(w.faculty) !== String(workloadEntry.faculty)), entry];
    }
    if (labEntry?.room) {
      const cur = (await TimetableSettings.findOne(sc).select('labs').lean())?.labs || [];
      const pick = (p = {}) => ({ name: String(p.name || '').trim(), email: String(p.email || '').trim(), phone: String(p.phone || '').trim(), ...(p.role !== undefined ? { role: String(p.role).trim() } : {}) });
      set.labs = [...cur.filter((l) => l.room !== labEntry.room), { room: labEntry.room, incharge: pick(labEntry.incharge), staff: pick(labEntry.staff) }];
    }
    const doc = await TimetableSettings.findOneAndUpdate(sc, { $set: set }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
    res.json({ success: true, data: doc });
  } catch (e) {
    next(e);
  }
};

// @desc   Download timetables as Excel (default) or PDF (format=pdf); A4, fit to one page.
// @route  GET /api/timetable/export?type=class|faculty|room&format=xlsx|pdf&all=1&semKey&section&id&room
export const exportTimetable = async (req, res, next) => {
  try {
    const { type } = req.query;
    if (!['class', 'faculty', 'room'].includes(type)) {
      return res.status(400).json({ success: false, message: 'type must be class, faculty or room' });
    }
    const sc = scope(req.query);
    const ls = labScope(req.user);
    if (ls) {
      if (type !== 'room') return deny(res);
      if (req.query.all !== '1' && !ls.includes(req.query.room)) return deny(res);
    }
    if (isTeacher(req)) {
      if (type === 'faculty') {
        if (req.query.all === '1' || req.query.group) return deny(res);
        req.query.id = String(req.user._id);
      } else if (!classLabAccess(req)) {
        if (type === 'room' || req.query.all === '1' || req.query.group) return deny(res);
        if (!(await teacherKeys(req, sc)).has(`${req.query.semKey}|${req.query.section}`)) return deny(res);
      }
    }
    const [slots, faculty, settings] = await Promise.all([
      loadScope(sc),
      orderedFaculty('fullName phone email department'),
      loadSettings(sc),
    ]);
    const opts = {
      type,
      meta: buildMeta(req.query),
      slots,
      faculty,
      settings,
      all: req.query.all === '1',
      group: req.query.group,
      dept: req.query.dept,
      semKey: req.query.semKey,
      section: req.query.section,
      id: req.query.id,
      room: req.query.room,
      semAll: req.query.semAll === '1',
      program: req.query.program,
      rooms: ls || undefined, // an 'all labs' download of a lab operator holds only the assigned labs
      sign: req.query.sign !== '0', // sign=0 prints the timetable without the signature pictures
    };
    const fmt = ['pdf', 'docx'].includes(req.query.format) ? req.query.format : 'xlsx';
    const buffer = fmt === 'pdf' ? await buildTimetablePdf(opts) : fmt === 'docx' ? await buildTimetableDocx(opts) : Buffer.from(await buildTimetableWorkbook(opts));
    const who = faculty.find((f) => String(f._id) === String(req.query.id));
    const base = timetableFileBase({ ...opts, facultyName: who?.fullName });
    const name = `${base}.${fmt}`;
    res.setHeader('Content-Type', { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }[fmt]);
    res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.send(buffer);
  } catch (e) {
    next(e);
  }
};

// @desc   One ZIP with the three PDFs that go to the faculty by mail: all class TTs, all individual TTs, all lab TTs
// @route  GET /api/timetable/export/mail-pack?academicYear&semType&firstYear=1&sign=0
export const exportMailPack = async (req, res, next) => {
  try {
    const sc = scope(req.query);
    const [slots, faculty, settings] = await Promise.all([loadScope(sc), orderedFaculty('fullName phone email department'), loadSettings(sc)]);
    const base = { meta: buildMeta(req.query), slots, faculty, settings, all: true, sign: req.query.sign !== '0' };
    const parts = [
      { type: 'class' },
      { type: 'faculty' },
      { type: 'room' },
    ];
    const zip = new JSZip();
    for (const part of parts) {
      const opts = { ...base, type: part.type };
      zip.file(`${timetableFileBase(opts)}.pdf`, await buildTimetablePdf(opts));
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    const name = `IT Timetables ${sc.academicYear} ${sc.semType} sem.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.send(buffer);
  } catch (e) {
    next(e);
  }
};

// @desc   Planning a leave: who is free for one of my periods (all hours of a 2- or 3-hour block together)
// @route  GET /api/timetable/free-faculty?academicYear&semType&firstYear&day=0..5&period=1..6&facultyId (teachers: always their own)
export const getFreeFaculty = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const sc = scope(req.query);
    const day = Number(req.query.day);
    const period = Number(req.query.period);
    const meta = buildMeta(req.query);
    if (!Number.isInteger(day) || day < 0 || day >= meta.days.length || !meta.periods.some((p) => p.n === period)) return res.status(400).json({ success: false, message: 'day and period are needed' });
    const meId = isTeacher(req) ? String(req.user._id) : String(req.query.facultyId || req.user._id);
    const [slots, faculty, settings] = await Promise.all([loadScope(sc), orderedFaculty('fullName department'), loadSettings(sc)]);
    const relieved = new Set((settings.workloadExclude || []).map(String));
    const data = freeFacultyForSlot({ slots, faculty: faculty.filter((f) => f.group === 'it' && !relieved.has(String(f._id)) && !isRelieved(f.fullName)), meId, day, period });
    if (!data) return res.status(404).json({ success: false, message: 'You have no class in that period' });
    res.json({ success: true, data: { day: meta.days[day], ...data } });
  } catch (e) {
    next(e);
  }
};

// ---- Mail the timetables to the faculty --------------------------------------------------------
// @route GET /api/timetable/mail/status
export const mailStatus = async (req, res, next) => {
  try {
    const me = await User.findById(req.user._id).select('+mailSender').lean();
    const ms = me?.mailSender;
    const mine = ms?.passEnc ? { host: ms.host, port: ms.port, user: ms.user, from: ms.from } : null;
    res.json({ success: true, data: { configured: mailConfigured(), from: mailFrom(), senders: publicSenders(), canRemember: canRemember(), mine } });
  } catch (e) { next(e); }
};
// @route PUT /api/timetable/mail/my-sender   body { host, port, user, pass, from }  (remember my mailbox, password encrypted)
export const saveMySender = async (req, res, next) => {
  try {
    if (!canRemember()) return res.status(400).json({ success: false, message: 'Remembering a mailbox needs MAIL_SECRET_KEY in the server environment. Ask the admin to add it, or type the mailbox for each send.' });
    const m = cleanMailbox(req.body);
    await User.findByIdAndUpdate(req.user._id, { $set: { mailSender: { host: m.host, port: m.port, user: m.user, from: m.from, passEnc: encryptSecret(m.pass) } } });
    res.json({ success: true });
  } catch (e) {
    if (/Mail server|sender mail|app password/.test(e.message)) return res.status(400).json({ success: false, message: e.message });
    next(e);
  }
};
// @route DELETE /api/timetable/mail/my-sender
export const deleteMySender = async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, { $unset: { mailSender: 1 } });
    res.json({ success: true });
  } catch (e) { next(e); }
};

// The mailbox a send should use: one typed on the page (custom), the person's remembered one ('me'), or a server sender
const customFor = async (req, b) => {
  if (b.custom) return cleanMailbox(b.custom);
  if (b.sender === 'me') {
    const ms = (await User.findById(req.user._id).select('+mailSender').lean())?.mailSender;
    if (!ms?.passEnc) throw new Error('Mail server: you have not saved a mailbox yet');
    return cleanMailbox({ host: ms.host, port: ms.port, user: ms.user, from: ms.from, pass: decryptSecret(ms.passEnc) });
  }
  return null;
};

// @route GET /api/timetable/mail/recipients?academicYear&semType&firstYear=1&mode=own|combined
export const mailRecipients = async (req, res, next) => {
  try {
    const sc = scope(req.query);
    const mode = req.query.mode === 'combined' ? 'combined' : 'own';
    const classes = classesFor(sc.semType, wantFirstYear(req.query));
    const [slots, settings, faculty] = await Promise.all([loadScope(sc), loadSettings(sc), orderedFaculty('fullName email department')]);
    const data = faculty.filter((f) => f.group === 'it').map((f) => {
      const pack = packFor({ user: f, slots, settings, classes, mode });
      const mine = slots.some((s) => (s.faculty || []).some((x) => String(x?._id || x) === String(f._id)));
      return { id: String(f._id), fullName: f.fullName, email: f.email || '', hasPeriods: mine, files: pack.length };
    });
    res.json({ success: true, data });
  } catch (e) {
    next(e);
  }
};

// @desc   Mail one faculty member (or a test address) their timetable PDFs. The page calls this once per person.
// @route  POST /api/timetable/mail/send  body: { academicYear, semType, firstYear, sign, mode, facultyId, testTo, subject, message }
export const mailSend = async (req, res, next) => {
  try {
    const b = req.body || {};
    const q = { academicYear: b.academicYear, semType: b.semType, firstYear: b.firstYear ? '1' : '0' };
    const sc = scope(q);
    const mode = b.mode === 'combined' ? 'combined' : 'own';
    const [slots, faculty, settings] = await Promise.all([loadScope(sc), orderedFaculty('fullName phone email department'), loadSettings(sc)]);
    const who = faculty.find((f) => String(f._id) === String(b.facultyId));
    if (!who) return res.status(404).json({ success: false, message: 'Faculty not found' });
    const to = String(b.testTo || who.email || '').trim();
    if (!/^\S+@\S+\.\S+$/.test(to)) return res.status(400).json({ success: false, message: `${who.fullName}: no valid email address` });
    const meta = buildMeta(q);
    const base = { meta, slots, faculty, settings, sign: b.sign !== false };
    const attachments = [];
    for (const o of packFor({ user: who, slots, settings, classes: meta.classes, mode })) {
      const opts = { ...base, ...o };
      attachments.push({ filename: `${timetableFileBase({ ...opts, facultyName: who.fullName })}.pdf`, content: await buildTimetablePdf(opts), contentType: 'application/pdf' });
    }
    const custom = await customFor(req, b);
    const subject = String(b.subject || '').trim() || `Timetable ${sc.academicYear} ${sc.semType} semester - Dept. of IT`;
    await sendMail({ to, subject: b.testTo ? `[TEST] ${subject}` : subject, text: mailText(who.fullName, b.message), attachments, replyTo: req.user?.email, sender: b.sender && b.sender !== 'me' ? String(b.sender) : undefined, custom });
    res.json({ success: true, data: { to, files: attachments.length } });
  } catch (e) {
    if (/^(Mail server|Type the|Mail server address)|SMTP|Invalid login|ECONN|EAUTH|ETIMEDOUT|Greeting|Username and Password|ENOTFOUND/i.test(String(e.message))) return res.status(502).json({ success: false, message: `Mail server: ${e.message}` });
    next(e);
  }
};

// @desc   Timetable facts for the dashboard: my day today and week load (everyone), what needs attention (timetable in-charge)
// @route  GET /api/timetable/dashboard
export const dashboardTimetable = async (req, res, next) => {
  try {
    const sc = scope(req.query);
    const meta = buildMeta(req.query);
    const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
    const dow = ist.getUTCDay(); // 0 = Sunday
    const day = dow === 0 ? null : dow - 1; // 0 = Monday ... 5 = Saturday
    const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
    const [slots, mySettings] = await Promise.all([loadScope(sc), loadSettings(sc)]);
    const me = String(req.user._id);
    const load = weekLoad(slots, me);
    const data = {
      academicYear: sc.academicYear,
      semType: sc.semType,
      days: meta.days,
      periods: meta.periods,
      meId: me,
      week: meta.days.map((name, d) => ({ day: d, name, blocks: dayFor({ slots, meId: me, day: d, periods: meta.periods }) })),
      subjects: load.some(Boolean)
        ? mySubjects({ blocks: withCoordinators(courseBlocks({ slots, classes: CLASSES[sc.semType], semType: sc.semType }), mySettings.courseCoordinators, mySettings.manualCourses), slots, meId: me, myName: req.user.fullName })
        : [],
      today: day == null ? null : { day, name: meta.days[day], blocks: dayFor({ slots, meId: me, day, periods: meta.periods }), ...periodNow(meta.periods, minutes) },
      load,
      totalPeriods: load.reduce((a, b) => a + b, 0),
      recentChanges: (await TimetableChange.find({ ...sc, faculty: req.user._id, notifiedAt: { $gte: new Date(Date.now() - 7 * 864e5) } }).sort({ notifiedAt: -1 }).limit(6).lean())
        .map((c) => ({ action: c.action, before: c.before, after: c.after, at: c.notifiedAt })),
    };
    const isHod = [...(req.user.responsibilities || []), req.user.designation || ''].some((r) => /\bhod\b|\bhead\b/i.test(String(r))); // 'HOD', 'Head of Department', 'Professor & Head' ...
    if (hasAccess(req.user, 'timetable') || isHod) {
      const [settings, faculty, pend, allocRows] = await Promise.all([
        loadSettings(sc),
        orderedFaculty('fullName'),
        TimetableChange.find({ ...sc, notifiedAt: { $exists: false } }).select('faculty').lean(),
        Allocation.find({ academicYear: sc.academicYear }).populate('subject', 'name code semesterNumber').populate('teacher', 'fullName').lean(),
      ]);
      const relieved = new Set((settings.workloadExclude || []).map(String));
      const it = faculty.filter((f) => f.group === 'it' && !relieved.has(String(f._id)) && !isRelieved(f.fullName));
      const rooms = Object.fromEntries((settings.classes || []).filter((c) => c.room).map((c) => [`${c.semKey}|${c.section}`, c.room]));
      const tentative = classesFor(sc.semType, false).filter((c) => !String(c.semKey).startsWith('M.Tech')).flatMap((c) => c.sections.filter((sec) => isTentative(rooms[`${c.semKey}|${sec}`])).map((sec) => `${c.semKey} Sem ${sec}`));
      data.isHod = isHod;
      data.department = departmentToday({ slots, faculty: it, day, periodCount: meta.periodsPerDay, nowPeriod: data.today?.current });
      data.attention = {
        ...attention({ slots, faculty: it, day, periodCount: meta.periodsPerDay, maxPerDay: meta.maxPeriodsPerDay, tentative }),
        notPlaced: notPlaced({
          allocations: allocRows.filter((a) => a.subject && a.teacher).map((a) => ({ subjectId: a.subject._id, code: a.subject.code, name: a.subject.name, semesterNumber: a.subject.semesterNumber, teacherId: a.teacher._id, teacherName: a.teacher.fullName })),
          slots,
          semType: sc.semType,
        }),
        completion: completion({ classes: classesFor(sc.semType, false).filter((c) => !String(c.semKey).startsWith('M.Tech')), slots, scheme: schemeFor }),
        pendingEdits: pend.length,
        pendingFaculty: new Set(pend.map((x) => String(x.faculty))).size,
      };
    }
    res.json({ success: true, data });
  } catch (e) {
    next(e);
  }
};

// ---- Tell faculty their timetable changed -----------------------------------------------------
// @route GET /api/timetable/changes?academicYear&semType   -> pending (not yet mailed) changes, grouped by faculty
export const pendingChanges = async (req, res, next) => {
  try {
    const sc = scope(req.query);
    const rows = await TimetableChange.find({ ...sc, notifiedAt: { $exists: false } }).sort({ createdAt: 1 }).populate('faculty', 'fullName email').lean();
    const by = new Map();
    for (const r of rows) {
      if (!r.faculty) continue;
      const k = String(r.faculty._id);
      if (!by.has(k)) by.set(k, { id: k, fullName: r.faculty.fullName, email: r.faculty.email || '', entries: [] });
      by.get(k).entries.push({ action: r.action, before: r.before, after: r.after, at: r.createdAt });
    }
    res.json({ success: true, data: [...by.values()].sort((a, b) => a.fullName.localeCompare(b.fullName)) });
  } catch (e) { next(e); }
};

// @route POST /api/timetable/changes/notify  body { academicYear, semType, facultyId, note, testTo, sender, custom }
// Mails one faculty member their pending changes, then marks them as told (a test mail marks nothing).
export const notifyChange = async (req, res, next) => {
  try {
    const b = req.body || {};
    const sc = scope(b);
    const who = await User.findById(b.facultyId).select('fullName email').lean();
    if (!who) return res.status(404).json({ success: false, message: 'Faculty not found' });
    const pending = await TimetableChange.find({ ...sc, faculty: who._id, notifiedAt: { $exists: false } }).sort({ createdAt: 1 }).lean();
    if (!pending.length) return res.status(400).json({ success: false, message: `${who.fullName}: no pending changes` });
    const to = String(b.testTo || who.email || '').trim();
    if (!/^\S+@\S+\.\S+$/.test(to)) return res.status(400).json({ success: false, message: `${who.fullName}: no valid email address` });
    const custom = await customFor(req, b);
    const subject = `Change in your timetable ${sc.academicYear} ${sc.semType} semester - Dept. of IT`;
    await sendMail({
      to,
      subject: b.testTo ? `[TEST] ${subject}` : subject,
      text: changeMailText(who.fullName, pending, { portalUrl: process.env.CLIENT_URL || 'https://eduprefs.vercel.app', note: b.note }),
      replyTo: req.user?.email,
      sender: b.sender && b.sender !== 'me' ? String(b.sender) : undefined,
      custom,
    });
    if (!b.testTo) await TimetableChange.updateMany({ _id: { $in: pending.map((p) => p._id) } }, { $set: { notifiedAt: new Date() } });
    res.json({ success: true, data: { to, changes: pending.length } });
  } catch (e) {
    if (/^(Mail server|Type the|Mail server address)|SMTP|Invalid login|ECONN|EAUTH|ETIMEDOUT|Greeting|Username and Password|ENOTFOUND/i.test(String(e.message))) return res.status(502).json({ success: false, message: `Mail server: ${e.message}` });
    next(e);
  }
};

// @route POST /api/timetable/changes/dismiss  body { academicYear, semType, facultyId? }  -> mark as told without mailing
export const dismissChanges = async (req, res, next) => {
  try {
    const b = req.body || {};
    const q = { ...scope(b), notifiedAt: { $exists: false } };
    if (b.facultyId) q.faculty = b.facultyId;
    const r = await TimetableChange.updateMany(q, { $set: { notifiedAt: new Date() } });
    res.json({ success: true, data: { cleared: r.modifiedCount } });
  } catch (e) { next(e); }
};

// @desc   Excel template to fill in and import (any logged-in admin)
// @route  GET /api/timetable/template
export const downloadTemplate = async (req, res, next) => {
  try {
    const [users, subjects] = await Promise.all([
      User.find({ role: 'teacher' }).select('fullName email').sort({ fullName: 1 }).lean(),
      Subject.find({}).select('code name').sort({ code: 1 }).lean(),
    ]);
    const buffer = Buffer.from(await buildTemplate({ users, subjects, meta: buildMeta(req.query) }));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="timetable-import-template.xlsx"');
    res.send(buffer);
  } catch (e) {
    next(e);
  }
};

const planFromRequest = async (req) => {
  const sc = scope(req.body);
  const [users, subjects, existing] = await Promise.all([
    User.find({ role: 'teacher' }).select('fullName email').lean(),
    Subject.find({}).select('code name').lean(),
    TimetableSlot.find(sc).lean(),
  ]);
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  return { sc, plan: planImport(rows, { users, subjects, existing: existing.map(plain), scope: sc }) };
};

// @route POST /api/timetable/import/preview  body: { rows[], academicYear, semType }
export const importPreview = async (req, res, next) => {
  try {
    const { plan } = await planFromRequest(req);
    const c = (st) => plan.rows.filter((r) => r.status === st).length;
    res.json({ success: true, summary: { ok: c('ok'), warning: c('warning'), error: c('error') }, data: plan.rows });
  } catch (e) {
    next(e);
  }
};

// @route POST /api/timetable/import/commit  body: { rows[], academicYear, semType, acceptWarnings }
export const importCommit = async (req, res, next) => {
  try {
    const { sc, plan } = await planFromRequest(req);
    const accept = req.body.acceptWarnings === true;
    const toSave = plan.proposed.filter((p) => p.status === 'ok' || (accept && p.status === 'warning'));
    const docs = toSave.flatMap((p) => p.entries.map((e) => ({ ...sc, ...e, createdBy: req.user._id })));
    if (docs.length) await TimetableSlot.insertMany(docs);
    res.status(201).json({
      success: true,
      saved: toSave.length,
      skipped: plan.rows.length - toSave.length,
      data: plan.rows.filter((r) => r.status === 'error' || (r.status === 'warning' && !accept)),
    });
  } catch (e) {
    next(e);
  }
};

// ---- department workload sheet ---------------------------------------------------------------------

const itFaculty = async () => (await orderedFaculty('fullName phone email department designation')).filter((u) => u.group === 'it');

const workloadFor = async (sc) => {
  const [slots, faculty, settings] = await Promise.all([loadScope(sc), itFaculty(), loadSettings(sc)]);
  const out = new Set((settings?.workloadExclude || []).map(String));
  const rows = workloadRows({ slots, faculty, settings, semType: sc.semType }).map((r) => ({ ...r, excluded: out.has(String(r.id)) }));
  return { rows, faculty };
};

// the sheet and the download leave out faculty who were relieved (and renumber the rest)
const activeRows = (rows) => rows.filter((r) => !r.excluded).map((r, i) => ({ ...r, sno: i + 1 }));

// @route POST /api/timetable/workload/exclude   body { academicYear, semType, ids }: faculty left out of this term's sheet
export const setWorkloadExcluded = async (req, res, next) => {
  try {
    const sc = scope(req.body);
    const valid = new Set((await itFaculty()).map((f) => String(f._id)));
    const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(String))].filter((x) => valid.has(x));
    await TimetableSettings.findOneAndUpdate(sc, { $set: { workloadExclude: ids } }, { upsert: true, new: true });
    res.json({ success: true, data: { excluded: ids } });
  } catch (e) {
    next(e);
  }
};

// @route GET /api/timetable/workload   one row per IT faculty member for the chosen year and semester
export const getWorkload = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const sc = scope(req.query);
    const { rows } = await workloadFor(sc);
    res.json({ success: true, data: { ...sc, rows: rows.map(({ cells, ...r }) => r) } });
  } catch (e) {
    next(e);
  }
};

// @route GET /api/timetable/workload/export?semType=Odd|Even|both
export const exportWorkload = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const sc = scope(req.query);
    const types = req.query.semType === 'both' ? ['Odd', 'Even'] : [sc.semType];
    const terms = [];
    const signatures = {};
    // signs = comma list of tt1, tt2, hod (default all; empty = no signature block)
    const picked = new Set(req.query.signs === undefined ? ['tt1', 'tt2', 'hod'] : String(req.query.signs).split(',').filter(Boolean));
    for (const semType of types) {
      terms.push({ semType, rows: activeRows((await workloadFor({ ...sc, semType })).rows) });
      if (picked.size) {
        const sg = (await loadSettings({ ...sc, semType })).signatures || {};
        signatures[semType] = { ttIncharge: picked.has('tt1') ? sg.ttIncharge : '', ttIncharge2: picked.has('tt2') ? sg.ttIncharge2 : '', hod: picked.has('hod') ? sg.hod : '' };
      }
    }
    const buffer = await buildWorkloadWorkbook({ academicYear: sc.academicYear, terms, signatures: picked.size ? signatures : undefined });
    const name = `IT Dept Faculty Workload ${sc.academicYear} ${types.length > 1 ? 'ODD and EVEN' : types[0].toUpperCase()}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.send(buffer);
  } catch (e) {
    next(e);
  }
};

// @route GET /api/timetable/workload/template
export const workloadTemplate = async (req, res, next) => {
  try {
    const sc = scope(req.query);
    const { rows, faculty } = await workloadFor(sc);
    const buffer = await buildWorkloadTemplate({ academicYear: sc.academicYear, semType: sc.semType, rows, faculty });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="admin-and-project-load-template.xlsx"');
    res.send(buffer);
  } catch (e) {
    next(e);
  }
};

// @route POST /api/timetable/workload/preview   (multipart file) matches the rows to faculty, saves nothing
export const previewWorkload = async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'Choose an Excel file' });
    const faculty = await itFaculty();
    let rows;
    try {
      rows = await parseWorkloadUpload(req.file.buffer, faculty);
    } catch (err) {
      return res.status(400).json({ success: false, message: err.message });
    }
    res.json({ success: true, data: { rows, faculty: faculty.map((f) => ({ _id: String(f._id), fullName: f.fullName })) } });
  } catch (e) {
    next(e);
  }
};

// @route POST /api/timetable/workload/commit   { academicYear, semType, entries: [{ faculty, projects, others }] }
// Writes the same hand-entered values the individual timetable reads, so both always agree.
export const commitWorkload = async (req, res, next) => {
  try {
    const sc = scope(req.body);
    const entries = Array.isArray(req.body.entries) ? req.body.entries : [];
    const ids = new Set((await itFaculty()).map((f) => String(f._id)));
    const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? undefined : Math.max(0, Number(v)));
    const cur = (await TimetableSettings.findOne(sc).select('workload').lean())?.workload || [];
    const byFaculty = new Map(cur.map((w) => [String(w.faculty), { faculty: w.faculty, projects: w.projects, others: w.others }]));
    let applied = 0;
    for (const e of entries) {
      if (!e?.faculty || !ids.has(String(e.faculty))) continue;
      const prev = byFaculty.get(String(e.faculty)) || { faculty: e.faculty };
      const projects = num(e.projects);
      const others = num(e.others);
      if (projects === undefined && others === undefined) continue; // blank keeps what is there
      byFaculty.set(String(e.faculty), { faculty: e.faculty, projects: projects ?? prev.projects, others: others ?? prev.others });
      applied += 1;
    }
    await TimetableSettings.findOneAndUpdate(sc, { $set: { workload: [...byFaculty.values()] } }, { upsert: true, new: true });
    res.json({ success: true, data: { applied } });
  } catch (e) {
    next(e);
  }
};

// ---- course coordinators ------------------------------------------------------------------------------

const CC_FIRST_YEAR = { Odd: 'I', Even: 'II' };
const ccText = (v, n = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

const coordinatorData = async (sc) => {
  const [slots, settings, faculty] = await Promise.all([loadScope(sc), loadSettings(sc), itFaculty()]);
  const blocks = courseBlocks({ slots, classes: CLASSES[sc.semType], semType: sc.semType });
  return { blocks: withCoordinators(blocks, settings.courseCoordinators, settings.manualCourses), faculty };
};

// @route GET /api/timetable/course-coordinators?academicYear&semType
export const getCourseCoordinators = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const { blocks, faculty } = await coordinatorData(scope(req.query));
    res.json({ success: true, data: { blocks, faculty: faculty.map((f) => ({ _id: f._id, fullName: f.fullName, phone: f.phone || '', email: f.email || '' })), firstYear: CC_FIRST_YEAR[scope(req.query).semType] } });
  } catch (e) {
    next(e);
  }
};

// @route GET /api/timetable/course-coordinators/export?academicYear&semType
export const exportCourseCoordinators = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const sc = scope(req.query);
    const { blocks } = await coordinatorData(sc);
    const buffer = await buildCoordinatorWorkbook({ academicYear: sc.academicYear, semType: sc.semType, blocks });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="IT Dept Course Coordinators ${sc.academicYear} ${sc.semType.toUpperCase()}.xlsx"`);
    res.send(buffer);
  } catch (e) {
    next(e);
  }
};

// One coordinator: a faculty id (name, phone and mail come from the account) or typed details (people of other departments).
const ccPerson = async (p, valid) => {
  if (!p || typeof p !== 'object') return null;
  if (p.faculty && valid.has(String(p.faculty))) {
    const u = valid.get(String(p.faculty));
    return { faculty: String(u._id), name: ccText(u.fullName), phone: ccText(u.phone, 30), email: ccText(u.email) };
  }
  const out = { name: ccText(p.name), phone: ccText(p.phone, 30), email: ccText(p.email) };
  return out.name || out.phone || out.email ? out : null;
};

// @route POST /api/timetable/course-coordinators/entry   body { academicYear, semType, key, dept, college }
export const saveCourseCoordinator = async (req, res, next) => {
  try {
    const sc = scope(req.body);
    const key = ccText(req.body.key, 200);
    if (!key) return res.status(400).json({ success: false, message: 'Course missing' });
    const valid = new Map((await itFaculty()).map((f) => [String(f._id), f]));
    const entry = { key, dept: await ccPerson(req.body.dept, valid), college: await ccPerson(req.body.college, valid) };
    const cur = (await loadSettings(sc)).courseCoordinators || [];
    const next_ = cur.filter((e) => e.key !== key);
    if (entry.dept || entry.college) next_.push(entry);
    await TimetableSettings.findOneAndUpdate(sc, { $set: { courseCoordinators: next_ } }, { upsert: true });
    res.json({ success: true, data: entry });
  } catch (e) {
    next(e);
  }
};

// @route POST /api/timetable/course-coordinators/manual   body { academicYear, semType, course:{ id?, semKey, code, title, type, group, sections } } or { remove: key }
export const saveManualCourse = async (req, res, next) => {
  try {
    const sc = scope(req.body);
    const cur = (await loadSettings(sc)).manualCourses || [];
    let list = cur;
    if (req.body.remove) {
      list = cur.filter((m) => m.key !== req.body.remove);
    } else {
      const c = req.body.course || {};
      const allowed = new Set([...CLASSES[sc.semType].map((x) => x.semKey), CC_FIRST_YEAR[sc.semType]]);
      if (!allowed.has(c.semKey) || !ccText(c.title)) return res.status(400).json({ success: false, message: 'Choose a semester and give the course title' });
      const key = c.key && String(c.key).startsWith('manual|') ? c.key : `manual|${Date.now().toString(36)}`;
      const item = {
        key, semKey: c.semKey, code: ccText(c.code, 30), title: ccText(c.title, 200), type: ['core', 'pe', 'oe', 'lab', 'project'].includes(c.type) ? c.type : 'core', group: ccText(c.group, 30),
        sections: Object.fromEntries(['IT-1', 'IT-2', 'IT-3', 'ALL'].map((k) => [k, String(c.sections?.[k] || '').slice(0, 400)])),
      };
      list = [...cur.filter((m) => m.key !== key), item];
    }
    await TimetableSettings.findOneAndUpdate(sc, { $set: { manualCourses: list } }, { upsert: true });
    res.json({ success: true });
  } catch (e) {
    next(e);
  }
};

// @route GET /api/timetable/occupancy/export?academicYear&semType&type=class|lab|both
// Class room and lab room occupancy, day by day, in the layout of the shared Classroom Master sheet.
export const exportOccupancy = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const sc = scope(req.query);
    const type = ['class', 'lab'].includes(req.query.type) ? req.query.type : 'both';
    const [slots, settings] = await Promise.all([loadScope(sc), loadSettings(sc)]);
    const rooms = Object.fromEntries((settings.classes || []).filter((c) => c.room).map((c) => [`${c.semKey}|${c.section}`, c.room]));
    const classRows = type !== 'lab' ? classOccupancyRows({ slots, classes: classesFor(sc.semType, wantFirstYear(req.query)), rooms }) : null;
    const labRows = type !== 'class' ? labOccupancyRows({ slots, labRooms: META.labRooms }) : null;
    const buffer = await buildOccupancyWorkbook({ academicYear: sc.academicYear, semType: sc.semType, classRows, labRows });
    const what = type === 'class' ? 'Class' : type === 'lab' ? 'Lab' : 'Class and Lab';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="IT Dept ${what} Occupancy ${sc.academicYear} ${sc.semType.toUpperCase()}.xlsx"`);
    res.send(buffer);
  } catch (e) {
    next(e);
  }
};

// @route GET /api/timetable/workload/master?academicYear&semType&dept=it|all
// Master time table for the notice board: every faculty member of the department (relieved ones left out, those with no
// work included) with the week's periods and the work load. dept=all adds the other departments' faculty who teach here.
export const exportMasterTimeTable = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const sc = scope(req.query);
    const [slots, settings, all] = await Promise.all([loadScope(sc), loadSettings(sc), orderedFaculty('fullName phone email department designation')]);
    const relieved = new Set((settings.workloadExclude || []).map(String));
    const busy = new Set(slots.flatMap((s) => (s.faculty || []).map((f) => String(f._id || f))));
    const faculty = all.filter((f) => !relieved.has(String(f._id)) && (f.group === 'it' || (req.query.dept === 'all' && busy.has(String(f._id)))));
    const meta = buildMeta(req.query);
    const buffer = await buildMasterWorkbook({ meta, rows: masterRows({ meta, slots, faculty, settings }), academicYear: sc.academicYear, semType: sc.semType });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="IT Dept Master Time Table ${sc.academicYear} ${sc.semType.toUpperCase()}.xlsx"`);
    res.send(buffer);
  } catch (e) {
    next(e);
  }
};

// Class room notice for students: section -> room, elective rooms, and where each section sits in every period.
const noticeFor = async (q) => {
  const sc = scope(q);
  const [slots, settings] = await Promise.all([loadScope(sc), loadSettings(sc)]);
  const rooms = Object.fromEntries((settings.classes || []).filter((c) => c.room).map((c) => [`${c.semKey}|${c.section}`, c.room]));
  return { sc, settings, model: noticeModel({ classes: classesFor(sc.semType, wantFirstYear(q)), slots, rooms, semType: sc.semType, academicYear: sc.academicYear, wef: settings.wef, scheme: schemeFor, includeAll: q.all === '1' }) };
};

// @route GET /api/timetable/classroom-notice?academicYear&semType   (preview for the page)
export const getClassroomNotice = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const { model, settings } = await noticeFor(req.query);
    res.json({ success: true, data: { title: model.title, wef: model.wef, sections: model.sections, electives: model.electives, missingElectives: model.missingElectives.map(({ label, name, code }) => ({ label, name, code })), tentative: model.sit.filter((s) => s.tentative).map((s) => s.label), signatures: { ttIncharge: !!settings.signatures?.ttIncharge, ttIncharge2: !!settings.signatures?.ttIncharge2, hod: !!settings.signatures?.hod } } });
  } catch (e) {
    next(e);
  }
};

// @route GET /api/timetable/classroom-notice/export?academicYear&semType&format=pdf|docx|xlsx&signs=tt1,tt2,hod
export const exportClassroomNotice = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const { sc, settings, model } = await noticeFor(req.query);
    const format = ['pdf', 'docx', 'xlsx'].includes(req.query.format) ? req.query.format : 'pdf';
    const signs = new Set(String(req.query.signs ?? 'tt1,tt2,hod').split(',').map((x) => x.trim()));
    const sg = settings.signatures || {};
    const signatures = { ttIncharge: signs.has('tt1') ? sg.ttIncharge : '', ttIncharge2: signs.has('tt2') ? sg.ttIncharge2 : '', hod: signs.has('hod') ? sg.hod : '' };
    const buffer = format === 'pdf' ? await buildNoticePdf(model, { signatures }) : format === 'docx' ? await buildNoticeDocx(model, { signatures }) : await buildNoticeXlsx(model);
    const types = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
    res.setHeader('Content-Type', types[format]);
    res.setHeader('Content-Disposition', `attachment; filename="IT Dept Class Room Allotment ${sc.academicYear} ${sc.semType.toUpperCase()}.${format}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.send(Buffer.from(buffer));
  } catch (e) {
    next(e);
  }
};

// ---- first-year lab faculty list (for the Humanities & Sciences department) ------------------------------

// @route GET /api/timetable/first-year-labs?academicYear&semType
export const getFirstYearLabs = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const sc = scope(req.query);
    const [faculty, settings] = await Promise.all([itFaculty(), loadSettings(sc)]);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: { hints: SUBJECT_HINTS, faculty: faculty.map((f) => ({ _id: f._id, fullName: f.fullName, phone: f.phone || '', email: f.email || '' })), ...labsState(faculty, settings.firstYearLabs), saved: !!settings.firstYearLabs } });
  } catch (e) {
    next(e);
  }
};

// @route PUT /api/timetable/first-year-labs  body { academicYear, semType, rows, short }
export const saveFirstYearLabs = async (req, res, next) => {
  try {
    const sc = scope(req.body);
    const faculty = await itFaculty();
    const data = cleanLabs(req.body, new Set(faculty.map((f) => String(f._id))));
    await TimetableSettings.findOneAndUpdate(sc, { $set: { firstYearLabs: data } }, { upsert: true });
    res.json({ success: true, data });
  } catch (e) {
    next(e);
  }
};

// @route GET /api/timetable/first-year-labs/from-timetable  (only when 'Fill from timetable' is pressed, so the page itself loads fast)
export const firstYearLabsFromTimetable = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const sc = scope(req.query);
    const [faculty, slots] = await Promise.all([itFaculty(), loadScope(sc)]);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: firstYearFromSlots(slots, FIRST_YEAR_KEY[sc.semType], new Set(faculty.map((f) => String(f._id)))) });
  } catch (e) {
    next(e);
  }
};

// @route GET|POST /api/timetable/first-year-labs/export?academicYear&semType
//   POST body { sections, rows, short }: builds the sheet from exactly what is on the page (nothing is read back from the saved copy)
export const exportFirstYearLabs = async (req, res, next) => {
  try {
    if (labScope(req.user)) return deny(res);
    const sc = scope(req.method === 'POST' ? { ...req.query, ...req.body } : req.query);
    const [faculty, settings] = await Promise.all([itFaculty(), req.method === 'POST' ? null : loadSettings(sc)]);
    const state = req.method === 'POST' ? cleanLabs(req.body, new Set(faculty.map((f) => String(f._id)))) : labsState(faculty, settings.firstYearLabs);
    const buffer = await buildFirstYearLabsWorkbook({ faculty, state });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${sc.semType === 'Odd' ? 'I' : 'II'} SEM Faculty List ${sc.academicYear}.xlsx"`);
    res.send(buffer);
  } catch (e) {
    next(e);
  }
};
