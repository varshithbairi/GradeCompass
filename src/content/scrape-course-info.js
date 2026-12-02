// Reads the Course Info page on IITH Pulse.
// Injected with chrome.scripting.executeScript({func}), so it must be fully
// self-contained: no imports and no references to anything outside its body.
// Returns {profile, terms, feedback, warnings, capturedAt, source}.
export async function scrapeCourseInfo() {
  const HOST = 'https://pulse.iith.ac.in';
  if (location.origin !== HOST || !/^\/course-info\/?$/.test(location.pathname)) {
    throw new Error('Open the Course Info page on IITH Pulse first.');
  }

  const squash = v => String(v ?? '').replace(/\s+/g, ' ').trim();
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // 1. Pulse draws the course tables first and adds the Grade column a little later.
  //    Wait until grade columns exist and the filled-cell count is stable (max 20 s).
  const gradeSnapshot = () => {
    const tables = [...document.querySelectorAll('main table')];
    let columns = 0, filled = 0;
    for (const table of tables) {
      const heads = [...table.querySelectorAll('thead tr:first-child th')].map(th => th.textContent.trim().toLowerCase());
      const at = heads.indexOf('grade');
      if (at < 0) continue;
      columns++;
      for (const row of table.querySelectorAll('tbody tr')) if (row.cells[at]?.textContent.trim()) filled++;
    }
    return {tables: tables.length, columns, sig: `${tables.length}:${columns}:${filled}`};
  };
  const giveUpAt = Date.now() + 20000;
  let snap = gradeSnapshot(), previous = '', steady = 0;
  while (Date.now() < giveUpAt) {
    if (snap.tables && snap.columns) {
      steady = snap.sig === previous ? steady + 1 : 0;
      if (steady >= 2) break;
    }
    previous = snap.sig;
    await wait(300);
    snap = gradeSnapshot();
  }

  // 2. Helpers for visible text.
  const shown = new WeakMap();
  const isShown = el => {
    if (!el) return false;
    if (!shown.has(el)) shown.set(el, el.getClientRects().length > 0);
    return shown.get(el);
  };
  const cellText = el => squash(el?.innerText ?? el?.textContent);
  // Joins separate text nodes with spaces so neighbouring elements never merge ("2026" + "3 courses").
  const visibleText = el => {
    const parts = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.nodeValue.trim() && isShown(n.parentElement)) parts.push(n.nodeValue);
    }
    return squash(parts.join(' '));
  };

  // 3. Term labels such as "JAN-JUN 2027", "JUL-NOV 2026", "SUMMER 2025".
  const MON = '(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*';
  const TERM = new RegExp(`\\b(?:${MON}\\s*[-–—]\\s*${MON}|SUMMER)\\s*,?\\s*\\d{4}\\b`, 'gi');
  const tidyTerm = s => squash(s).toUpperCase().replace(/\s*[-–—]\s*/g, '-').replace(/\s*,\s*/g, ' ');
  const termsIn = s => new Set([...String(s).matchAll(TERM)].map(m => tidyTerm(m[0])));

  const notes = [];
  const root = document.querySelector('main') || document.body;

  // 4. Student name and roll number from the sidebar profile card (never from course data).
  const profile = {name: null, rollNo: null};
  for (const card of document.querySelectorAll('aside div.min-w-0.flex-1')) {
    const [name, roll] = [...card.children].map(el => squash(el.textContent));
    if (name && /^[A-Z]{2,5}\d{2}[A-Z0-9]{3,20}$/i.test(roll || '')) {
      profile.name = name;
      profile.rollNo = roll;
      break;
    }
  }

  // 5. Things that silently hide courses.
  for (const input of root.querySelectorAll('input')) {
    const kind = (input.type || 'text').toLowerCase();
    if ((kind === 'search' || kind === 'text') && isShown(input) && squash(input.value)) {
      notes.push(`The search box contains "${squash(input.value)}". Clear it, or some courses will be missing.`);
    }
  }

  // 6. Smallest visible elements carrying a term label (group headers, snapshot card…).
  const labelNodes = [...root.querySelectorAll('*')].filter(el => {
    if (el.closest('table') || !isShown(el) || !termsIn(visibleText(el)).size) return false;
    return ![...el.children].some(ch => isShown(ch) && termsIn(visibleText(ch)).size);
  });
  const labelBefore = table => {
    let last = null;
    for (const el of labelNodes) if (el.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING) last = el;
    return last;
  };
  const termOfTable = table => {
    for (let el = table.parentElement; el && el !== document.documentElement; el = el.parentElement) {
      const found = termsIn(visibleText(el));
      if (found.size === 1) {
        const term = [...found][0];
        return {term, header: labelNodes.filter(h => el.contains(h) && termsIn(visibleText(h)).has(term)).at(-1) || null};
      }
      if (found.size > 1) break;
    }
    const header = labelBefore(table);
    return header ? {term: [...termsIn(visibleText(header))].at(-1), header} : null;
  };
  const advertisedCount = (header, table) => {
    for (let el = header, i = 0; el && i < 4; i++, el = el.parentElement) {
      if (el.contains(table)) break;
      const m = visibleText(el).match(/\b(\d+)\s+courses?\b/i);
      if (m) return Number(m[1]);
    }
    return null;
  };

  // 7. Read every visible course table.
  const COLUMNS = {
    code: ['code', 'course code'], name: ['course', 'course name'], credits: ['cr', 'credits'],
    type: ['type', 'course type'], slot: ['slot'], department: ['dept', 'department'],
    venue: ['venue'], faculty: ['faculty'], grade: ['grade']
  };
  const byTerm = new Map();
  for (const table of root.querySelectorAll('table')) {
    if (!isShown(table)) continue;
    const heads = [...table.querySelectorAll('thead tr:first-child th')].map(th => cellText(th).toLowerCase());
    const at = Object.fromEntries(Object.entries(COLUMNS).map(([k, names]) => [k, heads.findIndex(h => names.includes(h))]));
    if (at.code < 0 || at.name < 0 || at.credits < 0) continue;

    const courses = [];
    let odd = 0;
    for (const row of table.querySelectorAll('tbody tr')) {
      if (!isShown(row)) continue;
      const cells = [...row.cells].map(cellText);
      if (cells.length !== heads.length || !cells[at.code] || !cells[at.name]) { odd++; continue; }
      courses.push(Object.fromEntries(Object.keys(COLUMNS).map(k => [k, at[k] < 0 ? null : cells[at[k]] || null])));
    }
    if (!courses.length) continue;

    const where = termOfTable(table);
    if (!where) throw new Error(`Could not tell which semester ${courses[0].code} belongs to. The Pulse layout may have changed.`);
    if (odd) notes.push(`${where.term}: ${odd} row(s) had an unexpected layout and were skipped.`);
    const entry = byTerm.get(where.term) || {term: where.term, courses: [], advertised: null};
    entry.courses.push(...courses);
    const count = where.header ? advertisedCount(where.header, table) : null;
    if (count !== null) entry.advertised = count;
    byTerm.set(where.term, entry);
  }

  const terms = [...byTerm.values()];
  if (!terms.length) throw new Error('No course tables found. Switch Course Info to List view and wait for it to load.');

  for (const t of terms) {
    if (t.advertised !== null && t.advertised !== t.courses.length) {
      notes.push(`${t.term}: the page lists ${t.advertised} courses but ${t.courses.length} were read. Clear filters/search and expand the group.`);
    }
    delete t.advertised;
  }
  const read = new Set(terms.map(t => t.term));
  const unread = [...new Set(labelNodes.flatMap(el => [...termsIn(visibleText(el))]))].filter(t => !read.has(t));
  if (unread.length) notes.push(`No courses read for ${unread.join(', ')}. Expand those semester groups (ignore if they are empty).`);
  if (!snap.columns) notes.unshift('Pulse has not shown any Grade column yet, so no grades were read. Wait a few seconds and read again.');

  // 8. Course feedback status. Pulse hides a theory course's grade until its feedback is
  //    submitted. The Course feedback page (current feedback semester only) is read in a
  //    hidden same-origin frame; if it can't be read, feedback is simply null.
  const feedback = await (async () => {
    const frame = document.createElement('iframe');
    frame.src = '/academic-feedback';
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:900px;visibility:hidden;border:0';
    document.body.append(frame);
    try {
      const CODE = /^[A-Z]{2}\d{4}$/;
      const until = Date.now() + 10000;
      while (Date.now() < until) {
        await wait(300);
        const page = frame.contentDocument?.querySelector('main');
        if (!page) continue;
        const cards = [...page.querySelectorAll('li')].filter(li => [...li.querySelectorAll('*')].some(e => !e.children.length && CODE.test(e.textContent.trim())));
        if (!cards.length) continue;
        await wait(300);  // let the remaining cards render
        const courses = cards.map(li => {
          const leaves = [...li.querySelectorAll('*')].filter(e => !e.children.length && squash(e.textContent)).map(e => squash(e.textContent));
          const code = leaves.find(t => CODE.test(t));
          const rest = leaves.slice(leaves.indexOf(code) + 1);
          const windowText = rest.find(t => /^window\b/i.test(t)) || null;
          const category = rest.find(t => /^(?:theory|lab|laboratory|practical|seminar|project|thesis)\b/i.test(t)) || null;
          const status = rest.find(t => t !== windowText && t !== category && t.length <= 24) || null;
          const span = windowText?.match(/^window\s+(.+?)\s*[–—-]\s*(.+)$/i);
          return {code, status, category, opens: span ? span[1] : null, closes: span ? span[2] : null};
        });
        return {term: [...termsIn(squash(page.innerText))][0] || null, courses};
      }
      return null;
    } catch {
      return null;
    } finally {
      frame.remove();
    }
  })();

  return {profile, terms, feedback, warnings: notes, capturedAt: new Date().toISOString(), source: location.origin + location.pathname};
}
