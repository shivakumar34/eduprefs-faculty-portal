import test from 'node:test';
import assert from 'node:assert/strict';
import { orderFaculty, isItFaculty } from '../services/timetableFacultyOrder.js';
import { buildSheets } from '../services/timetableLayout.js';

const u = (id, fullName, department) => ({ _id: id, fullName, department });
const users = [
  u('3', 'Mr. G. Srikanth', 'IT'),
  u('1', 'Dr. Kolikipogu Ramakrishna', 'IT'),
  u('9', 'Dr. S. Siva Priyanka', 'ECE'),
  u('2', 'Dr. Suresh Pabboju', 'IT'),
];

test('default is the department list order, other departments after', () => {
  assert.deepEqual(orderFaculty(users).map((x) => x._id), ['1', '2', '3', '9']);
});

test('a saved custom order wins; new faculty not in it follow in default order', () => {
  assert.deepEqual(orderFaculty(users, ['3', '2']).map((x) => x._id), ['3', '2', '1', '9']);
});

test('IT vs other department grouping', () => {
  assert.equal(isItFaculty(users[0]), true);
  assert.equal(isItFaculty(users[2]), false);
  assert.equal(isItFaculty(u('5', 'Dr. Someone New', 'Information Technology')), true);
});

test('individual TT sheets follow the given order and can be split by group', () => {
  const ordered = orderFaculty(users, ['3', '1']).map((f) => ({ ...f, group: isItFaculty(f) ? 'it' : 'other' }));
  const slots = ordered.map((f, i) => ({ day: 0, period: i + 1, kind: 'theory', title: 'X', blockId: 'b' + i, faculty: [f] }));
  const meta = { academicYear: 'a', semType: 'Odd', days: ['MON'], periods: [{ n: 1, label: '' }], lunchAfterPeriod: 3, classes: [], labRooms: [] };
  const all = buildSheets({ type: 'faculty', meta, slots, faculty: ordered, all: true });
  assert.deepEqual(all.map((s) => s.name), ['Mr. G. Srikanth', 'Dr. Kolikipogu Ramakrishna', 'Dr. Suresh Pabboju', 'Dr. S. Siva Priyanka']);
  const other = buildSheets({ type: 'faculty', meta, slots, faculty: ordered, all: true, group: 'other' });
  assert.deepEqual(other.map((s) => s.name), ['Dr. S. Siva Priyanka']);
});
