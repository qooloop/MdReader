import { EditorView, basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { isolateHistory, undo, redo, undoDepth, redoDepth } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { attachDiagrams } from './diagrams.js';
import { formatChange } from './format.js';
import { installFormatToolbar } from './format-toolbar.js';
import { installScrollbars, installSeparator } from './layout.js';
import { renderMath } from './math.js';
import { installAppearance } from './appearance.js';
import { installAbout } from './about.js';

const $ = (id) => document.getElementById(id);
const api = () => window.go.main.App;
const root = document.documentElement;
const preview = $('preview');
const article = $('article');
const outline = $('outline');
const format = $('format');
const dialog = $('prompt');
const about = $('about');
const narrow = matchMedia('(max-width: 850px)');
const modeButtons = [...document.querySelectorAll('#view-menu button')];
const modeNames = { read: '阅读', split: '分栏', edit: '编辑' };
const paths = {
  outline: 'M2.5 4h15v12h-15zm5 0v12M5 7h.4M5 10h.4M5 13h.4',
  read: 'M10 5.4c-2.5-1.6-4.8-1.6-7-.7v10c2.2-.9 4.5-.9 7 .7 2.5-1.6 4.8-1.6 7-.7v-10c-2.2-.9-4.5-.9-7 .7zm0 0v10',
  split: 'M2.5 4h15v12h-15zm7.5 0v12', edit: 'm4 12.9 9-9 3.1 3.1-9 9L3 17zM11.6 5.4l3.1 3.1',
  open: 'M3 15V5h5l1.7 1.7H17v2M3 15h12.5l2.5-6H5z',
  save: 'M4 3.5h10l2 2v11H4zM7 3.5v4h6v-4M7 16v-5h6v5',
  link: 'm8 12 4-4m-5.6.8-2 2a3.4 3.4 0 0 0 4.8 4.8l2-2m-2.4-7.2 2-2a3.4 3.4 0 1 1 4.8 4.8l-2 2',
  code: 'M6.8 6 3 10l3.8 4M13.2 6l3.8 4-3.8 4M11 5l-2 10',
  quote: 'M8.3 6c-2.3 0-4 2-4 4v3h4v-3H4.5m10.8-4c-2.3 0-4 2-4 4v3h4v-3h-3.8',
  ul: 'M7 5h10M7 10h10M7 15h10M3 5h.3M3 10h.3M3 15h.3',
  ol: 'M8 5h9M8 10h9M8 15h9M3 5V2.5l-1 .5m0 5c2-1 3 1 1.5 2l-1.5 1h3m-3 2.7h3l-1.4 1.2c2.2-.2 1.9 2.2-1.5 2.2',
  rule: 'M3 10h14', table: 'M3 4h14v12H3zM3 8h14M3 12h14M10 8v8',
  more: 'M4.5 10h.1m5.35 0h.1m5.35 0h.1', sheet: 'M5 2.5h6.5L15 6v11H5zM11.5 2.5V6H15M8 9h4m-4 3h4',
  info: 'M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0zM10 9.5V14m0-8h.01',
  minimize: 'M5 10h10', maximize: 'M5 5h10v10H5z',
  restore: 'M7.5 5v-1h8.5v8.5h-1M4 7.5h8.5V16H4z', close: 'm5 5 10 10m0-10L5 15',
  undo: 'm7 4-4 4 4 4M3 8h9a4 4 0 0 1 0 8H9',
  redo: 'm13 4 4 4-4 4m4-4H8a4 4 0 0 0 0 8h3',
  clear: 'm3 11 7-7a1.5 1.5 0 0 1 2 0l4 4a1.5 1.5 0 0 1 0 2L10 16H7l-4-4zm3-3 6 6m-1 2h6',
  strike: 'M14.5 5.5C10 2 5 4.5 6 8m8 4c1 4-5 5-9 2m-2-4h14',
  image: 'M3 4h14v12H3zm0 10 4-4 3 3 3-4 4 5M7 7h.1',
  task: 'm3 6 1.5 1.5L7 5m-4 8 1.5 1.5L7 12m3-5h7m-7 7h7',
  fence: 'M7 5 3 10l4 5m6-10 4 5-4 5',
  mermaid: 'M2.5 3h6v5h-6zm9 9h6v5h-6zM5.5 8v6h6',
  kbd: 'M2.5 5h15v10h-15zm3 3h.1m3 0h.1m3 0h.1m3 0h.1m-9 3h.1m3 0h6',
  mark: 'm4 14 6-8 5 4-7 7H4zm5-7 5 4m0 5h3',
  emoji: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zM7 8h.1m5.8 0h.1m-6 3.5c.7 1.3 1.7 2 3 2s2.3-.7 3-2',
  new: 'M5 2.5h6.5L15 6v11H5zM11.5 2.5V6H15M8 11.5h4m-2-2v4',
  left: 'm11.5 5-5 5 5 5', right: 'm8.5 5 5 5-5 5', down: 'm5 7.5 5 5 5-5',
  sun: 'M13.5 10a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM10 2v2m0 12v2m8-8h-2M4 10H2m13.7-5.7-1.4 1.4m-8.6 8.6-1.4 1.4m11.4 0-1.4-1.4M5.7 5.7 4.3 4.3',
  moon: 'M16.5 12A6.6 6.6 0 0 1 8 3.5a6.7 6.7 0 1 0 8.5 8.5z',
};

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('icon');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  if (name === 'more') path.setAttribute('stroke-width', '2.5');
  svg.append(path);
  return svg;
}

