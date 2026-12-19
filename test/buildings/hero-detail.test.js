import test from 'node:test';
import assert from 'node:assert/strict';
import { heroDetailEnabled } from '../../client/buildings/hero-detail.js';

test('hero detail is off unless asked for', () => {
  assert.equal(heroDetailEnabled(), false);
  assert.equal(heroDetailEnabled({ quality: 'ultra' }), false);
});

test('hero detail follows the option, the global switch and the worker name', () => {
  assert.equal(heroDetailEnabled({ heroDetail: true }), true);
  const { PORTUGAL_HERO_DETAIL: flag, name } = globalThis;
  try {
    globalThis.PORTUGAL_HERO_DETAIL = 1;
    assert.equal(heroDetailEnabled(), true);
    assert.equal(heroDetailEnabled({ heroDetail: false }), false);
    globalThis.PORTUGAL_HERO_DETAIL = undefined;
    globalThis.name = 'portugal-tiles hero=1';
    assert.equal(heroDetailEnabled(), true);
  } finally {
    globalThis.PORTUGAL_HERO_DETAIL = flag;
    globalThis.name = name;
  }
  assert.equal(heroDetailEnabled(), false);
});
