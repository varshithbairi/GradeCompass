// Tiny HTML helpers. Everything that comes from the portal goes through esc().

export function esc(value) {
  return String(value ?? '—').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
}

/** Fill <!--slot:name--> markers in a template. Unknown slots become empty. */
export function fillSlots(template, slots) {
  return template.replace(/<!--slot:([a-z][a-zA-Z]*)-->/g, (_, name) => slots[name] ?? '');
}
