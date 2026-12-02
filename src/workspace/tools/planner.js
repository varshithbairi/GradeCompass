// Tool: target CGPA planner.
import {chronological} from '../../core/grading.js';
import {cgpaOf} from '../../core/gpa.js';
import {planForTarget} from '../../core/planner.js';
import {esc} from '../../report/html.js';
import {planSection} from '../../report/sections.js';

export const plannerTool = {
  id: 'planner',
  label: 'Target planner',

  mount(panel, ctx) {
    this.ctx = ctx;
    const ordered = chronological(ctx.record.allTerms);
    const current = cgpaOf(ordered, ctx.record.excluded).gpa.value;
    const suggested = current === null ? 9 : Math.min(10, Math.floor(Number(current) * 2) / 2 + 0.5);
    panel.innerHTML = `
      <h1>Target CGPA planner</h1>
      <p class="lead">Find what your remaining courses need to average to reach a target CGPA by the end of a semester.</p>
      <div class="fields">
        <label>Target CGPA<input type="number" data-ref="target" min="0" max="10" step="0.01" value="${suggested.toFixed(2)}"></label>
        <label>By the end of<select data-ref="by">${ordered.map(t => `<option>${esc(t.term)}</option>`).join('')}</select></label>
        <label>Planned future credits<input type="number" data-ref="extra" min="0" max="200" step="1" value="0" title="Credits for courses not yet registered on Pulse"></label>
      </div>
      <label class="check"><input type="checkbox" data-ref="useEstimates" checked> Treat grades I estimated as fixed</label>
      <label class="check"><input type="checkbox" data-ref="include"> Add this analysis to the report (PDF / HTML)</label>
      <div class="output" data-ref="output"></div>`;
    this.el = Object.fromEntries([...panel.querySelectorAll('[data-ref]')].map(n => [n.dataset.ref, n]));
    this.el.by.value = ordered.at(-1)?.term || '';
    for (const input of [this.el.target, this.el.by, this.el.extra, this.el.useEstimates]) {
      input.addEventListener('input', () => { this.refresh(); if (this.el.include.checked) ctx.reportChanged(); });
    }
    this.el.include.addEventListener('change', () => ctx.reportChanged());
  },

  plan() {
    const {record, estimates} = this.ctx;
    return planForTarget(record.allTerms, {
      target: Math.min(10, Math.max(0, Number(this.el.target.value) || 0)),
      byTerm: this.el.by.value,
      extraCredits: Number(this.el.extra.value) || 0,
      useEstimates: this.el.useEstimates.checked,
      estimates,
      excluded: record.excluded
    });
  },

  refresh() {
    this.el.output.innerHTML = planSection(this.plan());
  },

  reportExtras() {
    return this.el.include.checked ? [planSection(this.plan(), {asReportSection: true})] : [];
  }
};
