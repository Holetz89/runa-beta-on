// ===== Escalas de Renderização dos Monstros =====
//
// Centraliza os valores de scale usados em drawMonster() para cada local.
// Monstros adultos (atingiram o ápice) são renderizados maiores.
//
// Adulto = monstro cuja idade >= início do ápice (30% da vida máxima).
// Uma vez adulto, permanece adulto (não volta a ser filhote).

import type { Monster, Enemy } from './types';
import { isInApex, monsterApexStart, monsterAge } from './gameLogic';

// ===== Escalas base por local =====
// v0.40: RANCH e RANCH_ADULT aumentados ~25% para acompanhar o aumento
//   das árvores (60% maiores) e do celeiro (40% maior). Mantém proporção visual.
export const SCALE = {
  RANCH: 0.90,        // Rancho (canvas 840×320) — v0.40: 0.72 → 0.90
  RANCH_ADULT: 1.05,  // Rancho — monstro adulto — v0.40: 0.85 → 1.05
  BATTLE_PLAYER: 1.1,        // Combate — jogador
  BATTLE_PLAYER_ADULT: 1.2,  // Combate — jogador adulto
  BATTLE_ENEMY: 1.1,         // Combate — inimigo normal
  BATTLE_ENEMY_BOSS: 1.4,    // Combate — boss
  SUMMON: 0.75,        // Invocação (reveal) — padronizado
  FUSION: 0.75,        // Fusão (reveal) — padronizado
  GALLERY_CARD: 0.45,  // Galeria — cards
  GALLERY_DETAIL: 1.20, // Galeria — detalhe
  SAVE_SLOT: 0.45,     // Save slot preview
  CRYO: 0.35,          // CRYO freezer slot
} as const;

/** Onde cada lado fica no canvas de batalha (840×280), em pixels do canvas. */
export const BATTLE_SPOT = { playerX: 235, enemyX: 605, y: 150 } as const;
const FOOT_OFFSET = 54;
export const battleFootY = (scale: number) => BATTLE_SPOT.y + FOOT_OFFSET * scale;

/**
 * Verifica se um monstro é "adulto" (atingiu ou passou do ápice).
 * Usa activeDays se disponível, senão fallback para birthDay.
 * Uma vez adulto, permanece adulto.
 */
export function isAdult(m: Monster | Enemy | null, currentDay: number): boolean {
  if (!m) return false;
  // Enemy não tem maxLevel/activeDays — não é adulto
  if (!('maxLevel' in m) || typeof m.maxLevel !== 'number') return false;
  // Usa isInApex para consistência, mas também considera "pós-ápice" como adulto
  const age = monsterAge(m as Monster, currentDay);
  const apexStart = monsterApexStart((m as Monster).maxLevel);
  return age >= apexStart;
}

/**
 * Retorna a escala de renderização para o rancho, considerando se é adulto.
 */
export function ranchScale(m: Monster | null, currentDay: number): number {
  return isAdult(m, currentDay) ? SCALE.RANCH_ADULT : SCALE.RANCH;
}

/**
 * Retorna a escala de renderização do jogador em combate, considerando se é adulto.
 */
export function battlePlayerScale(m: Monster | null, currentDay: number): number {
  return isAdult(m, currentDay) ? SCALE.BATTLE_PLAYER_ADULT : SCALE.BATTLE_PLAYER;
}

/**
 * Retorna a escala de renderização do inimigo em combate.
 * Boss usa escala de boss, senão usa escala normal de inimigo.
 */
export function battleEnemyScale(enemy: Enemy | null): number {
  if (!enemy) return SCALE.BATTLE_ENEMY;
  const isBoss = (enemy as any).isBossMonster || false;
  return isBoss ? SCALE.BATTLE_ENEMY_BOSS : SCALE.BATTLE_ENEMY;
}