for (const node of document.querySelectorAll('[data-icon]')) node.prepend(icon(node.dataset.icon));
installAppearance(root, $('theme-button'), paths, () => {
  closeToolbarMenus();
  invalidate();
});
const resize = installSeparator($('separator'), $('panes'));
new ResizeObserver(resize).observe($('panes'));
installScrollbars();

let current;
const tabs = new Map();
let mode = 'read';
let lastEdit = 'edit';
let visitedEditor = false;
let clock = 0;
let rendered = 0;
let headings = [];
let outlineKey = '';
let previewTimer;
let pendingLine;
let pendingScroll;
let busy = false;
let draining = false;
let drainRequested = false;
let message = '';
let error = false;
let composedChange = false;
let job;
let disposePreview;
let view;

const extensions = [
  basicSetup, markdown(), EditorView.contentAttributes.of({ 'aria-label': 'Markdown 源码', spellcheck: 'false' }),
  EditorView.updateListener.of((update) => {
    if (update.docChanged) {
      if (update.view.composing) composedChange = true;
      else invalidate();
      visualStatus();
    } else if (update.selectionSet && mode === 'edit') activeHeading();
    if (update.selectionSet) visualStatus();
  }),
  EditorView.domEventHandlers({
    compositionend: () => {
      if (composedChange) {
        composedChange = false;
        invalidate();
      }
    },
  }),
];

function editorState(doc) {
  return EditorState.create({ doc, extensions });
}
view = new EditorView({ parent: $('editor'), state: editorState('') });

const draft = () => view.state.doc.toString();
const tabText = (tab) => tab.doc.id === current?.id ? draft() : tab.editorState.doc.toString();
const dirty = (tab = tabs.get(current?.id)) => Boolean(tab && tabText(tab) !== tab.doc.text);
const caretLine = () => view.state.doc.lineAt(view.state.selection.main.head);
const formatting = installFormatToolbar(format, {
  icon,
  allow: () => !view.composing,
  run: (command) => {
    if (command === 'undo' || command === 'redo') {
      (command === 'undo' ? undo : redo)(view);
      applyFormat(null);
    } else {
      const { from, to } = view.state.selection.main;
      applyFormat(formatChange(command, draft(), from, to));
    }
  },
  insert: (character) => {
    const { from, to } = view.state.selection.main;
    applyFormat({ changes: { from, to, insert: character }, selection: { anchor: from + character.length } });
  },
});

function applyFormat(change) {
  if (change) view.dispatch({ ...change, scrollIntoView: true, annotations: isolateHistory.of('full'), userEvent: 'input.format' });
  formatting.close();
  view.focus();
}

function visualStatus() {
  const active = tabs.get(current?.id);
  const unsaved = dirty(active);
  if (active && active.dirty.hidden === unsaved) updateTabDirty(active, unsaved);
  $('save').disabled = !unsaved || busy;
  if (current && !current.path && !busy) $('save').disabled = false;
  $('format-save').disabled = $('save').disabled;
  formatting.update({ undo: undoDepth(view.state) === 0, redo: redoDepth(view.state) === 0, clear: view.state.selection.main.empty });
  $('save-as').disabled = !current || busy;
  $('status').textContent = message || (current ? (unsaved ? '未保存' : '已保存') : '');
  $('status').title = $('status').textContent;
  $('status').toggleAttribute('data-error', error);
  const line = caretLine();
  $('position').textContent = current && mode !== 'read'
    ? `行 ${line.number}，列 ${[...view.state.sliceDoc(line.from, view.state.selection.main.head)].length + 1}　·　${current.format}` : '';
}

