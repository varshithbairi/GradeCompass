import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {bestConversions, conversionResult} from '../src/core/conversion.js';
import {backlogInfo} from '../src/core/backlogs.js';
import {cgpaOf, failedElectivesWithoutRetake, gpaOf, markBacklogs, termHistory, withEnteredGrades, withEstimates} from '../src/core/gpa.js';
import {chronological, fmt2, isUngraded, termRank} from '../src/core/grading.js';
import {averageInWords, planForTarget} from '../src/core/planner.js';
import {renderReport} from '../src/report/render.js';
import {feedbackLabel, feedbackState, hiddenGradeIds, parseDay} from '../src/core/feedback.js';
import {sampleFeedback, sampleRecord, sampleTerms} from './fixtures.js';

const [t1, t2, t3] = sampleTerms;

test('term order: January < summer < July of the same year', () => {
  assert.ok(termRank('JAN-JUN 2031') < termRank('SUMMER 2031'));
  assert.ok(termRank('SUMMER 2031') < termRank('JUL-NOV 2031'));
  assert.ok(termRank('JUL-NOV 2030') < termRank('JAN-JUN 2031'));
  assert.equal(termRank('JUL-DEC 2031'), termRank('JUL-NOV 2031'));
});

test('ungraded detection', () => {
  for (const g of [null, '', '—', '-', 'I']) assert.ok(isUngraded(g));
  for (const g of ['A', 'F', 'P', 'S']) assert.ok(!isUngraded(g));
});

test('rounding is half-up at two decimals', () => {
  assert.equal(fmt2(8.345), '8.35');
  assert.equal(fmt2(7.5), '7.50');
});

test('SGPA: F counts as 0, Additional is skipped', () => {
  // (3*8 + 3*0 + 2*10) / 8 = 5.50
  assert.equal(gpaOf(t1.courses).value, '5.50');
  assert.equal(gpaOf(t1.courses).additional, 2);
});

test('SGPA: P counts as 2 points with its credits; a backlog retake is left out', () => {
  // Unmarked: (3*9 + 3*6 + 1*2 + 2*0) / 9 = 5.22
  assert.equal(gpaOf(t2.courses).value, '5.22');
  // XA1020 was failed in the previous term, so its retake is a backlog: (18 + 2 + 0) / 6 = 3.33
  const marked = markBacklogs(sampleTerms)[1].courses;
  assert.equal(gpaOf(marked).value, '3.33');
  assert.equal(gpaOf(marked).backlog, 1);
});

// Fictional semester records covering backlogs, retakes, and Additional courses.
const g = (code, credits, type, grade) => ({code, name: code, credits: String(credits), type, grade});
const sampleA = [
  {term: 'JAN-JUN 2030', courses: [g('XD1010', 2, 'Departmental Core Theory', 'F'), g('XD1020', 1, 'Departmental Core Theory', 'F'), g('XD1030', 0, 'Additional', null)]},
  {term: 'JAN-JUN 2031', courses: [
    g('XD2010', 3, 'Departmental Core Theory', 'C'), g('XD1010', 2, 'Departmental Core Theory', 'C-'),
    g('XD2020', 3, 'Departmental Core Theory', 'C'), g('XD2030', 3, 'Departmental Core Theory', 'F'),
    g('XD1020', 1, 'Departmental Core Theory', 'B'), g('XD2040', 1, 'Basic Sciences', 'D'),
    g('XD2050', 1, 'Basic Sciences', 'C'), g('XD2060', 3, 'Departmental Core Theory', 'F')
  ]}
];
const sampleB = [{term: 'JAN-JUN 2031', courses: [
  g('XE1010', 2, 'Basic Engineering Skills', 'A+'), g('XE1020', 3, 'Departmental Core Theory', 'A-'),
  g('XE1030', 3, 'Departmental Core Theory', 'A-'), g('XE1040', 3, 'Departmental Core Theory', 'C-'),
  g('XE1050', 3, 'Departmental Core Theory', 'C'), g('XE1060', 2, 'Basic Sciences', 'A'),
  g('XE1070', 2, 'Basic Sciences', 'A-'), g('XE1080', 1, 'Liberal Arts Elective', 'B-'),
  g('XE1090', 1, 'Basic Sciences', 'P'), g('XE1100', 1, 'Basic Sciences', 'C-'), g('XE1110', 3, 'Additional', 'D')
]}];

