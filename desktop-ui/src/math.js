let engine;

export async function renderMath(article, valid) {
  const elements = [...article.querySelectorAll('[data-math]')];
  if (!elements.length) return;
  try {
    const katex = await (engine ??= import('katex').then((module) => module.default));
    if (!valid()) return;
    for (const element of elements) {
      const source = element.textContent;
      if (source.length > 5000) continue;
      try {
        katex.render(source.trim(), element, {
          displayMode: element.dataset.math === 'block', trust: false,
          maxExpand: 350, maxSize: 20, strict: 'ignore',
        });
      } catch {
        element.textContent = source;
        element.title = '公式语法有误';
      }
    }
  } catch {
    // The Markdown-rendered formula text remains available if loading fails.
  }
}
