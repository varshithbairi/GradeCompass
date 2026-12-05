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
//   distIncludeAdditional: grade distribution starts with Additional credits shown (default true),
//   openTerms: [term]  semesters shown expanded on screen (default: the latest, plus any with a grade to enter),
//   extras:   [html]  (optional sections such as the target analysis)
// }
import {backlogInfo} from '../core/backlogs.js';
import {hiddenGradeIds} from '../core/feedback.js';
import {markBacklogs, termHistory, withEnteredGrades} from '../core/gpa.js';
import {attemptId} from '../core/grading.js';
import {esc, fillSlots} from './html.js';
import {backlogSection, gradingKey, jumpLinks, summarySection, termSections} from './sections.js';

/** Printed page footer text as a CSS string literal; nothing in it can end the style element. */
export function pageFooterCss(profile) {
  const text = [profile?.name, profile?.rollNo].filter(Boolean).join(' · ') || 'Academic summary';
  return `"${text.replace(/[\\"]/g, '\\$&').replace(/[\r\n<>]/g, ' ')}"`;
}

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
  // Backlog attempts are found across every term read, then marked in the selected ones too.
  const allTerms = markBacklogs(withEnteredGrades(r.allTerms, entered));
  const backlogIds = new Set(allTerms.flatMap(t => t.courses.filter(c => c.backlog).map(c => attemptId(t.term, c))));
  const terms = withEnteredGrades(r.terms, entered).map(t => ({
    ...t, courses: t.courses.map(c => backlogIds.has(attemptId(t.term, c)) ? {...c, backlog: true} : c)
  }));
  return {...r, entered, hiddenGrades: hidden, terms, allTerms, backlogs: backlogInfo(allTerms, r.excluded)};
}

export function renderReport(input, template) {
  const record = normalizeRecord(input);
  const history = termHistory(record.allTerms, record.estimates, record.excluded);
  const summary = record.options.cgpa ? summarySection(record, history) : '';
  const backlogs = backlogSection(record);
  return fillSlots(template, {
    studentName: esc(record.profile?.name || 'Not available'),
    rollNo: esc(record.profile?.rollNo || 'Not available'),
    courseCount: String(record.terms.reduce((n, t) => n + t.courses.length, 0)),
    capturedAt: esc(new Date(record.capturedAt).toLocaleString()),
    summary,
    backlogs,
    jump: jumpLinks(record, {summary: Boolean(summary), backlogs: Boolean(backlogs)}),
    pageFooter: pageFooterCss(record.profile),
    gradingKey: gradingKey(),
    extras: (record.extras || []).join('\n'),
    terms: termSections(record, history)
  });
}
