// Tool: Additional ⇄ elective conversion simulator.
import {CONVERSION_CREDIT_CAP} from '../../core/grading.js';
import {bestConversions, conversionResult, convertibleCourses} from '../../core/conversion.js';
import {esc} from '../../report/html.js';
import {conversionSection} from '../../report/sections.js';

export const conversionTool = {
  id: 'conversion',
  label: 'Conversion simulator',

  mount(panel, ctx) {
    this.ctx = ctx;
    this.flipped = new Set();
    panel.innerHTML = `
      <h1>Additional ⇄ elective conversion</h1>
      <p class="lead">At the end of the 6th semester you can move courses between Additional and elective once (up to ${CONVERSION_CREDIT_CAP} credits for UG from the 2021 batch; handbook §3.3.5). Tick or untick “Counts in CGPA” to see the effect. Uses published grades only.</p>
      <div class="row">
        <button type="button" class="secondary" data-ref="best">Find the best conversion (≤ ${CONVERSION_CREDIT_CAP} credits)</button>
        <button type="button" class="secondary" data-ref="reset">Reset</button>
        <label class="check"><input type="checkbox" data-ref="include"> Add this simulation to the report (PDF / HTML)</label>
      </div>
      <div class="stats" data-ref="stats"></div>
      <div data-ref="list"></div>`;
    this.el = Object.fromEntries([...panel.querySelectorAll('[data-ref]')].map(n => [n.dataset.ref, n]));

    this.el.list.addEventListener('change', e => {
      const box = e.target.closest('input[data-id]');
      if (!box) return;
      // Flipped = differs from Pulse: an Additional course now counted, or an elective no longer counted.
      if (box.checked === (box.dataset.additional === 'true')) this.flipped.add(box.dataset.id);
      else this.flipped.delete(box.dataset.id);
      this.refresh();
      if (this.el.include.checked) ctx.reportChanged();
    });
    this.el.best.addEventListener('click', () => {
      this.flipped = new Set(bestConversions(ctx.record.allTerms, ctx.record.excluded).ids);
      this.refresh();
      if (this.el.include.checked) ctx.reportChanged();
    });
    this.el.reset.addEventListener('click', () => {
      this.flipped = new Set();
      this.refresh();
      if (this.el.include.checked) ctx.reportChanged();
    });
    this.el.include.addEventListener('change', () => ctx.reportChanged());
    this.renderList();
  },

  renderList() {
    const courses = convertibleCourses(this.ctx.record.allTerms);
    if (!courses.length) {
      this.el.list.innerHTML = '<p class="empty">No graded Additional or elective courses found.</p>';
      return;
    }
    const byTerm = new Map();
    for (const c of courses) byTerm.set(c.term, [...(byTerm.get(c.term) || []), c]);
    this.el.list.innerHTML = [...byTerm.entries()].reverse().map(([term, list]) => `
      <div class="group-head"><h3>${esc(term)}</h3><span>${list.length} course(s)</span></div>
      <table class="course-list"><thead><tr><th>Code</th><th>Course</th><th>Type on Pulse</th><th class="num">Credits</th><th class="num">Grade</th><th class="num">Counts in CGPA</th></tr></thead><tbody>
      ${list.map(c => {
        const flipped = this.flipped.has(c.id);
        const counts = c.additional ? flipped : !flipped;
        return `<tr${flipped ? ' class="changed"' : ''}><td>${esc(c.course.code)}</td><td>${esc(c.course.name)}</td><td class="muted">${esc(c.course.type)}</td>
          <td class="num">${c.credits}</td><td class="num">${esc(c.course.grade)}</td>
          <td class="num"><input type="checkbox" data-id="${esc(c.id)}" data-additional="${c.additional}"${counts ? ' checked' : ''} aria-label="Count ${esc(c.course.code)} in CGPA"></td></tr>`;
      }).join('')}
      </tbody></table>`).join('');
  },

  result() {
    return conversionResult(this.ctx.record.allTerms, [...this.flipped], this.ctx.record.excluded);
  },

  refresh() {
    this.renderList();  // entered grades can add courses to the list
    const r = this.result();
    const delta = r.before.value && r.after.value ? Number(r.after.value) - Number(r.before.value) : 0;
    this.el.stats.innerHTML = `
      <div class="stat"><span>CGPA now</span><strong>${r.before.value ?? '—'}</strong><small>published grades</small></div>
      <div class="stat ${delta > 0.004 ? 'up' : delta < -0.004 ? 'down' : ''}"><span>CGPA after conversion</span><strong>${r.after.value ?? '—'}</strong><small>${delta >= 0 ? '+' : ''}${delta.toFixed(2)}</small></div>
      <div class="stat ${r.overCap ? 'warn down' : ''}"><span>Credits converted</span><strong>${r.credits} / ${CONVERSION_CREDIT_CAP}</strong><small>${r.overCap ? 'over the limit' : 'within the limit'}</small></div>`;
  },

  reportExtras() {
    return this.el.include.checked && this.flipped.size ? [conversionSection(this.result())] : [];
  }
};
