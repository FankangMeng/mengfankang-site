import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import type { APIContext } from 'astro';

export async function GET(context: APIContext) {
  const essays = (await getCollection('essays')).sort(
    (a, b) => b.data.date.getTime() - a.data.date.getTime()
  );

  return rss({
    title: '孟凡康 · 再创丨Regenesis',
    description:
      '机器，正在生物化；而生物，正在工程化。记录合成生物学、人工智能与深空生命工程的长期思考。',
    site: context.site ?? 'https://mengfankang.com',
    xmlns: {
      atom: 'http://www.w3.org/2005/Atom',
    },
    customData: `<language>zh-cn</language><atom:link href="https://mengfankang.com/rss.xml" rel="self" type="application/rss+xml" />`,
    items: essays.map((essay) => ({
      title: essay.data.title,
      pubDate: essay.data.date,
      description: essay.data.summary,
      link: `/essays/${essay.id}/`,
      categories: [essay.data.category, ...essay.data.tags],
      author: essay.data.author,
    })),
  });
}
