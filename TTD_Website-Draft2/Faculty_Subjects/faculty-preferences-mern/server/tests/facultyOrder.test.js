import test from 'node:test';
import assert from 'node:assert/strict';
import { facultyPosition, sortFacultyByDepartmentOrder, FACULTY_ORDER } from '../services/facultyOrder.js';

test('loose name matching to the department list', () => {
  assert.equal(facultyPosition('Dr. Kolikipogu Ramakrishna'), 0);
  assert.equal(facultyPosition('Mr. R. Govardhan  Reddy'), FACULTY_ORDER.indexOf('Mr. R. Govardhan Reddy'));
  assert.equal(facultyPosition('Mr. Vaskula Srikanth'), FACULTY_ORDER.indexOf('Mr. V. Srikanth'));
  assert.equal(facultyPosition('Mrs. P. Swathi'), FACULTY_ORDER.indexOf('Mrs. Palamakula Swathi'));
  assert.equal(facultyPosition('Mrs. K. Swathi'), FACULTY_ORDER.indexOf('Mrs. K. Swathi'));
  assert.equal(facultyPosition('Mr. Someone New'), -1);
});

test('sorted in department order, unknown names last', () => {
  const out = sortFacultyByDepartmentOrder([
    { fullName: 'Mr. Someone New', designation: 'Assistant Professor' },
    { fullName: 'Mrs. B. Swathi', designation: 'Assistant Professor' },
    { fullName: 'Dr. Suresh Pabboju', designation: 'Professor' },
  ]).map((t) => t.fullName);
  assert.deepEqual(out, ['Dr. Suresh Pabboju', 'Mrs. B. Swathi', 'Mr. Someone New']);
});
