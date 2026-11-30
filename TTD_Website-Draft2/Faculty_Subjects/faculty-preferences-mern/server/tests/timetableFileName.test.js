import test from 'node:test';
import assert from 'node:assert/strict';
import { timetableFileBase as n } from '../services/timetableFileName.js';

test('downloaded timetable files are named by what they hold', () => {
  assert.equal(n({ type: 'class', semKey: 'IV', section: 'IT-1' }), 'IV Sem IT-1 Class Time Table');
  assert.equal(n({ type: 'class', semKey: 'IV', semAll: true }), 'BE-IV SEM IT Class TT');
  assert.equal(n({ type: 'class', all: true, program: 'be' }), 'BE-IT Class TT');
  assert.equal(n({ type: 'class', semKey: 'M.Tech II', semAll: true }), 'M.Tech-II SEM IT Class TT');
  assert.equal(n({ type: 'room', room: 'IT-LAB-1 (L-103)' }), 'IT-LAB-1 TT');
  assert.equal(n({ type: 'room', all: true }), 'IT LAB TT');
  assert.equal(n({ type: 'faculty', facultyName: 'Dr. A. Sirisha' }), 'Dr. A. Sirisha Individual TT');
  assert.equal(n({ type: 'faculty', all: true, group: 'it' }), 'IT Faculty Individual TT');
});
