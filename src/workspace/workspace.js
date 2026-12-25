// Workspace tab: the report plus the tools listed in tools/index.js, one tab each.
import {feedbackByAttempt, feedbackLabel} from '../core/feedback.js';
import {ENTERABLE_GRADES} from '../core/grading.js';
import {esc} from '../report/html.js';
import {TEMPLATE_PATH, normalizeRecord, pageFooterCss, renderReport} from '../report/render.js';
import {downloadHtml, loadTemplate, takeRecord} from '../shared/handoff.js';
import {rememberStore} from '../shared/remember.js';
import {TOOLS} from './tools/index.js';

const $ = id => document.getElementById(id);
const tabs = $('tabs');
const panels = $('panels');

const REPORT_TAB = {id: 'report', label: 'Report'};
let template = '';
let base = null;   // the record exactly as read from Pulse
let ctx = null;
let tools = [];     // the tools shown to this student (some apply only to certain programmes)

// ---------------------------------------------------------------- entered grades
// Grades the student already knows but Pulse hides (e.g. course feedback not given).
// They are applied before anything else, so every tool and the report treat them as real.

let enteredStore = null;   // "Remember in this browser" for entered grades (on by default)
function saveEntered() {
  enteredStore.save($('remember-entered').checked, ctx.entered);
}
function applyEntered() {
  const view = normalizeRecord({...base, entered: ctx.entered});
  ctx.record.terms = view.terms;
  ctx.record.allTerms = view.allTerms;
  for (const id of Object.keys(ctx.entered)) delete ctx.estimates[id];  // a known grade replaces an estimate
}
function drawEnteredNote() {
  const n = Object.keys(ctx.entered).length;
  $('entered-count').textContent = n ? `${n} grade(s) entered by you.` : '';
  $('clear-entered').hidden = !n;
  $('hidden-count').textContent = base.hiddenGrades.size
    ? `${base.hiddenGrades.size} course(s) have a hidden grade, so their Grade cell has a picker.`
    : 'No hidden grades found, so there is nothing to enter.';

  // Courses whose feedback window is open right now (current feedback semester only).
  const open = [...feedbackByAttempt(base.feedback).values()].filter(e => e.state === 'open');
  const box = $('feedback-open');
  box.hidden = !open.length;
  box.innerHTML = open.length
    ? `<b>Feedback is open now</b> for ${open.map(e => `${esc(e.code)} <small>(${esc(feedbackLabel(e).replace(/^Feedback open · /, ''))})</small>`).join(', ')}.
       Submitting it on Pulse unlocks the grade. <a href="https://pulse.iith.ac.in/academic-feedback" target="_blank" rel="noopener">Open Course feedback ↗</a>`
    : '';
}

// ---------------------------------------------------------------- report

function reportHtml({forExport = false} = {}) {
  // Keep what the student set on screen (open semesters, distribution toggle) across redraws and in the saved file.
  const host = $('report-host');
  const termBoxes = [...host.querySelectorAll('.term-open')];
  return renderReport({
    ...ctx.record,
    estimates: ctx.estimates,
    editableGrades: !forExport,
    distIncludeAdditional: host.querySelector('.dist-toggle input')?.checked ?? true,
    openTerms: termBoxes.length ? termBoxes.filter(box => box.checked).map(box => box.dataset.term) : undefined,
    extras: tools.flatMap(t => t.reportExtras())
  }, template);
}

function drawReport() {
  const doc = new DOMParser().parseFromString(reportHtml(), 'text/html');
  $('report-host').replaceChildren(document.importNode(doc.querySelector('main'), true));
}

function drawBadges() {
  for (const tool of tools) {
    const badge = tabs.querySelector(`[data-tab="${tool.id}"] .badge`);
    const text = tool.badge?.() || '';
    badge.textContent = text;
    badge.hidden = !text;
  }
}

// ---------------------------------------------------------------- tabs

function showTab(id) {
  for (const button of tabs.children) button.setAttribute('aria-selected', String(button.dataset.tab === id));
  for (const panel of panels.children) panel.hidden = panel.id !== `panel-${id}`;
  window.scrollTo(0, 0);
}

function buildTabs() {
  for (const item of [REPORT_TAB, ...tools]) addTab(item);
}

