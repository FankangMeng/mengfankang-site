/**
 * Remark plugin that inspects the mdast tree after `remark-math` and sets
 * `file.data.astro.frontmatter.hasMath` to `true` only when `math` or
 * `inlineMath` nodes are present.
 */
function hasMathNode(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'math' || node.type === 'inlineMath') return true;
  if (Array.isArray(node.children)) {
    return node.children.some(hasMathNode);
  }
  return false;
}

export default function remarkDetectMath() {
  return (tree, file) => {
    const hasMath = hasMathNode(tree);
    file.data = file.data || {};
    file.data.astro = file.data.astro || {};
    file.data.astro.frontmatter = file.data.astro.frontmatter || {};
    file.data.astro.frontmatter.hasMath = hasMath;
  };
}
