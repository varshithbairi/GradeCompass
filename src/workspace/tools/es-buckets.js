// Tool: ES department buckets. Only for BTech Engineering Science students who kept
// the ES specialization: they pick four departments and need 7 elective credits in each.
import {
  ES_BUCKET_CREDITS as NEED, ES_DEPARTMENTS_NEEDED as SLOTS,
  chooseFour, departmentName, departmentOfCode, esBuckets, esProgress, isBucketDepartment, isEsRollNumber,
  knownDepartments, projected
} from '../../core/es-buckets.js';
import {esc} from '../../report/html.js';
import {rememberStore} from '../../shared/remember.js';

const UNIT = 22;   // pixels per credit inside a bucket
const hiddenKey = roll => `gc-es-tab-hidden:${roll || 'unknown'}`;
const safely = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
const STATUS_TEXT = {cleared: 'Cleared', inProgress: 'In progress (no grade yet)', planned: 'Planned by you', failed: 'Failed: does not count'};

export const esBucketsTool = {
  id: 'es-buckets',
  label: 'ES buckets',

  /** Shown only for ES roll numbers, unless the student said their specialization is not ES. */
  available(record) {
    const roll = record.profile?.rollNo;
    return isEsRollNumber(roll) && safely(() => localStorage.getItem(hiddenKey(roll)) !== '1', true);
  },

  mount(panel, ctx) {
    this.ctx = ctx;
    this.store = rememberStore('es-buckets', ctx.record.profile?.rollNo);
    const saved = this.store.enabled() ? this.store.load() : {};
    this.pinned = Array.isArray(saved.pinned) ? [...new Set(saved.pinned)].filter(isBucketDepartment).slice(0, SLOTS) : [];
    this.planned = Array.isArray(saved.planned) ? saved.planned.filter(p => isBucketDepartment(p.dept) && Number(p.credits) > 0) : [];

    panel.classList.add('es');
    panel.innerHTML = `
      <h1>Your ES curriculum: four department buckets</h1>
      <p class="lead">As an Engineering Science student you build your own curriculum: choose <b>${SLOTS} departments</b> and fill each with at least <b>${NEED} credits</b> of departmental or free electives. Every elective you have taken drops into the bucket of the department that offers it (by course code).</p>

      <div class="es-slots" data-ref="slots"></div>
      <div class="es-insight" data-ref="insight"></div>

      <div class="es-legend" aria-hidden="true">
        <span><i class="blk cleared"></i>Cleared</span>
        <span><i class="blk inProgress"></i>In progress</span>
        <span><i class="blk planned"></i>Planned</span>
        <span><i class="rim"></i>${NEED}-credit line</span>
        <span class="muted">Hover a block for details. ★ pins a department as one of your ${SLOTS}.</span>
      </div>
      <div class="es-shelf" data-ref="shelf"></div>

      <div class="es-plan">
        <h3>Plan a future elective</h3>
        <p>Drop a course you intend to take into a bucket to see how close it gets you. Planned blocks are dashed; click one to remove it.</p>
        <div class="row">
          <label>Department <select data-ref="planDept"></select></label>
          <label>Credits <select data-ref="planCredits">${[1, 1.5, 2, 3, 4].map(n => `<option${n === 3 ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          <label>Code (optional) <input type="text" data-ref="planCode" maxlength="10" placeholder="e.g. CS3510" size="10"></label>
          <button type="button" class="secondary" data-ref="planAdd">Add to bucket</button>
          <button type="button" class="secondary" data-ref="planClear">Clear plans</button>
          <label class="check"><input type="checkbox" data-ref="remember"> Remember pins and plans in this browser</label>
        </div>
      </div>

      <div data-ref="others"></div>
      <label class="check"><input type="checkbox" data-ref="include"> Add the bucket summary to the report (PDF / HTML)</label>
      <p class="es-footnote">Counts departmental and free electives with a published (or entered) grade as <i>cleared</i>; LA/CA electives, Additional courses and ES-coded courses are not part of any bucket. Check the final choice of departments with your faculty advisor.
        <br>Not an ES-specialization student (e.g. ES with specialization in another department)? <button type="button" class="linkish" data-ref="hide">Hide this tab</button></p>`;
    this.el = Object.fromEntries([...panel.querySelectorAll('[data-ref]')].map(n => [n.dataset.ref, n]));
    this.el.remember.checked = this.store.enabled();

    // Pin / unpin a department, remove a planned block.
    panel.addEventListener('click', e => {
      const pin = e.target.closest('[data-pin]');
      if (pin) {
        const d = pin.dataset.pin;
        if (this.pinned.includes(d)) this.pinned = this.pinned.filter(x => x !== d);
        else if (this.pinned.length < SLOTS) this.pinned.push(d);
        this.persist();
        this.changed();
        return;
      }
      const drop = e.target.closest('[data-unplan]');
      if (drop) {
        this.planned = this.planned.filter(p => p.id !== drop.dataset.unplan);
        this.persist();
        this.changed();
      }
    });
    this.el.planAdd.addEventListener('click', () => {
      const code = this.el.planCode.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      // A typed code decides the department, even one the list doesn't have yet.
      const fromCode = departmentOfCode(code);
      const dept = isBucketDepartment(fromCode) ? fromCode : this.el.planDept.value;
      this.planned.push({id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, dept, credits: Number(this.el.planCredits.value), code: code || ''});
      this.el.planCode.value = '';
      this.persist();
      this.changed();
    });
    this.el.planCode.addEventListener('input', () => {
      // Typing a code picks its department.
      const dept = departmentOfCode(this.el.planCode.value);
      if (isBucketDepartment(dept)) this.drawDeptOptions(dept);
    });
    this.el.planClear.addEventListener('click', () => { this.planned = []; this.persist(); this.changed(); });
    this.el.remember.addEventListener('change', () => this.persist());
    this.el.include.addEventListener('change', () => ctx.reportChanged());
    this.el.hide.addEventListener('click', () => this.hide());
  },

  /** Department picker: the handbook's departments, the student's own prefixes and planned ones. */
  drawDeptOptions(select = this.el.planDept.value) {
    const depts = new Set([...knownDepartments(this.ctx.record.allTerms), ...this.planned.map(p => p.dept), ...this.pinned]);
    if (isBucketDepartment(select)) depts.add(select);
    this.el.planDept.innerHTML = [...depts].sort().map(d => `<option value="${esc(d)}">${esc(d)}${departmentName(d) ? ` · ${esc(departmentName(d))}` : ''}</option>`).join('');
    if (select && depts.has(select)) this.el.planDept.value = select;
  },

  persist() {
    this.store.save(this.el.remember.checked, this.pinned.length || this.planned.length ? {pinned: this.pinned, planned: this.planned} : {});
  },

  changed() {
    this.refresh();
    if (this.el.include.checked) this.ctx.reportChanged();
  },

  hide() {
    const roll = this.ctx.record.profile?.rollNo;
    if (!confirm('Hide the ES buckets tab? It is meant only for ES students with the ES specialization.\n\nTo bring it back later, open the report again and use “Show ES buckets tab” in the top bar.')) return;
    safely(() => localStorage.setItem(hiddenKey(roll), '1'));
    this.el.include.checked = false;
    this.ctx.hideTool(this.id);
  },

  /** Lets a student who hid the tab bring it back. */
  restoreLink(record) {
    const roll = record.profile?.rollNo;
    if (!isEsRollNumber(roll) || this.available(record)) return null;
    return {label: 'Show ES buckets tab', run: () => safely(() => localStorage.removeItem(hiddenKey(roll)))};
  },

  data() {
    const {buckets, others} = esBuckets(this.ctx.record.allTerms, this.planned);
    const chosen = chooseFour(buckets, this.pinned);
    return {buckets, others, chosen, progress: esProgress(chosen)};
  },

  refresh() {
    this.drawDeptOptions();
    const {buckets, others, chosen, progress} = this.data();
    const slotOf = new Map(chosen.map((c, i) => [c.bucket.dept, {n: i + 1, pinned: c.pinned}]));

    // Four slots across the top.
    this.el.slots.innerHTML = Array.from({length: SLOTS}, (_, i) => {
      const c = chosen[i];
      if (!c) return `<div class="es-slot open"><span class="n">Slot ${i + 1}</span><strong>Open</strong><small>No elective here yet. Plan one below or take any elective from a new department.</small></div>`;
      const b = c.bucket;
      const full = b.cleared >= NEED, onTrack = projected(b) >= NEED;
      const pct = x => Math.min(100, (x / NEED) * 100);
      const state = full ? ['done', '✓ Complete'] : onTrack ? ['track', '◔ On track if all pass'] : ['need', `${Math.max(0, NEED - projected(b))} cr still to find`];
      return `<div class="es-slot ${state[0]}">
        <span class="n">Slot ${i + 1} · ${c.pinned ? '★ pinned' : 'suggested'}</span>
        <strong title="${esc(b.name || b.dept)}">${esc(b.dept)}</strong><em class="dname" title="${esc(b.name)}">${esc(b.name) || '&nbsp;'}</em>
        <div class="meter" role="img" aria-label="${b.cleared} of ${NEED} credits cleared, ${b.inProgress} in progress, ${b.planned} planned">
          <i class="cleared" style="width:${pct(b.cleared)}%"></i><i class="inProgress" style="width:${pct(Math.min(NEED, b.cleared + b.inProgress)) - pct(b.cleared)}%"></i><i class="planned" style="width:${pct(Math.min(NEED, projected(b))) - pct(Math.min(NEED, b.cleared + b.inProgress))}%"></i>
        </div>
        <div class="fig"><b>${b.cleared}</b> / ${NEED} cr cleared${b.inProgress ? ` · +${b.inProgress} running` : ''}${b.planned ? ` · +${b.planned} planned` : ''}</div>
        <small class="state">${state[1]}</small>
      </div>`;
    }).join('');

    // One-line verdict.
    const near = buckets.filter(b => !slotOf.has(b.dept)).slice(0, 1)[0];
    this.el.insight.innerHTML = progress.done === SLOTS
      ? `<b>All ${SLOTS} departments are complete.</b> Every further elective is a bonus.`
      : `<b>${progress.done} of ${SLOTS} departments complete.</b> You still need <b>${progress.missing} credit(s)</b> to fill your four buckets${
          progress.missingAfterPlans < progress.missing ? `; once your running${this.planned.length ? ' and planned' : ''} courses pass, <b>${progress.missingAfterPlans}</b>` : ''}.
         ${progress.slotsOpen ? ` You have elective credits in only ${chosen.length} department(s): pick ${progress.slotsOpen} more.` : ''}
         ${near ? ` Next-best bucket outside your four: <b>${esc(near.dept)}</b> (${projected(near)} cr).` : ''}`;

    // The bucket shelf: every department with at least one elective or plan, plus empty pinned ones.
    const shown = [...buckets];
    for (const c of chosen) if (!shown.includes(c.bucket)) shown.push(c.bucket);
    const tallest = Math.max(NEED + 2, ...shown.map(b => projected(b) + 1));
    this.el.shelf.innerHTML = shown.length ? shown.map(b => this.bucketHtml(b, slotOf.get(b.dept), tallest)).join('')
      : `<p class="empty">No departmental or free electives found yet. Use “Plan a future elective” below to sketch your four departments.</p>`;

    this.el.others.innerHTML = others.length ? `
      <h3>Electives that sit outside the department buckets</h3>
      <div class="es-others">${others.map(o => `<span class="chip" title="${esc(o.name)} · ${esc(o.term)} · ${esc(o.why)}">${esc(o.code)} <small>${o.credits} cr · ${esc(o.why)}</small></span>`).join('')}</div>` : '';
  },

  bucketHtml(b, slot, tallest) {
    const proj = projected(b);
    const full = b.cleared >= NEED;
    const overflow = Math.max(0, proj - NEED);
    const blocks = b.courses.filter(c => c.status !== 'failed').map(c => {
      const h = Math.max(14, c.credits * UNIT - 3);
      const tip = c.status === 'planned' ? `${c.code} · ${c.credits} cr · planned (click to remove)`
        : `${c.code} · ${c.name}\n${c.credits} cr · ${c.term} · grade ${c.grade || '—'}${c.estimated ? ' (est.)' : ''}\n${STATUS_TEXT[c.status]}`;
      const label = `${esc(c.code)} <small>${c.credits}</small>`;
      return c.status === 'planned'
        ? `<button type="button" class="blk planned" style="height:${h}px" data-unplan="${esc(c.id)}" title="${esc(tip)}">${label}</button>`
        : `<div class="blk ${c.status}" style="height:${h}px" title="${esc(tip)}">${label}</div>`;
    }).join('');
    const failed = b.courses.filter(c => c.status === 'failed');
    const pinned = slot?.pinned;
    const pinDisabled = !pinned && this.pinned.length >= SLOTS;
    return `<figure class="bucket${slot ? ' chosen' : ''}${slot && !slot.pinned ? ' suggested' : ''}${full ? ' full' : ''}">
      <figcaption>
        <button type="button" class="pin${pinned ? ' on' : ''}" data-pin="${esc(b.dept)}"${pinDisabled ? ` disabled title="Unpin a department first (only ${SLOTS} count)"` : ` title="${pinned ? 'Unpin' : `Pin as one of my ${SLOTS}`}"`} aria-pressed="${!!pinned}">${pinned ? '★' : '☆'}</button>
        <strong>${esc(b.dept)}</strong><span title="${esc(b.name)}">${esc(b.name)}</span>
      </figcaption>
      <div class="well" style="height:${tallest * UNIT + 8}px">
        <div class="pail" style="height:${NEED * UNIT + 6}px"></div>
        <div class="rimline" style="bottom:${NEED * UNIT + 6}px"><span>${NEED}</span></div>
        <div class="stack">${blocks}</div>
        ${overflow ? `<div class="spill" style="bottom:${Math.min(tallest, proj) * UNIT + 10}px">+${overflow} extra</div>` : ''}
      </div>
      <div class="tally"><b>${b.cleared}</b>/${NEED}${proj > b.cleared ? ` <small>→ ${proj}</small>` : ''}
        ${slot ? `<span class="tag">Slot ${slot.n}</span>` : ''}${full ? '<span class="tag ok">✓ Full</span>' : ''}</div>
      ${failed.length ? `<div class="failed">${failed.map(f => `<span title="${esc(f.name)} · ${esc(f.term)}">✕ ${esc(f.code)} (${esc(f.grade)})</span>`).join('')}</div>` : ''}
    </figure>`;
  },

  badge() {
    const {progress} = this.data();
    return `${progress.done}/${SLOTS}`;
  },

  reportExtras() {
    if (!this.el.include.checked) return [];
    const {chosen, progress} = this.data();
    return [`<section class="es-summary">
      <h2>Engineering Science departments</h2>
      <p>${progress.done} of ${SLOTS} departments complete (${NEED} elective credits each). Credits still needed: ${progress.missing}${progress.missingAfterPlans < progress.missing ? ` (${progress.missingAfterPlans} once courses in progress and planned are passed)` : ''}.</p>
      <table class="compact"><thead><tr><th>Department</th><th>Cleared</th><th>In progress</th><th>Planned</th><th>Courses</th></tr></thead><tbody>
      ${chosen.map(({bucket: b}) => `<tr><td>${esc(b.dept)}${b.name ? ` · ${esc(b.name)}` : ''}</td><td>${b.cleared} / ${NEED}${b.cleared >= NEED ? ' ✓' : ''}</td><td>${b.inProgress || '—'}</td><td>${b.planned || '—'}</td>
        <td>${b.courses.filter(c => c.status !== 'failed').map(c => `${esc(c.code)} (${c.credits}${c.status === 'planned' ? ', planned' : c.status === 'inProgress' ? ', running' : ''})`).join(', ') || '—'}</td></tr>`).join('')}
      </tbody></table>
      <p class="fine-print">Departmental and free electives sorted by the department in the course code. Planned courses are the student's own plan.</p>
    </section>`];
  }
};
