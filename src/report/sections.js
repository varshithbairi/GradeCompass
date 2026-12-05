// Building blocks of the report page. Each function returns an HTML string.
import {
  CONVERSION_CREDIT_CAP, ENTERABLE_GRADES, GRADE_SEQUENCE, attemptId, chronological, creditValue, fmt2,
  isAdditional, isUngraded, normalizeGrade, termRank
} from '../core/grading.js';
import {feedbackByAttempt, feedbackLabel} from '../core/feedback.js';
import {cgpaOf, gpaOf, isClearing, withEstimates} from '../core/gpa.js';
import {averageInWords} from '../core/planner.js';
import {trendChart} from './chart.js';
import {esc} from './html.js';

const two = x => x === null || x === undefined ? '—' : fmt2(x);

function notCountedNote(r) {
  const parts = [];
  if (r.ungraded) parts.push(`${r.ungraded} course(s) not graded yet`);
  if (r.unreadable) parts.push(`${r.unreadable} unreadable grade or credit value(s)`);
  return parts.length ? ` <span class="muted-note">(${parts.join('; ')}, not counted)</span>` : '';
}

// ---------------------------------------------------------------- summary

/** One table of grade → credits bars; Additional credits drawn as a separate segment when included. */
function distributionTable(dist, withAdditional) {
  const rows = dist
    .map(([g, r]) => ({g, regular: r.regular, additional: withAdditional ? r.additional : 0}))
    .filter(r => r.regular + r.additional > 0);
  if (!rows.length) return '<p>No graded credits yet.</p>';
  const most = Math.max(1, ...rows.map(r => r.regular + r.additional));
  const pct = n => `${(n / most * 100).toFixed(2)}%`;
  return `<table class="compact bars"><tbody>${rows.map(r => {
    const total = r.regular + r.additional;
    const cr = n => `${n} credit${n === 1 ? '' : 's'}`;
    const title = !r.additional ? cr(total) : r.regular ? `${cr(r.regular)} + ${r.additional} Additional` : `${cr(r.additional)}, all Additional`;
    return `<tr title="${esc(title)}"><th>${esc(r.g)}</th><td><span class="dist-bar" style="width:${pct(total)}">${r.regular ? `<span class="dist-seg" style="flex:${r.regular}"></span>` : ''}${r.additional ? `<span class="dist-seg dist-add" style="flex:${r.additional}"></span>` : ''}</span></td><td>${total}</td></tr>`;
  }).join('')}</tbody></table>`;
}

function gradeDistribution(dist, includeAdditional) {
  if (!dist.length) return '<h3>Grade distribution</h3><p>No grades yet.</p>';
  const hasAdditional = dist.some(([, r]) => r.additional > 0);
  if (!hasAdditional) return `<h3>Grade distribution <small class="muted-note">(credits)</small></h3>${distributionTable(dist, false)}`;
  return `<div class="dist">
      <div class="dist-head"><h3>Grade distribution <small class="muted-note">(credits)</small></h3>
        <label class="dist-toggle screen-only"><input type="checkbox"${includeAdditional ? ' checked' : ''}> Include Additional</label></div>
      <div class="dist-with">${distributionTable(dist, true)}<p class="dist-legend"><span class="lg lg-reg"></span>Regular<span class="lg lg-add"></span>Additional</p></div>
      <div class="dist-without">${distributionTable(dist, false)}<p class="dist-legend">Additional courses excluded.</p></div>
    </div>`;
}

/** Grade → credits, split into regular and Additional, for the grade distribution. */
function gradeCredits(terms, includeAdditional) {
  const dist = new Map();
  for (const t of terms) {
    for (const c of t.courses) {
      const g = normalizeGrade(c.grade);
      if (isUngraded(g)) continue;
      const d = dist.get(g) || {regular: 0, additional: 0};
      if (isAdditional(c)) d.additional += creditValue(c) ?? 0; else d.regular += creditValue(c) ?? 0;
      dist.set(g, d);
    }
  }
  const grades = [...dist.entries()].sort((a, b) => GRADE_SEQUENCE.indexOf(a[0]) - GRADE_SEQUENCE.indexOf(b[0]));
  return `<div class="sum-dist">${gradeDistribution(grades, includeAdditional)}</div>`;
}

