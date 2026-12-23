import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const essays = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/essays' }),
  schema: z.object({
    idCode: z.string(),
    title: z.string(),
    subtitle: z.string().optional(),
    date: z.coerce.date(),
    /** 科幻小说：故事里的日期（YYYY-MM-DD），页头日期块用它代替发布日期。 */
    storyDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    category: z.enum(['深度专题', '科技评论', '前沿进展', '人物史话', '随笔与演讲', '科幻小说']),
    origin: z.enum(['原创', '资料整理', '译介摘录']).default('原创'),
    tags: z.array(z.string()),
    summary: z.string(),
    series: z.string().optional(),
    featured: z.boolean().default(false),
    readingMinutes: z.number().optional(),
    sourceUrl: z
      .string()
      .url()
      .refine(
        (val) => {
          try {
            const { protocol } = new URL(val);
            return protocol === 'http:' || protocol === 'https:';
          } catch {
            return false;
          }
        },
        { message: 'sourceUrl must use http:// or https:// protocol' }
      )
      .optional(),
    coverImage: z.string().optional(),
    author: z.string().default('孟凡康'),
    /** 'feature'：居中专题版式，带通栏题图与可交互插图。不能叫 layout：MDX 会把它当成布局组件路径。 */
    presentation: z.enum(['classic', 'feature']).default('classic'),
    hero: z
      .object({
        wide: z.string(),
        tall: z.string(),
        alt: z.string(),
        caption: z.string().optional(),
      })
      .optional(),
  }),
});

export const collections = { essays };
