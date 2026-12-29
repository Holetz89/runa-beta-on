import type { Monster } from './types';
import { gE, gFN } from './monsterDraw';
import { RARITIES, RARITY_ORDER } from './rarity';
import { SKILLS } from './skills';

/** Os dados que a carta mostra. Quanto mais raro o monstro, mais efeitos ela tem. Usada pelo botão Carta e por /api/cartas. */
export function montarCarta(m: Monster, day: number) {
  const look = gE(m);
  const rarity = RARITIES[m.rarity ?? 'common'];
  const shinyLabel = m.shiny ? ' · Cromático' : '';
  return {
    nome: m.name,
    nivel: `${m.level}/${m.maxLevel}`,
    tipo: `${look.name} — ${gFN(m)} · G${m.generation ?? 1}${shinyLabel}`,
    raridade: rarity.name,
    corRaridade: rarity.color,
    dia: day,
    icone: look.icon,
    efeito: m.shiny ? 4 : RARITY_ORDER.indexOf(rarity.id),
    hp: m.maxHp,
    atributos: [['ATK', m.attack], ['DEF', m.defense], ['SPD', m.speed], ['MAG', m.magic]],
    magias: (m.skills ?? []).flatMap((id) => (SKILLS[id] ? [[SKILLS[id].name, SKILLS[id].icon]] : [])),
    cores: [look.color, look.color2],
    monstro: {
      element: m.element, bodyElement: m.bodyElement, colorElement: m.colorElement, fusionData: m.fusionData,
      form: m.form, variant: m.variant, shiny: m.shiny, isExclusiveFusion: m.isExclusiveFusion, level: m.level,
    },
  };
}

/** Abre public/carta.html numa aba nova. Os dados vão no endereço, então nada passa pelo servidor. */
export function openCard(m: Monster, day: number): void {
  const bytes = new TextEncoder().encode(JSON.stringify(montarCarta(m, day)));
  const hash = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_');
  window.open(`/carta.html#${hash}`, '_blank', 'noopener');
}