function addTab(item, before = null) {
  const button = document.createElement('button');
  button.type = 'button';
  button.role = 'tab';
  button.dataset.tab = item.id;
  button.append(item.label, Object.assign(document.createElement('span'), {className: 'badge', hidden: true}));
  button.addEventListener('click', () => showTab(item.id));
  tabs.insertBefore(button, before ? tabs.querySelector(`[data-tab="${before}"]`) : null);

  const panel = document.createElement('div');
  panel.id = `panel-${item.id}`;
  panel.role = 'tabpanel';
  panel.className = item === REPORT_TAB ? 'report-panel' : 'sheet';
  if (item === REPORT_TAB) {
    panel.innerHTML = `
      <div class="enter-note">
        <p><b>Grade hidden on Pulse?</b> Pulse doesn't show a course's grade until its feedback is submitted. If you learned the grade another way (e.g. from the professor), pick it in that course's <b>Grade</b> column; it then counts as your real grade (marked <em>entered</em>). <span id="hidden-count"></span></p>
        <p class="feedback-open" id="feedback-open" hidden></p>
        <div class="enter-actions">
          <span id="entered-count"></span>
          <label class="check"><input type="checkbox" id="remember-entered" checked> Remember in this browser</label>
          <button type="button" id="clear-entered" class="secondary small" hidden>Clear entered grades</button>
        </div>
      </div>
      <div id="report-host"></div>`;
  }
  panels.insertBefore(panel, before ? $(`panel-${before}`) : null);
}

// A tool can take itself away (e.g. the ES tab for a student it doesn't apply to)
// and offer a link in the top bar to bring it back.
function hideTool(id) {
  tools = tools.filter(t => t.id !== id);
  tabs.querySelector(`[data-tab="${id}"]`)?.remove();
  $(`panel-${id}`)?.remove();
  showTab(REPORT_TAB.id);
  drawRestoreLinks();
  drawReport();
}

function drawRestoreLinks() {
  const box = $('restore');
  box.replaceChildren(...TOOLS.filter(t => !tools.includes(t)).map(tool => {
    const link = tool.restoreLink?.(base);
    if (!link) return null;
    return Object.assign(document.createElement('button'), {type: 'button', className: 'linkish', textContent: link.label, onclick: () => {
      link.run();
      const next = TOOLS.slice(TOOLS.indexOf(tool) + 1).find(t => tools.includes(t));
      tools = TOOLS.filter(t => t === tool || tools.includes(t));
      addTab(tool, next?.id);
      tool.mount($(`panel-${tool.id}`), ctx);
      drawRestoreLinks();
      ctx.changed();
      showTab(tool.id);
    }});
  }).filter(Boolean));
}

// ---------------------------------------------------------------- start

try {
  base = normalizeRecord(await takeRecord(location.hash.slice(1)));
  template = await loadTemplate(TEMPLATE_PATH);
  // The report's styles, with the printed page footer (name · roll number) filled in.
  const styled = template.replace('<!--slot:pageFooter-->', pageFooterCss(base.profile));
  const style = new DOMParser().parseFromString(styled, 'text/html').querySelector('style');
  if (style) document.head.prepend(document.importNode(style, true));
  $('who').textContent = [base.profile?.name, base.profile?.rollNo].filter(Boolean).join(' · ');

  tools = TOOLS.filter(t => t.available?.(base) ?? true);
  ctx = {
    record: {...base},
    entered: {},
    estimates: {},
    changed() {             // data changed: every tool, badges and the report redraw
      for (const tool of tools) tool.refresh();
      drawBadges();
      drawEnteredNote();
      drawReport();
    },
    reportChanged() {       // only what goes into the report changed
      drawReport();
    },
    hideTool
  };

  buildTabs();

  // Restore entered grades (if remembering is on), keeping only courses whose grade Pulse still hides.
  enteredStore = rememberStore('entered', base.profile?.rollNo);
  $('remember-entered').checked = enteredStore.enabled();
  const saved = $('remember-entered').checked ? enteredStore.load() : {};
  ctx.entered = Object.fromEntries(Object.entries(saved).filter(([id, g]) => base.hiddenGrades.has(id) && ENTERABLE_GRADES.includes(g)));
  applyEntered();

  for (const tool of tools) tool.mount($(`panel-${tool.id}`), ctx);
  drawRestoreLinks();
  ctx.changed();
  showTab(REPORT_TAB.id);

  // Grade pickers inside the report.
  $('report-host').addEventListener('change', e => {
    const select = e.target.closest('select.grade-input');
    if (!select) return;
    if (select.value) ctx.entered[select.dataset.id] = select.value;
    else delete ctx.entered[select.dataset.id];
    saveEntered();
    applyEntered();
    ctx.changed();
  });
  $('remember-entered').addEventListener('change', saveEntered);
  $('clear-entered').addEventListener('click', () => {
    ctx.entered = {};
    saveEntered();
    applyEntered();
    ctx.changed();
  });

  $('print').addEventListener('click', () => window.print());
  $('save').addEventListener('click', () => downloadHtml(reportHtml({forExport: true}), `academic-summary-${new Date().toISOString().slice(0, 10)}.html`));
  $('print').disabled = $('save').disabled = false;
  $('loading').remove();
} catch (error) {
  $('loading').textContent = error.message || String(error);
}