function feedback(text = '', isError = false) {
  message = text;
  error = isError;
  visualStatus();
}

function errorText(reason) {
  return reason?.message || String(reason);
}

function invalidate() {
  if (!current) return;
  if (message && error) feedback();
  clock++;
  clearTimeout(previewTimer);
  previewTimer = setTimeout(renderNow, 200);
}

function previewLine() {
  const selected = window.getSelection();
  if (selected && !selected.isCollapsed) {
    const el = selected.anchorNode?.parentElement?.closest('[data-line]');
    if (el && article.contains(el)) return Number(el.dataset.line);
  }
  const top = preview.getBoundingClientRect().top;
  const first = [...article.children].find((node) => node.getBoundingClientRect().bottom > top + 6);
  return first ? Number(first.dataset.line) : null;
}

function jumpPreview(line, id) {
  if (!line || preview.hidden) return;
  let target = id && document.getElementById(id);
  if (!target) {
    for (const block of article.children) {
      if (Number(block.dataset.line) > line) break;
      target = block;
    }
  }
  if (target) preview.scrollTop += target.getBoundingClientRect().top - preview.getBoundingClientRect().top - 18;
}

function jumpEditor(line, select) {
  if (!line || $('editor').hidden) return;
  const at = view.state.doc.line(Math.max(1, Math.min(line, view.state.doc.lines))).from;
  view.dispatch({
    selection: select ? { anchor: at } : undefined,
    effects: EditorView.scrollIntoView(at, { y: 'start', yMargin: 19 }),
  });
}

function watchImages(id, revision, valid) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const image = entry.target;
      observer.unobserve(image);
      api().ReadImage(id, revision, image.dataset.image).then((src) => {
        if (valid() && image.isConnected) image.src = src;
      }).catch(() => {
        if (!valid() || !image.isConnected) return;
        const text = document.createElement('span');
        text.className = 'image-missing';
        text.textContent = image.alt ? '图片未加载：' + image.alt : '图片未加载';
        image.replaceWith(text);
      });
    }
  }, { root: preview, rootMargin: '220px' });
  for (const image of article.querySelectorAll('img[data-image]')) {
    image.closest('.md-block')?.classList.add('image-scroll');
    observer.observe(image);
  }
  return () => observer.disconnect();
}

async function renderNow() {
  if (!current || view.composing || rendered === clock || job?.revision === clock) return;
  clearTimeout(previewTimer);
  const id = current.id;
  const revision = clock;
  const theme = root.dataset.theme;
  const valid = () => current?.id === id && clock === revision;
  const state = { revision };
  job = state;
  try {
    const result = await api().RenderMarkdown(id, revision, draft());
    if (!valid()) return;
    disposePreview?.();
    const previousTop = preview.scrollTop;
    article.innerHTML = result.html;
    headings = result.headings;
    rendered = revision;
    for (const node of article.querySelectorAll('pre:not(:has(.language-mermaid)), .table-scroll')) node.tabIndex = 0;
    for (const node of article.querySelectorAll('input[type="checkbox"]')) node.disabled = true;
    const closeDiagrams = attachDiagrams(article, preview, theme, valid);
    const closeImages = watchImages(id, revision, valid);
    renderMath(article, valid);
    disposePreview = () => { closeDiagrams(); closeImages(); };
    preview.scrollTop = pendingScroll?.top ?? previousTop;
    if (pendingScroll) preview.scrollLeft = pendingScroll.left;
    pendingScroll = null;
    if (pendingLine && !preview.hidden) jumpPreview(pendingLine);
    pendingLine = null;
    populateOutline();
    activeHeading();
  } catch (reason) {
    if (valid()) feedback(errorText(reason), true);
  } finally {
    if (job === state) job = null;
  }
}

