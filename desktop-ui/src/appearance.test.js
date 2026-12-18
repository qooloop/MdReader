import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installAppearance } from './appearance.js';

function setup(getStorage) {
  const root = { dataset: {} };
  const symbol = new Map();
  const attributes = new Map();
  const button = Object.assign(new EventTarget(), {
    querySelector: () => ({ setAttribute: (key, value) => symbol.set(key, value) }),
    setAttribute: (key, value) => attributes.set(key, value),
  });
  const updates = [];
  installAppearance(root, button, { sun: 'sun', moon: 'moon' }, () => updates.push(root.dataset.theme), getStorage);
  return {
    theme: () => root.dataset.theme,
    icon: () => symbol.get('d'),
    action: () => attributes.get('aria-label'),
    click: () => button.dispatchEvent(new Event('click')),
    updates,
  };
}

const storage = (saved) => {
  const data = new Map(saved ? [['mdreader.appearance', saved]] : []);
  return { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) };
};

test('defaults to light and each click changes the theme, icon and action', () => {
  const preferences = storage();
  const view = setup(() => preferences);
  assert.equal(view.theme(), 'light');
  assert.equal(view.icon(), 'sun');
  assert.equal(view.action(), '切换到深色');
  view.click();
  assert.equal(view.theme(), 'dark');
  assert.equal(view.icon(), 'moon');
  assert.equal(view.action(), '切换到浅色');
  assert.equal(setup(() => preferences).theme(), 'dark');
  view.click();
  assert.equal(view.theme(), 'light');
  assert.equal(setup(() => preferences).theme(), 'light');
  assert.deepEqual(view.updates, ['dark', 'light']);
});

test('switching works even when the appearance preference cannot be read or saved', () => {
  const view = setup(() => { throw new Error('Storage is unavailable'); });
  assert.equal(view.theme(), 'light');
  view.click();
  assert.equal(view.theme(), 'dark');
  view.click();
  assert.equal(view.theme(), 'light');
});