export function summarySection(record, history) {
  const lastRank = Math.max(...record.terms.map(t => termRank(t.term)));
  if (!Number.isFinite(lastRank)) {
    return `<section class="summary"><h2>Summary</h2><p>CGPA not available: semester dates could not be read.</p></section>`;
  }
  const upTo = chronological(record.allTerms).filter(t => termRank(t.term) <= lastRank);
  const last = upTo.at(-1);
  if (!last) return '';
  const {gpa, repeated, excludedCount} = cgpaOf(upTo, record.excluded);
  const est = Object.keys(record.estimates).length ? cgpaOf(withEstimates(upTo, record.estimates), record.excluded).gpa : null;
  const showEst = est && est.estimated > 0;
  const inProgress = last.courses.every(c => isAdditional(c) || isUngraded(c.grade));
  const enteredCount = upTo.reduce((n, t) => n + t.courses.filter(c => c.entered).length, 0);

  return `<section class="summary" id="summary">
    <h2>Summary</h2>
    <div class="tiles">
      <div class="tile tile-lead"><span>CGPA</span><strong>${gpa.value ?? '—'}</strong><small>${enteredCount ? `published + ${enteredCount} entered grade(s)` : 'from published grades'}</small></div>
      ${showEst ? `<div class="tile tile-est"><span>CGPA with your estimates</span><strong>${est.value ?? '—'}</strong><small>${est.estimated} grade(s) you estimated</small></div>` : ''}
      <div class="tile"><span>Credits in CGPA</span><strong>${gpa.credits}</strong><small>${gpa.ungraded ? `${gpa.ungraded} course(s) not graded yet` : 'all graded'}</small></div>
      <div class="tile"><span>Semesters</span><strong>${upTo.length}</strong><small>through ${esc(last.term)}</small></div>
    </div>
    <div class="sum-grid">
      ${trendChart(history.filter(h => termRank(h.term) <= lastRank), showEst)}
      ${gradeCredits(upTo, record.distIncludeAdditional !== false)}
    </div>
    <p class="fine-print">
      ${inProgress ? `${esc(last.term)} is in progress (no grades yet). ` : ''}
      CGPA includes earlier unselected semesters; Additional and Minor/Honors courses are not counted.
      ${repeated.size ? `Repeated course codes count once, with the attempt that cleared them (or the latest one if not cleared): ${esc([...repeated].join(', '))}. ` : ''}
      ${excludedCount ? `${excludedCount} failed elective(s) marked as replaced by a substitute course are not counted. ` : ''}
      Course types are as Pulse shows them today; a course moved to or from Additional after a grade card was issued changes that semester's figure.</p>
  </section>`;
}

// ---------------------------------------------------------------- backlogs

function nextStep(b) {
  if (b.pendingIn) return `Re-registered in ${esc(b.pendingIn)}; grade pending`;
  const next = b.nextChance ? `next ${esc(b.nextChance)}` : 'next time the course is offered';
  return b.supplementary ? `Supplementary exam in the coming break; otherwise ${next}` : `Register again: ${next}`;
}

