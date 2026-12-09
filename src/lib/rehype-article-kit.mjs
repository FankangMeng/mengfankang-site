/**
 * VI 2.0 文内固定元素（画板 05）：把文章当一段序列来排。
 *   - 每个正文二级标题前插入小节标号：第一节「ATG 01」（起始密码子），之后「§ 02」……
 *     标题本身已带编号（如「01 …」「第一部分」）时只放密码子标签，不重复数字。
 *     参考文献、致谢等收尾标题不编号。标号是标题前的独立元素，不改动标题文字和锚点。
 *   - 正文里的分隔线 <hr> 换成密码子分隔（三条一组，中间一组红）。
 * 只处理普通版式的 .md 文章；专题版式（.mdx）有自己的版式规则，跳过。
 */
const SKIP_TITLES = /^(参考文献|参考资料|参考|references?|致谢|注释|来源|延伸阅读)/i;
const NUMBERED = /^\s*(\d{1,2}[\s.、．:：]|[0-9０-９]{2}\b|第[一二三四五六七八九十0-9]+[部章节篇]|[一二三四五六七八九十]+[、.．]|part\s*\d)/i;

function textOf(node) {
  if (node.type === 'text') return node.value;
  return (node.children || []).map(textOf).join('');
}

const span = (className, value) => ({
  type: 'element',
  tagName: 'span',
  properties: { className: [className] },
  children: [{ type: 'text', value }],
});

export default function rehypeArticleKit() {
  return (tree, file) => {
    const path = String(file.path || file.history?.[0] || '');
    if (path.endsWith('.mdx')) return;

    let n = 0;
    const out = [];
    for (const node of tree.children) {
      if (node.type === 'element' && node.tagName === 'h2') {
        const title = textOf(node).trim();
        if (!SKIP_TITLES.test(title)) {
          n += 1;
          const parts = [span('sec-codon', n === 1 ? 'ATG' : '§')];
          if (!NUMBERED.test(title)) parts.push(span('sec-num', String(n).padStart(2, '0')));
          out.push({
            type: 'element',
            tagName: 'div',
            properties: { className: ['sec-mark', n === 1 ? 'sec-mark--start' : 'sec-mark--next'], ariaHidden: 'true' },
            children: parts,
          });
        }
      }
      if (node.type === 'element' && node.tagName === 'hr') {
        node.properties = { ...(node.properties || {}), className: ['codon-rule'] };
      }
      if (node.type === 'element' && node.tagName === 'p' && Array.isArray(node.children)) {
        const meaningful = node.children.filter(
          (child) => !(child.type === 'text' && !child.value.trim())
        );
        if (
          meaningful.length > 0 &&
          meaningful.every((child) => child.type === 'element' && child.tagName === 'img')
        ) {
          node.children = meaningful.map((imgNode) => {
            const alt = String(imgNode.properties?.alt || '').trim();
            return {
              type: 'element',
              tagName: 'button',
              properties: {
                type: 'button',
                className: ['figure-zoom-trigger'],
                ariaLabel: alt ? `放大查看插图：${alt}` : '放大查看插图',
              },
              children: [imgNode],
            };
          });
        }
      }
      out.push(node);
    }
    tree.children = out;
  };
}
