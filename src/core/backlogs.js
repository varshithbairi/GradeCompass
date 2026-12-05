// Backlogs: courses failed (F/FS/FR) and their later attempts.
//
// F and FR: the course has to be taken again when it is next offered. Most courses run
// only in odd (July) or only in even (January) semesters, so that is the next semester
// of the same kind. FS: can be cleared by a supplementary exam in the break right after
// that semester; otherwise like F.
import {FAILING, attemptId, chronological, courseCode, isAdditional, isUngraded, normalizeGrade, termRank} from './grading.js';
import {isClearing} from './gpa.js';

const SLOT_NAME = {0: 'even', 2: 'odd'};
const SLOT_MONTH = {0: 'Jan', 2: 'Jul'};

/** "odd", "even" or null (summer or unreadable) for a term label. */
export function termKind(term) {
  const rank = termRank(term);
  return Number.isFinite(rank) ? SLOT_NAME[rank % 3] ?? null : null;
}

/** Label of the first semester of the same kind as `term` that starts after rank `after`. */
function nextOfSameKind(term, after) {
  const rank = termRank(term);
  const slot = rank % 3;
  if (!Number.isFinite(rank) || !SLOT_NAME[slot]) return null;
  let next = rank + 3;
  while (next <= after) next += 3;
  return `${SLOT_MONTH[slot]} ${Math.floor(next / 3)} (${SLOT_NAME[slot]} semester)`;
}

/**
 * @param terms every term read
 * @param excluded attempt ids of failed electives the student marked as cleared by a substitute
 * @returns {
 *   attempts: Map attemptId → {role: 'retake', cleared, failedAgain, pending}
 *                           | {role: 'failed', clearedIn | null},
 *   active: [{code, name, type, credits, grade, failedIn, attempts, pendingIn, nextChance, supplementary}]
 * }
 */
export function backlogInfo(terms, excluded = []) {
  const skip = new Set(excluded);
  const ordered = chronological(terms);
  const lastRank = Math.max(-Infinity, ...ordered.map(t => termRank(t.term)).filter(Number.isFinite));
  const byCode = new Map();
  for (const t of ordered) {
    for (const c of t.courses) {
      if (isAdditional(c)) continue;
      const code = courseCode(c);
      if (!byCode.has(code)) byCode.set(code, []);
      byCode.get(code).push({term: t.term, course: c, id: attemptId(t.term, c), grade: normalizeGrade(c.grade)});
    }
  }

  const attempts = new Map();
  const active = [];
  for (const list of byCode.values()) {
    const firstFail = list.findIndex(a => FAILING.includes(a.grade));
    if (firstFail < 0) continue;
    const failures = list.filter(a => FAILING.includes(a.grade));
    const clearing = list.slice(firstFail + 1).find(a => isClearing(a.grade));
    for (const a of failures) attempts.set(a.id, {role: 'failed', clearedIn: clearing?.term ?? null});
    for (const a of list.slice(firstFail + 1)) {
      attempts.set(a.id, {
        role: 'retake',
        cleared: isClearing(a.grade),
        failedAgain: FAILING.includes(a.grade),
        pending: isUngraded(a.grade)
      });
    }
    if (clearing || failures.some(a => skip.has(a.id))) continue;

    const lastFail = failures.at(-1);
    const after = list.slice(list.indexOf(lastFail) + 1);
    const pending = after.find(a => isUngraded(a.grade));
    const failRank = termRank(lastFail.term);
    const laterTermsExist = Number.isFinite(failRank) && lastRank > failRank;
    active.push({
      code: lastFail.course.code,
      name: lastFail.course.name,
      type: lastFail.course.type,
      credits: lastFail.course.credits,
      grade: lastFail.grade,
      failedIn: list[firstFail].term,
      attempts: list.slice(firstFail).map(a => ({term: a.term, grade: a.grade || null})),
      pendingIn: pending?.term ?? null,
      nextChance: pending ? null : nextOfSameKind(lastFail.term, Math.max(failRank, lastRank)),
      supplementary: lastFail.grade === 'FS' && !laterTermsExist
    });
  }
  return {attempts, active};
}