export function backlogSection(record) {
  const active = record.backlogs?.active ?? [];
  const ever = record.backlogs?.attempts.size ?? 0;
  if (!active.length && !ever) return '';
  if (!active.length) {
    return `<section class="backlogs" id="backlogs"><h2>Active backlogs</h2><p>None. Every failed course has been cleared.</p></section>`;
  }
  const credits = active.reduce((n, b) => n + (Number(b.credits) || 0), 0);
  return `<section class="backlogs" id="backlogs">
    <h2>Active backlogs <small class="muted-note">${active.length} course(s) · ${credits} credits</small></h2>
    <table class="compact"><thead><tr><th>Course</th><th>Credits</th><th>Attempts</th><th>How to clear</th></tr></thead><tbody>
      ${active.map(b => `<tr><td><b>${esc(b.code)}</b> · ${esc(b.name)}<br><small class="muted-note">${esc(b.type || '—')}</small></td><td>${esc(b.credits)}</td><td>${b.attempts.map(a => `${esc(a.term)}: <b>${esc(a.grade ?? '—')}</b>`).join('<br>')}</td><td>${nextStep(b)}</td></tr>`).join('')}
    </tbody></table>
    <p class="fine-print">F/FR: take the course again the next time it runs, usually the next semester of the same kind (odd = July, even = January). FS: can be cleared by a supplementary exam in the break after that semester. Until cleared, a backlog counts in CGPA as 0 points with its credits. Failed electives marked as replaced by a substitute course are not listed.</p>
  </section>`;
}

// ---------------------------------------------------------------- grading key

export function gradingKey() {
  const cols = [['A+', 10], ['A', 10], ['A-', 9], ['B', 8], ['B-', 7], ['C', 6], ['C-', 5], ['D', 4], ['P', 2], ['F/FS/FR', 0], ['S', '—'], ['U', '—'], ['AU', '—']];
  return `<section class="grading-key" id="grading-key">
    <h2>Grading system</h2>
    <table><thead><tr><th>Grade</th>${cols.map(([g]) => `<th>${g}</th>`).join('')}</tr></thead>
      <tbody><tr><th>Points</th>${cols.map(([, p]) => `<td>${p}</td>`).join('')}</tr></tbody></table>
    <p>P: older pass grade. FS: fail, supplementary exam; FR: fail, repeat. S, U, AU: not counted. I or —: not graded yet.
      <em>entered</em>: a grade Pulse hides that you entered; <em>est.</em>: your estimate.
      Additional courses<span class="print-only"> (in italics)</span> are not counted; backlog retakes count in CGPA only.
      Semester credits: registered + Additional + cleared backlogs.</p>
  </section>`;
}

// ---------------------------------------------------------------- semesters

// Grade cell. In the workspace (record.editableGrades) any course without a grade on
// Pulse gets a picker so the student can enter a grade they already know.
// Small feedback note under the course name (workspace only; not printed).
function feedbackNote(term, c, record, feedback) {
  if (!record.editableGrades) return '';
  const entry = feedback.get(attemptId(term, c));
  if (!entry || !isUngraded(c.grade) && !c.entered) return '';
  const label = feedbackLabel(entry);
  return label ? `<span class="fb-note fb-${entry.state} screen-only">${esc(label)}</span>` : '';
}

function gradeCell(term, c, record) {
  const id = attemptId(term, c);
  const est = record.estimates[id];
  const showEst = est && isUngraded(c.grade) && !isAdditional(c);
  const shown = c.entered
    ? `${esc(c.grade)} <small class="entered-tag">entered</small>`
    : showEst ? `<span class="est-grade">${esc(est)}</span> <small class="est-tag">est.</small>` : esc(c.grade);
  if (!record.editableGrades || !(c.entered || record.hiddenGrades?.has(id))) return shown;
  const options = [
    `<option value="">${showEst ? `${esc(est)} est.` : '—'}</option>`,
    ...ENTERABLE_GRADES.map(g => `<option value="${g}"${c.entered && g === c.grade ? ' selected' : ''}>${g}</option>`)
  ];
  return `<select class="grade-input screen-only${c.entered ? ' is-entered' : ''}" data-id="${esc(id)}" title="Pulse hides this grade (feedback not submitted). Pick the grade you were told." aria-label="Grade for ${esc(c.code)}">${options.join('')}</select>${c.entered ? '<small class="entered-tag screen-only"> entered</small>' : ''}<span class="print-only">${shown}</span>`;
}

