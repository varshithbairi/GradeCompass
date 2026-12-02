import {scrapeCourseInfo} from '../content/scrape-course-info.js';
import {failedElectivesWithoutRetake} from '../core/gpa.js';
import {isUngraded} from '../core/grading.js';
import {TEMPLATE_PATH, renderReport} from '../report/render.js';
import {downloadHtml, dropRecord, loadTemplate, stashRecord} from '../shared/handoff.js';

const $ = id => document.getElementById(id);
const ui = {
  read: $('read'), steps: $('steps'), status: $('status'), warnings: $('warnings'), results: $('results'),
  name: $('name'), roll: $('roll'), counts: $('counts'),
  terms: $('terms'), termCount: $('term-count'), all: $('all'), none: $('none'),
  substitutesBlock: $('substitutes-block'), substitutes: $('substitutes'),
  open: $('open'), save: $('save')
};
const COURSE_INFO = /^https:\/\/pulse\.iith\.ac\.in\/course-info\/?(?:[?#].*)?$/;
let scraped = null;

try {
  $('version').textContent = `v${chrome.runtime.getManifest().version} · for IITH Pulse`;
} catch { /* opened outside the extension */ }

const graded = courses => courses.filter(c => !isUngraded(c.grade)).length;
const chips = () => [...ui.terms.querySelectorAll('.chip')];

/** The record handed to the report: selected terms plus everything the tools need. */
function buildRecord() {
  if (!scraped) return null;
  const terms = scraped.terms.filter((_, i) => chips()[i]?.getAttribute('aria-pressed') === 'true');
  if (!terms.length) return null;
  return {
    profile: scraped.profile,
    capturedAt: scraped.capturedAt,
    terms,
    allTerms: scraped.terms,
    feedback: scraped.feedback || null,
    options: {sgpa: true, cgpa: true},
    excluded: [...ui.substitutes.querySelectorAll('input:checked')].map(box => box.value)
  };
}

function refreshSelection() {
  const record = buildRecord();
  const picked = record?.terms.length || 0;
  const courses = record?.terms.reduce((n, t) => n + t.courses.length, 0) || 0;
  ui.termCount.textContent = picked ? `${picked} of ${scraped.terms.length} semesters · ${courses} courses` : 'Pick at least one semester.';
  ui.open.disabled = ui.save.disabled = !record;
  ui.all.disabled = !scraped || picked === scraped.terms.length;
  ui.none.disabled = picked === 0;
}

function setAll(on) {
  for (const chip of chips()) chip.setAttribute('aria-pressed', String(on));
  refreshSelection();
}

function showResults() {
  const all = scraped.terms.flatMap(t => t.courses);
  ui.name.textContent = scraped.profile?.name || 'Name not found';
  ui.roll.textContent = scraped.profile?.rollNo || 'Roll number not found';
  ui.counts.replaceChildren(Object.assign(document.createElement('b'), {textContent: String(all.length)}), `courses · ${graded(all)} graded`);

  ui.terms.replaceChildren(...scraped.terms.map(t => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.setAttribute('aria-pressed', 'true');
    chip.append(
      Object.assign(document.createElement('b'), {textContent: t.term}),
      Object.assign(document.createElement('small'), {textContent: `${t.courses.length} courses · ${graded(t.courses)} graded`})
    );
    chip.addEventListener('click', () => {
      chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true'));
      refreshSelection();
    });
    return chip;
  }));

  ui.warnings.replaceChildren(...(scraped.warnings || []).map(text => Object.assign(document.createElement('li'), {textContent: text})));
  ui.warnings.hidden = !ui.warnings.children.length;

  ui.substitutes.replaceChildren(...failedElectivesWithoutRetake(scraped.terms).map(f => {
    const label = document.createElement('label');
    const box = Object.assign(document.createElement('input'), {type: 'checkbox', value: f.id});
    const text = document.createElement('span');
    text.append(`${f.course.code} · ${f.course.name}`,
      Object.assign(document.createElement('small'), {textContent: `${f.term} · ${f.course.type || 'type unknown'} · grade ${f.course.grade}`}));
    label.append(box, text);
    return label;
  }));
  ui.substitutesBlock.hidden = !ui.substitutes.children.length;

  ui.results.hidden = false;
  refreshSelection();
}

ui.read.addEventListener('click', async () => {
  ui.read.disabled = ui.open.disabled = ui.save.disabled = true;
  ui.results.hidden = true;
  ui.warnings.hidden = true;
  scraped = null;
  ui.status.textContent = 'Waiting for Pulse to finish loading grades…';
  ui.read.textContent = 'Getting grades…';
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab?.url || !COURSE_INFO.test(tab.url)) throw new Error('Open https://pulse.iith.ac.in/course-info in this tab first.');
    const [injection] = await chrome.scripting.executeScript({target: {tabId: tab.id}, func: scrapeCourseInfo});
    if (!injection?.result) throw new Error('Nothing came back from the page. Reload Pulse and use List view.');
    scraped = injection.result;
    ui.status.textContent = scraped.warnings?.length ? 'Grades loaded — check the notes below.' : '';
    ui.steps.hidden = true;
    ui.read.textContent = 'Refresh grades';
    showResults();
  } catch (error) {
    ui.status.textContent = error.message || String(error);
  } finally {
    ui.read.disabled = false;
    if (!scraped) ui.read.textContent = 'Get grades';
  }
});

ui.all.addEventListener('click', () => setAll(true));
ui.none.addEventListener('click', () => setAll(false));
ui.results.addEventListener('change', refreshSelection);

ui.save.addEventListener('click', async () => {
  const record = buildRecord();
  if (!record) return;
  try {
    downloadHtml(renderReport(record, await loadTemplate(TEMPLATE_PATH)), `academic-summary-${new Date().toISOString().slice(0, 10)}.html`);
    ui.status.textContent = 'HTML download started.';
  } catch (error) {
    ui.status.textContent = error.message || String(error);
  }
});

// The workspace runs in a normal tab so printing doesn't depend on the short-lived popup.
ui.open.addEventListener('click', async () => {
  const record = buildRecord();
  if (!record) return;
  ui.open.disabled = true;
  let key = null;
  try {
    key = await stashRecord(record);
    await chrome.tabs.create({url: chrome.runtime.getURL('src/workspace/workspace.html') + '#' + key});
  } catch (error) {
    if (key) await dropRecord(key);
    ui.status.textContent = error.message || String(error);
    refreshSelection();
  }
});
