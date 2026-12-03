import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import mdx from '@astrojs/mdx';
import remarkMath from 'remark-math';
import remarkCjkFriendly from 'remark-cjk-friendly';
import rehypeKatex from 'rehype-katex';

export default defineConfig({
  site: 'https://mengfankang.com',
  integrations: [mdx(), sitemap()],
  markdown: {
    remarkRehype: { footnoteLabel: '来源', footnoteBackLabel: '返回正文' },
    // remarkCjkFriendly：让紧挨中文标点的 **加粗** 能被识别（CommonMark 默认不认）。
    remarkPlugins: [remarkMath, remarkCjkFriendly],
    rehypePlugins: [rehypeKatex],
    shikiConfig: {
      theme: 'github-light',
    },
  },
});
