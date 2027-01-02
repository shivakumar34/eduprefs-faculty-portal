import test from 'node:test';
import assert from 'node:assert/strict';
import { deptCodeOf, resolveDept, runInDept, currentDept, deptFilter, knownCode } from '../services/dept.js';
import { isDeptFaculty } from '../services/timetableFacultyOrder.js';
import deptScope from '../models/deptScope.js';
import mongoose from 'mongoose';

test('department names and short forms map to a code', () => {
  assert.equal(deptCodeOf('Information Technology'), 'IT');
  assert.equal(deptCodeOf(' it '), 'IT');
  assert.equal(deptCodeOf('AI&DS'), 'AIDS');
  assert.equal(deptCodeOf('Electrical and Electronics Engineering'), 'EEE');
  assert.equal(deptCodeOf('Mathematics'), null);
  assert.equal(deptCodeOf(''), null);
  assert.equal(knownCode('aids'), 'AIDS');
  assert.equal(knownCode('xyz'), null);
});

test('IT stays the default: no department on the user or the request means IT', () => {
  assert.equal(resolveDept({ role: 'teacher' }, undefined), 'IT');
  assert.equal(resolveDept({ role: 'teacher', department: 'AI&DS' }, undefined), 'AIDS');
  assert.equal(currentDept(), 'IT');
});

test('only an admin may pick another department', () => {
  assert.equal(resolveDept({ role: 'admin' }, 'EEE'), 'EEE');
  assert.equal(resolveDept({ role: 'admin' }, 'bogus'), 'IT');
  assert.equal(resolveDept({ role: 'teacher', department: 'IT' }, 'EEE'), 'IT');
  assert.equal(resolveDept({ role: 'staff', department: 'EEE' }, 'AIDS'), 'EEE');
});

test('the request department follows the call, IT also matches old documents', () => {
  runInDept('AIDS', () => assert.equal(currentDept(), 'AIDS'));
  assert.equal(currentDept(), 'IT');
  assert.deepEqual(deptFilter('IT'), { $in: ['IT', null] });
  assert.equal(deptFilter('AIDS'), 'AIDS');
});

test('own-department faculty: IT keeps its original rule, others go by the department text', () => {
  assert.equal(isDeptFaculty({ fullName: 'Someone', department: 'IT' }, 'IT'), true);
  assert.equal(isDeptFaculty({ fullName: 'Someone', department: 'AI&DS' }, 'AIDS'), true);
  assert.equal(isDeptFaculty({ fullName: 'Someone', department: 'IT' }, 'AIDS'), false);
  assert.equal(isDeptFaculty({ fullName: 'Someone', department: 'Mathematics' }, 'EEE'), false);
});

test('the model plugin adds dept to the filter and to new documents', async () => {
  const schema = new mongoose.Schema({ name: String });
  schema.plugin(deptScope);
  const M = mongoose.model('DeptScopeProbe', schema);
  const filters = [];
  const q = runInDept('EEE', () => M.find({ name: 'x' }));
  await new Promise((r) => { q.model.find; r(); });
  // the pre-hook runs on exec; read the filter the hook would add by running the hook function directly
  const hook = schema.s.hooks._pres.get('find').find((h) => h.fn.name === 'scopeToDept').fn;
  const fake = { getOptions: () => ({}), where: (w) => filters.push(w), getUpdate: () => ({}), setUpdate() {} };
  runInDept('EEE', () => hook.call(fake));
  hook.call(fake);
  runInDept('IT', () => hook.call(fake));
  assert.deepEqual(filters, [{ dept: 'EEE' }, { dept: { $in: ['IT', null] } }, { dept: { $in: ['IT', null] } }]);
  const doc = runInDept('AIDS', () => new M({ name: 'n' }));
  await runInDept('AIDS', () => doc.validate());
  assert.equal(doc.dept, 'AIDS');
  const optOut = { getOptions: () => ({ allDepts: true }), where: (w) => filters.push(w) };
  const before = filters.length;
  hook.call(optOut);
  assert.equal(filters.length, before);
});

