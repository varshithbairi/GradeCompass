// Assembles the full report page from a record and the HTML template.
//
// record = {
//   profile: {name, rollNo}, capturedAt,
//   terms:    terms to print (the selected ones),
//   allTerms: every term read (CGPA and tools look at all of them),
//   options:  {sgpa: bool, cgpa: bool},
//   feedback:  Course feedback page data (see core/feedback.js) or null,
//   entered:   {attemptId: grade}  grades the student knows but Pulse hides (count as real;
//              only accepted for courses whose grade is hidden),
//   estimates: {attemptId: grade}, excluded: [attemptId],
//   editableGrades: show grade pickers for ungraded courses (workspace only),
//   extras:   [html]  (optional sections such as the target analysis)
// }
import {hiddenGradeIds} from '../core/feedback.js';
import {termHistory, withEnteredGrades} from '../core/gpa.js';
import {esc, fillSlots} from './html.js';
import {gradingKey, summarySection, termSections} from './sections.js';

export const TEMPLATE_PATH = 'src/report/report.html';

export function normalizeRecord(record) {
  const r = {
    entered: {}, estimates: {}, excluded: [], extras: [], options: {sgpa: true, cgpa: true}, editableGrades: false,
    ...record,
    allTerms: record.allTerms || record.terms
  };
  // Only courses whose grade Pulse hides can take an entered grade. Entered grades are
  // applied first, so every calculation treats them like published ones.
  const hidden = hiddenGradeIds(r.allTerms, r.feedback);
  const entered = Object.fromEntries(Object.entries(r.entered).filter(([id]) => hidden.has(id)));
  return {
    ...r, entered, hiddenGrades: hidden,
    terms: withEnteredGrades(r.terms, entered),
    allTerms: withEnteredGrades(r.allTerms, entered)
  };
}

export function renderReport(input, template) {
  const record = normalizeRecord(input);
  const history = termHistory(record.allTerms, record.estimates, record.excluded);
  return fillSlots(template, {
    studentName: esc(record.profile?.name || 'Not available'),
    rollNo: esc(record.profile?.rollNo || 'Not available'),
    courseCount: String(record.terms.reduce((n, t) => n + t.courses.length, 0)),
    capturedAt: esc(new Date(record.capturedAt).toLocaleString()),
    summary: record.options.cgpa ? summarySection(record, history) : '',
    gradingKey: gradingKey(),
    extras: (record.extras || []).join('\n'),
    terms: termSections(record, history)
  });
}
