import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { decodeImage, isValidSignature, fitInside } from '../services/timetableImages.js';
import { buildTimetableWorkbook, buildTimetablePdf } from '../services/timetableExport.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAAAeCAIAAAA0IQ7mAAAAQElEQVR4Xu3RAQ0AIAzAMMC/5xNslNXBsj0z6yfnp9inYF2HdR3WdVjXYV2HdR3WdVjXYV2HdR3WdVjXYV2HdRfP5wM5nNrP+gAAAABJRU5ErkJggg==';
const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAeAFADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigD//2Q==';
const meta = {
  academicYear: '2026-2027', semType: 'Odd', days: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'], lunchAfterPeriod: 3,
  periods: [1, 2, 3, 4, 5, 6].map((n) => ({ n, label: 'p' + n })), classes: [{ semKey: 'III', sections: ['IT-1'] }], labRooms: [],
};

test('png and jpeg signatures are read with their size', () => {
  assert.deepEqual(decodeImage(PNG) && { w: decodeImage(PNG).width, h: decodeImage(PNG).height }, { w: 80, h: 30 });
  assert.deepEqual(decodeImage(JPG) && { w: decodeImage(JPG).width, h: decodeImage(JPG).height }, { w: 80, h: 30 });
});

test('only png/jpeg data URLs of sensible size are accepted', () => {
  assert.equal(isValidSignature(PNG), true);
  assert.equal(isValidSignature(JPG), true);
  assert.equal(isValidSignature('data:image/gif;base64,AAAA'), false);
  assert.equal(isValidSignature('data:image/svg+xml;base64,AAAA'), false);
  assert.equal(isValidSignature('http://x/y.png'), false);
  assert.equal(isValidSignature('data:image/png;base64,' + 'A'.repeat(800000)), false);
});

test('pictures are scaled down to the box but never enlarged', () => {
  assert.deepEqual(fitInside({ width: 300, height: 120 }, 150, 46), { width: 115, height: 46 });
  assert.deepEqual(fitInside({ width: 80, height: 30 }, 150, 46), { width: 80, height: 30 });
});

test('both signatures are placed on every sheet in Excel, and PDF builds with them', async () => {
  const settings = { signatures: { ttIncharge: PNG, hod: JPG }, coordinators: [] };
  const opts = { meta, slots: [], faculty: [], settings, type: 'class', semKey: 'III', section: 'IT-1' };
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildTimetableWorkbook(opts));
  assert.equal(wb.worksheets[0].getImages().length, 2);
  const pdf = await buildTimetablePdf(opts);
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
});

test('no signatures uploaded: still builds, with labels only', async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildTimetableWorkbook({ meta, slots: [], faculty: [], settings: {}, type: 'class', semKey: 'III', section: 'IT-1' }));
  assert.equal(wb.worksheets[0].getImages().length, 0);
});
