import type { GS } from '../ui';
import type { ElementKey } from '../types';
import { ELEMENT_LIST } from '../data';

export interface Chapter {
  title: string;
  text: string[];
  goal: string; // o que falta para abrir
  hint?: string; // como fazer (mostrado no diário)
  isOpen: (gs: GS) => boolean;
}

export const PROLOGUE = [
  'Sua família desenhava runas na terra, e a terra respondia com criaturas.',
  'Numa noite, as seis runas da ilha se apagaram ao mesmo tempo. De manhã, o rancho estava vazio.',
  'Sobraram a mandala no chão, a câmara de gelo trancada e você.',
];

export const knownElements = (gs: GS): Set<ElementKey> =>
  new Set(ELEMENT_LIST.filter((el) => [...gs.gallery].some((key) => key.startsWith(el))));

export const CHAPTERS: Chapter[] = [
  {
    title: 'O rancho vazio',
    goal: 'Invoque uma criatura.',
    isOpen: (gs) => gs.totalSummons >= 1,
    text: [
      'A mandala acendeu sob a sua mão. Fazia meses que nada acendia aqui.',
      'O Veterano ficou olhando a criatura por um bom tempo. "Tem o traço da sua família", disse. "Então não se perdeu tudo."',
    ],
  },
  {
    title: 'As feras lembram',
    goal: 'Vença 3 batalhas.',
    isOpen: (gs) => gs.totalWins >= 3,
    text: [
      'As criaturas selvagens não atacam por maldade. Cada uma traz, em algum lugar do corpo, metade de uma runa mal apagada.',
      'Elas vêm até você porque reconhecem o desenho. Querem a outra metade.',
    ],
  },
  {
    title: 'Duas runas, um corpo',
    goal: 'Faça uma fusão no Laboratório.',
    hint: 'Tenha duas criaturas no nível 5 ou mais e guarde as duas no CRYO, dentro do Laboratório. Selecione o par e toque em Fundir Monstros. A fusão custa ouro, e o resultado volta ao nível 1.',
    isOpen: (gs) => gs.totalFusions >= 1,
    text: [
      'No caderno da família há uma página arrancada. Na de trás, a força do lápis deixou marca: duas runas sobrepostas.',
      'Sua família também fundia criaturas. E parou de repente, na mesma semana em que as runas se apagaram.',
    ],
  },
  {
    title: 'Quem não se curva',
    goal: 'Derrote um Alfa ou um chefe.',
    isOpen: (gs) => gs.alphaKills >= 1,
    text: [
      'O Alfa caiu, e no pescoço dele havia uma coleira com o brasão do seu portão.',
      '"Os Alfas eram daqui", admitiu o Veterano. "Foram os primeiros a sair quando tudo apagou. Alguém abriu a porteira para eles."',
    ],
  },
  {
    title: 'As seis assinaturas',
    goal: 'Descubra uma criatura de cada elemento.',
    isOpen: (gs) => knownElements(gs).size === ELEMENT_LIST.length,
    text: [
      'Triângulo, quadrado, círculo, raio, estrela e cruz. Com as seis no caderno, lado a lado, dá para ver: os traços se encaixam.',
      'Nunca foram seis runas. Era uma só, partida em seis pedaços para que ninguém a desenhasse inteira outra vez.',
    ],
  },
  {
    title: 'A porta no fim da ilha',
    goal: 'Derrote 5 Alfas ou chefes.',
    isOpen: (gs) => gs.alphaKills >= 5,
    text: [
      'Cinco coleiras na parede do rancho. Encostadas umas nas outras, elas formam um mapa, e o mapa termina no Reino Esquecido.',
      'O Veterano não quis ir junto. "Eu já estive lá", disse. "Fui eu que levei a sua família."',
    ],
  },
  {
    title: 'A sétima runa',
    goal: 'Entre no Reino Esquecido.',
    isOpen: (gs) => gs.achievements.has('forgotten_realm'),
    text: [
      'No chão do Reino há uma mandala igual à sua, só que imensa. Dentro dela está a runa inteira, e do outro lado do traço, gente conhecida acena.',
      'Eles não sumiram. Apagaram as seis por fora e ficaram segurando a sétima fechada por dentro.',
      'A runa precisa de alguém dos dois lados. Do seu lado, agora, tem um rancho cheio. Continue desenhando.',
    ],
  },
];

/** Os capítulos abrem em ordem; devolve quantos já podem ser lidos. */
export function openChapters(gs: GS): number {
  const locked = CHAPTERS.findIndex((c) => !c.isOpen(gs));
  return locked === -1 ? CHAPTERS.length : locked;
}