test('SGPA = credit points / credits registered, without backlogs or Additional', () => {
  const a = termHistory(sampleA).at(-1).sgpa;
  assert.equal(a.value, '3.29');      // 46 / 14
  assert.equal(a.credits, 14);
  assert.equal(a.backlog, 2);
  const b = termHistory(sampleB).at(-1).sgpa;
  assert.equal(b.value, '7.57');      // 159 / 21
  assert.equal(b.credits, 21);
});

test('CGPA keeps the attempt that cleared a backlog, even if a later attempt failed', () => {
  const terms = [
    {term: 'JUL-NOV 2030', courses: [g('XB1', 3, 'Core', 'F'), g('XB2', 3, 'Core', 'A')]},
    {term: 'JUL-NOV 2031', courses: [g('XB1', 3, 'Core', 'C')]},
    {term: 'JUL-NOV 2032', courses: [g('XB1', 3, 'Core', 'F')]}
  ];
  // XB1 C 18 + XB2 A 30 = 48 / 6 = 8.00
  assert.equal(cgpaOf(chronological(terms)).gpa.value, '8.00');
});

test('active backlogs: cleared ones drop out; next chance is the next semester of the same kind', () => {
  const {active, attempts} = backlogInfo(sampleA);
  assert.deepEqual(active.map(b => b.code).sort(), ['XD2030', 'XD2060']);
  assert.equal(active[0].nextChance, 'Jan 2032 (even semester)');
  assert.deepEqual(attempts.get('JAN-JUN 2031|XD1010'), {role: 'retake', cleared: true, failedAgain: false, pending: false});
  assert.equal(attempts.get('JAN-JUN 2030|XD1010').clearedIn, 'JAN-JUN 2031');
  // An odd-semester F with a later even semester on record: next chance is the following July.
  const odd = backlogInfo([
    {term: 'JUL-NOV 2030', courses: [g('XC1', 3, 'Core', 'FR'), g('XC2', 3, 'Core', 'FS')]},
    {term: 'JAN-JUN 2031', courses: [g('XC3', 3, 'Core', 'A')]}
  ]).active;
  assert.equal(odd[0].nextChance, 'Jul 2031 (odd semester)');
  assert.equal(odd[1].supplementary, false);     // the break after JUL-NOV 2030 has passed
  // A retake with no grade yet is shown as pending, not with a next chance.
  const pending = backlogInfo([...sampleA, {term: 'JUL-NOV 2031', courses: [g('XD2030', 3, 'Core', null)]}]).active;
  assert.equal(pending.find(b => b.code === 'XD2030').pendingIn, 'JUL-NOV 2031');
});

test('CGPA: a cleared backlog replaces the F and counts once', () => {
  // XA1010 B 24, XA1020 A- 27, XA1030 A 20, XA2010 C 18, XA2020 P 2, XA2030 F 0 → 91 / 14 = 6.50
  const {gpa, repeated} = cgpaOf(chronological(sampleTerms));
  assert.equal(gpa.value, '6.50');
  assert.equal(gpa.credits, 14);
  assert.deepEqual([...repeated], ['XA1020']);
});

test('history keeps the old SGPA after a backlog is cleared', () => {
  const h = termHistory(sampleTerms);
  assert.deepEqual(h.map(x => x.sgpa.value), ['5.50', '3.33', null]);
  assert.deepEqual(h.map(x => x.cgpa.value), ['5.50', '6.50', '6.50']);
});

