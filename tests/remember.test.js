import assert from 'node:assert/strict';
import {test} from 'node:test';
import {rememberStore} from '../src/shared/remember.js';

// Minimal in-memory localStorage for Node.
const memory = new Map();
globalThis.localStorage = {
  getItem: k => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: k => memory.delete(k)
};

test('remember is on by default and keeps data between sessions', () => {
  memory.clear();
  const store = rememberStore('estimates', 'XX00TEST0000');
  assert.equal(store.enabled(), true);
  store.save(true, {'JAN-JUN 2031|XA2040': 'A'});
  assert.deepEqual(rememberStore('estimates', 'XX00TEST0000').load(), {'JAN-JUN 2031|XA2040': 'A'});
});

test('unticking deletes the data and stays off next time; ticking again turns it back on', () => {
  memory.clear();
  const store = rememberStore('entered', 'XX00TEST0000');
  store.save(true, {a: 'B'});
  store.save(false, {a: 'B'});
  const next = rememberStore('entered', 'XX00TEST0000');
  assert.equal(next.enabled(), false);
  assert.deepEqual(next.load(), {});
  next.save(true, {a: 'C'});
  assert.equal(rememberStore('entered', 'XX00TEST0000').enabled(), true);
});

test('estimates and entered grades are stored separately, per student', () => {
  memory.clear();
  rememberStore('estimates', 'S1').save(true, {x: 'A'});
  assert.deepEqual(rememberStore('entered', 'S1').load(), {});
  assert.deepEqual(rememberStore('estimates', 'S2').load(), {});
});
