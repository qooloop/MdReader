const cache = new Map();
let bytes = 0;
let engine;

export async function renderMath(element, valid) {
  const source = element.textContent;
  if (source.length > 5000) return;
  try {
    const katex = await (engine ??= Promise.all([
      import('katex').then((module) => module.default),
      new Promise((resolve, reject) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'katex.css';
        link.onload = resolve;
        link.onerror = reject;
        document.head.append(link);
      }),
    ]).then(([renderer]) => renderer));
    if (!valid()) return;
    const displayMode = element.dataset.math === 'block';
    const key = element.dataset.math + '\n' + source.trim();
    let html = cache.get(key);
    if (html !== undefined) {
      cache.delete(key);
      bytes -= html.length + key.length;
    }
    else html = katex.renderToString(source.trim(), {
      displayMode, trust: false, maxExpand: 350, maxSize: 20, strict: 'ignore',
    });
    if (html.length + key.length <= 128 * 1024) {
      // A hit is moved to the end without increasing the total cache size.
      const size = html.length + key.length;
      cache.set(key, html);
      bytes += size;
      while (cache.size > 128 || bytes > 512 * 1024) {
        const oldest = cache.keys().next().value;
        bytes -= oldest.length + cache.get(oldest).length;
        cache.delete(oldest);
      }
    }
    element.innerHTML = html;
  } catch {
    if (valid()) element.title = '公式暂未渲染';
  }
}