import { belongsToDept, inDept, deptNameFor } from '../services/dept.js';
test('people are split by department; admins, blank and unknown departments stay with IT', () => {
  const it = { role: 'teacher', department: 'Information Technology' };
  const blank = { role: 'teacher' };
  const visiting = { role: 'teacher', department: 'Mathematics' };
  const aids = { role: 'teacher', department: 'AI&DS' };
  const admin = { role: 'admin' };
  assert.deepEqual(inDept([it, blank, visiting, aids, admin], 'IT'), [it, blank, visiting, admin]);
  assert.deepEqual(inDept([it, blank, visiting, aids, admin], 'AIDS'), [aids, admin]);
  assert.equal(belongsToDept(it, 'EEE'), false);
});
test('new people get the department name only outside IT', () => {
  assert.equal(deptNameFor('IT'), undefined);
  assert.equal(deptNameFor('EEE'), 'Electrical and Electronics Engineering');
});

import { setDepartments, DEPARTMENTS, BUILT_IN_DEPARTMENTS } from '../services/dept.js';
test('departments added by the admin are known at once, and IT can never disappear', () => {
  const before = DEPARTMENTS.map((d) => ({ ...d }));
  try {
    setDepartments([...BUILT_IN_DEPARTMENTS, { code: 'cse', name: 'Computer Science', aliases: ['CSE', ' computer  science '] }]);
    assert.equal(deptCodeOf('Computer Science'), 'CSE');
    assert.equal(knownCode('cse'), 'CSE');
    assert.equal(resolveDept({ role: 'admin', department: 'IT' }, 'CSE'), 'CSE');
    setDepartments([{ code: 'EEE', name: 'Electrical', aliases: [] }]);
    assert.equal(knownCode('IT'), 'IT');
  } finally {
    setDepartments(before);
  }
});

import Subject from '../models/Subject.js';
import Allocation from '../models/Allocation.js';
import Preference from '../models/Preference.js';
import PreferenceForm from '../models/PreferenceForm.js';
test('subjects, allocations, preferences and forms are kept inside a department', () => {
  for (const M of [Subject, Allocation, Preference, PreferenceForm]) assert.ok(M.schema.path('dept'), `${M.modelName} has dept`);
  const idx = Subject.schema.indexes().find(([k]) => k.dept && k.code);
  assert.ok(idx && idx[1].unique, 'subject code is unique per department');
  assert.ok(!Subject.schema.path('code').options.unique, 'no global unique on the code');
});

test('each department keeps its allocation mode; the default is preference forms', () => {
  const before = DEPARTMENTS.map((d) => ({ ...d }));
  try {
    setDepartments([...BUILT_IN_DEPARTMENTS, { code: 'CSE', name: 'Computer Science', aliases: [], allocationMode: 'direct' }, { code: 'MECH', name: 'Mechanical', aliases: [], allocationMode: 'weird' }]);
    const mode = (c) => DEPARTMENTS.find((d) => d.code === c).allocationMode;
    assert.equal(mode('IT'), 'preferences');
    assert.equal(mode('CSE'), 'direct');
    assert.equal(mode('MECH'), 'preferences');
  } finally {
    setDepartments(before);
  }
});

test('mails carry the department name and reply address; IT keeps its wording', async () => {
  const { addressOf } = await import('../services/mailer.js');
  const { deptMailLabel } = await import('../services/dept.js');
  assert.equal(addressOf('"CBIT eSutra" <cbit.esutra@gmail.com>'), 'cbit.esutra@gmail.com');
  assert.equal(addressOf('cbit.esutra@gmail.com'), 'cbit.esutra@gmail.com');
  assert.equal(deptMailLabel('IT'), 'Dept. of IT');
  assert.equal(deptMailLabel('AIDS'), 'Dept. of AIDS');
  assert.equal(deptMailLabel('NOPE'), 'Dept. of IT');
  const before = DEPARTMENTS.map((d) => ({ ...d }));
  try {
    setDepartments([...BUILT_IN_DEPARTMENTS, { code: 'CSE', name: 'Computer Science', aliases: [], replyTo: ' Head.CSE@cbit.ac.in ' }]);
    assert.equal(DEPARTMENTS.find((d) => d.code === 'CSE').replyTo, 'head.cse@cbit.ac.in');
    assert.equal(DEPARTMENTS.find((d) => d.code === 'IT').replyTo, '');
  } finally {
    setDepartments(before);
  }
});
