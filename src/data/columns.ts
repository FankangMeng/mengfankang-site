/**
 * 栏目（文章分类）的视觉设定，来自 VI 2.0 画板 04「栏目头图」与 02「标志系统」。
 * 每个栏目对应标志线的一种读法（variant）、一个页头底色（theme）和日期块顶部的色带（cap）。
 * 红色表示生物，蓝色表示机器/评论；红底页头上，红色元素改为墨色。
 */
export type GlyphVariant = 'helix' | 'neural' | 'peptide' | 'base' | 'signal' | 'trajectory';
export type ColumnTheme = 'paper' | 'ink' | 'red' | 'stone';

export interface Column {
  en: string;
  variant: GlyphVariant;
  variantLabel: string;
  theme: ColumnTheme;
  cap: string;
  blurb: string;
}

export const COLUMNS: Record<string, Column> = {
  深度专题: {
    en: 'LONGFORM',
    variant: 'peptide',
    variantLabel: '串珠 PEPTIDE',
    theme: 'red',
    cap: '#0d0b0b',
    blurb: '系列长文与可交互专题',
  },
  前沿进展: {
    en: 'FRONTIER',
    variant: 'helix',
    variantLabel: '双链 HELIX',
    theme: 'paper',
    cap: '#e7141b',
    blurb: '新论文与新工具的解读',
  },
  科技评论: {
    en: 'REVIEW',
    variant: 'neural',
    variantLabel: '神经 NEURAL',
    theme: 'ink',
    cap: '#2b5ce6',
    blurb: '产业、AI 与研究方法的评论',
  },
  人物史话: {
    en: 'PEOPLE',
    variant: 'base',
    variantLabel: '基础 BASE',
    theme: 'stone',
    cap: '#e7141b',
    blurb: '学科先驱与他们的问题',
  },
  随笔与演讲: {
    en: 'ESSAYS & TALKS',
    variant: 'signal',
    variantLabel: '信号 SIGNAL',
    theme: 'paper',
    cap: '#e7141b',
    blurb: '随笔、访谈与演讲稿',
  },
  科幻小说: {
    en: 'FICTION',
    variant: 'trajectory',
    variantLabel: '轨迹 TRAJECTORY',
    theme: 'ink',
    cap: '#e7141b',
    blurb: '还没有发生的事',
  },
};

export const columnOf = (category: string): Column => COLUMNS[category] ?? COLUMNS['随笔与演讲'];
