import test from 'node:test';
import assert from 'node:assert/strict';
import { isItFaculty } from '../services/timetableFacultyOrder.js';

test('an added Mathematics faculty is not counted as IT faculty (separate individual TT file)', () => {
  assert.equal(isItFaculty({ fullName: 'Dr. A. Kumar', department: 'Mathematics' }), false);
});
