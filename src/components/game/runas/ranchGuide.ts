import type { GS } from '../ui';
import { FOODS } from '../data';
import { BATTLE_START_ENERGY, getCurableHpMax } from '../gameLogic';
import { CHAPTERS, openChapters } from './story';

export type GuideAction = 'journal' | 'feed' | 'treat' | 'rest' | 'quests' | 'play';

export interface GuideStep {
  text: string;
  button?: { label: string; action: GuideAction };
}

const MEAL_COST = Math.min(...FOODS.map((f) => f.cost));
const TREAT_COST = 20;
const PLAY_COST = 5;

/** A coisa mais útil a fazer agora, da mais urgente para a menos. */
export function nextStep(gs: GS, questsReady: number): GuideStep | null {
  const m = gs.monster;
  if (!m || gs.tutorialStep > 0) return null;
  const meals = m.statFeedDay === gs.day ? (m.statFeedsToday ?? 0) : 0;

  if (m.hunger < 30 && meals < 2 && gs.gold >= MEAL_COST) return { text: `${m.name} está com fome.`, button: { label: 'Alimentar', action: 'feed' } };
  if (m.hp < getCurableHpMax(m, gs.day) * 0.4 && m.hunger >= 15 && m.energy >= 10 && gs.gold >= TREAT_COST) return { text: `${m.name} está com ferimentos.`, button: { label: 'Tratar', action: 'treat' } };
  if (openChapters(gs) > gs.chaptersRead) return { text: `Página nova no diário: ${CHAPTERS[gs.chaptersRead].title}.`, button: { label: 'Ler', action: 'journal' } };
  if (questsReady > 0) return { text: 'Você tem recompensa de desafio para receber.', button: { label: 'Receber', action: 'quests' } };
  if (m.energy < BATTLE_START_ENERGY) return { text: `${m.name} precisa de descanso para lutar.`, button: { label: 'Descansar', action: 'rest' } };
  if (m.happiness < 40 && m.hunger >= 15 && m.energy >= 15 && gs.gold >= PLAY_COST) return { text: `${m.name} está triste e pode não obedecer.`, button: { label: 'Brincar', action: 'play' } };

  const open = openChapters(gs);
  const goal = open < CHAPTERS.length ? CHAPTERS[open].goal : 'A ilha inteira está aberta para explorar.';
  return { text: goal };
}