// "14 + 3 + 2 credits": registered (as on the grade card), Additional, cleared backlogs.
function creditSplit(courses) {
  const sum = list => list.reduce((n, c) => n + (creditValue(c) ?? 0), 0);
  const regular = sum(courses.filter(c => !isAdditional(c) && !c.backlog));
  const additional = sum(courses.filter(isAdditional));
  const cleared = sum(courses.filter(c => c.backlog && isClearing(c.grade)));
  const parts = [`<b class="cr cr-reg" title="Credits registered (as on the grade card)">${regular}</b>`];
  if (additional) parts.push(`<b class="cr cr-add" title="Additional credits (not in SGPA or CGPA)">${additional}<span class="print-only"> Additional</span></b>`);
  if (cleared) parts.push(`<b class="cr cr-bl" title="Cleared backlog credits (count in CGPA, not in this SGPA)">${cleared}<span class="print-only"> cleared backlog</span></b>`);
  return `${parts.join(' + ')} credits`;
}

/** Semesters open on screen: the ones the student left open, else the latest plus any with a hidden grade to enter. */
function openTerms(record) {
  if (Array.isArray(record.openTerms)) return new Set(record.openTerms);
  const open = new Set([chronological(record.terms).at(-1)?.term]);
  if (record.editableGrades) {
    for (const t of record.terms) if (t.courses.some(c => record.hiddenGrades?.has(attemptId(t.term, c)))) open.add(t.term);
  }
  return open;
}

/** Links to each part of the report (screen only). */
export function jumpLinks(record, {summary, backlogs}) {
  const links = [
    summary && ['summary', 'Summary'],
    ['grading-key', 'Grading system'],
    backlogs && ['backlogs', 'Backlogs'],
    ...record.terms.map((t, i) => [`term-${i}`, t.term])
  ].filter(Boolean);
  return `<nav class="jump screen-only" aria-label="Sections">${links.map(([id, label]) => `<a href="#${id}">${esc(label)}</a>`).join('')}</nav>`;
}

// Small tag under a course name saying how it relates to a backlog.
function backlogTag(term, c, record) {
  const info = record.backlogs?.attempts.get(attemptId(term, c));
  if (!info) return '';
  if (info.role === 'failed') {
    return info.clearedIn
      ? `<span class="bl-tag bl-done">Cleared in ${esc(info.clearedIn)}</span>`
      : `<span class="bl-tag bl-active">Active backlog</span>`;
  }
  if (info.cleared) return '<span class="bl-tag bl-cleared">Backlog cleared</span>';
  if (info.failedAgain) return '<span class="bl-tag bl-active">Backlog · failed again</span>';
  if (info.pending) return '<span class="bl-tag bl-pending">Backlog · grade pending</span>';
  return '<span class="bl-tag bl-pending">Backlog attempt</span>';
}

function rowClass(term, c, record) {
  if (isAdditional(c)) return ' class="dim"';
  const info = record.backlogs?.attempts.get(attemptId(term, c));
  if (info?.role === 'retake') return info.cleared ? ' class="backlog"' : ' class="backlog backlog-open"';
  return '';
}

