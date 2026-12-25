import { prepareDiagram, renderDiagram } from './diagrams.js';
import { renderMath } from './math.js';

const resources = 'img[data-image], [data-math], .mermaid-card';

export function createPreview(article, scroller, initialTheme) {
  let theme = initialTheme;
  let imagePath;
  const sourceBlocks = new WeakMap();
  const template = document.createElement('template');
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !article.contains(target)) continue;
      observer.unobserve(target);
      const valid = () => article.contains(target);
      if (target.dataset.image) {
        target.onerror = () => {
          if (!valid()) return;
          const text = document.createElement('span');
          text.className = 'image-missing';
          text.textContent = target.alt ? '图片未加载：' + target.alt : '图片未加载';
          target.replaceWith(text);
        };
        target.src = imagePath + target.dataset.image;
      } else if (target.dataset.math) {
        renderMath(target, valid);
      } else {
        const appearance = theme;
        renderDiagram(target, appearance, () => valid() && theme === appearance);
      }
    }
  }, { root: scroller, rootMargin: '240px' });

  function patch(from, count, blocks) {
    const existing = article.children;
    const before = existing[from + count] ?? null;
    for (let i = 0; i < count; i++) {
      const node = existing[from];
      for (const target of node.querySelectorAll(resources)) observer.unobserve(target);
      node.remove();
    }
    if (blocks.length) {
      template.innerHTML = blocks.map(({ html, table }) =>
        `<div class="md-block${table ? ' table-scroll' : ''}">${html}</div>`).join('');
      const fragment = template.content;
      blocks.forEach((block, i) => sourceBlocks.set(fragment.children[i], block));
      for (const code of fragment.querySelectorAll('pre > code.language-mermaid')) prepareDiagram(code);
      for (const node of fragment.querySelectorAll('pre, .table-scroll')) node.tabIndex = 0;
      for (const node of fragment.querySelectorAll('input[type="checkbox"]')) node.disabled = true;
      for (const target of fragment.querySelectorAll(resources)) {
        if (target.dataset.image) target.closest('.md-block').classList.add('image-scroll');
        observer.observe(target);
      }
      article.insertBefore(fragment, before);
    }
    article.classList.toggle('virtual-preview', existing.length >= 400);
  }

  function blockAtViewport(distance) {
    const top = scroller.getBoundingClientRect().top + distance;
    const blocks = article.children;
    let low = 0;
    let high = blocks.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (blocks[mid].getBoundingClientRect().bottom > top) high = mid;
      else low = mid + 1;
    }
    return blocks[Math.min(low, blocks.length - 1)];
  }

  function blockAtLine(line) {
    const blocks = article.children;
    let low = 0;
    let high = blocks.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (sourceBlocks.get(blocks[mid]).line <= line) low = mid + 1;
      else high = mid;
    }
    return blocks[low - 1];
  }

  return {
    patch,
    lineAtViewport: (distance) => sourceBlocks.get(blockAtViewport(distance))?.line ?? null,
    captureScroll() {
      const scroll = { top: scroller.scrollTop, left: scroller.scrollLeft };
      if (scroll.top && article.classList.contains('virtual-preview')) {
        const block = blockAtViewport(6);
        scroll.line = sourceBlocks.get(block)?.line;
        if (block) scroll.offset = block.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      }
      return scroll;
    },
    restoreScroll(scroll) {
      scroller.scrollTo(scroll);
      const block = scroll.line && blockAtLine(scroll.line);
      if (block) scroller.scrollTop += block.getBoundingClientRect().top - scroller.getBoundingClientRect().top - scroll.offset;
    },
    sourceLine(element) {
      const block = sourceBlocks.get(element?.closest('.md-block'));
      return block ? block.line + Number(element.closest('[data-line-offset]')?.dataset.lineOffset ?? 0) : null;
    },
    show(id, version, blocks) {
      observer.disconnect();
      observer.takeRecords();
      imagePath = `/document-image/${id}/${version}/`;
      article.replaceChildren();
      patch(0, 0, blocks);
    },
    setTheme(next) {
      theme = next;
      for (const figure of article.querySelectorAll('.mermaid-card')) {
        observer.unobserve(figure);
        observer.observe(figure);
      }
    },
    jump(line, id) {
      if (!line || scroller.hidden) return;
      const heading = id && article.querySelector(`[id="${CSS.escape(id)}"]`);
      const block = heading?.closest('.md-block') || blockAtLine(line);
      const top = scroller.getBoundingClientRect().top + 18;
      if (block) scroller.scrollTop += block.getBoundingClientRect().top - top;
      if (heading) scroller.scrollTop += heading.getBoundingClientRect().top - top;
    },
  };
}