test('failed elective without a retake can be excluded as substituted', () => {
  const found = failedElectivesWithoutRetake(sampleTerms);
  assert.deepEqual(found.map(f => f.id), ['JAN-JUN 2031|XA2030']);
  // 91 / 12 = 7.58
  assert.equal(cgpaOf(chronological(sampleTerms), [found[0].id]).gpa.value, '7.58');
});

test('estimates fill only ungraded, non-Additional courses', () => {
  const est = {'JUL-NOV 2031|XA3010': 'A', 'JUL-NOV 2031|XA3020': 'B', 'JUL-NOV 2030|XA1050': 'A'};
  const filled = withEstimates(sampleTerms, est);
  assert.equal(filled[2].courses[0].grade, 'A');
  assert.equal(filled[0].courses[4].grade, null);
  // (91 + 30 + 8) / 18 = 7.17
  assert.equal(cgpaOf(chronological(filled)).gpa.value, '7.17');
});

test('planner: required average and per-course plan', () => {
  const plan = planForTarget(sampleTerms, {target: 7, byTerm: 'JUL-NOV 2031'});
  // open: XA2040 2 + XA3010 3 + XA3020 1 = 6 credits; (7*20 - 91) / 6 = 8.17
  assert.equal(plan.outcome, 'reachable');
  assert.equal(fmt2(plan.needed), '8.17');
  assert.equal(averageInWords(plan.needed), 'between B and A-');
  assert.ok(plan.perCourseCgpa >= 7 - 1e-9);
  assert.equal(planForTarget(sampleTerms, {target: 9.5, byTerm: 'JUL-NOV 2031'}).outcome, 'out-of-reach');
});

test('conversion: moving a low elective to Additional raises CGPA within the cap', () => {
  const best = bestConversions(sampleTerms);
  const result = conversionResult(sampleTerms, best.ids);
  assert.ok(Number(result.after.value) > Number(result.before.value));
  assert.ok(result.credits <= 6);
  assert.ok(best.ids.includes('JAN-JUN 2031|XA2030'));
});

test('report renders every slot', () => {
  const template = readFileSync(new URL('../src/report/report.html', import.meta.url), 'utf8');
  const html = renderReport({...sampleRecord, estimates: {'JUL-NOV 2031|XA3010': 'A'}}, template);
  assert.ok(!html.includes('<!--slot:'));
  assert.ok(html.includes('Test Student'));
  assert.ok(html.includes('CGPA with your estimates'));
  assert.ok(html.indexOf('class="summary"') < html.indexOf('class="term"'));
  assert.ok(html.indexOf('class="summary"') < html.indexOf('class="grading-key"'));
  assert.ok(html.indexOf('class="grading-key"') < html.indexOf('class="term"'));
});

test('entered grades count like published ones and only fill ungraded courses', () => {
  const entered = {'JUL-NOV 2031|XA3010': 'A', 'JUL-NOV 2030|XA1010': 'A+', 'JUL-NOV 2031|XA3020': 'Z'};
  const filled = withEnteredGrades(sampleTerms, entered);
  assert.equal(filled[2].courses[0].grade, 'A');
  assert.equal(filled[2].courses[0].entered, true);
  assert.equal(filled[0].courses[0].grade, 'B');        // already graded on Pulse: untouched
  assert.equal(filled[2].courses[1].grade, '—');        // unknown grade letter: ignored
  // (91 + 3*10) / 17 = 7.12, and it is not counted as an estimate
  const {gpa} = cgpaOf(chronological(filled));
  assert.equal(gpa.value, '7.12');
  assert.equal(gpa.estimated, 0);
});

test('feedback: dates, states and labels', () => {
  assert.equal(parseDay('10 Apr 2027').getMonth(), 3);
  assert.equal(parseDay('nonsense'), null);
  const entry = {status: 'Closed', opens: '01 Apr 2031', closes: '10 Apr 2031'};
  assert.equal(feedbackState(entry, new Date(2031, 2, 20)), 'upcoming');
  assert.equal(feedbackState({status: '', opens: '01 Apr 2031', closes: '10 Apr 2031'}, new Date(2031, 3, 10, 18)), 'open');
  assert.equal(feedbackState(entry, new Date(2031, 3, 11)), 'closed');
  assert.equal(feedbackState({status: 'Open', closes: '10 Apr 2031'}), 'open');
  assert.equal(feedbackState({status: 'Submitted'}), 'submitted');
  assert.equal(feedbackLabel({state: 'open', closes: '10 Apr 2031'}), 'Feedback open · closes 10 Apr 2031');
});

