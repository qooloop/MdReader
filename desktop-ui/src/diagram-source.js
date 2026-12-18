export const diagramLimit = 12000;

export class DiagramSourceError extends Error {}

export function flowchartSource(source) {
  if (source.length > diagramLimit) {
    throw new DiagramSourceError('流程图过长，请拆成多个图块。');
  }
  let graph = source.replaceAll('\r\n', '\n').trim();
  // The document can describe the graph, while settings come from the application.
  if (/^---[ \t]*(?:\n|$)/.test(graph)) {
    const frontmatter = graph.match(/^---[ \t]*\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$)/);
    if (!frontmatter) throw new DiagramSourceError('图表配置缺少结束的 ---。');
    graph = graph.slice(frontmatter[0].length);
  }
  graph = graph
    .replace(/^[ \t]*%%\{[\s\S]*?\}%%[ \t]*$/gm, '')
    .replace(/^[ \t]*%%(?!\{)[^\n]*$/gm, '')
    .trim();
  if (/%%\{/.test(graph)) {
    throw new DiagramSourceError('图表配置指令未完整结束，或未单独成行。');
  }
  if (!/^(?:flowchart|graph)\b/i.test(graph)) {
    throw new DiagramSourceError('请用 flowchart 或 graph 声明 Mermaid 流程图。');
  }
  const labels = graph.replace(/<\/?br\s*\/?>/gi, '');
  if (/<\/?[a-z!]/i.test(labels) || /@\{[^}]*\b(?:img|icon)\s*:|\burl\s*\(/i.test(graph)) {
    throw new DiagramSourceError('图内图片、HTML 或外部样式无法使用。标签换行可用 <br/>。');
  }
  return graph;
}