function setMode(next) {
  if (!current || mode === next || view.composing) return;
  formatting.close();
  const previous = mode;
  rememberTab();
  const line = previous === 'read' ? previewLine() : caretLine().number;
  mode = next;
  if (mode !== 'read') lastEdit = mode;
  refreshMode();
  if (mode !== 'read') {
    view.requestMeasure();
    view.focus();
    if (previous === 'read') jumpEditor(line, !visitedEditor);
    visitedEditor = true;
  } else preview.focus({ preventScroll: true });
  if (previous === 'edit' || mode === 'read') {
    if (rendered !== clock) pendingLine = line;
    else jumpPreview(line);
  }
  renderNow();
  visualStatus();
  activeHeading();
}

function refreshMode() {
  root.dataset.mode = mode;
  $('view-label').textContent = modeNames[mode];
  $('view-button').setAttribute('aria-label', '视图：' + modeNames[mode]);
  $('view-button').querySelector('path').setAttribute('d', paths[mode]);
  for (const button of modeButtons) {
    button.disabled = !current;
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
  }
  format.hidden = mode === 'read';
  $('editor').hidden = mode === 'read';
  preview.hidden = mode === 'edit';
  $('separator').hidden = mode !== 'split';
}

function rememberTab() {
  const tab = tabs.get(current?.id);
  if (!tab) return;
  tab.editorState = view.state;
  tab.mode = mode;
  tab.lastEdit = lastEdit;
  tab.visited = visitedEditor;
  if (mode !== 'read') {
    tab.sourceScroll = { top: view.scrollDOM.scrollTop, left: view.scrollDOM.scrollLeft };
  }
  if (mode !== 'edit' && !pendingScroll) tab.previewScroll = { top: preview.scrollTop, left: preview.scrollLeft };
}

function updateTabTitle(tab) {
  tab.name.textContent = tab.doc.name;
  tab.button.title = tab.doc.path || tab.doc.name;
  updateTabDirty(tab, dirty(tab));
  tab.close.setAttribute('aria-label', '关闭 ' + tab.doc.name);
  if (current?.id === tab.doc.id) window.runtime?.WindowSetTitle(tab.doc.name + ' · MdReader');
}

function updateTabDirty(tab, changed) {
  tab.dirty.hidden = !changed;
  tab.button.setAttribute('aria-label', changed ? tab.doc.name + '，未保存' : tab.doc.name);
}

function selectTab(id, fromTab = false, reset = false) {
  const tab = tabs.get(id);
  if (tab && current?.id === id && !reset) {
    if (fromTab) tab.button.focus();
    return;
  }
  const opensWorkspace = !current && Boolean(tab);
  if (!reset) rememberTab();
  formatting.close();
  closeTabMenu();
  current = tab?.doc;
  mode = tab?.mode || 'read';
  lastEdit = tab?.lastEdit || 'edit';
  visitedEditor = tab?.visited || false;
  refreshMode();
  for (const [key, item] of tabs) {
    const active = key === id;
    item.node.toggleAttribute('data-active', active);
    item.button.setAttribute('aria-selected', String(active));
    item.button.tabIndex = active ? 0 : -1;
  }
  $('tabbar').hidden = tabs.size === 0;
  $('outline-button').disabled = !tab;
  $('empty').hidden = Boolean(tab);
  $('panes').hidden = !tab;
  if (!tab) {
    $('panes').removeAttribute('aria-labelledby');
    toggleOutline(false, false);
    window.runtime?.WindowSetTitle('MdReader');
  } else {
    $('panes').setAttribute('aria-labelledby', tab.button.id);
    updateTabTitle(tab);
  }
  view.setState(tab?.editorState || editorState(''));
  if (tab && mode !== 'read') {
    const scroll = tab.sourceScroll;
    view.requestMeasure({ read: () => scroll, write: (value) => {
      if (current?.id === id && value) view.scrollDOM.scrollTo(value);
    } });
  }
  preview.scrollTop = 0;
  pendingLine = null;
  pendingScroll = tab?.previewScroll || null;
  headings = [];
  outlineKey = '';
  if (opensWorkspace) toggleOutline(true, false);
  disposePreview?.();
  disposePreview = undefined;
  article.replaceChildren();
  clock++;
  feedback();
  renderNow();
  if (tab) {
    tab.node.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    if (fromTab) tab.button.focus({ preventScroll: true });
  }
}

