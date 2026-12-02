// "Remember in this browser" storage for one student's data (estimates, entered grades).
// On by default. Unticking deletes the saved data and remembers that choice, so it
// stays off next time. Stored only in this browser's localStorage.

export function rememberStore(name, rollNo) {
  const key = `gc-${name}:${rollNo || 'unknown'}`;
  const offKey = `${key}:off`;
  const safely = (fn, fallback) => { try { return fn(); } catch { return fallback; } };

  return {
    /** Whether remembering is on (true unless the student turned it off). */
    enabled: () => safely(() => localStorage.getItem(offKey) !== '1', true),

    /** Saved data, or {} when nothing is saved. */
    load: () => safely(() => JSON.parse(localStorage.getItem(key) || '{}') || {}, {}),

    /** Save `data` if remembering is on; otherwise delete it and remember the choice. */
    save(enabled, data) {
      safely(() => {
        if (enabled) {
          localStorage.removeItem(offKey);
          if (Object.keys(data).length) localStorage.setItem(key, JSON.stringify(data));
          else localStorage.removeItem(key);
        } else {
          localStorage.setItem(offKey, '1');
          localStorage.removeItem(key);
        }
      });
    }
  };
}