export function termSections(record, history) {
  const byTerm = new Map(history.map(h => [h.term, h]));
  const feedback = feedbackByAttempt(record.feedback);
  const open = openTerms(record);
  return record.terms.map(({term, courses}, i) => {
    const h = byTerm.get(term);
    const sgpa = h ? h.sgpa : gpaOf(courses);
    const sgpaEst = h ? h.sgpaWithEstimates : null;
    const headSgpa = record.options.sgpa && sgpa.value ? `<span class="screen-only"> · SGPA <strong>${sgpa.value}</strong></span>` : '';
    return `<section class="term" id="term-${i}">
      <label class="term-head">
        <input type="checkbox" class="term-open" data-term="${esc(term)}"${open.has(term) ? ' checked' : ''} aria-label="Show ${esc(term)} courses">
        <h2><i class="chev screen-only" aria-hidden="true"></i>${esc(term)}</h2>
        <span>${courses.length} courses · ${creditSplit(courses)}${headSgpa}${record.options.cgpa && h?.cgpa.value ? ` · CGPA after: <strong>${h.cgpa.value}</strong>` : ''}</span>
      </label>
      <div class="term-body">
      <table class="courses"><thead><tr><th>Code</th><th>Course name</th><th>Type</th><th>Credits</th><th>Grade</th></tr></thead><tbody>
        ${courses.map(c => `<tr${rowClass(term, c, record)}><td>${esc(c.code)}</td><td>${esc(c.name)}${backlogTag(term, c, record)}${feedbackNote(term, c, record, feedback)}</td><td class="type">${esc(c.type || '—')}</td><td>${esc(c.credits)}</td><td>${gradeCell(term, c, record)}</td></tr>`).join('')}
      </tbody></table>
      ${record.options.sgpa ? `<p class="term-gpa">
        <span>${sgpa.value === null && sgpa.ungraded ? 'SGPA: not graded yet' : `SGPA <strong>${sgpa.value ?? '—'}</strong>${notCountedNote(sgpa)}`}${sgpa.additional ? `<span class="muted-note"> · ${sgpa.additional} Additional course(s) not counted</span>` : ''}${sgpa.backlog ? `<span class="muted-note"> · ${sgpa.backlog} backlog course(s) not counted (they count in CGPA)</span>` : ''}</span>
        ${sgpaEst && sgpaEst.estimated ? `<span class="est-figure">SGPA with your estimates <strong>${sgpaEst.value ?? '—'}</strong></span>` : ''}
      </p>` : ''}
      </div>
    </section>`;
  }).join('\n');
}

// ---------------------------------------------------------------- planner

