// Engineering Science (ES) department buckets.
// A BTech ES student with the ES specialization builds their own curriculum: they pick
// four departments and complete at least 7 credits of electives in each. Every
// departmental or free elective lands in the bucket of the department that offers it
// (read from the course code prefix, handbook §1.2).
import {FAILING, attemptId, chronological, courseCode, creditValue, isAdditional, isElective, isUngraded, normalizeGrade} from './grading.js';
import {isClearing} from './gpa.js';

export const ES_BUCKET_CREDITS = 7;
export const ES_DEPARTMENTS_NEEDED = 4;

/** Departments by course prefix (handbook §1.2). AE/ME and PH/EP share a department. */
export const DEPARTMENTS = Object.freeze({
  AI: 'Artificial Intelligence',
  BM: 'Biomedical Engineering',
  BO: 'Biotechnology',
  CC: 'Climate Change',
  CE: 'Civil Engineering',
  CH: 'Chemical Engineering',
  CS: 'Computer Science & Engineering',
  CY: 'Chemistry',
  DS: 'Design',
  EE: 'Electrical Engineering',
  EM: 'Entrepreneurship & Management',
  HT: 'Heritage Science & Technology',
  MA: 'Mathematics',
  ME: 'Mechanical & Aerospace Engineering',
  MS: 'Materials Science & Metallurgical Engg.',
  PH: 'Physics'
});
const PREFIX_ALIASES = Object.freeze({AE: 'ME', EP: 'PH'});

/** Prefixes whose electives never fill one of the four departments: ES itself, LA/CA, interdisciplinary. */
const NOT_A_BUCKET = Object.freeze({
  ES: 'Engineering Science (your home department)',
  LA: 'Liberal Arts', CA: 'Creative Arts', ID: 'Interdisciplinary'
});

/** True for a BTech roll number from the Engineering Science department, e.g. ES24BTECH11019. */
export function isEsRollNumber(rollNo) {
  return /^ES\d{2}BTECH/i.test(String(rollNo ?? '').trim());
}

/** Department prefix of a course code: the letters it starts with (aliases merged). */
export function departmentOfCode(code) {
  const prefix = (String(code ?? '').trim().toUpperCase().match(/^[A-Z]+/) || [''])[0];
  return PREFIX_ALIASES[prefix] || prefix || null;
}

export function departmentOf(course) {
  return departmentOfCode(courseCode(course));
}

/**
 * True for a prefix that can be one of the four departments. Any 2-4 letter prefix
 * counts, including ones not in the handbook's table (e.g. BT, ET), because Pulse
 * may use codes the handbook does not list. ES, LA/CA and ID never do.
 */
export function isBucketDepartment(dept) {
  return /^[A-Z]{2,4}$/.test(String(dept ?? '')) && !NOT_A_BUCKET[dept];
}

/** Full name of a department, or '' when the handbook does not list its prefix. */
export function departmentName(dept) {
  return DEPARTMENTS[dept] || '';
}

/** Departments to offer when planning: the handbook's, plus every prefix in the student's own courses. */
export function knownDepartments(terms) {
  const seen = new Set(Object.keys(DEPARTMENTS));
  for (const t of terms) for (const c of t.courses) {
    const d = departmentOf(c);
    if (isBucketDepartment(d)) seen.add(d);
  }
  return [...seen].sort();
}

/** Departmental and free electives (any elective type except LA/CA, which have their own requirement). */
function isBucketElective(course) {
  const t = String(course.type ?? '').trim();
  return !!t && !isAdditional(course) && isElective(t) && !/liberal|creative/i.test(t);
}

/**
 * Every departmental/free elective, one entry per course code (the best attempt:
 * cleared > in progress > failed), sorted into department buckets.
 * @param terms every term read (with entered grades applied)
 * @param planned [{id, dept, credits, code?}] courses the student plans to take
 * @returns {buckets: [{dept, name, cleared, inProgress, planned, courses}], others: [course entries], planned}
 */