test('editable only where feedback was not submitted', () => {
  const ids = (fb, now) => [...hiddenGradeIds(sampleTerms, fb, now)].sort();
  // Finished semester: XA2040 has no grade. Current semester: XA3010 window open, XA3020 submitted.
  assert.deepEqual(ids(sampleFeedback, new Date(2031, 10, 5)), ['JAN-JUN 2031|XA2040', 'JUL-NOV 2031|XA3010']);
  // Before the window opens, current-semester courses are not editable yet.
  assert.deepEqual(ids(sampleFeedback, new Date(2031, 9, 1)), ['JAN-JUN 2031|XA2040']);
  // No feedback data: the latest semester is treated as still in progress.
  assert.deepEqual(ids(null), ['JAN-JUN 2031|XA2040']);
  // Additional courses (XA1050) are never editable; submitted feedback never is either.
  assert.ok(!ids(sampleFeedback, new Date(2031, 10, 5)).includes('JUL-NOV 2030|XA1050'));
});

test('a finished semester with no visible grades at all is editable', () => {
  // Pulse drops the Grade column when every grade in a semester is hidden.
  const hiddenTerm = sampleTerms.map(t => t.term === 'JAN-JUN 2031' ? {...t, courses: t.courses.map(c => ({...c, grade: null}))} : t);
  const ids = hiddenGradeIds(hiddenTerm, sampleFeedback, new Date(2031, 9, 1));
  for (const code of ['XA1020', 'XA2010', 'XA2020', 'XA2030', 'XA2040']) assert.ok(ids.has(`JAN-JUN 2031|${code}`), code);
});

test('report shows grade pickers only for hidden grades, plus feedback notes', () => {
  const template = readFileSync(new URL('../src/report/report.html', import.meta.url), 'utf8');
  const record = {...sampleRecord, feedback: sampleFeedback};
  const editable = renderReport({...record, editableGrades: true}, template);
  assert.equal((editable.match(/class="grade-input/g) || []).length, 1);
  assert.ok(editable.includes('class="fb-note'));
  const withEntry = renderReport({...record, editableGrades: true, entered: {'JAN-JUN 2031|XA2040': 'A', 'JUL-NOV 2031|XA3010': 'A'}}, template);
  assert.ok(withEntry.includes('is-entered'));
  assert.ok(withEntry.includes('published + 1 entered grade(s)'));     // XA3010 is not hidden, so it is ignored
  const exported = renderReport({...record, entered: {'JAN-JUN 2031|XA2040': 'A'}}, template);
  assert.ok(!exported.includes('class="grade-input'));
  assert.ok(!exported.includes('class="fb-note'));
  assert.ok(exported.includes('entered-tag'));
});

test('report: page footer is a safe CSS string; only the latest semester starts open', () => {
  const template = readFileSync(new URL('../src/report/report.html', import.meta.url), 'utf8');
  const html = renderReport({...sampleRecord, profile: {name: 'A "B" </style>', rollNo: 'R1'}}, template);
  assert.ok(html.includes('content:"A \\"B\\"  /style  · R1"'));
  const open = [...html.matchAll(/class="term-open" data-term="([^"]+)"( checked)?/g)].map(m => [m[1], Boolean(m[2])]);
  assert.deepEqual(open, [['JUL-NOV 2030', false], ['JAN-JUN 2031', false], ['JUL-NOV 2031', true]]);
  const kept = renderReport({...sampleRecord, openTerms: ['JUL-NOV 2030']}, template);
  assert.ok(kept.includes('data-term="JUL-NOV 2030" checked'));
});
