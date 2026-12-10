export interface Publication {
  year: string;
  journal: string;
  title: string;
  authors: string[];
  highlightAuthor: string;
  role?: string;
  doiUrl: string;
  essaySlug?: string;
  essayLabel?: string;
  featured?: boolean;
  lang?: string;
}

export const googleScholarUrl =
  'https://scholar.google.com/citations?user=1RnC3JYAAAAJ&hl=en';

export const selectedPublications: Publication[] = [
  {
    year: '2026',
    journal: 'ACS Synthetic Biology',
    title: 'Slowpoke: An Automated Golden Gate Cloning Workflow for Opentrons OT-2 and Flex',
    authors: [
      'Koray Malcı*',
      'Fankang Meng*',
      'H. Galez',
      'A. Franja Da Silva',
      'J. Caro-Astorga',
      'G. Batt',
      'Tom Ellis',
    ],
    highlightAuthor: 'Fankang Meng*',
    role: 'Co-First Author',
    doiUrl: 'https://doi.org/10.1021/acssynbio.5c00629',
    essaySlug: 'slowpoke-lab-automation-ai-research',
    essayLabel: '幕后文章',
  },
  {
    year: '2025',
    journal: 'Cell',
    title: 'Engineering yeast multicellular behaviors via synthetic adhesion and contact signaling',
    authors: ['Fankang Meng', 'William M. Shaw', 'Yui Kei Keith Kam', 'Tom Ellis'],
    highlightAuthor: 'Fankang Meng',
    role: 'First Author',
    doiUrl: 'https://doi.org/10.1016/j.cell.2025.06.025',
    essaySlug: 'cell-yeast-multicellular-systems',
    essayLabel: '中文解读',
    featured: true,
  },
  {
    year: '2025',
    journal: 'Life',
    title: 'A Programmable Finite-Replicated Organism Framework for Balanced Safety and Functionality',
    authors: ['M. Wang', 'P. Du', 'Fankang Meng', 'W. Zhang', 'Y. Xiang', 'Q. Wu', 'Chunbo Lou'],
    highlightAuthor: 'Fankang Meng',
    doiUrl: 'https://doi.org/10.3390/life15091381',
  },
  {
    year: '2023',
    journal: 'GEN Biotechnology',
    title: 'Deciphering the Evolutionary Adaptations of Life with a Minimal Genome',
    authors: ['Fankang Meng', 'Tom Ellis'],
    highlightAuthor: 'Fankang Meng',
    role: 'First Author',
    doiUrl: 'https://doi.org/10.1089/genbio.2023.29108.fme',
  },
  {
    year: '2020',
    journal: 'Nature Communications',
    title: 'The second decade of synthetic biology: 2010–2020',
    authors: ['Fankang Meng', 'Tom Ellis'],
    highlightAuthor: 'Fankang Meng',
    role: 'First Author',
    doiUrl: 'https://doi.org/10.1038/s41467-020-19092-2',
    essaySlug: 'second-decade-of-synthetic-biology',
    essayLabel: '中文全文',
    featured: true,
  },
  {
    year: '2019',
    journal: 'Nucleic Acids Research',
    title: 'A tight cold-inducible switch built by coupling thermosensitive transcriptional and proteolytic regulatory parts',
    authors: ['Y. Zheng', 'Fankang Meng', 'Z. Zhu', 'W. Wei', 'Z. Sun', 'J. Chen', 'B. Yu', 'Chunbo Lou', 'Guo-Qiang Chen'],
    highlightAuthor: 'Fankang Meng',
    doiUrl: 'https://doi.org/10.1093/nar/gkz785',
  },
  {
    year: '2017',
    journal: 'BMC Microbiology',
    title: 'Regulation of bacteria population behaviors by AI-2 "consumer cells" and "supplier cells"',
    authors: ['Y. Quan', 'Fankang Meng', 'X. Ma', 'X. Song', 'X. Liu', 'W. Gao', 'Y. Dang', 'Y. Meng', 'M. Cao', 'Cunjiang Song'],
    highlightAuthor: 'Fankang Meng',
    doiUrl: 'https://doi.org/10.1186/s12866-017-1107-2',
  },
];