function adopt(doc) {
  if (!doc) return;
  if (!tabs.has(doc.id)) {
    const node = document.createElement('div');
    node.className = 'file-tab';
    node.setAttribute('role', 'presentation');
    const button = document.createElement('button');
    button.id = 'document-tab-' + doc.id;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', 'panes');
    const fileIcon = icon('sheet');
    fileIcon.classList.add('tab-icon');
    const name = document.createElement('span');
    name.className = 'tab-name';
    const indicator = document.createElement('span');
    indicator.className = 'tab-dirty';
    indicator.hidden = true;
    indicator.setAttribute('aria-hidden', 'true');
    button.append(fileIcon, name, indicator);
    const close = document.createElement('button');
    close.className = 'tab-close';
    close.title = '关闭标签页';
    close.append(icon('close'));
    node.append(button, close);
    const tab = { doc, node, button, close, dirty: indicator, name, editorState: editorState(doc.text), mode: 'read' };
    tabs.set(doc.id, tab);
    updateTabTitle(tab);
    $('tabs').append(node);
    button.addEventListener('click', () => { if (!busy) selectTab(doc.id, true); });
    close.addEventListener('click', () => perform(() => closeTabs([doc.id])));
    node.addEventListener('auxclick', (event) => {
      if (event.button !== 1) return;
      event.preventDefault();
      perform(() => closeTabs([doc.id]));
    });
    node.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if (!busy) openTabMenu(doc.id, event.clientX, event.clientY);
    });
  }
  selectTab(doc.id);
  if (mode === 'read') preview.focus({ preventScroll: true, focusVisible: false });
}

function toggleOutline(show, focus) {
  outline.hidden = !show;
  $('outline-button').setAttribute('aria-expanded', String(show));
  $('outline-button').setAttribute('aria-label', show ? '隐藏目录' : '显示目录');
  $('outline-button').title = show ? '隐藏目录' : '显示目录';
  if (show) {
    populateOutline();
    activeHeading();
    if (focus) $('outline-list').focus();
  } else if (focus) $('outline-button').focus();
}

function populateOutline() {
  if (outline.hidden) return;
  const key = JSON.stringify(headings);
  if (key === outlineKey) return;
  outlineKey = key;
  const listing = $('outline-list');
  const previous = document.activeElement?.dataset.heading;
  const fragment = document.createDocumentFragment();
  if (!headings.length) {
    const placeholder = document.createElement('p');
    placeholder.textContent = '此文档没有标题';
    fragment.append(placeholder);
  }
  for (const heading of headings) {
    const button = document.createElement('button');
    button.textContent = heading.label || '空标题';
    button.title = button.textContent;
    button.dataset.heading = heading.id;
    button.style.setProperty('--depth', heading.level - 1);
    button.addEventListener('click', () => {
      jumpEditor(heading.line, true);
      jumpPreview(heading.line, heading.id);
      if (narrow.matches) {
        toggleOutline(false, false);
        if (mode === 'read') preview.focus({ preventScroll: true });
        else view.focus();
      }
      activeHeading(heading.id);
    });
    fragment.append(button);
  }
  listing.replaceChildren(fragment);
  if (previous) [...listing.children].find((node) => node.dataset.heading === previous)?.focus();
}

function activeHeading(id) {
  if (outline.hidden) return;
  if (!id && mode === 'edit') {
    id = headings.findLast((item) => item.line <= caretLine().number)?.id;
  } else if (!id) {
    const top = preview.getBoundingClientRect().top;
    id = headings.findLast((item) => document.getElementById(item.id)?.getBoundingClientRect().top <= top + 38)?.id;
  }
  for (const button of $('outline-list').querySelectorAll('button')) {
    if (id === button.dataset.heading) button.setAttribute('aria-current', 'location');
    else button.removeAttribute('aria-current');
  }
}

function prompt(title, body, choices) {
  $('prompt-title').textContent = title;
  $('prompt-text').textContent = body;
  dialog.returnValue = 'cancel';
  $('prompt-actions').replaceChildren(...choices.map(([value, label, primary]) => {
    const button = document.createElement('button');
    button.value = value;
    button.textContent = label;
    if (primary) button.className = 'primary';
    if (value === 'cancel') button.autofocus = true;
    return button;
  }));
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true }));
}

