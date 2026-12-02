import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const essays = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/essays' }),
  schema: z.object({
    idCode: z.string(),
    title: z.string(),
    subtitle: z.string().optional(),
    date: z.coerce.date(),
    category: z.enum(['深度专题', '科技评论', '前沿进展', '人物史话', '随笔与演讲']),
    tags: z.array(z.string()),
    summary: z.string(),
    series: z.string().optional(),
    featured: z.boolean().default(false),
    readingMinutes: z.number().optional(),
    sourceUrl: z.string().url().optional(),
    coverImage: z.string().optional(),
    author: z.string().default('孟凡康'),
  }),
});

export const collections = { essays };
