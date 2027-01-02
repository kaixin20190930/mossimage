import assert from 'node:assert/strict';
import test from 'node:test';
import {
  initialPoster,
  layoutJSON,
  edition,
  core,
  checkLayout,
  layoutWarnings,
  readPoster,
  storePoster,
} from '../lib/series';
import { validateLayout } from '../lib/generation';

test('a different show keeps the same regions without stale object or direction prompts', () => {
  const p = structuredClone(initialPoster);
  const before = core(p);
  p.fields[2].value = 'MAY 25';
  assert.equal(edition(p, before), 'revision');
  p.fields[1].value = 'A vintage record player';
  assert.equal(edition(p, before), 'next');
  const json = layoutJSON(p.fields, '', p);
  assert.doesNotMatch(json, /trumpet|middle|top|below/i);
  assert.deepEqual(
    validateLayout(json, 'square').items.map((i) => i.bbox),
    p.fields.map((i) => i.bbox),
  );
  assert.throws(() => validateLayout(json, 'portrait'));
  assert.throws(() => validateLayout(json, 'landscape'));
  assert.equal(initialPoster.fields[2].value, 'MAY 18');
  assert.equal(layoutWarnings(initialPoster.fields).length, 0);
});
test('invalid layout edits are blocked without truncating text', () => {
  const p = structuredClone(initialPoster);
  p.fields[0].value = '音乐会 · Live '.repeat(500);
  assert.ok(layoutWarnings(p.fields).length);
  assert.match(checkLayout(layoutJSON(p.fields, '', p), p.fields, p), /4,000/);
  p.fields[0].value = ' ';
  assert.ok(checkLayout(layoutJSON(p.fields, '', p), p.fields, p));
  p.fields[0].value = 'NIGHT   Jazz';
  assert.equal(edition(p), 'sample');
  p.fields[1].bbox = [-501, -501, 300, 300];
  assert.equal(layoutWarnings(p.fields).length, 2);
});
test('return drafts expire and cannot be claimed by another account', () => {
  const values = new Map<string, string>();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => values.get(k),
      setItem: (k: string, v: string) => values.set(k, v),
      removeItem: (k: string) => values.delete(k),
    },
  });
  try {
    const input = { owner: 'a', origin: 'preset', poster: initialPoster, size: 'square', seed: '91452' } as const;
    storePoster(input);
    assert.deepEqual(readPoster('a')?.poster, initialPoster);
    assert.equal(readPoster('b'), undefined);
    assert.equal(values.size, 0);
    storePoster(input);
    for (const [k, v] of values) values.set(k, JSON.stringify({ ...JSON.parse(v), expires: Date.now() - 1 }));
    assert.equal(readPoster('a'), undefined);
    assert.equal(values.size, 0);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'sessionStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'sessionStorage');
  }
});
