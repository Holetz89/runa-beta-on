// Sistema de Raridade para monstros do Runa Rancher
// Define a raridade baseada em stats totais e seed, com bônus passivos

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface RarityInfo {
  id: Rarity;
  name: string;
  color: string;
  glowColor: string;
  icon: string;
  mult: number; // multiplicador de bônus de stats
  chance: number; // chance base de aparecer ao invocar
}

export const RARITIES: Record<Rarity, RarityInfo> = {
  common: {
    id: 'common',
    name: 'Comum',
    color: '#b8b8b8',
    glowColor: 'rgba(184,184,184,.4)',
    icon: 'fa-circle',
    mult: 1.0,
    chance: 0.60, // 60%
  },
  rare: {
    id: 'rare',
    name: 'Raro',
    color: '#3b82f6',
    glowColor: 'rgba(59,130,246,.5)',
    icon: 'fa-circle-dot',
    mult: 1.15,
    chance: 0.28, // 28%
  },
  epic: {
    id: 'epic',
    name: 'Epico',
    color: '#a855f7',
    glowColor: 'rgba(168,85,247,.6)',
    icon: 'fa-star',
    mult: 1.35,
    chance: 0.10, // 10%
  },
  legendary: {
    id: 'legendary',
    name: 'Lendario',
    color: '#f59e0b',
    glowColor: 'rgba(245,158,11,.7)',
    icon: 'fa-crown',
    mult: 1.6,
    chance: 0.02, // 2%
  },
};

export const RARITY_ORDER: Rarity[] = ['common', 'rare', 'epic', 'legendary'];

// Determina a raridade baseada em uma seed (determinística por monstro).
// pityCounter: número de invocações desde o último lendário (0-50+).
//   Quando >= 50 (PITY_THRESHOLD), a chance de lendário sobe de 2% para 20%,
//   absorvendo o delta (0.18) do common — rare e epic permanecem inalterados.
//   Funciona como "pity system" suave: nunca é garantido, mas aumenta significativamente
//   a chance após uma sequência longa sem lendários.
export const PITY_THRESHOLD = 50;
export const PITY_LEGENDARY_CHANCE = 0.20;

export function rollRarity(seed: number, pityCounter?: number): Rarity {
  // Usa a seed para gerar um número 0-1 determinístico
  const r = pseudoRandom(seed);
  // Pity system: ajusta chances quando o contador atinge o limite.
  const chances: Record<Rarity, number> = {
    common: RARITIES.common.chance,
    rare: RARITIES.rare.chance,
    epic: RARITIES.epic.chance,
    legendary: RARITIES.legendary.chance,
  };
  if (pityCounter != null && pityCounter >= PITY_THRESHOLD) {
    // Aumenta lendário de 0.02 → 0.20 (delta +0.18), reduz common proporcionalmente.
    chances.legendary = PITY_LEGENDARY_CHANCE;
    chances.common = RARITIES.common.chance - (PITY_LEGENDARY_CHANCE - RARITIES.legendary.chance);
    if (chances.common < 0) chances.common = 0;
  }
  let acc = 0;
  for (const rar of RARITY_ORDER) {
    acc += chances[rar];
    if (r < acc) return rar;
  }
  return 'common';
}

function pseudoRandom(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

// Aplica o bônus de raridade aos stats do monstro
export function applyRarityBonus(stats: {
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  magic: number;
}, rarity: Rarity): {
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  magic: number;
} {
  const mult = RARITIES[rarity].mult;
  return {
    maxHp: Math.floor(stats.maxHp * mult),
    attack: Math.floor(stats.attack * mult),
    defense: Math.floor(stats.defense * mult),
    speed: Math.floor(stats.speed * mult),
    magic: Math.floor(stats.magic * mult),
  };
}
