// Building blocks of the report page. Each function returns an HTML string.
import {
  CONVERSION_CREDIT_CAP, ENTERABLE_GRADES, FAILING, GRADE_SEQUENCE, attemptId, chronological, creditValue, fmt2,
  gradePoints, isAdditional, isUngraded, normalizeGrade, termRank
} from '../core/grading.js';
import {feedbackByAttempt, feedbackLabel} from '../core/feedback.js';
import {cgpaOf, gpaOf, withEstimates} from '../core/gpa.js';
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

function creditsAndGrades(terms) {
  const byType = new Map();
  const counts = new Map();
  for (const t of terms) {
    for (const c of t.courses) {
      const type = c.type || 'Unspecified';
      const row = byType.get(type) || {earned: 0, pending: 0, points: 0, gpaCredits: 0};
      const g = normalizeGrade(c.grade);
      const cr = creditValue(c) ?? 0;
      if (isUngraded(g)) {
        row.pending += cr;
      } else {
        counts.set(g, (counts.get(g) || 0) + 1);
        if (!FAILING.includes(g) && g !== 'U') row.earned += cr;
        const pts = gradePoints(g);
        if (pts !== null) { row.points += cr * pts; row.gpaCredits += cr; }
      }
      byType.set(type, row);
    }
  }
  const types = [...byType.entries()].sort((a, b) => (b[1].earned + b[1].pending) - (a[1].earned + a[1].pending));
  const total = types.reduce((s, [, r]) => ({earned: s.earned + r.earned, pending: s.pending + r.pending}), {earned: 0, pending: 0});
  const grades = [...counts.entries()].sort((a, b) => GRADE_SEQUENCE.indexOf(a[0]) - GRADE_SEQUENCE.indexOf(b[0]));
  const most = Math.max(1, ...grades.map(([, n]) => n));
  return `<div class="split">
    <div>
      <h3>Credits by course type</h3>
      <table class="compact numeric-right"><thead><tr><th>Course type</th><th>Earned</th><th>Pending</th><th>Avg grade pt</th></tr></thead><tbody>
        ${types.map(([type, r]) => `<tr><td>${esc(type)}${/^additional\b/i.test(type) ? ' <small>(not in GPA)</small>' : ''}</td><td>${r.earned}</td><td>${r.pending || '—'}</td><td>${r.gpaCredits ? fmt2(r.points / r.gpaCredits) : '—'}</td></tr>`).join('')}
        <tr class="total"><td>Total</td><td>${total.earned}</td><td>${total.pending || '—'}</td><td></td></tr>
      </tbody></table>
    </div>
    <div>
      <h3>Grade distribution</h3>
      ${grades.length ? `<table class="compact bars"><tbody>${grades.map(([g, n]) => `<tr><th>${esc(g)}</th><td><span class="dist-bar" style="width:${Math.round(n / most * 100)}%"></span></td><td>${n}</td></tr>`).join('')}</tbody></table>` : '<p>No grades yet.</p>'}
    </div>
  </div>`;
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

  return `<section class="summary">
    <h2>Summary</h2>
    <div class="tiles">
      <div class="tile tile-lead"><span>CGPA</span><strong>${gpa.value ?? '—'}</strong><small>${enteredCount ? `published + ${enteredCount} entered grade(s)` : 'from published grades'}</small></div>
      ${showEst ? `<div class="tile tile-est"><span>CGPA with your estimates</span><strong>${est.value ?? '—'}</strong><small>${est.estimated} grade(s) you estimated</small></div>` : ''}
      <div class="tile"><span>Credits in CGPA</span><strong>${gpa.credits}</strong><small>${gpa.ungraded ? `${gpa.ungraded} course(s) not graded yet` : 'all graded'}</small></div>
      <div class="tile"><span>Semesters</span><strong>${upTo.length}</strong><small>through ${esc(last.term)}</small></div>
    </div>
    ${trendChart(history.filter(h => termRank(h.term) <= lastRank), showEst)}
    ${creditsAndGrades(upTo)}
    <p class="fine-print">
      ${inProgress ? `${esc(last.term)} is in progress (no grades yet). ` : ''}
      CGPA includes earlier unselected semesters; Additional and Minor/Honors courses are not counted.
      ${repeated.size ? `Repeated course codes use the latest grade only: ${esc([...repeated].join(', '))}. ` : ''}
      ${excludedCount ? `${excludedCount} failed elective(s) marked as replaced by a substitute course are not counted. ` : ''}
      Course types are as Pulse shows them today; a course moved to or from Additional after a grade card was issued changes that semester's figure.</p>
  </section>`;
}

// ---------------------------------------------------------------- grading key

export function gradingKey() {
  const cols = [['A+', 10], ['A', 10], ['A-', 9], ['B', 8], ['B-', 7], ['C', 6], ['C-', 5], ['D', 4], ['P', 2], ['F/FS/FR', 0], ['S', '—'], ['U', '—'], ['AU', '—']];
  return `<section class="grading-key">
    <h2>Grading system</h2>
    <table><thead><tr><th>Grade</th>${cols.map(([g]) => `<th>${g}</th>`).join('')}</tr></thead>
      <tbody><tr><th>Points</th>${cols.map(([, p]) => `<td>${p}</td>`).join('')}</tr></tbody></table>
    <p>P = Pass (older grade, 2 points, counted); F/FS/FR = Fail (FS: supplementary, FR: repeat);
      S = Satisfactory; U = Unsatisfactory; AU = Audit — S, U and AU are not counted.
      I = Incomplete; — = not graded yet; <em>entered</em> = a grade you entered because Pulse hides it (e.g. course feedback not given); <em>est.</em> = a grade you estimated, not an official one.
      Additional courses are not counted in SGPA or CGPA.</p>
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

export function termSections(record, history) {
  const byTerm = new Map(history.map(h => [h.term, h]));
  const feedback = feedbackByAttempt(record.feedback);
  return record.terms.map(({term, courses}) => {
    const h = byTerm.get(term);
    const sgpa = h ? h.sgpa : gpaOf(courses);
    const sgpaEst = h ? h.sgpaWithEstimates : null;
    const credits = courses.reduce((n, c) => n + (creditValue(c) ?? 0), 0);
    return `<section class="term">
      <div class="term-head">
        <h2>${esc(term)}</h2>
        <span>${courses.length} courses · ${credits} credits${record.options.cgpa && h?.cgpa.value ? ` · CGPA after: <strong>${h.cgpa.value}</strong>` : ''}</span>
      </div>
      <table class="courses"><thead><tr><th>Code</th><th>Course name</th><th>Type</th><th>Credits</th><th>Grade</th></tr></thead><tbody>
        ${courses.map(c => `<tr${isAdditional(c) ? ' class="dim"' : ''}><td>${esc(c.code)}</td><td>${esc(c.name)}${feedbackNote(term, c, record, feedback)}</td><td class="type">${esc(c.type || '—')}</td><td>${esc(c.credits)}</td><td>${gradeCell(term, c, record)}</td></tr>`).join('')}
      </tbody></table>
      ${record.options.sgpa ? `<p class="term-gpa">
        <span>${sgpa.value === null && sgpa.ungraded ? 'SGPA: not graded yet' : `SGPA <strong>${sgpa.value ?? '—'}</strong>${notCountedNote(sgpa)}`}${sgpa.additional ? `<span class="muted-note"> · ${sgpa.additional} Additional course(s) not counted</span>` : ''}</span>
        ${sgpaEst && sgpaEst.estimated ? `<span class="est-figure">SGPA with your estimates <strong>${sgpaEst.value ?? '—'}</strong></span>` : ''}
      </p>` : ''}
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
