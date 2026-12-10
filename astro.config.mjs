import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import mdx from '@astrojs/mdx';
import remarkMath from 'remark-math';
import remarkCjkFriendly from 'remark-cjk-friendly';
import rehypeKatex from 'rehype-katex';
import remarkDetectMath from './src/lib/remark-detect-math.mjs';
import rehypeArticleKit from './src/lib/rehype-article-kit.mjs';
import rehypeLangParts from './src/lib/rehype-lang-parts.mjs';

export default defineConfig({
  site: 'https://mengfankang.com',
  integrations: [mdx(), sitemap()],
  markdown: {
    remarkRehype: {
      footnoteLabel: '来源',
      footnoteBackLabel: (referenceIndex, rereferenceIndex) =>
        `返回正文脚注 ${referenceIndex + 1}${rereferenceIndex > 1 ? `（第 ${rereferenceIndex} 处引用）` : ''}`,
    },
    // remarkCjkFriendly：让紧挨中文标点的 **加粗** 能被识别（CommonMark 默认不认）。
    remarkPlugins: [remarkMath, remarkDetectMath, remarkCjkFriendly],
    // rehypeArticleKit：VI 2.0 文内元素（小节密码子标号、密码子分隔线），只作用于 .md 文章。
    // rehypeLangParts：为纯英文段落、引用块与参考文献条目自动补齐 lang="en"（作用于 .md 与 .mdx）。
    rehypePlugins: [rehypeKatex, rehypeArticleKit, rehypeLangParts],
    shikiConfig: {
      theme: 'github-light',
    },
  },
  vite: {
    build: {
      // Keep bundled <script> chunks as external /_astro/*.js modules so strict CSP
      // `script-src 'self'` never blocks small scripts or triggers ClientRouter's
      // `data:application/javascript,` inline-module fallback.
      assetsInlineLimit: (filePath) => (filePath.endsWith('.js') ? false : undefined),
    },
  },
});
