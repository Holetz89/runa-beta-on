// Loot especial: Essências Ancestrais, Biofrutos e a receita do Extrato.
import type { Monster } from './types';

export const BASE_MAX_ENERGY = 100;
export const OVERLOAD_BONUS = 20;
export const OVERLOAD_DAYS = 7;
export const EXTRACT_RECIPE_ID = 'biofruit_extract';

export function maxEnergy(m: { maxEnergy?: number }): number {
  return m.maxEnergy || BASE_MAX_ENERGY;
}

// Usar de novo só renova o prazo: o bônus não soma.
export function applyOverload(m: Monster, day: number): void {
  m.maxEnergy = BASE_MAX_ENERGY + OVERLOAD_BONUS;
  m.overloadExpires = day + OVERLOAD_DAYS;
}

export function expireOverload(m: Monster, day: number): boolean {
  if (m.overloadExpires == null || day < m.overloadExpires) return false;
  delete m.maxEnergy;
  delete m.overloadExpires;
  m.energy = Math.min(m.energy, BASE_MAX_ENERGY);
  return true;
}

export function rollAncientEssence(rng: () => number = Math.random): string {
  const r = rng();
  if (r < 0.65) return 'essence_ancient_small';
  if (r < 0.93) return 'essence_ancient_medium';
  return 'essence_ancient_great';
}

// Extra das buscas na masmorra.
export function rollSearchLoot(rng: () => number): string {
  const r = rng();
  if (r < 0.40) return rollAncientEssence(rng);
  if (r < 0.85) return 'biofruit_charge';
  return 'biofruit_overload';
}

// Ensina a receita do Extrato. Retorna true só quando ela é nova.
export function rollExtractRecipe(learned: string[], chance: number): boolean {
  if (learned.includes(EXTRACT_RECIPE_ID) || Math.random() >= chance) return false;
  learned.push(EXTRACT_RECIPE_ID);
  return true;
}
