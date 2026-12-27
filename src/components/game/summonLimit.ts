// Limite de invocações: 7 por semana do jogo, recarrega na virada da semana.
import { getWeekNumber } from './quests';

export const SUMMONS_PER_WEEK = 7;

interface SummonState {
  day: number;
  monster: unknown;
  freezer: unknown[];
  summonWeek?: number;
  summonUses?: number;
}

export function summonsLeft(gs: SummonState): number {
  const used = gs.summonWeek === getWeekNumber(gs.day) ? gs.summonUses || 0 : 0;
  const left = Math.max(0, SUMMONS_PER_WEEK - used);
  // Sem nenhum monstro os dias não passam: garante 1 invocação para não travar o jogo.
  return !gs.monster && gs.freezer.length === 0 ? Math.max(1, left) : left;
}

export function spendSummon(gs: SummonState): void {
  const week = getWeekNumber(gs.day);
  if (gs.summonWeek !== week) { gs.summonWeek = week; gs.summonUses = 0; }
  gs.summonUses = (gs.summonUses || 0) + 1;
}

// Pode abrir mão do monstro atual sem ficar sem nenhum?
export function canDropMonster(gs: SummonState): boolean {
  const used = gs.summonWeek === getWeekNumber(gs.day) ? gs.summonUses || 0 : 0;
  return gs.freezer.length > 0 || used < SUMMONS_PER_WEEK;
}
