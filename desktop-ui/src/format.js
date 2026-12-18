const inline = { bold: '**', italic: '*', strike: '~~', code: '`' };
const tags = { sup: 'sup', sub: 'sub', kbd: 'kbd', mark: 'mark' };
const clearPairs = [
  ['**', '**'], ['__', '__'], ['~~', '~~'], ['`', '`'], ['*', '*'], ['_', '_'],
  ...Object.values(tags).map((tag) => [`<${tag}>`, `</${tag}>`]),
];
const templates = {
  link: ['[链接文字](https://example.com)', '链接文字', false],
  rule: ['---', '', true],
  table: ['| 列名 | 列名 |\n| --- | --- |\n| 内容 | 内容 |', '列名', true],
  fence: ['```text\n代码\n```', 'text', true],
  mermaid: ['```mermaid\nflowchart LR\n    A["开始"] --> B["完成"]\n```', '开始', true],
};
const linePrefix = /^(?:#{1,6}[ \t]+|>[ \t]?|[-+*][ \t]+(?:\[[ xX]\][ \t]+)?|\d+[.)][ \t]+)/;

export function formatChange(command, text, from, to) {
  const selected = text.slice(from, to);
  function replace(start, end, insert, anchor = insert.length, head = anchor) {
    return { changes: { from: start, to: end, insert }, selection: { anchor: start + anchor, head: start + head } };
  }
  function template(value, placeholder, block) {
    const lead = text.slice(0, from);
    const tail = text.slice(to);
    const before = block && lead && !lead.endsWith('\n\n') ? (lead.endsWith('\n') ? '\n' : '\n\n') : '';
    const after = block && tail && !tail.startsWith('\n\n') ? (tail.startsWith('\n') ? '\n' : '\n\n') : '';
    const start = placeholder ? value.indexOf(placeholder) : value.length;
    return replace(from, to, before + value + after, before.length + start, before.length + start + placeholder.length);
  }
  if (command === 'clear') {
    if (!selected) return null;
    let start = from;
    let end = to;
    for (const [open, close] of clearPairs) {
      if (start >= open.length && text.slice(start - open.length, start) === open && text.slice(end, end + close.length) === close) {
        start -= open.length;
        end += close.length;
      }
    }
    let value = text.slice(start, end).replace(/!?\[([^\]\n]+)\]\([^()\n]*\)/g, '$1');
    for (const pattern of [/\*\*([^*\n]+)\*\*/g, /__([^_\n]+)__/g, /~~([^~\n]+)~~/g,
      /`([^`\n]+)`/g, /\*([^*\n]+)\*/g, /_([^_\n]+)_/g]) {
      value = value.replace(pattern, '$1');
    }
    value = value.replace(/<(sup|sub|kbd|mark)>([^\n]*?)<\/\1>/gi, '$2');
    value = value.split('\n').map((line, i) =>
      i || !start || text[start - 1] === '\n' ? line.replace(linePrefix, '') : line).join('\n');
    return replace(start, end, value, 0, value.length);
  }
  if (command in tags) {
    const tag = tags[command];
    const open = `<${tag}>`;
    const close = `</${tag}>`;
    if (from >= open.length && text.slice(from - open.length, from) === open && text.slice(to, to + close.length) === close) {
      return replace(from - open.length, to + close.length, selected, 0, selected.length);
    }
    if (selected.startsWith(open) && selected.endsWith(close)) {
      const text = selected.slice(open.length, -close.length);
      return replace(from, to, text, 0, text.length);
    }
    return replace(from, to, open + selected + close, open.length, open.length + selected.length);
  }
  if (command === 'image') {
    const label = (selected || '图片说明').replaceAll('[', '\\[').replaceAll(']', '\\]').replaceAll('\n', ' ');
    const imagePath = 'assets/image.png';
    const start = label.length + 4;
    return replace(from, to, `![${label}](${imagePath})`, start, start + imagePath.length);
  }
  if (command === 'mathInline' || command === 'mathBlock') {
    const block = command === 'mathBlock';
    const formula = selected.trim() || 'E = mc^2';
    return template(block ? `$$\n${formula}\n$$` : `$${formula}$`, formula, block);
  }
  if (command in inline) {
    let mark = inline[command];
    if (command === 'code') {
      const runs = selected.match(/`+/g) || [];
      if (runs.length && !(selected.startsWith('`') && selected.endsWith('`'))) {
        mark = '`'.repeat(Math.max(...runs.map((run) => run.length)) + 1);
      }
    }
    const wrapped = selected.length > mark.length * 2 && selected.startsWith(mark) && selected.endsWith(mark);
    const partial = command === 'italic' && (selected.startsWith('**') || selected.endsWith('**'));
    if (wrapped && !partial) {
      const unwrapped = selected.slice(mark.length, -mark.length);
      return replace(from, to, unwrapped, 0, unwrapped.length);
    }
    const outside = text.slice(Math.max(0, from - mark.length), from) === mark && text.slice(to, to + mark.length) === mark;
    const boldOutside = command === 'italic' && (text[from - 2] === '*' || text[to + 1] === '*');
    if (outside && !boldOutside) {
      return replace(from - mark.length, to + mark.length, selected, 0, selected.length);
    }
    return replace(from, to, mark + selected + mark, mark.length, mark.length + selected.length);
  }
  if (command === 'link' && selected) {
    const label = selected.replaceAll('[', '\\[').replaceAll(']', '\\]').replaceAll('\n', ' ');
    const url = 'https://example.com';
    return replace(from, to, `[${label}](${url})`, label.length + 3, label.length + 3 + url.length);
  }
  if (command in templates) {
    return template(...templates[command]);
  }
  const start = from === 0 ? 0 : text.lastIndexOf('\n', from - 1) + 1;
  const final = to > from && text[to - 1] === '\n' ? to - 1 : to;
  const next = text.indexOf('\n', final);
  const end = next < 0 ? text.length : next;
  const lines = text.slice(start, end).split('\n');
  const prefix = {
    h1: () => '# ', h2: () => '## ', h3: () => '### ', h4: () => '#### ', h5: () => '##### ', h6: () => '###### ',
    quote: () => '> ', ul: () => '- ', ol: (index) => `${index + 1}. `, task: () => '- [ ] ',
  }[command];
  if (!prefix) return null;
  const updated = lines.map((line, index) => {
    const indentation = line.match(/^[ \t]*/)[0];
    const rest = line.slice(indentation.length);
    if (!rest && lines.length > 1) return line;
    const mark = command === 'task' && /^[-+*]\s+\[[xX]\]/.test(rest) ? '- [x] ' : prefix(index);
    return indentation + mark + rest.replace(linePrefix, '');
  }).join('\n');
  return replace(start, end, updated, from === to ? updated.length : 0, updated.length);
}

