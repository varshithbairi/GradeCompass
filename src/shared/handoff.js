// Passes the scraped record from the popup to the workspace tab.
// Uses chrome.storage.session (memory only, cleared when the browser closes);
// the workspace deletes the entry as soon as it has read it.

const PREFIX = 'record-';

export async function stashRecord(record) {
  const key = PREFIX + crypto.randomUUID();
  await chrome.storage.session.set({[key]: record});
  return key;
}

export async function takeRecord(key) {
  if (!new RegExp(`^${PREFIX}[a-f0-9-]{36}$`).test(key)) throw new Error('Open the report from the extension popup.');
  const record = (await chrome.storage.session.get(key))[key];
  if (!record) throw new Error('This report has expired. Click Get grades in the popup again.');
  await chrome.storage.session.remove(key);
  return record;
}

export async function dropRecord(key) {
  await chrome.storage.session.remove(key).catch(() => {});
}

export function downloadHtml(html, filename) {
  const url = URL.createObjectURL(new Blob([html], {type: 'text/html;charset=utf-8'}));
  const link = Object.assign(document.createElement('a'), {href: url, download: filename});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function loadTemplate(path) {
  const response = await fetch(chrome.runtime.getURL(path));
  if (!response.ok) throw new Error('Could not load the report template.');
  return response.text();
}
