// Tool: estimate grades for courses that are not graded yet.
import {ESTIMATE_CHOICES, attemptId, chronological, isAdditional, isUngraded} from '../../core/grading.js';
import {cgpaOf, termHistory, withEstimates} from '../../core/gpa.js';
import {esc} from '../../report/html.js';
import {rememberStore} from '../../shared/remember.js';

export const estimatesTool = {
  id: 'estimates',
  label: 'Estimate grades',

  mount(panel, ctx) {
    this.ctx = ctx;
    panel.innerHTML = `
      <h1>Estimate grades</h1>
      <p class="lead">Pick the grade you expect for courses that are not graded yet. The report then shows <strong>“SGPA / CGPA with your estimates”</strong> beside the figures from published grades, and marks your grades <em>est.</em></p>
      <div class="row">
        <label>Fill every ungraded course with <select data-ref="fill">${ESTIMATE_CHOICES.map(g => `<option${g === 'A-' ? ' selected' : ''}>${g}</option>`).join('')}</select></label>
        <button type="button" class="secondary" data-ref="fillAll">Fill</button>
        <button type="button" class="secondary" data-ref="clear">Clear all</button>
        <label class="check"><input type="checkbox" data-ref="remember" checked> Remember in this browser</label>
      </div>
      <div class="stats" data-ref="stats"></div>
      <div data-ref="list"></div>`;
    this.el = Object.fromEntries([...panel.querySelectorAll('[data-ref]')].map(n => [n.dataset.ref, n]));

    // "Remember" is on by default. Restore saved estimates for courses that are still ungraded.
    this.store = rememberStore('estimates', ctx.record.profile?.rollNo);
    this.el.remember.checked = this.store.enabled();
    if (this.el.remember.checked) {
      const stillOpen = new Set(this.openCourses().flatMap(t => t.courses.map(c => attemptId(t.term, c))));
      ctx.estimates = Object.fromEntries(Object.entries(this.store.load()).filter(([id, g]) => stillOpen.has(id) && ESTIMATE_CHOICES.includes(g)));
    }

    this.el.list.addEventListener('change', e => {
      const select = e.target.closest('select[data-id]');
      if (!select) return;
      if (select.value) ctx.estimates[select.dataset.id] = select.value;
      else delete ctx.estimates[select.dataset.id];
      this.persist();
      ctx.changed();
    });
    this.el.fillAll.addEventListener('click', () => {
      for (const t of this.openCourses()) for (const c of t.courses) ctx.estimates[attemptId(t.term, c)] = this.el.fill.value;
      this.persist();
      this.renderList();
      ctx.changed();
    });
    this.el.clear.addEventListener('click', () => {
      for (const id of Object.keys(ctx.estimates)) delete ctx.estimates[id];
      this.persist();
      this.renderList();
      ctx.changed();
    });
    this.el.remember.addEventListener('change', () => this.persist());
    this.renderList();
  },

  openCourses() {
    return chronological(this.ctx.record.allTerms).reverse()
      .map(t => ({term: t.term, courses: t.courses.filter(c => isUngraded(c.grade) && !isAdditional(c))}))
      .filter(t => t.courses.length);
  },

  persist() {
    this.store.save(this.el.remember.checked, this.ctx.estimates);
  },

  renderList() {
    const groups = this.openCourses();
    const est = this.ctx.estimates;
    this.el.list.innerHTML = groups.length ? groups.map(g => `
      <div class="group-head"><h3>${esc(g.term)}</h3><span>${g.courses.length} ungraded course(s)</span></div>
      <table class="course-list"><thead><tr><th>Code</th><th>Course</th><th>Type</th><th class="num">Credits</th><th class="num">Your estimate</th></tr></thead><tbody>
      ${g.courses.map(c => {
        const id = attemptId(g.term, c);
        return `<tr><td>${esc(c.code)}</td><td>${esc(c.name)}</td><td class="muted">${esc(c.type || '—')}</td><td class="num">${esc(c.credits)}</td>
          <td class="num"><select data-id="${esc(id)}" aria-label="Estimated grade for ${esc(c.code)}"><option value="">—</option>${ESTIMATE_CHOICES.map(o => `<option${est[id] === o ? ' selected' : ''}>${o}</option>`).join('')}</select></td></tr>`;
      }).join('')}
      </tbody></table>`).join('') : '<p class="empty">Every course already has a published grade.</p>';
  },

  refresh() {
    this.renderList();  // courses with an entered grade drop out of this list
    const {record, estimates} = this.ctx;
    const n = Object.keys(estimates).length;
    const ordered = chronological(record.allTerms);
    const published = cgpaOf(ordered, record.excluded).gpa;
    const projected = cgpaOf(withEstimates(ordered, estimates), record.excluded).gpa;
    const touched = termHistory(ordered, estimates, record.excluded).filter(h => h.sgpaWithEstimates.estimated);
    this.el.stats.innerHTML = `
      <div class="stat"><span>CGPA</span><strong>${published.value ?? '—'}</strong><small>from published grades</small></div>
      <div class="stat est"><span>CGPA with your estimates</span><strong>${n ? projected.value ?? '—' : '—'}</strong><small>${n ? `${n} grade(s) estimated` : 'pick grades below'}</small></div>
      ${touched.map(h => `<div class="stat est"><span>SGPA ${esc(h.term)}</span><strong>${h.sgpaWithEstimates.value ?? '—'}</strong><small>with your estimates</small></div>`).join('')}`;
  },

  badge() {
    const n = Object.keys(this.ctx.estimates).length;
    return n ? String(n) : '';
  },

  reportExtras() {
    return [];
  }
};
