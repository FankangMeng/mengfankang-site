import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import mdx from '@astrojs/mdx';
import remarkMath from 'remark-math';
import remarkCjkFriendly from 'remark-cjk-friendly';
import rehypeKatex from 'rehype-katex';
import remarkDetectMath from './src/lib/remark-detect-math.mjs';
import rehypeArticleKit from './src/lib/rehype-article-kit.mjs';

export default defineConfig({
  site: 'https://mengfankang.com',
  integrations: [mdx(), sitemap()],
  markdown: {
    remarkRehype: { footnoteLabel: '来源', footnoteBackLabel: '返回正文' },
    // remarkCjkFriendly：让紧挨中文标点的 **加粗** 能被识别（CommonMark 默认不认）。
    remarkPlugins: [remarkMath, remarkDetectMath, remarkCjkFriendly],
    // rehypeArticleKit：VI 2.0 文内元素（小节密码子标号、密码子分隔线），只作用于 .md 文章。
    rehypePlugins: [rehypeKatex, rehypeArticleKit],
    shikiConfig: {
      theme: 'github-light',
    },
  },
  vite: {
    build: {
      // Keep bundled <script> chunks and font files as external /_astro/* assets so strict CSP
      // (`script-src 'self'`, `font-src 'self'`) never blocks small scripts/fonts or triggers
      // ClientRouter's `data:application/javascript,` inline-module fallback.
      assetsInlineLimit: (filePath) => (/\.(js|woff2?|ttf)$/.test(filePath) ? false : undefined),
    },
  },
});
