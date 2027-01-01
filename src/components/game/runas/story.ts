import type { GS } from '../ui';
import type { ElementKey } from '../types';
import { ELEMENT_LIST } from '../data';

export interface Chapter {
  checklist?: (gs: GS) => { el: ElementKey; done: boolean }[];
  title: string;
  text: string[];
  goal: string | ((gs: GS) => string); // o que falta para abrir
  hint?: string; // como fazer (mostrado no diário)
  ongoing?: string; // objetivo sem conclusão, para futuras atualizações
  isOpen: (gs: GS) => boolean;
}

export const PROLOGUE = [
  'Desde antigamente, sua família desenhava runas na terra, e a terra respondia presenteando com criaturas místicas.',
  'Numa noite, as seis runas das ilhas se apagaram ao mesmo tempo. Ao amanhecer, o rancho estava vazio, sem vestígios de monstros ou da sua família.',
  'Sobraram apenas a mandala no chão, a câmara de criogenia trancada e você.',
];

export const knownElements = (gs: GS): Set<ElementKey> =>
  new Set(ELEMENT_LIST.filter((el) => [...gs.gallery].some((key) => key.startsWith(el))));

// Formas exclusivas (duplo elemento) já descobertas, inclusive antes deste capítulo.
const exclusiveForms = (gs: GS) => [...gs.gallery].filter((key) => key.startsWith('fx_')).length;
const raidElements = (gs: GS) => Object.values(gs.bossKillCounts || {}).filter((n) => n > 0).length;

const GUARDIANS = 'Com sede pelo conhecimento, você busca aprender mais sobre as runas elementais e suas interações. Invoque, funda e domine os elementos. A verdade está a um estalo de dedos.';

export const CHAPTERS: Chapter[] = [
  {
    title: 'O rancho vazio',
    goal: 'Invoque uma criatura.',
    isOpen: (gs) => gs.totalSummons >= 1,
    text: [
      'Agora que você já tem idade, retornou ao rancho de sua família, e ao tocar a mandala, ela acendeu sob a sua mão. Fazia anos que nada acendia aqui.',
      'O Veterano ficou olhando a criatura que você invocou por um bom tempo, e comenta: “Você tem o traço da sua família. Então, felizmente, não se perdeu tudo.”',
    ],
  },
  {
    title: 'As feras lembram',
    goal: 'Vença 3 batalhas.',
    isOpen: (gs) => gs.totalWins >= 3,
    text: [
      'As criaturas selvagens não atacam por maldade, mas por instinto. Cada uma traz, em algum lugar do corpo, metade de uma runa mal apagada, ou mal formada.',
      'Elas vêm até você porque reconhecem o desenho de uma runa nova. Elas querem a outra metade para se sentirem completas.',
    ],
  },
  {
    title: 'Duas runas, um corpo',
    goal: 'Faça uma fusão no Laboratório.',
    hint: 'Tenha duas criaturas no nível 5 ou mais e guarde-as no CRYO, dentro do Laboratório. Selecione o par e toque em Fundir Monstros.',
    isOpen: (gs) => gs.totalFusions >= 1,
    text: [
      'Na enciclopédia da família há uma página arrancada. Na de trás, a força do lápis deixou marcas ainda legíveis: duas runas sobrepostas de forma curiosa, mas ainda naturais.',
      'Sua família também fundia criaturas. Mas parou de repente, como se por tabu ou premonição, antes mesmo do apagão.',
    ],
  },
  {
    title: 'Quem não se curva',
    goal: 'Derrote um Alfa ou um chefe.',
    isOpen: (gs) => gs.alphaKills >= 1,
    text: [
      'Você atacou, e assim, o Alfa caiu. Em seu pescoço havia uma marca, quase indecifrável, mas inconfundível: o brasão do rancho de sua família.',
      '“Os Alfas eram daqui”, admitiu o Veterano. “Foram os primeiros a sair quando tudo apagou. Alguém abriu a porteira para eles.”',
    ],
  },
  {
    title: 'As seis assinaturas',
    goal: 'Descubra uma criatura de cada elemento.',
    checklist: (gs) => {
      const known = knownElements(gs);
      return ELEMENT_LIST.map((el) => ({ el, done: known.has(el) }));
    },
    isOpen: (gs) => knownElements(gs).size === ELEMENT_LIST.length,
    text: [
      'Triângulo, quadrado, círculo, raio, estrela e cruz. Como as seis na enciclopédia, uma vez lado a lado, dá para ver: os traços se encaixam.',
      'Nunca foram seis runas. Era uma só, uma vez partida em seis pedaços para que ninguém a desenhasse inteira outra vez. O motivo, perdido na história e nas lendas.',
    ],
  },
  {
    title: 'A porta no fim da ilha',
    goal: (gs) => `Derrote os chefes das 6 RAIDs elementais (${raidElements(gs)}/6).`,
    isOpen: (gs) => raidElements(gs) >= ELEMENT_LIST.length,
    text: [
      'Seis runas elementais agora ornamentam a parede do seu rancho. Encostadas umas nas outras, elas oscilam, reagem e formam um mapa. Um mapa que leva a um Reino Esquecido.',
      'Ao comentar com o Veterano sobre a jornada, ele resmunga algo e diz: “Eu já estive lá, não quero voltar lá. Fui eu que levei a sua família para lá, eles me pediram segredo.”',
    ],
  },
  {
    title: 'Os guardiões do Além',
    goal: (gs) => `Descubra como invocar ${exclusiveForms(gs) > 0 ? 'Híbridos' : '???'} (${Math.min(3, exclusiveForms(gs))}/3).`,
    hint: GUARDIANS,
    isOpen: (gs) => exclusiveForms(gs) >= 3,
    text: [GUARDIANS],
  },
  {
    title: 'A sétima runa',
    goal: 'Entre no Reino Esquecido.',
    isOpen: (gs) => gs.achievements.has('forgotten_realm'),
    text: [
      'Nas profundezas do Reino há uma mandala igual à sua, só que imensa. Você consegue decifrar o desenho da runa inteira, com algumas partes faltantes. O chão parece de cristal e, do outro lado do traço, o reflexo de pessoas conhecidas acena, mas algo está errado. Parece que o tempo congelou para elas.',
      'Eles não sumiram. Elaboraram um mecanismo para apagar as seis por fora e levaram consigo o segredo da sétima fechada por dentro.',
      'A runa precisa de alguém dos dois lados. Do seu lado, agora, você detém conhecimento e tem um rancho cheio. Continue desenhando e busque informações sobre a “Sétima Runa”.',
    ],
  },
  {
    title: 'O que vem além',
    goal: 'Pesquise sobre a Sétima Runa.',
    ongoing: 'Pesquise sobre a Sétima Runa.',
    isOpen: (gs) => gs.achievements.has('forgotten_realm'),
    text: ['Siga desenhando e buscando informações sobre a sétima runa.'],
  },
];

export const chapterGoal = (c: Chapter, gs: GS) => (typeof c.goal === 'function' ? c.goal(gs) : c.goal);

/** Os capítulos abrem em ordem; devolve quantos já podem ser lidos. */
export function openChapters(gs: GS): number {
  const locked = CHAPTERS.findIndex((c) => !c.isOpen(gs));
  return locked === -1 ? CHAPTERS.length : locked;
}
