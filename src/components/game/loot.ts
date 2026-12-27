// Loot especial: Essências Ancestrais, Biofrutos e receitas de chefes.
import type { Monster } from './types';
import { CRAFTING_RECIPES, getItemDef } from './itemsData';
import { GUILD_RECIPES } from './guild';

export const BASE_MAX_ENERGY = 100;
export const OVERLOAD_BONUS = 20;
export const OVERLOAD_DAYS = 7;
export const RECIPE_DROP_CHANCE = 0.10;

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

// Drop de receita de chefe/Alfa: sorteia uma entre as ainda não aprendidas.
// As da Guilda ficam de fora (só se compram lá). Retorna o nome do item, ou null.
export function rollRecipeDrop(learned: string[]): string | null {
  if (Math.random() >= RECIPE_DROP_CHANCE) return null;
  const guild = new Set(GUILD_RECIPES.map((r) => r.id));
  const pool = CRAFTING_RECIPES.filter((r) => r.learnable && !guild.has(r.id) && !learned.includes(r.id));
  if (!pool.length) return null;
  const recipe = pool[Math.floor(Math.random() * pool.length)];
  learned.push(recipe.id);
  return getItemDef(recipe.resultItemId)?.name ?? recipe.id;
}
