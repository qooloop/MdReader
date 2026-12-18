import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countToolbarTools } from './format-toolbar.js';

const count = (width) => countToolbarTools([2, 3, 2], width, 30, 3, 15);

test('fits tools individually and accounts for gaps, group separators, and More', () => {
  assert.equal(count(30), 0);
  assert.equal(count(74.9), 0);
  assert.equal(count(75), 1);
  assert.equal(count(108), 2);
  assert.equal(count(152.9), 2);
  assert.equal(count(153), 3);
  assert.equal(count(186), 4);
});

test('hides More as soon as every command fits', () => {
  assert.equal(count(251.9), 5);
  assert.equal(count(252), 7);
  assert.equal(count(400), 7);
});

test('shrinking then expanding yields the same layout for any given width', () => {
  const widths = Array.from({ length: 350 }, (_, index) => index);
  const ascending = widths.map(count);
  assert.deepEqual(widths.reverse().map(count).reverse(), ascending);
  assert(ascending.every((n, i) => i === 0 || n >= ascending[i - 1]));
});
