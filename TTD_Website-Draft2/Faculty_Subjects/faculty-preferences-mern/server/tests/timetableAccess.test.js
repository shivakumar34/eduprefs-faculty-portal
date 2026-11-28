import test from 'node:test';
import assert from 'node:assert/strict';
import { sameName, myClassKeys, visibleSlots, restrictClasses } from '../services/timetableAccess.js';

const classes = [{ semKey: 'III', sections: ['IT-1', 'IT-2'] }, { semKey: 'V', sections: ['IT-1'] }];
const me = { _id: 'u1', fullName: 'Gaddam Srikanth', email: 'srikanthg_it@cbit.ac.in' };

test('names match by initials and words, not by surname alone', () => {
  assert.equal(sameName('Mr. G. Srikanth', 'Gaddam Srikanth'), true);
  assert.equal(sameName('Mr. V. Srikanth', 'Gaddam Srikanth'), false);
  assert.equal(sameName('Dr. N. Sudhakar Yadav', 'N Sudhakar Yadav'), true);
  assert.equal(sameName('', 'Anyone'), false);
});

test('classes come from teaching, lab partner slots, class in-charge and mentors', () => {
  const slots = [
    { semKey: 'III', section: 'IT-1', faculty: [{ _id: 'u1' }] },
    { semKey: 'V', section: 'IT-1', faculty: [{ _id: 'u9' }] },
    { semKey: 'V', section: 'ALL', faculty: ['u1'] },
  ];
  const settings = { classes: [{ semKey: 'III', section: 'IT-2', mentors: [{ name: 'Mr. G. Srikanth' }] }] };
  const keys = myClassKeys(me, slots, settings, classes);
  assert.deepEqual([...keys].sort(), ['III|IT-1', 'III|IT-2', 'V|IT-1']);
  const other = myClassKeys({ _id: 'u5', fullName: 'Someone Else' }, [], { classes: [] }, classes);
  assert.equal(other.size, 0);
});

test('only involved classes and own slots are visible', () => {
  const slots = [
    { semKey: 'III', section: 'IT-1', faculty: [] },
    { semKey: 'III', section: 'IT-2', faculty: [] },
    { semKey: 'V', section: 'IT-1', faculty: [{ _id: 'u1' }] },
    { semKey: 'V', section: 'IT-1', faculty: [{ _id: 'u2' }] },
  ];
  const keys = new Set(['III|IT-1']);
  const seen = visibleSlots(me, slots, keys);
  assert.equal(seen.length, 2);
  assert.deepEqual(restrictClasses(classes, keys), [{ semKey: 'III', sections: ['IT-1'] }]);
});