export function planSection(plan, {asReportSection = false} = {}) {
  const target = fmt2(plan.target);
  const by = esc(plan.byTerm);
  const basis = plan.useEstimates && plan.estimatedCredits
    ? `${plan.doneCredits} counted credits (including ${plan.estimatedCredits} with grades you estimated)`
    : `${plan.doneCredits} counted credits`;
  const out = [];
  out.push(`<p>Starting point: CGPA <strong>${two(plan.currentCgpa)}</strong> over ${basis}. Still to be graded up to ${by}: <strong>${plan.openCredits}</strong> credit(s) in ${plan.open.length} course(s)${plan.extraCredits ? ` + ${plan.extraCredits} planned future credit(s)` : ''}.</p>`);

  const verdict = {
    'no-data': `No graded courses found up to ${by}.`,
    'met': `Target ${target} is met: CGPA is ${two(plan.currentCgpa)} with nothing left to grade up to ${by}${plan.estimatedCredits ? ' (using the grades you estimated)' : ''}.`,
    'nothing-left': `Nothing left to grade up to ${by}, so the CGPA stays at ${two(plan.currentCgpa)} (target ${target}). ${plan.estimatedCredits ? 'Untick "Treat grades I estimated as fixed" to plan those courses, add planned future credits,' : 'Add planned future credits'} or pick a later semester.`,
    'out-of-reach': `Target ${target} is not reachable by the end of ${by}: even straight A/A+ in every remaining credit gives ${two(plan.best)}.`,
    'secured': `Target ${target} is already secured: even failing every remaining course leaves the CGPA at ${two(plan.allF)}.`,
    'pass-is-enough': `Passing every remaining course is enough: you need an average of ${two(plan.needed)} grade points (D or better), giving at least ${two(plan.allD)}.`,
    'reachable': `To reach CGPA ${target} by the end of ${by}, the remaining ${plan.remaining} credit(s) need an average of <strong>${two(plan.needed)}</strong> grade points — ${averageInWords(plan.needed)}.`
  }[plan.outcome];
  out.push(`<p class="verdict verdict-${plan.outcome}">${verdict}</p>`);

  if (plan.outcome === 'out-of-reach' && plan.creditsAtTopGrade !== null) {
    out.push(`<p>At straight A/A+ it would take about <strong>${Math.ceil(plan.creditsAtTopGrade)}</strong> more credits in total to reach ${target} (pick a later semester or add planned credits to check).</p>`);
  }
  if (plan.perCourse.length) {
    out.push(`<h3>One way to get there</h3>
      <table class="compact centre-tail"><thead><tr><th>Course</th><th>Semester</th><th>Credits</th><th>Aim for</th></tr></thead><tbody>
      ${plan.perCourse.map(p => `<tr><td>${esc(p.course.code)} · ${esc(p.course.name)}</td><td>${esc(p.term)}</td><td>${p.credits}</td><td><strong>${esc(p.label)}</strong></td></tr>`).join('')}
      ${plan.extraCredits ? `<tr><td>Planned future courses</td><td>—</td><td>${plan.extraCredits}</td><td>avg ${two(Math.max(4, plan.needed))}</td></tr>` : ''}
      </tbody></table>
      <p class="fine-print">Bigger courses get the higher grade first. Resulting CGPA: <strong>${two(plan.perCourseCgpa)}</strong>. Any mix with the same credit-weighted average works.</p>`);
  }
  if (plan.remaining) {
    out.push(`<h3>If every remaining course gets the same grade</h3>
      <table class="compact centre-tail"><thead><tr><th>Grade</th><th>CGPA at end of ${by}</th><th>Target ${target}</th></tr></thead><tbody>
      ${plan.uniform.map(u => `<tr><td>${esc(u.label)}</td><td>${two(u.cgpa)}</td><td>${u.cgpa + 1e-9 >= plan.target ? '✓ met' : '✗'}</td></tr>`).join('')}
      </tbody></table>`);
    if (plan.perStep) {
      out.push(`<p class="fine-print">One grade step (e.g. B → A-) in a 3-credit course moves the CGPA by about ${(3 * plan.perStep).toFixed(3)}; in a 1-credit course by about ${plan.perStep.toFixed(3)}.</p>`);
    }
  }
  if (plan.ignored) out.push(`<p class="fine-print">${plan.ignored} course(s) with unreadable grades or credits were ignored.</p>`);

  return `<section class="plan">${asReportSection ? `<h2>Target analysis: CGPA ${target} by ${by}</h2>` : ''}${out.join('\n')}</section>`;
}

// ---------------------------------------------------------------- conversion

export function conversionSection(result) {
  const delta = result.before.value && result.after.value ? Number(result.after.value) - Number(result.before.value) : 0;
  return `<section class="conversion">
    <h2>Additional ⇄ elective conversion (simulation)</h2>
    <p>CGPA now <strong>${result.before.value ?? '—'}</strong> → with these conversions <strong>${result.after.value ?? '—'}</strong>
      (${delta >= 0 ? '+' : ''}${delta.toFixed(2)}). Credits converted: ${result.credits} of ${CONVERSION_CREDIT_CAP}${result.overCap ? ' — over the limit' : ''}.</p>
    ${result.changes.length ? `<table class="compact centre-tail"><thead><tr><th>Course</th><th>Semester</th><th>Credits</th><th>Grade</th><th>Change</th></tr></thead><tbody>
      ${result.changes.map(c => `<tr><td>${esc(c.course.code)} · ${esc(c.course.name)}</td><td>${esc(c.term)}</td><td>${c.credits}</td><td>${esc(c.course.grade)}</td><td>${c.additional ? 'Additional → elective' : `${esc(c.course.type)} → Additional`}</td></tr>`).join('')}
      </tbody></table>` : ''}
    <p class="fine-print">Simulation only. The one-time conversion is requested at the end of the 6th semester through the FA and DUGC/HoD, cannot be undone, and is capped at ${CONVERSION_CREDIT_CAP} credits for UG students from the 2021 batch (handbook §3.3.5). The courses left must still meet your elective requirements.</p>
  </section>`;
}