async function save(copy = false, tab = tabs.get(current?.id)) {
  if (!tab || (!copy && tab.doc.path && !dirty(tab))) return true;
  const text = tabText(tab);
  try {
    const result = await api().SaveDocument(tab.doc.id, text, copy);
    if (result.conflict) {
      const choice = await prompt('原文件已变化', '磁盘上的文档已被修改。可以保留草稿另存一份，或放弃当前草稿重新打开磁盘版本。', [
        ['cancel', '取消'], ['reload', '重新加载'], ['copy', '另存为', true],
      ]);
      if (choice === 'copy') return save(true, tab);
      if (choice === 'reload') {
        tab.doc = await api().Reload(tab.doc.id);
        tab.editorState = editorState(tab.doc.text);
        tab.sourceScroll = tab.previewScroll = null;
        if (current?.id === tab.doc.id) selectTab(tab.doc.id, false, true);
        else updateTabTitle(tab);
        return true;
      }
      return false;
    }
    if (!result.document) return false;
    const pathChanged = tab.doc.path !== result.document.path;
    const formatChanged = tab.doc.format !== result.document.format;
    tab.doc = result.document;
    if (current?.id === tab.doc.id) {
      current = tab.doc;
      if (pathChanged) invalidate();
    }
    updateTabTitle(tab);
    feedback(formatChanged ? '已保存，已统一换行格式' : '');
    return !dirty(tab);
  } catch (reason) {
    feedback(errorText(reason), true);
    await prompt('保存失败', errorText(reason), [['cancel', '返回文档', true]]);
    return false;
  }
}

async function mayDiscard(tab) {
  if (!dirty(tab)) return true;
  const choice = await prompt('保存对文档的更改？', `「${tab.doc.name}」有未保存的更改。`, [
    ['cancel', '取消'], ['discard', '不保存'], ['save', '保存', true],
  ]);
  return choice === 'discard' || (choice === 'save' && await save(false, tab));
}

async function closeTabs(ids) {
  const selected = ids.map((id) => tabs.get(id)).filter(Boolean);
  for (const tab of selected) if (!await mayDiscard(tab)) return;
  if (!selected.length) return;
  const active = current?.id;
  const oldOrder = [...tabs.keys()];
  await api().CloseDocuments(selected.map((tab) => tab.doc.id));
  for (const tab of selected) {
    tab.node.remove();
    tabs.delete(tab.doc.id);
  }
  if (!tabs.has(active)) {
    const index = oldOrder.indexOf(active);
    const next = oldOrder.slice(index + 1).find((id) => tabs.has(id))
      ?? oldOrder.slice(0, index).findLast((id) => tabs.has(id));
    selectTab(next, true);
  }
  visualStatus();
}

async function perform(action) {
  if (busy) return;
  busy = true;
  visualStatus();
  try {
    await action();
  } catch (reason) {
    feedback(errorText(reason), true);
  } finally {
    busy = false;
    visualStatus();
    if (!draining) drain();
  }
}

async function drain() {
  drainRequested = true;
  if (busy || draining) return;
  draining = true;
  try {
    await perform(async () => {
      let issue;
      do {
        drainRequested = false;
        for (;;) {
          const result = await api().OpenIncoming();
          if (!result) break;
          if (result.document) adopt(result.document);
          else if (result.error) issue = result.error;
        }
      } while (drainRequested);
      if (issue) feedback(issue, true);
    });
  } finally {
    draining = false;
    if (drainRequested) drain();
  }
}

const openFile = () => perform(() => api().PickDocuments());
const newFile = () => perform(async () => {
  adopt(await api().NewDocument());
  setMode('edit');
});

const tabMenu = $('tab-menu');
const tabOptions = $('tab-options');
let tabMenuTarget;

function tabCloseIds(which, id) {
  const ids = [...tabs.keys()];
  if (which === 'all') return ids;
  if (which === 'others') return ids.filter((key) => key !== id);
  if (which === 'right') return ids.slice(ids.indexOf(id) + 1);
  return [id];
}

function closeTabMenu(restoreFocus = false) {
  if (tabMenu.hidden) return;
  tabMenu.hidden = true;
  tabOptions.setAttribute('aria-expanded', 'false');
  if (restoreFocus) (tabs.get(tabMenuTarget)?.button || tabOptions).focus();
}

function openTabMenu(id, x, y) {
  tabMenuTarget = id;
  for (const item of tabMenu.querySelectorAll('button')) {
    item.disabled = tabCloseIds(item.dataset.closeTabs, id).length === 0;
  }
  tabOptions.setAttribute('aria-expanded', 'true');
  tabMenu.hidden = false;
  tabMenu.style.left = Math.max(6, Math.min(x, window.innerWidth - tabMenu.offsetWidth - 6)) + 'px';
  tabMenu.style.top = Math.max(6, Math.min(y, window.innerHeight - tabMenu.offsetHeight - 6)) + 'px';
  tabMenu.querySelector('button:enabled')?.focus();
}

