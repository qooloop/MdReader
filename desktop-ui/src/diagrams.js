import { DiagramSourceError, diagramLimit, flowchartSource } from './diagram-source.js';

const cache = new Map();
const palettes = {
  light: { background: '#ffffff', primaryColor: '#eaf2fb', primaryTextColor: '#223a54',
    primaryBorderColor: '#7393b3', lineColor: '#5e7893', clusterBorder: '#b3c1cf',
    edgeLabelBackground: '#ffffff', textColor: '#344457', titleColor: '#49586b' },
  dark: { background: '#252525', primaryColor: '#26394b', primaryTextColor: '#e7edf4',
    primaryBorderColor: '#658bac', lineColor: '#9ab4ce', clusterBorder: '#576474',
    edgeLabelBackground: '#252525', textColor: '#d0dce8', titleColor: '#cbd6e3', darkMode: true },
};
let engine;
let work = Promise.resolve();
let sequence = 0;
const externalCSS = (css) => /@import/i.test(css) || [...css.matchAll(/url\(([^)]*)\)/gi)].some(([, value]) => {
  const target = value.trim().replace(/^(['"])(.*)\1$/, '$2');
  return !/^#[\w:.-]+$/.test(target);
});
const safeSVG = (svg) => {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  if (root.localName !== 'svg' || root.querySelector('parsererror, script, foreignObject, image, iframe, animate, set')) {
    throw new Error('图表含有不支持的元素');
  }
  for (const link of root.querySelectorAll('a')) link.replaceWith(...link.childNodes);
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const { name, value } of element.attributes) {
      if (/^on/i.test(name) || (/(?:^|:)href$/i.test(name) && !value.startsWith('#')) || externalCSS(value)) {
        throw new Error('图表含有不支持的链接');
      }
    }
  }
  if ([...root.querySelectorAll('style')].some((node) => externalCSS(node.textContent))) {
    throw new Error('图表含有外部资源');
  }
  for (const frame of root.querySelectorAll('.cluster > :is(rect, path, polygon)')) {
    frame.style.setProperty('fill', 'none', 'important');
  }
  const width = Number(root.getAttribute('viewBox')?.trim().split(/\s+/)[2]);
  if (!Number.isFinite(width) || width <= 0) throw new Error('图表尺寸无效');
  return { svg: new XMLSerializer().serializeToString(root), width: Math.min(8000, Math.ceil(width)) };
};

function draw(source, theme) {
  const cacheKey = theme + '\n' + source;
  if (cache.has(cacheKey)) return cache.get(cacheKey);
  const result = work.then(async () => {
    const graph = flowchartSource(source);
    const mermaid = await (engine ??= import('mermaid').then((module) => module.default).catch((cause) => {
      throw new DiagramSourceError('本地图表引擎加载失败。', { cause });
    }));
    mermaid.initialize({
      startOnLoad: false, securityLevel: 'strict', theme: 'base', suppressErrorRendering: true, logLevel: 'fatal',
      maxTextSize: diagramLimit, maxEdges: 150, htmlLabels: false, flowchart: { htmlLabels: false },
      themeVariables: { ...palettes[theme], clusterBkg: 'transparent', dropShadow: 'none',
        fontSize: '13px', fontFamily: 'Segoe UI, Microsoft YaHei UI, sans-serif' },
      secure: ['secure', 'startOnLoad', 'securityLevel', 'maxTextSize', 'maxEdges', 'htmlLabels', 'flowchart', 'theme', 'themeVariables'],
    });
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;pointer-events:none';
    host.setAttribute('aria-hidden', 'true');
    document.body.append(host);
    try {
      return safeSVG((await mermaid.render('mdreader-graph-' + (++sequence), graph, host)).svg);
    } finally {
      host.remove();
    }
  });
  work = result.catch(() => {});
  cache.set(cacheKey, result);
  if (cache.size > 32) cache.delete(cache.keys().next().value);
  return result;
}

export function attachDiagrams(article, scroller, theme, valid) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const { target } = entry;
      observer.unobserve(target);
      if (!valid()) continue;
      const source = target.diagramSource;
      const plot = target.querySelector('.mermaid-plot');
      draw(source, theme).then(({ svg, width }) => {
        if (!valid() || !target.isConnected) return;
        const image = document.createElement('img');
        image.alt = 'Mermaid 流程图';
        image.width = width;
        image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        plot.replaceChildren(image);
      }).catch((reason) => {
        if (!valid() || !target.isConnected) return;
        const note = document.createElement('div');
        const hint = document.createElement('p');
        note.textContent = '此图暂未渲染';
        hint.className = 'mermaid-hint';
        hint.textContent = reason instanceof DiagramSourceError
          ? reason.message : '请检查流程图语法、标签和图块大小。';
        plot.replaceChildren(note, hint);
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        const code = document.createElement('pre');
        summary.textContent = '查看源码';
        code.textContent = source;
        details.append(summary, code);
        target.append(details);
      });
    }
  }, { root: scroller, rootMargin: '200px' });
  for (const code of article.querySelectorAll('pre > code.language-mermaid')) {
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption');
    const plot = document.createElement('div');
    figure.className = 'mermaid-card';
    figure.diagramSource = code.textContent;
    caption.textContent = 'Mermaid';
    plot.className = 'mermaid-plot';
    plot.tabIndex = 0;
    plot.textContent = '正在渲染…';
    figure.append(caption, plot);
    code.parentElement.replaceWith(figure);
    observer.observe(figure);
  }
  return () => observer.disconnect();
}
