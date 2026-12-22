export type OneStrokeName =
  | 'cell' | 'helix' | 'flask' | 'chip' | 'plasmid' | 'network' | 'reactor' | 'fold' | 'orbit' | 'circuit';

/** 每篇文章的一笔插图（VI 2.0 · 插图语言）。键为文章 id（文件名）。专题版式文章有自己的题图，不在此列。 */
export const ESSAY_GLYPHS: Record<string, { name: OneStrokeName; label: string }> = {
  '3d-printed-living-materials': { name: 'cell', label: '细胞' },
  'alphafold2-human-proteome': { name: 'fold', label: '蛋白折叠' },
  'autotrophic-e-coli-co2': { name: 'reactor', label: '发酵罐' },
  'bioai-physical-economics': { name: 'chip', label: '芯片' },
  'cell-yeast-multicellular-systems': { name: 'cell', label: '细胞' },
  'david-baker-synthetic-biology': { name: 'fold', label: '蛋白折叠' },
  'endless-possibilities-of-life': { name: 'helix', label: '双螺旋' },
  'evo-genomic-foundation-model-science': { name: 'network', label: '网络' },
  'gpt5-autonomous-lab-cfps-cost': { name: 'flask', label: '烧瓶' },
  'hamilton-smith-biotech-revolution': { name: 'plasmid', label: '质粒' },
  'huxiu-fm-keynote-ai-synbio': { name: 'circuit', label: '电路到双链' },
  'igem-2027-synthetic-biology-primer': { name: 'circuit', label: '基因线路' },
  'james-watson-dna-design-spec': { name: 'helix', label: '双螺旋' },
  'lab-plasmids-50-percent-wrong': { name: 'plasmid', label: '质粒' },
  'my-synthetic-biology-journey': { name: 'flask', label: '烧瓶' },
  'nine-laws-of-creation': { name: 'circuit', label: '电路到双链' },
  'nvidia-biotech-strategy': { name: 'chip', label: '芯片' },
  'peter-schultz-pioneer': { name: 'flask', label: '烧瓶' },
  'second-decade-of-synthetic-biology': { name: 'plasmid', label: '质粒' },
  'slowpoke-lab-automation-ai-research': { name: 'network', label: '网络' },
  'software-singularity-to-physical-world-2026': { name: 'circuit', label: '电路到双链' },
  'synthetic-biologists-should-think-about-future': { name: 'cell', label: '细胞' },
  'synthetic-biology-interstellar-exploration': { name: 'orbit', label: '轨道' },
  'synthetic-biology-mining-bitcoin': { name: 'chip', label: '芯片' },
};