tabOptions.addEventListener('click', () => {
  if (busy) return;
  if (!tabMenu.hidden) return closeTabMenu(true);
  const rect = tabOptions.getBoundingClientRect();
  openTabMenu(current?.id, rect.left, rect.bottom + 4);
});
tabMenu.addEventListener('click', (event) => {
  const option = event.target.closest('button[data-close-tabs]');
  if (!option) return;
  const ids = tabCloseIds(option.dataset.closeTabs, tabMenuTarget);
  closeTabMenu();
  perform(() => closeTabs(ids));
});
tabMenu.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  event.preventDefault();
  const items = [...tabMenu.querySelectorAll('button:enabled')];
  const next = items.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1);
  items[(next + items.length) % items.length]?.focus();
});
function stepTab(direction) {
  const keys = [...tabs.keys()];
  const index = keys.indexOf(current?.id);
  if (index >= 0 && !busy) selectTab(keys[(index + direction + keys.length) % keys.length], true);
}
$('tabs').addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  stepTab(event.key === 'ArrowRight' ? 1 : -1);
});
$('tabs').addEventListener('wheel', (event) => {
  const bar = event.currentTarget;
  if (event.deltaX || !event.deltaY || bar.scrollWidth <= bar.clientWidth) return;
  event.preventDefault();
  bar.scrollLeft += Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY), 160);
}, { passive: false });
const tabScroller = $('tabs');
const tabsLeft = $('tabs-left');
const tabsRight = $('tabs-right');
function updateTabArrows() {
  if ($('tabbar').hidden) return;
  const gap = Number.parseFloat(getComputedStyle($('tabbar')).gap) || 0;
  const arrowsSize = tabsLeft.hidden ? 0 : tabsLeft.offsetWidth + tabsRight.offsetWidth + 2 * gap;
  const overflow = tabScroller.scrollWidth > tabScroller.clientWidth + arrowsSize + 1;
  tabsLeft.hidden = tabsRight.hidden = !overflow;
  tabsLeft.disabled = tabScroller.scrollLeft <= 1;
  tabsRight.disabled = tabScroller.scrollLeft + tabScroller.clientWidth >= tabScroller.scrollWidth - 1;
}
for (const [button, direction] of [[tabsLeft, -1], [tabsRight, 1]]) {
  button.addEventListener('click', () => tabScroller.scrollBy({ left: direction * tabScroller.clientWidth, behavior: 'smooth' }));
}
tabScroller.addEventListener('scroll', updateTabArrows, { passive: true });
new ResizeObserver(updateTabArrows).observe(tabScroller);
new MutationObserver(updateTabArrows).observe(tabScroller, { childList: true });

const toolbarMenus = ['file', 'view'].map((name) => ({
  button: $(name + '-button'), menu: $(name + '-menu'),
}));
function closeToolbarMenus(restore = false) {
  for (const { button, menu } of toolbarMenus) {
    if (!menu.hidden && restore) button.focus();
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  }
}
for (const { button, menu } of toolbarMenus) {
  button.addEventListener('click', () => {
    const opening = menu.hidden;
    closeToolbarMenus();
    if (!opening) return;
    closeTabMenu();
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    (menu.querySelector('button[aria-pressed="true"]:enabled') || menu.querySelector('button:enabled'))?.focus();
  });
  menu.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const items = [...menu.querySelectorAll('button:enabled')];
    const next = items.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1);
    items[(next + items.length) % items.length]?.focus();
  });
}

