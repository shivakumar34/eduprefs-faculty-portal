import test from 'node:test';
import assert from 'node:assert/strict';
import { acronym, subjectAbbr, gridLabel } from '../services/subjectAbbr.js';

test('short names: built from the name, earlier timetables, or typed by hand', () => {
  assert.equal(acronym('Database Management Systems'), 'DBMS');
  assert.equal(acronym('Design and Analysis of Algorithms'), 'DAA');
  assert.equal(acronym('Problem Solving and Programming using C'), 'PSPC');
  assert.equal(subjectAbbr({ code: '22ITC02N', name: 'Java Programming' }), 'JP');
  assert.equal(subjectAbbr({ code: '22ITC02N', name: 'Java Programming' }, 'lab'), 'JP LAB');
  assert.equal(subjectAbbr({ code: '22ADC31N', name: 'Exploratory Data Analysis and Visualization' }), 'EDAV');
  assert.equal(subjectAbbr({ code: 'ZZ1', name: 'Database Management Systems', shortName: 'DBMS-X' }, 'lab'), 'DBMS-X LAB');
});

test('subjects named "<name> & Lab" give the plain short name', () => {
  assert.equal(acronym('Database Management Systems & Lab'), 'DBMS');
  assert.equal(acronym('Enterprise Application Development & Lab'), 'EAD');
  assert.equal(subjectAbbr({ code: 'Z', name: 'Database Management Systems & Lab' }, 'lab'), 'DBMS LAB');
});

test('grid shows the short name, but keeps a label typed by hand', () => {
  const subject = { code: 'ZZ1', name: 'Database Management Systems' };
  assert.equal(gridLabel({ kind: 'theory', title: 'Database Management Systems', subject }), 'DBMS');
  assert.equal(gridLabel({ kind: 'lab', title: 'Database Management Systems LAB', subject }), 'DBMS LAB');
  assert.equal(gridLabel({ kind: 'theory', title: 'DBMS (Sec A)', subject }), 'DBMS (Sec A)');
  assert.equal(gridLabel({ kind: 'activity', title: 'LIBRARY' }), 'LIBRARY');
});
