import test from 'node:test';
import assert from 'node:assert/strict';
import { classesFor, wantFirstYear } from '../controllers/timetableController.js';

test('first year is left out of the class lists unless asked for', () => {
  assert.deepEqual(classesFor('Odd', false).map((c) => c.semKey), ['III', 'V', 'VII', 'M.Tech I', 'M.Tech III']);
  assert.deepEqual(classesFor('Odd', true).map((c) => c.semKey).slice(0, 2), ['I', 'III']);
  assert.deepEqual(classesFor('Even', false).map((c) => c.semKey), ['IV', 'VI', 'VIII', 'M.Tech II', 'M.Tech IV']);
  assert.deepEqual(classesFor('Even', true).map((c) => c.semKey).slice(0, 2), ['II', 'IV']);
  assert.equal(wantFirstYear({ firstYear: '1' }), true);
  assert.equal(wantFirstYear({ firstYear: '' }), false);
  assert.equal(wantFirstYear({}), false);
});