document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.toolbar-popover')) closeToolbarMenus();
  formatting.dismissOutside(event.target);
  if (!tabMenu.hidden && !tabMenu.contains(event.target) && !tabOptions.contains(event.target)) closeTabMenu();
  if (!outline.hidden && narrow.matches && !outline.contains(event.target) && !$('outline-button').contains(event.target)) toggleOutline(false, false);
});
document.addEventListener('keydown', (event) => {
  if (dialog.open || about.open || event.isComposing || view.composing) return;
  if (event.key === 'Escape') {
    if (formatting.isOpen()) formatting.close(true);
    else if (!tabMenu.hidden) closeTabMenu(true);
    else if (toolbarMenus.some(({ menu }) => !menu.hidden)) closeToolbarMenus(true);
    else if (!outline.hidden && narrow.matches) toggleOutline(false, true);
    return;
  }
  if (event.key === 'Tab' && event.ctrlKey && tabs.size > 1) {
    event.preventDefault();
    stepTab(event.shiftKey ? -1 : 1);
  } else if (event.key === 'F2' && !event.repeat && current) {
    event.preventDefault();
    setMode(mode === 'read' ? lastEdit : 'read');
  } else if (event.ctrlKey && !event.altKey) {
    if (event.key.toLowerCase() === 'n' && !event.shiftKey) {
      event.preventDefault();
      newFile();
    } else if (event.key.toLowerCase() === 'o' && !event.shiftKey) {
      event.preventDefault();
      openFile();
    } else if (event.key.toLowerCase() === 's') {
      event.preventDefault();
      perform(() => save(event.shiftKey));
    } else if (event.key.toLowerCase() === 'w' && current && !event.shiftKey) {
      event.preventDefault();
      perform(() => closeTabs([current.id]));
    }
  }
});
article.addEventListener('click', (event) => {
  const link = event.target.closest('a[data-link]');
  if (!link) return;
  event.preventDefault();
  const value = link.dataset.link;
  if (value.startsWith('#')) {
    const heading = headings.find((entry) => entry.id === value.slice(1));
    if (heading) jumpPreview(heading.line, heading.id);
  } else if (event.isTrusted) api().OpenExternal(value);
});
preview.addEventListener('scroll', () => activeHeading(), { passive: true });
for (const button of modeButtons) button.addEventListener('click', () => {
  closeToolbarMenus(true);
  setMode(button.dataset.mode);
});
$('new').addEventListener('click', () => { closeToolbarMenus(); newFile(); });
$('open').addEventListener('click', () => { closeToolbarMenus(); openFile(); });
$('empty-open').addEventListener('click', openFile);
$('save').addEventListener('click', () => { closeToolbarMenus(); perform(() => save()); });
$('save-as').addEventListener('click', () => { closeToolbarMenus(); perform(() => save(true)); });
$('format-save').addEventListener('click', () => perform(() => save()));
$('outline-button').addEventListener('click', () => toggleOutline(outline.hidden, true));

if (window.runtime && window.go?.main?.App) {
  const runtime = window.runtime;
  const confirmClose = async () => {
    closeTabMenu();
    for (const tab of tabs.values()) if (!await mayDiscard(tab)) return false;
    return true;
  };
  const closeWindow = () => perform(async () => {
    about.close();
    if (await confirmClose()) await api().CloseWindow();
  });
  installAbout($, api(), runtime, async () => {
    let failure;
    let started = false;
    await perform(async () => {
      if (!await confirmClose()) return;
      try {
        await api().InstallUpdate();
        started = true;
      } catch (reason) { failure = reason; }
    });
    if (failure) throw failure;
    return started;
  });
  const maximize = $('window-maximize');
  const toggleMaximized = () => runtime.WindowToggleMaximise();
  let stateRequest = 0;
  async function updateMaximizeButton() {
    const request = ++stateRequest;
    const maximized = await runtime.WindowIsMaximised();
    if (request !== stateRequest) return;
    maximize.title = maximized ? '还原窗口' : '最大化';
    maximize.setAttribute('aria-label', maximize.title);
    maximize.querySelector('path').setAttribute('d', paths[maximized ? 'restore' : 'maximize']);
  }

  for (const button of document.querySelectorAll('.window-actions button')) button.disabled = false;
  $('window-minimize').addEventListener('click', () => runtime.WindowMinimise());
  $('window-close').addEventListener('click', closeWindow);
  maximize.addEventListener('click', toggleMaximized);
  $('titlebar').addEventListener('dblclick', (event) => {
    if (event.button === 0 && !event.target.closest('button')) toggleMaximized();
  });
  window.addEventListener('resize', updateMaximizeButton);
  window.addEventListener('focus', updateMaximizeButton);
  updateMaximizeButton();
  runtime.EventsOn('mdreader:incoming', drain);
  runtime.EventsOn('mdreader:drop-empty', () => feedback('请拖入 .md 或 .markdown 文件。', true));
  runtime.OnFileDrop(() => {});
  runtime.EventsOn('mdreader:close', closeWindow);
  drain();
} else {
  feedback('请通过 MdReader 桌面应用打开文档。', true);
}
