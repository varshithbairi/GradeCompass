// Target CGPA planner: what must the remaining courses average to reach a goal?
import {
  GRADE_STEPS, NOT_IN_GPA, attemptId, chronological, courseCode, creditValue,
  gradePoints, isAdditional, isMinorOrHonors, isUngraded, normalizeGrade, termRank
} from './grading.js';

export function stepLabel(points) {
  return GRADE_STEPS.find(s => s.points === points)?.label ?? String(points);
}

/** Put an average grade point into words, e.g. 8.4 → "between B and A-". */
export function averageInWords(avg) {
  if (avg > 10) return 'above A (not possible)';
  if (avg <= 4) return 'D or better';
  const upper = [...GRADE_STEPS].reverse().find(s => s.points >= avg - 1e-9);
  if (Math.abs(upper.points - avg) < 0.005) return `${upper.label} average`;
  const lower = GRADE_STEPS.find(s => s.points < avg);
  return `between ${lower.label} and ${upper.label}`;
}

/**
 * @param terms all terms
 * @param goal {target, byTerm, extraCredits, estimates, excluded, useEstimates}
 * Graded (and, with useEstimates, estimated) courses are fixed; ungraded ones up to
 * `byTerm` are open. A pending retake replaces the earlier result of that course.
 */
export function planForTarget(terms, goal) {
  const {target, byTerm, extraCredits = 0, estimates = {}, excluded = [], useEstimates = true} = goal;
  const limit = termRank(byTerm);
  const skip = new Set(excluded);
  const fixed = new Map();
  let open = [];
  let ignored = 0;

  for (const t of chronological(terms).filter(t => termRank(t.term) <= limit)) {
    for (const c of t.courses) {
      if (isAdditional(c) || isMinorOrHonors(c) || skip.has(attemptId(t.term, c))) continue;
      const g = normalizeGrade(c.grade);
      if (NOT_IN_GPA.includes(g)) continue;
      const code = courseCode(c);
      const credits = creditValue(c);
      if (credits === null) { ignored++; continue; }
      open = open.filter(o => o.code !== code);
      if (isUngraded(g)) {
        const est = useEstimates ? gradePoints(estimates[attemptId(t.term, c)]) : null;
        if (est !== null) fixed.set(code, {credits, points: est, estimated: true});
        else { fixed.delete(code); open.push({code, course: c, term: t.term, credits}); }
        continue;
      }
      const pts = gradePoints(g);
      if (pts === null) { ignored++; continue; }
      fixed.set(code, {credits, points: pts, estimated: false});
    }
  }

  let doneCredits = 0, donePoints = 0, estimatedCredits = 0;
  for (const f of fixed.values()) {
    doneCredits += f.credits;
    donePoints += f.credits * f.points;
    if (f.estimated) estimatedCredits += f.credits;
  }
  const openCredits = open.reduce((n, o) => n + o.credits, 0);
  const extra = Math.max(0, Number(extraCredits) || 0);
  const remaining = openCredits + extra;
  const total = doneCredits + remaining;
  const cgpaAt = avg => total ? (donePoints + avg * remaining) / total : null;

  const plan = {
    target, byTerm, useEstimates, ignored, doneCredits, donePoints, estimatedCredits,
    currentCgpa: doneCredits ? donePoints / doneCredits : null,
    open, openCredits, extraCredits: extra, remaining, total,
    best: cgpaAt(10), allD: cgpaAt(4), allF: cgpaAt(0),
    needed: null, outcome: 'nothing-left', perCourse: [], creditsAtTopGrade: null,
    perStep: total ? 1 / total : null,
    uniform: GRADE_STEPS.map(s => ({...s, cgpa: cgpaAt(s.points)}))
  };

  if (!remaining) {
    plan.outcome = plan.currentCgpa === null ? 'no-data' : plan.currentCgpa + 1e-9 >= target ? 'met' : 'nothing-left';
    return plan;
  }

  plan.needed = (target * total - donePoints) / remaining;
  if (plan.needed > 10 + 1e-9) {
    plan.outcome = 'out-of-reach';
    if (target < 10) plan.creditsAtTopGrade = Math.max(0, (target * doneCredits - donePoints) / (10 - target));
  } else if (plan.needed <= 0) {
    plan.outcome = 'secured';
  } else if (plan.needed <= 4) {
    plan.outcome = 'pass-is-enough';
  } else {
    plan.outcome = 'reachable';
  }

  // Concrete grade per open course: everyone starts one step below the needed average,
  // then the largest courses move up one step until the needed points are covered.
  if (open.length && plan.needed > 0 && plan.needed <= 10 + 1e-9) {
    const need = Math.min(10, Math.max(4, plan.needed));
    const upper = [...GRADE_STEPS].reverse().find(s => s.points >= need - 1e-9).points;
    const lower = need <= 4 ? 4 : GRADE_STEPS.find(s => s.points < upper)?.points ?? upper;
    let shortfall = (need - lower) * openCredits;
    const grade = new Map(open.map(o => [o.code, lower]));
    for (const o of [...open].sort((a, b) => b.credits - a.credits || a.code.localeCompare(b.code))) {
      if (shortfall <= 1e-9) break;
      grade.set(o.code, upper);
      shortfall -= (upper - lower) * o.credits;
    }
    plan.perCourse = open.map(o => ({...o, points: grade.get(o.code), label: stepLabel(grade.get(o.code))}));
    plan.perCourseCgpa = (donePoints + plan.perCourse.reduce((n, p) => n + p.points * p.credits, 0) + need * extra) / total;
  }
  return plan;
}
