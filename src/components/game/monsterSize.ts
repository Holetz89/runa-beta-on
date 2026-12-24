// ===== Sistema de Escala de Tamanho dos Monstros =====
//
// Cada monstro tem uma categoria de tamanho baseada em sua forma (0-3) e
// elemento. O tamanho é exibido em texto ao lado do nome do monstro em
// todos os locais de renderização (rancho, combate, invocação, galeria).
//
// Formas:
//   0 = base/filhote (Pequeno)
//   1 = evoluído/jovem (Médio)
//   2 = híbrido/exclusivo (Grande)
//   3 = lendário (Colossal)
//
// Elementos modificam o tamanho base:
//   terra  = ×1.3 (Golem, Colosso — naturalmente maiores)
//   ventus = ×0.7 (Brisa, Vortice — naturalmente menores)
//   aqua   = ×0.9
//   umbra  = ×1.1
//   ignis  = ×1.0
//   lux    = ×1.0

import type { Monster, Enemy } from './types';
import { gBE } from './monsterDraw';

export type SizeTier = 'S' | 'M' | 'L' | 'XL';

export interface MonsterSize {
  /** Categoria curta: S, M, L, XL */
  tier: SizeTier;
  /** Nome por extenso: Pequeno, Médio, Grande, Colossal */
  label: string;
  /** Altura aproximada em metros (para lore) */
  heightM: number;
  /** Multiplicador visual (relativo à escala base de renderização) */
  renderMult: number;
  /** Cor do badge de tamanho */
  color: string;
}

// Tamanho base por forma (sem modifier de elemento)
const BASE_SIZE: Record<number, { tier: SizeTier; label: string; height: number; color: string }> = {
  0: { tier: 'S', label: 'Pequeno', height: 0.5, color: '#95a5a6' },
  1: { tier: 'M', label: 'Médio', height: 1.2, color: '#2ecc71' },
  2: { tier: 'L', label: 'Grande', height: 2.8, color: '#f0c040' },
  3: { tier: 'XL', label: 'Colossal', height: 6.0, color: '#e74c3c' },
};

// Modifier de altura por elemento (terra é maior, ventus é menor)
const ELEMENT_HEIGHT_MOD: Record<string, number> = {
  terra: 1.3,
  ventus: 0.7,
  aqua: 0.9,
  umbra: 1.1,
  ignis: 1.0,
  lux: 1.0,
};

/**
 * Retorna o tamanho de um monstro (ou inimigo) baseado em forma + elemento.
 */
export function getMonsterSize(m: Monster | Enemy | null): MonsterSize {
  if (!m) {
    return { tier: 'M', label: 'Médio', heightM: 1.2, renderMult: 1.0, color: '#95a5a6' };
  }
  const form = m.form ?? 1;
  const base = BASE_SIZE[form] || BASE_SIZE[1];
  const el = gBE(m as Monster);
  const mod = ELEMENT_HEIGHT_MOD[el] || 1.0;
  const heightM = Math.round(base.height * mod * 10) / 10;
  return {
    tier: base.tier,
    label: base.label,
    heightM,
    renderMult: mod,
    color: base.color,
  };
}

/**
 * Badge compacto de tamanho para exibir ao lado do nome.
 * Formato: "S 0.5m" (tier + altura)
 */
export function formatSizeShort(m: Monster | Enemy | null): string {
  const size = getMonsterSize(m);
  return `${size.tier} ${size.heightM}m`;
}

/**
 * Badge completo: "Pequeno (0.5m)"
 */
export function formatSizeFull(m: Monster | Enemy | null): string {
  const size = getMonsterSize(m);
  return `${size.label} (${size.heightM}m)`;
}
