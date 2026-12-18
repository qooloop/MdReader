import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatChange } from './format.js';

test('wraps and removes bold, preserving a UTF-16 selection', () => {
  const added = formatChange('bold', '中文😀', 0, 4);
  assert.equal(added.changes.insert, '**中文😀**');
  assert.deepEqual(added.selection, { anchor: 2, head: 6 });
  const removed = formatChange('bold', '**中文😀**', 2, 6);
  assert.equal(removed.changes.insert, '中文😀');
  assert.deepEqual(removed.selection, { anchor: 0, head: 4 });
});

test('replaces source prefixes and leaves the following line outside the selected range', () => {
  const value = '## 一\n> 二\n三';
  assert.equal(formatChange('ol', value, 0, value.lastIndexOf('三')).changes.insert, '1. 一\n2. 二');
  assert.equal(formatChange('task', '- [x] 已完成', 8, 8).changes.insert, '- [x] 已完成');
});

test('places the caret inside empty inline markers and selects block placeholders', () => {
  assert.deepEqual(formatChange('italic', '', 0, 0).selection, { anchor: 1, head: 1 });
  const table = formatChange('table', '', 0, 0);
  assert.equal(table.changes.insert.slice(table.selection.anchor, table.selection.head), '列名');
});

test('inserts images, formulas and flowchart templates with editable placeholders', () => {
  const image = formatChange('image', '图示', 0, 2);
  assert.equal(image.changes.insert, '![图示](assets/image.png)');
  assert.equal(image.changes.insert.slice(image.selection.anchor, image.selection.head), 'assets/image.png');
  assert.equal(formatChange('mathBlock', 'x^2', 0, 3).changes.insert, '$$\nx^2\n$$');
  assert.match(formatChange('mermaid', '', 0, 0).changes.insert, /```mermaid\nflowchart LR/);
  assert.equal(formatChange('h6', '## 标题', 0, 5).changes.insert, '###### 标题');
});

test('clears known formatting while retaining visible text', () => {
  const text = '## **标题** 和 <kbd>F2</kbd>';
  assert.equal(formatChange('clear', text, 0, text.length).changes.insert, '标题 和 F2');
  assert.equal(formatChange('clear', '**文字**', 2, 4).changes.insert, '文字');
});
