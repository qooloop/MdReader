import test from 'node:test';
import assert from 'node:assert/strict';
import { flowchartSource } from './diagram-source.js';

test('reads graph with frontmatter, comments, line breaks and document-local styles', () => {
  const source = [
    '---', 'config:', '  htmlLabels: true', '---',
    '%%{init: { "theme": "dark" }}%%', '%% 说明', 'graph LR',
    '  A["入口<br/>工作区"] -->|"click to continue"| B["完成"]',
    '  classDef path fill:#d8eaff,stroke:#316898', '  class A path',
  ].join('\r\n');
  const graph = flowchartSource(source);
  assert.match(graph, /^graph LR\n/);
  assert.match(graph, /入口<br\/>工作区/);
  assert.match(graph, /classDef path/);
  assert.doesNotMatch(graph, /htmlLabels|%%|^---/m);
});

test('keeps embedded resources outside static diagrams', () => {
  assert.throws(() => flowchartSource('flowchart LR\nA@{img: "https://example.test/image.png"}'));
  assert.throws(() => flowchartSource('flowchart LR\nA["<b>title</b>"]'));
  assert.throws(() => flowchartSource('flowchart LR\nA[start]\nstyle A fill:url(https://example.test/bg)'));
  assert.throws(() => flowchartSource('%%{incomplete\nflowchart LR'), /配置指令/);
  assert.throws(() => flowchartSource('sequenceDiagram'), /flowchart/);
});
