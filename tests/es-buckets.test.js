import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chooseFour, departmentOf, esBuckets, esProgress, isEsRollNumber, knownDepartments} from '../src/core/es-buckets.js';

const c = (code, credits, type, grade) => ({code, name: `Course ${code}`, credits: String(credits), type, grade});
const terms = [
  {term: 'JUL-NOV 2030', courses: [
    c('CS3510', 3, 'Departmental Elective', 'A'),
    c('CS3520', 3, 'Free Elective', 'B'),
    c('MA2110', 3, 'Free Elective', 'F'),        // failed, retaken below
    c('ES1010', 2, 'Departmental Core', 'A'),     // core: not a bucket
    c('LA1010', 2, 'Liberal Arts Elective', 'A'), // LA/CA: not a bucket
    c('EE2000', 2, 'Additional', 'A')             // Additional: not a bucket
  ]},
  {term: 'JAN-JUN 2031', courses: [
    c('MA2110', 3, 'Free Elective', 'B'),
    c('AE3010', 2, 'Departmental Elective', null), // in progress, AE → ME
    c('CS4000', 2, 'Departmental Elective', 'A-'),
    c('ES3000', 1, 'Departmental Elective', 'A')   // ES-coded elective: outside the buckets
  ]}
];

test('ES roll numbers are recognised', () => {
  assert.equal(isEsRollNumber('ES24BTECH11019'), true);
  assert.equal(isEsRollNumber('CS24BTECH11019'), false);
  assert.equal(isEsRollNumber(null), false);
});

test('department comes from the code prefix with AE/EP merged', () => {
  assert.equal(departmentOf({code: 'AE3010'}), 'ME');
  assert.equal(departmentOf({code: 'EP2010'}), 'PH');
  assert.equal(departmentOf({code: 'cs3510'}), 'CS');
});

test('electives fill department buckets once per course code', () => {
  const {buckets, others} = esBuckets(terms);
  const by = Object.fromEntries(buckets.map(b => [b.dept, b]));
  assert.deepEqual(Object.keys(by).sort(), ['CS', 'MA', 'ME']);
  assert.equal(by.CS.cleared, 8);
  assert.equal(by.MA.cleared, 3);
  assert.equal(by.MA.failed, 0);              // the pass replaced the F
  assert.equal(by.ME.inProgress, 2);
  assert.deepEqual(others.map(o => o.code), ['ES3000']);
});

test('planned courses, pins and progress', () => {
  const {buckets} = esBuckets(terms, [{id: 'p1', dept: 'MA', credits: 4}]);
  const chosen = chooseFour(buckets, ['ME']);
  assert.equal(chosen[0].bucket.dept, 'ME');
  assert.equal(chosen[0].pinned, true);
  assert.equal(chosen.length, 3);              // only three departments have anything
  const p = esProgress(chosen);
  assert.equal(p.done, 1);                     // CS 8/7
  assert.equal(p.slotsOpen, 1);
  assert.equal(p.missing, 7 + 4 + 0 + 7);      // ME 7 + MA 4 + CS 0 + open slot 7
  assert.equal(p.missingAfterPlans, 5 + 0 + 0 + 7);
});

test('departments missing from the handbook table (BT, ET) are real buckets and can be pinned', () => {
  const extra = [{term: 'JUL-NOV 2031', courses: [c('BT4010', 3, 'Free Elective', 'A'), c('ET2020', 2, 'Departmental Elective', 'B')]}];
  const {buckets} = esBuckets([...terms, ...extra], [{id: 'p', dept: 'ET', credits: 3}]);
  const chosen = chooseFour(buckets, ['BT', 'ET', 'BT', 'LA']);   // duplicates and LA are ignored
  assert.deepEqual(chosen.filter(x => x.pinned).map(x => x.bucket.dept), ['BT', 'ET']);
  assert.equal(chosen[1].bucket.planned, 3);
  assert.equal(chosen[0].bucket.name, '');
  assert.ok(knownDepartments(extra).includes('ET'));
});
