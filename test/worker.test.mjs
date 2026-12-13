import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toRow } from '../worker/src/index.js';

const NOW = Date.UTC(2026, 11, 13, 12);
const base = { id: 'e1a2b3c4d5', ts: NOW - 1000, dev: 'ab12cd34', env: 'production', ver: '1.0.0', course: 'de', sess: 's1a2b3c4d5' };

test('spelling exercise: exercise, both formats and a spelling id kept', () => {
  for (const fmt of ['gaps', 'errors']) {
    const start = toRow({ ...base, kind: 'session_start', ex: 'spell', fmt, size: 10 }, NOW);
    assert.ok(start, fmt);
    assert.equal(start.ex, 'spell');
    assert.equal(start.fmt, fmt);
    const word = `de:spell:${fmt}:2026-11|der Hund`;
    const answer = toRow({ ...base, id: 'f1a2b3c4d5', kind: 'answer', ex: 'spell', fmt, word, first: true, result: 'wrong', ms: 4200 }, NOW);
    assert.ok(answer, fmt);
    assert.equal(answer.word, word);
    assert.equal(answer.result, 'wrong');
    const end = toRow({ ...base, id: 'a1a2b3c4d5', kind: 'session_end', ex: 'spell', fmt, n: 10, size: 10, status: 'done' }, NOW);
    assert.equal(end && end.fmt, fmt);
  }
});

test('unknown exercise or format: a session event is dropped', () => {
  assert.equal(toRow({ ...base, kind: 'session_start', ex: 'spelling', fmt: 'gaps' }, NOW), null);
  assert.equal(toRow({ ...base, kind: 'session_start', ex: 'spell', fmt: 'letters' }, NOW), null);
});
