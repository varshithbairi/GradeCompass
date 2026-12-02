// Grading rules and small helpers shared by every feature.
// Pure functions only: no DOM, no browser APIs, so they run in Node tests too.

/** Grade points per IITH Academic Handbook §3.5.4. P is an older pass grade (2 points, credits counted). */
export const GRADE_POINTS = Object.freeze({
  'A+': 10, 'A': 10, 'A-': 9, 'B': 8, 'B-': 7, 'C': 6, 'C-': 5, 'D': 4,
  'P': 2, 'F': 0, 'FS': 0, 'FR': 0
});

/** Fail grades (0 points, credits still counted until cleared). */
export const FAILING = Object.freeze(['F', 'FS', 'FR']);

/** Grades that never enter SGPA or CGPA. */
export const NOT_IN_GPA = Object.freeze(['S', 'S*', 'U', 'AU']);

/** Grades a student can pick when estimating an ungraded course. */
export const ESTIMATE_CHOICES = Object.freeze(['A+', 'A', 'A-', 'B', 'B-', 'C', 'C-', 'D', 'F']);

/** Grades a student can enter when Pulse hides a grade they already know (e.g. course feedback not given). */
export const ENTERABLE_GRADES = Object.freeze(['A+', 'A', 'A-', 'B', 'B-', 'C', 'C-', 'D', 'P', 'F', 'FS', 'FR', 'S', 'U', 'AU']);

/** Distinct grade-point steps, best first. */
export const GRADE_STEPS = Object.freeze([
  {points: 10, label: 'A / A+'}, {points: 9, label: 'A-'}, {points: 8, label: 'B'},
  {points: 7, label: 'B-'}, {points: 6, label: 'C'}, {points: 5, label: 'C-'}, {points: 4, label: 'D'}
]);

/** Display order for grade counts. */
export const GRADE_SEQUENCE = Object.freeze(['A+', 'A', 'A-', 'B', 'B-', 'C', 'C-', 'D', 'P', 'F', 'FS', 'FR', 'S', 'S*', 'U', 'AU', 'I']);

/** One-time Additional ⇄ elective conversion cap for UG students (2021 batch onward), handbook §3.3.5. */
export const CONVERSION_CREDIT_CAP = 6;

export function normalizeGrade(grade) {
  return String(grade ?? '').trim().toUpperCase().replace(/[−–]/g, '-');
}

/** True when a course has no final grade yet (blank, dash, or I = incomplete). */
export function isUngraded(grade) {
  const g = normalizeGrade(grade);
  return !g || /^[-—]+$/.test(g) || g === 'I';
}

export function gradePoints(grade) {
  const g = normalizeGrade(grade);
  return Object.hasOwn(GRADE_POINTS, g) ? GRADE_POINTS[g] : null;
}

export function courseCode(course) {
  return String(course.code ?? '').trim().toUpperCase();
}

/** Credits as a number, or null if the cell is not a plain number. */
export function creditValue(course) {
  const raw = String(course.credits ?? '').trim();
  return /^\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : null;
}

/** Additional courses are counted in neither SGPA nor CGPA. */
export function isAdditional(course) {
  return /^additional\b/i.test(String(course.type ?? '').trim());
}

/** Minor/Honors courses have their own CGPA and stay out of the main one. */
export function isMinorOrHonors(course) {
  return /^(?:minor|honou?rs?)\b/i.test(String(course.type ?? '').trim());
}

export function isElective(type) {
  const t = String(type ?? '').trim();
  return !t || /elective|creative arts|liberal arts/i.test(t);
}

/** Identifies one registration of a course in one term. */
export function attemptId(term, course) {
  return `${term}|${courseCode(course)}`;
}

const MONTHS = Object.freeze({JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12});

/** Sortable number for a term label: January term < summer < July/August term of the same year. */
export function termRank(term) {
  const s = String(term ?? '').toUpperCase();
  const year = s.match(/\b(\d{4})\b/);
  if (!year) return NaN;
  let slot;
  if (/\bSUMMER\b/.test(s)) {
    slot = 1;
  } else {
    const start = s.match(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\s*-/);
    if (!start) return NaN;
    const month = MONTHS[start[1]];
    slot = month <= 4 ? 0 : month <= 6 ? 1 : 2;
  }
  return Number(year[1]) * 3 + slot;
}

/** Terms in chronological order (does not modify the input). */
export function chronological(terms) {
  return [...terms].sort((a, b) => termRank(a.term) - termRank(b.term));
}

/** Two-decimal string, rounding half up without floating-point surprises. */
export function fmt2(x) {
  return (Math.round(x * 100 + 1e-9) / 100).toFixed(2);
}