export function esBuckets(terms, planned = []) {
  const best = new Map();
  const rank = {cleared: 3, inProgress: 2, failed: 1, other: 0};
  for (const t of chronological(terms)) {
    for (const c of t.courses) {
      if (!isBucketElective(c)) continue;
      const g = normalizeGrade(c.grade);
      const status = isClearing(g) ? 'cleared' : isUngraded(g) ? 'inProgress' : FAILING.includes(g) ? 'failed' : 'other';
      if (status === 'other') continue;   // U, AU: no credit
      const entry = {id: attemptId(t.term, c), term: t.term, code: c.code, name: c.name, type: c.type,
        grade: c.grade, credits: creditValue(c) ?? 0, status, dept: departmentOf(c), estimated: !!c.estimated};
      const key = courseCode(c);
      const kept = best.get(key);
      if (!kept || rank[status] >= rank[kept.status]) best.set(key, entry);
    }
  }

  const byDept = new Map();
  const others = [];
  const bucket = dept => {
    if (!byDept.has(dept)) byDept.set(dept, {dept, name: departmentName(dept), cleared: 0, inProgress: 0, planned: 0, failed: 0, courses: []});
    return byDept.get(dept);
  };
  for (const e of best.values()) {
    if (!isBucketDepartment(e.dept)) { others.push({...e, why: NOT_A_BUCKET[e.dept] || 'Unknown department'}); continue; }
    const b = bucket(e.dept);
    b.courses.push(e);
    if (e.status === 'failed') b.failed += e.credits;
    else b[e.status] += e.credits;
  }
  for (const p of planned) {
    if (!isBucketDepartment(p.dept)) continue;
    const b = bucket(p.dept);
    b.courses.push({id: p.id, code: p.code || 'Planned', name: p.name || 'Planned course', credits: Number(p.credits) || 0, status: 'planned', dept: p.dept});
    b.planned += Number(p.credits) || 0;
  }
  const order = {cleared: 0, inProgress: 1, planned: 2, failed: 3};
  for (const b of byDept.values()) b.courses.sort((x, y) => order[x.status] - order[y.status]);
  const buckets = [...byDept.values()].sort((a, b) => projected(b) - projected(a) || b.cleared - a.cleared || a.dept.localeCompare(b.dept));
  return {buckets, others};
}

/** Credits once everything in progress and planned is passed. */
export function projected(bucket) {
  return bucket.cleared + bucket.inProgress + bucket.planned;
}

/**
 * The four departments that count: the ones the student pinned, topped up with the
 * buckets closest to full (fewest credits still missing).
 */
export function chooseFour(buckets, pinned = []) {
  const byDept = new Map(buckets.map(b => [b.dept, b]));
  const chosen = [...new Set(pinned)].filter(isBucketDepartment).slice(0, ES_DEPARTMENTS_NEEDED)
    .map(d => ({bucket: byDept.get(d) || {dept: d, name: departmentName(d), cleared: 0, inProgress: 0, planned: 0, failed: 0, courses: []}, pinned: true}));
  const rest = buckets.filter(b => !chosen.some(c => c.bucket.dept === b.dept))
    .sort((a, b) => Math.min(projected(b), ES_BUCKET_CREDITS) - Math.min(projected(a), ES_BUCKET_CREDITS) || b.cleared - a.cleared);
  for (const b of rest) {
    if (chosen.length >= ES_DEPARTMENTS_NEEDED) break;
    chosen.push({bucket: b, pinned: false});
  }
  return chosen;
}

/** Totals for the four chosen departments. */
export function esProgress(chosen) {
  const need = ES_BUCKET_CREDITS;
  const done = chosen.filter(c => c.bucket.cleared >= need).length;
  const onTrack = chosen.filter(c => projected(c.bucket) >= need).length;
  const missing = chosen.reduce((s, c) => s + Math.max(0, need - c.bucket.cleared), 0)
    + (ES_DEPARTMENTS_NEEDED - chosen.length) * need;
  const missingAfterPlans = chosen.reduce((s, c) => s + Math.max(0, need - projected(c.bucket)), 0)
    + (ES_DEPARTMENTS_NEEDED - chosen.length) * need;
  return {done, onTrack, missing, missingAfterPlans, slotsOpen: ES_DEPARTMENTS_NEEDED - chosen.length};
}
