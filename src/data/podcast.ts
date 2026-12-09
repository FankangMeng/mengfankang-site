export interface PodcastEpisode {
  id: string;
  ep: string;
  date: string;
  duration: string;
  title: string;
  summary: string;
  xiaoyuzhouUrl?: string;
  audioUrl: string;
  transcriptSlug?: string;
}

export const podcastShow = {
  name: '再创丨Regenesis',
  tagline: "Let's see “How Synthetic Biology Will Reinvent Nature and Ourselves”. We are all witnesses.",
};

export const podcastEpisodes: PodcastEpisode[] = [
  {
    id: 'ep-07',
    ep: 'EP.07',
    date: '2025.12.08',
    duration: '14 min',
    title: 'AlphaFold 五周年：从「奇点」时刻、闭源争议到重塑研发范式，AI 如何重塑生命科学？',
    summary:
      'AlphaFold 问世五周年，从发展历程、AlphaFold 3 闭源争议到生命科学研发范式重构，拆解 AI 在结构生物学之后走向何方。',
    xiaoyuzhouUrl: 'https://www.xiaoyuzhoufm.com/episode/6936a1e14ef12f9fe98b43fa',
    audioUrl: '/audio/ep07-alphafold-5th-anniversary.mp3',
    transcriptSlug: 'ep-07',
  },
  {
    id: 'ep-06',
    ep: 'EP.06',
    date: '2025.12.01',
    duration: '19 min',
    title: '礼来为何登顶万亿市值？',
    summary:
      '礼来（Eli Lilly）成为人类历史上首家市值突破一万亿美元的医药企业。拆解 GLP-1 浪潮背后的管线布局、制造壁垒与医药工业百年演进逻辑。',
    audioUrl: '/audio/ep06-eli-lilly.mp3',
    transcriptSlug: 'ep-06',
  },
  {
    id: 'ep-05',
    ep: 'EP.05',
    date: '2025.11.24',
    duration: '9 min',
    title: '扎克伯格的终极野望：打造“虚拟细胞”，AI 真能 Debug 人类身体吗？',
    summary:
      '拆解 CZI 十周年战略转向与“虚拟细胞（Virtual Cell）”计划：当硅谷的算力与代码思维撞上复杂的真实生命系统，机会与边界在哪里。',
    xiaoyuzhouUrl: 'https://www.xiaoyuzhoufm.com/episode/692401116018cc2c9851bdeb',
    audioUrl: '/audio/ep05-virtual-cell-czi.mp3',
    transcriptSlug: 'ep-05',
  },
  {
    id: 'ep-04',
    ep: 'EP.04',
    date: '2025.11.17',
    duration: '12 min',
    title: '解读生物制造中试平台国家战略',
    summary:
      '从实验室摇瓶到工业化量产之间横亘着巨大的“死亡之谷”。围绕工信部首批生物制造中试平台名单，探讨中试能力如何承担工艺验证与财务去风险。',
    xiaoyuzhouUrl: 'https://www.xiaoyuzhoufm.com/episode/691b291a6018cc2c98488d75',
    audioUrl: '/audio/ep04-pilot-platform.mp3',
    transcriptSlug: 'ep-04',
  },
  {
    id: 'ep-03',
    ep: 'EP.03',
    date: '2025.11.09',
    duration: '17 min',
    title: '从设计生命、伪造收入到讨好五角大楼，一家顶尖生物公司的 AB 面',
    summary:
      '复盘合成生物学明星公司 Ginkgo Bioworks 从 150 亿美元估值上市、商业模式清算到转向国家安全与自动化实验室的完整脉络。',
    xiaoyuzhouUrl: 'https://www.xiaoyuzhoufm.com/episode/6910b4d6d99642be963945e7',
    audioUrl: '/audio/ep03-ginkgo-bioworks.mp3',
    transcriptSlug: 'ep-03',
  },
  {
    id: 'ep-02',
    ep: 'EP.02',
    date: '2025.11.03',
    duration: '12 min',
    title: '十五五规划与生物制造',
    summary:
      '“十五五”规划建议将生物制造并列为未来产业与核心技术攻关方向。从产业定位与底层能力切入，解读未来五年的生物制造布局。',
    xiaoyuzhouUrl: 'https://www.xiaoyuzhoufm.com/episode/690839fa48dbe0eb5623bc2d',
    audioUrl: '/audio/ep02-biomanufacturing-15th-fyp.mp3',
    transcriptSlug: 'ep-02',
  },
  {
    id: 'ep-01',
    ep: 'EP.01',
    date: '2024.11.05',
    duration: '41 min',
    title: 'AI 与合成生物学',
    summary:
      '聚焦人工智能与合成生物学的交汇：从 AlphaFold 到蛋白质设计、RNA 生物学与药物研发，探讨 AI 如何加速生命科学工程化。',
    xiaoyuzhouUrl: 'https://www.xiaoyuzhoufm.com/episode/67297c8733c798676f7e79f8',
    audioUrl: '/audio/ep01-ai-synbio.mp3',
    transcriptSlug: 'ep-01',
  },
];
