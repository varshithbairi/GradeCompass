// Course feedback rules.
// Pulse hides a (theory) course's grade until the student submits its course feedback.
// `feedback` comes from the Course feedback page, which lists only the current feedback
// semester: {term, courses: [{code, status, category, opens, closes}]} — or null.
import {attemptId, isAdditional, isUngraded, termRank} from './grading.js';

const MONTHS = {jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11};

/** "10 Apr 2027" → Date (local midnight), or null. */
export function parseDay(text) {
  const m = String(text ?? '').trim().match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?,?\s+(\d{4})$/);
  if (!m || !(m[2].toLowerCase() in MONTHS)) return null;
  return new Date(Number(m[3]), MONTHS[m[2].toLowerCase()], Number(m[1]));
}

/**
 * 'submitted' | 'open' | 'upcoming' | 'closed' | 'unknown'.
 * Pulse's own status word wins when it is clear; otherwise the window dates decide
 * (the window is open through the whole closing day).
 */
export function feedbackState(entry, now = new Date()) {
  const status = String(entry?.status ?? '').toLowerCase();
  if (/submit|done|complete|given|received|filled/.test(status)) return 'submitted';
  if (/\bopen\b|pending|due|active/.test(status)) return 'open';
  const opens = parseDay(entry?.opens);
  const closes = parseDay(entry?.closes);
  if (opens && closes) {
    const endOfClose = new Date(closes.getFullYear(), closes.getMonth(), closes.getDate() + 1);
    if (now < opens) return 'upcoming';
    if (now < endOfClose) return /closed/.test(status) ? 'closed' : 'open';
    return 'closed';
  }
  return /closed/.test(status) ? 'closed' : 'unknown';
}

/** Feedback entries by attempt id, each with its computed `state`. */
export function feedbackByAttempt(feedback, now = new Date()) {
  const map = new Map();
  if (!feedback?.term) return map;
  for (const entry of feedback.courses || []) {
    if (!entry.code) continue;
    map.set(attemptId(feedback.term, entry), {...entry, state: feedbackState(entry, now)});
  }
  return map;
}

/**
 * Courses whose grade is hidden by Pulse because feedback was not submitted, so the
 * student may enter the grade they know. Never an Additional course or one with a grade.
 *  - Finished semesters (before the current feedback semester, or with any grade already
 *    shown): every ungraded course, unless its feedback is known to be submitted. Pulse
 *    drops the whole Grade column when no grade in a semester is visible.
 *  - The current feedback semester: only courses whose feedback window has started
 *    (open or closed) and is not submitted.
 * Without feedback data, the latest semester is treated as current (still in progress).
 */
export function hiddenGradeIds(terms, feedback, now = new Date()) {
  const fb = feedbackByAttempt(feedback, now);
  const latest = Math.max(...terms.map(t => termRank(t.term)));
  const current = feedback?.term && Number.isFinite(termRank(feedback.term)) ? termRank(feedback.term) : latest;
  const ids = new Set();
  for (const t of terms) {
    const rank = termRank(t.term);
    const finished = rank < current || t.courses.some(c => !isUngraded(c.grade));
    const isCurrent = rank === current;
    if (!finished && !isCurrent) continue;
    for (const c of t.courses) {
      if (!isUngraded(c.grade) || isAdditional(c)) continue;
      const id = attemptId(t.term, c);
      const state = fb.get(id)?.state;
      if (state === 'submitted') continue;
      if (!finished && state !== 'open' && state !== 'closed') continue;
      ids.add(id);
    }
  }
  return ids;
}

/** Short human text for a feedback entry, e.g. "Feedback open · closes 20 Apr 2027". */
export function feedbackLabel(entry) {
  switch (entry?.state) {
    case 'open': return `Feedback open${entry.closes ? ` · closes ${entry.closes}` : ''}`;
    case 'upcoming': return `Feedback opens ${entry.opens}`;
    case 'submitted': return 'Feedback submitted';
    case 'closed': return `Feedback closed${entry.closes ? ` (${entry.closes})` : ''}`;
    default: return entry?.status ? `Feedback: ${entry.status}` : '';
  }
}

