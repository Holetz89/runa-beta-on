// Sistema de fraquezas e resistências entre elementos
// Funciona como pedra-papel-tesoura cíclico + opostos

import type { ElementKey } from './types';

// Cada elemento é forte contra 2 elementos e fraco contra 2
// Ciclo: ignis > terra > aqua > ventus > umbra > lux > ignis (fecha ciclo)
// Mais: cada elemento é forte contra seu "oposto natural" com dano extra
export const ELEMENT_STRENGTHS: Record<ElementKey, ElementKey[]> = {
  ignis: ['terra', 'ventus'], // fogo queima terra/planta, supera vento
  terra: ['aqua', 'lux'], // terra absorve água, bloqueia luz
  aqua: ['ignis', 'umbra'], // água apaga fogo, dissipa sombras
  ventus: ['aqua', 'umbra'], // vento dispersa água e sombras
  umbra: ['lux', 'terra'], // sombra consome luz, corrompe terra
  lux: ['umbra', 'ignis'], // luz dissipa sombras, purifica fogo
};

export const ELEMENT_WEAKNESSES: Record<ElementKey, ElementKey[]> = {
  ignis: ['aqua', 'lux'],
  terra: ['ignis', 'umbra'],
  aqua: ['terra', 'ventus'],
  ventus: ['ignis', 'terra'],
  umbra: ['aqua', 'lux'],
  lux: ['umbra', 'terra'],
};

export const STRENGTH_MULT = 1.3; // dano x1.3 se ataque é forte contra defensor (ataque normal)
export const WEAKNESS_MULT = 0.8; // dano x0.8 se ataque é fraco contra defensor (ataque normal)

// FIX 0809-73: SKILLS têm multiplicador elemental AMPLIFICADO vs ataque básico.
// Skills são superiores ao attack quando super eficaz (recompensa por usar skill +
// acertar o elemento), mas piores quando pouco eficaz (punição por errar o elemento).
// Antes: skills usavam o mesmo mult do attack (1.3/0.8/1.0) — como MAG < ATK em geral,
// skills eram SEMPRE mais fracas que attack básico. Agora skills são uma escolha tática.
export const SKILL_STRENGTH_MULT = 1.8; // skills super eficaz: 1.8x (vs 1.3x attack)
export const SKILL_WEAKNESS_MULT = 0.5;  // skills pouco eficaz: 0.5x (vs 0.8x attack)
// Neutro mantém 1.0x (igual ao attack)

// Calcula multiplicador de dano baseado nos elementos (ataque normal)
export function getElementMultiplier(attackerElement: ElementKey, defenderElement: ElementKey): number {
  if (ELEMENT_STRENGTHS[attackerElement]?.includes(defenderElement)) {
    return STRENGTH_MULT;
  }
  if (ELEMENT_WEAKNESSES[attackerElement]?.includes(defenderElement)) {
    return WEAKNESS_MULT;
  }
  return 1.0;
}

// FIX 0809-73: multiplicador elemental AMPLIFICADO para skills de dano.
// Skills de dano (com eff.damage) usam este mult em vez do normal.
// Skills não-ofensivas (buff/heal/shield) não usam dano, então não são afetadas.
export function getSkillElementMultiplier(attackerElement: ElementKey, defenderElement: ElementKey): number {
  if (ELEMENT_STRENGTHS[attackerElement]?.includes(defenderElement)) {
    return SKILL_STRENGTH_MULT;
  }
  if (ELEMENT_WEAKNESSES[attackerElement]?.includes(defenderElement)) {
    return SKILL_WEAKNESS_MULT;
  }
  return 1.0;
}

// ===== 0809-78b: Ultimate Instável (Phase 4) =====
// Multiplicador elemental REDUZIDO para skills Ultimate Instável.
// Skills Instáveis são poderosas (3.2-3.6× dano), mas têm eficácia elemental
// reduzida (metade do amplificador normal): super-efetivo 1.4× (vs 1.8× skill),
// pouco eficaz 0.75× (vs 0.5× skill), neutro 1.0×.
// Trade-off: dano base alto mas eficácia elemental menos acentuada.
// Fórmula: super = 1.0 + (1.8-1.0)/2 = 1.4; weak = 1.0 - (1.0-0.5)/2 = 0.75.
export function getUnstableElementMultiplier(attackerElement: ElementKey, defenderElement: ElementKey): number {
  if (ELEMENT_STRENGTHS[attackerElement]?.includes(defenderElement)) {
    return 1.4;
  }
  if (ELEMENT_WEAKNESSES[attackerElement]?.includes(defenderElement)) {
    return 0.75;
  }
  return 1.0;
}

// Retorna label descritivo da relação
export function getElementRelation(attackerElement: ElementKey, defenderElement: ElementKey): { type: 'strong' | 'weak' | 'neutral'; label: string } {
  if (ELEMENT_STRENGTHS[attackerElement]?.includes(defenderElement)) {
    return { type: 'strong', label: 'Forte' };
  }
  if (ELEMENT_WEAKNESSES[attackerElement]?.includes(defenderElement)) {
    return { type: 'weak', label: 'Fraco' };
  }
  return { type: 'neutral', label: 'Neutro' };
}

// Retorna os elementos que o monstro é forte contra (para exibir na UI)
export function getStrengths(element: ElementKey): ElementKey[] {
  return ELEMENT_STRENGTHS[element] || [];
}

export function getWeaknesses(element: ElementKey): ElementKey[] {
  return ELEMENT_WEAKNESSES[element] || [];
}
