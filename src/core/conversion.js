// Additional ⇄ elective conversion simulator (handbook §3.3.5).
import {CONVERSION_CREDIT_CAP, attemptId, chronological, creditValue, gradePoints, isAdditional, isElective} from './grading.js';
import {cgpaOf} from './gpa.js';

/** Graded courses that could change category: Additional courses and electives. */
export function convertibleCourses(terms) {
  const list = [];
  for (const t of chronological(terms)) {
    for (const c of t.courses) {
      const points = gradePoints(c.grade);
      const credits = creditValue(c);
      if (points === null || !credits) continue;
      const additional = isAdditional(c);
      if (!additional && !(String(c.type ?? '').trim() && isElective(c.type))) continue;
      list.push({id: attemptId(t.term, c), term: t.term, course: c, credits, points, additional});
    }
  }
  return list;
}

/** Terms with the given courses flipped between Additional and elective. */
export function applyConversions(terms, flipped) {
  const set = new Set(flipped);
  return terms.map(t => ({
    ...t,
    courses: t.courses.map(c => {
      if (!set.has(attemptId(t.term, c))) return c;
      return isAdditional(c)
        ? {...c, type: 'Elective (converted from Additional)'}
        : {...c, type: `Additional (converted from ${c.type})`};
    })
  }));
}

export function conversionResult(terms, flipped = [], excluded = []) {
  const ordered = chronological(terms);
  const before = cgpaOf(ordered, excluded).gpa;
  const after = cgpaOf(chronological(applyConversions(ordered, flipped)), excluded).gpa;
  const set = new Set(flipped);
  const changes = convertibleCourses(terms).filter(c => set.has(c.id));
  const credits = changes.reduce((n, c) => n + c.credits, 0);
  return {before, after, changes, credits, overCap: credits > CONVERSION_CREDIT_CAP};
}

/** Highest-CGPA set of conversions within the credit cap (exhaustive; candidate lists are small). */
export function bestConversions(terms, excluded = [], cap = CONVERSION_CREDIT_CAP) {
  const base = cgpaOf(chronological(terms), excluded).gpa;
  if (!base.credits) return {ids: [], cgpa: null};
  // Only moves that can raise the CGPA: drop counted courses below the top grade, add Additional ones above D.
  const moves = convertibleCourses(terms)
    .filter(c => c.credits <= cap)
    .map(c => c.additional
      ? {id: c.id, credits: c.credits, dc: c.credits, dp: c.credits * c.points}
      : {id: c.id, credits: c.credits, dc: -c.credits, dp: -c.credits * c.points})
    .filter(m => (m.dc > 0 ? m.dp / m.dc > 4 : m.dp / m.dc < 10));
  let best = {ids: [], cgpa: base.points / base.credits};
  const picked = [];
  (function explore(from, used, p, c) {
    if (c > 0 && p / c > best.cgpa + 1e-12) best = {ids: picked.map(m => m.id), cgpa: p / c};
    for (let i = from; i < moves.length; i++) {
      const m = moves[i];
      if (used + m.credits > cap) continue;
      picked.push(m);
      explore(i + 1, used + m.credits, p + m.dp, c + m.dc);
      picked.pop();
    }
  })(0, 0, base.points, base.credits);
  return best;
}