export const toolbarGroups = [
  [['bold', '粗体', 'B'], ['italic', '斜体', 'I']],
  [['h1', '一级标题', 'H1'], ['h2', '二级标题', 'H2'], ['h3', '三级标题', 'H3']],
  [['link', '链接'], ['code', '行内代码'], ['quote', '引用']],
  [['ul', '无序列表'], ['ol', '有序列表']],
  [['rule', '分割线'], ['table', '表格']],
];

export const moreGroups = [
  ['历史', [['undo', '撤销'], ['redo', '重做'], ['clear', '清除选区格式']]],
  ['文本', [['strike', '删除线'], ['image', '插入图片']]],
  ['标题', [['h4', '四级标题', 'H4'], ['h5', '五级标题', 'H5'], ['h6', '六级标题', 'H6']]],
  ['段落与列表', [['task', '任务列表'], ['fence', '代码块']]],
  ['公式与图表', [['mathInline', '行内公式', '∑'], ['mathBlock', '块级公式', 'ƒ'], ['mermaid', 'Mermaid 流程图']]],
  ['行内标记', [['sup', '上标', 'x²'], ['sub', '下标', 'x₂'], ['kbd', '键盘按键'], ['mark', '高亮']]],
  ['插入', [['emoji', '表情'], ['kaomoji', '颜文字', '☺']]],
];

export const insertChoices = {
  emoji: [['🙂', '微笑'], ['🎉', '庆祝'], ['✅', '勾选'], ['💡', '灵感'], ['📌', '图钉'], ['⭐', '星标'], ['👍', '点赞'], ['❗', '感叹号']],
  kaomoji: [['(＾▽＾)', '开心'], ['(•‿•)', '微笑'], ['(⌒‿⌒)', '喜悦'], ['(・_・)', '平静'], ['(o^^o)', '害羞'], ['(╯°□°)╯', '惊讶']],
};
