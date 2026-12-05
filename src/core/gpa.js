// SGPA / CGPA calculations.
// Data shape: a term is {term: 'JAN-JUN 2026', courses: [{code, name, credits, type, grade}]}.
import {
  ENTERABLE_GRADES, FAILING, NOT_IN_GPA, attemptId, chronological, courseCode, creditValue, fmt2,
  gradePoints, isAdditional, isElective, isMinorOrHonors, isUngraded, normalizeGrade
} from './grading.js';

/** A grade that clears a course: any grade with points above 0, or S. */
export function isClearing(grade) {
  const g = normalizeGrade(grade);
  return g === 'S' || (gradePoints(g) ?? 0) > 0;
}

/**
 * Copy of the terms with every backlog attempt marked `backlog: true`: a later
 * registration of a course code that was failed (F/FS/FR) in an earlier term.
 * Pulse lists these with the course's usual type, so the earlier F is what identifies them.
 * The grade card leaves backlog attempts out of that semester's credits registered and SGPA.
 */
export function markBacklogs(terms) {
  const failed = new Set();
  const marked = new Map();
  for (const t of chronological(terms)) {
    const failedHere = [];
    marked.set(t, t.courses.map(c => {
      if (isAdditional(c)) return c;
      const code = courseCode(c);
      if (FAILING.includes(normalizeGrade(c.grade))) failedHere.push(code);
      return failed.has(code) ? {...c, backlog: true} : c;
    }));
    for (const code of failedHere) failed.add(code);
  }
  return terms.map(t => ({...t, courses: marked.get(t)}));
}

/**
 * Credit-weighted grade point average of a list of courses.
 * Additional courses are always skipped; Minor/Honors only when `cumulative`;
 * backlog attempts only when not `cumulative` (they count in CGPA, not in that semester's SGPA).
 */
export function gpaOf(courses, {cumulative = false} = {}) {
  const r = {points: 0, credits: 0, ungraded: 0, unreadable: 0, additional: 0, backlog: 0, estimated: 0};
  for (const c of courses) {
    if (isAdditional(c)) { r.additional++; continue; }
    if (!cumulative && c.backlog) { r.backlog++; continue; }
    if (cumulative && isMinorOrHonors(c)) continue;
    const g = normalizeGrade(c.grade);
    if (NOT_IN_GPA.includes(g)) continue;
    if (isUngraded(g)) { r.ungraded++; continue; }
    const pts = gradePoints(g);
    const cr = creditValue(c);
    if (pts === null || cr === null) { r.unreadable++; continue; }
    if (c.estimated) r.estimated++;
    r.credits += cr;
    r.points += cr * pts;
  }
  r.value = r.credits > 0 ? fmt2(r.points / r.credits) : null;
  return r;
}

/**
 * Copy of the terms with grades the student already knows filled in (Pulse hides a
 * grade until the course feedback is given). These count exactly like published
 * grades; the course is marked `entered: true` so the report can label it.
 */
export function withEnteredGrades(terms, entered = {}) {
  return terms.map(t => ({
    ...t,
    courses: t.courses.map(c => {
      const g = normalizeGrade(entered[attemptId(t.term, c)]);
      return isUngraded(c.grade) && ENTERABLE_GRADES.includes(g) ? {...c, grade: g, entered: true} : c;
    })
  }));
}

/** Copy of the terms with the student's estimates filled into ungraded courses. */
export function withEstimates(terms, estimates = {}) {
  return terms.map(t => ({
    ...t,
    courses: t.courses.map(c => {
      const est = estimates[attemptId(t.term, c)];
      return isUngraded(c.grade) && !isAdditional(c) && gradePoints(est) !== null
        ? {...c, grade: est, estimated: true}
        : c;
    })
  }));
}

/**
 * CGPA across chronologically ordered terms (handbook §3.5.5):
 * each course code counts once. A cleared backlog counts with its passing attempt and the
 * earlier F drops out; a course that was never cleared counts its latest failing attempt.
 * An ungraded retake leaves the earlier result.
 * `excluded` lists attempt ids to leave out (failed electives cleared by a substitute).
 */
export function cgpaOf(orderedTerms, excluded = []) {
  const skip = new Set(excluded);
  const latest = new Map();
  const ungraded = [];
  const repeated = new Set();
  let excludedCount = 0;
  for (const t of orderedTerms) {
    for (const c of t.courses) {
      if (isAdditional(c) || isMinorOrHonors(c)) continue;
      if (skip.has(attemptId(t.term, c))) { excludedCount++; continue; }
      if (isUngraded(c.grade)) { ungraded.push(c); continue; }
      const code = courseCode(c);
      const kept = latest.get(code);
      if (kept) repeated.add(String(c.code).trim());
      // Once cleared, a later non-clearing attempt does not undo it.
      if (kept && isClearing(kept.grade) && !isClearing(c.grade)) continue;
      latest.set(code, c);
    }
  }
  return {gpa: gpaOf([...latest.values(), ...ungraded], {cumulative: true}), repeated, excludedCount};
}

/** SGPA of each term and CGPA after it, from published grades and with estimates. */
export function termHistory(terms, estimates = {}, excluded = []) {
  const actual = chronological(markBacklogs(terms));
  const estimated = withEstimates(actual, estimates);
  return actual.map((t, i) => ({
    term: t.term,
    sgpa: gpaOf(t.courses),
    cgpa: cgpaOf(actual.slice(0, i + 1), excluded).gpa,
    sgpaWithEstimates: gpaOf(estimated[i].courses),
    cgpaWithEstimates: cgpaOf(estimated.slice(0, i + 1), excluded).gpa
  }));
}

/** Failed electives never registered again under the same code (possibly cleared by a substitute course). */
export function failedElectivesWithoutRetake(terms) {
  const ordered = chronological(terms);
  const found = [];
  ordered.forEach((t, i) => {
    for (const c of t.courses) {
      if (isAdditional(c) || !FAILING.includes(normalizeGrade(c.grade)) || !isElective(c.type)) continue;
      const code = courseCode(c);
      const retaken = ordered.slice(i + 1).some(u => u.courses.some(d => courseCode(d) === code));
      if (!retaken) found.push({id: attemptId(t.term, c), term: t.term, course: c});
    }
  });
  return found;
}
