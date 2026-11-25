import test from 'node:test';
import assert from 'node:assert/strict';
import { isRelieved, facultyPosition, sortFacultyByDepartmentOrder, FACULTY_ORDER } from '../services/facultyOrder.js';

test('loose name matching to the department list', () => {
  assert.equal(facultyPosition('Dr. Kolikipogu Ramakrishna'), 0);
  assert.equal(facultyPosition('Mr. R. Govardhan  Reddy'), FACULTY_ORDER.indexOf('Mr. R. Govardhan Reddy'));
  assert.equal(facultyPosition('Mr. Vaskula Srikanth'), FACULTY_ORDER.indexOf('Mr. V. Srikanth'));
  assert.equal(facultyPosition('Mrs. P. Swathi'), FACULTY_ORDER.indexOf('Mrs. Palamakula Swathi'));
  assert.equal(facultyPosition('Mrs. K. Swathi'), FACULTY_ORDER.indexOf('Mrs. K. Swathi'));
  assert.equal(facultyPosition('Dr.  Ramakrishna Kolikipogu'), 0); // surname and given name swapped
  assert.equal(facultyPosition('Mr.N.Shivakumar'), FACULTY_ORDER.indexOf('Mr. N. Shiva Kumar'));
  assert.equal(facultyPosition('Mr. R Venkatesh'), FACULTY_ORDER.indexOf('Mr. R. Venkatesh'));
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

test('relieved faculty are recognised', () => {
  assert.equal(isRelieved('Dr. U.Sai Ram'), true);
  assert.equal(isRelieved('Dr. B. Swathi Sowmya'), true);
  assert.equal(isRelieved('Mrs. B. Swathi'), false);
});
