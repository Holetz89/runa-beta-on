// Sistema de Eventos Aleatórios do Runa Rancher
// Eventos surpresa que podem ocorrer ao descansar ou entrar no rancho
// Chance: 20% ao descansar (reduzido de 30%)

export type EventType =
  | 'gold_windfall'
  | 'free_feast'
  | 'energy_boost'
  | 'mysterious_traveler'
  | 'good_weather'
  | 'bad_weather'
  | 'wild_visit'
  | 'lucky_find'
  | 'sick_monster'
  | 'inspiration'
  | 'food_poisoning'
  | 'hidden_training';

export interface RanchEvent {
  type: EventType;
  title: string;
  description: string;
  icon: string;
  color: string;
  good: boolean;
  // Tipo especial: 'wild_visit' pode ter opção de combate
  hasCombatOption?: boolean;
}

export const RANCH_EVENTS: RanchEvent[] = [
  {
    type: 'gold_windfall',
    title: 'Tesouro Encontrado!',
    description: 'Um viajante agradece sua hospitalidade e lhe da 50 ouros!',
    icon: 'fa-sack-dollar',
    color: '#f0c040',
    good: true,
  },
  {
    type: 'free_feast',
    title: 'Banquete Surpresa!',
    description: 'Um mercador oferece comida gratuita! Seu monstro esta saciado e feliz.',
    icon: 'fa-utensils',
    color: '#2ecc71',
    good: true,
  },
  {
    type: 'energy_boost',
    title: 'Energia Mistica!',
    description: 'Uma energia magica envolve o rancho. Seu monstro recuperou toda a energia!',
    icon: 'fa-bolt',
    color: '#5dade2',
    good: true,
  },
  {
    type: 'mysterious_traveler',
    title: 'Viajante Misterioso',
    description: 'Um viajante misterioso te da 30 ouros e some na neblina.',
    icon: 'fa-user-ninja',
    color: '#9b59b6',
    good: true,
  },
  {
    type: 'good_weather',
    title: 'Clima Agradavel',
    description: 'O sol brilha e seu monstro se sente renovado. HP totalmente restaurado!',
    icon: 'fa-sun',
    color: '#f39c12',
    good: true,
  },
  {
    type: 'bad_weather',
    title: 'Tempestade',
    description: 'Uma tempestade atingiu o rancho. Seu monstro perdeu 15 de energia.',
    icon: 'fa-cloud-bolt',
    color: '#7f8c8d',
    good: false,
  },
  {
    type: 'wild_visit',
    title: 'Visita Selvagem',
    description: 'Uma criatura selvagem invadiu o rancho e está comendo seus mantimentos!',
    icon: 'fa-paw',
    color: '#e74c3c',
    good: false,
    hasCombatOption: true,
  },
  {
    type: 'lucky_find',
    title: 'Encontrinho Sortudo!',
    description: 'Seu monstro encontrou 20 ouros explorando o rancho!',
    icon: 'fa-coins',
    color: '#f0c040',
    good: true,
  },
  {
    type: 'sick_monster',
    title: 'Monstro Doente',
    description: 'Seu monstro nao esta se sentindo bem. Perdeu 10% do HP maximo.',
    icon: 'fa-thermometer',
    color: '#e67e22',
    good: false,
  },
  {
    type: 'inspiration',
    title: 'Inspiracao!',
    description: 'Seu monstro teve uma iluminacao! Ganhou 15% da EXP necessaria para o proximo nivel.',
    icon: 'fa-lightbulb',
    color: '#b388ff',
    good: true,
  },
  {
    type: 'food_poisoning',
    title: 'Intoxicacao Alimentar',
    description: 'Seu monstro comeu algo estragado! Perdeu 5% do HP maximo e 20% da fome.',
    icon: 'fa-bacteria',
    color: '#8B4513',
    good: false,
  },
  {
    type: 'hidden_training',
    title: 'Treino Escondido',
    description: 'Seu monstro treinou por conta propria! Ganhou +3 em um stat aleatorio (gastou energia, sem custo de ouro).',
    icon: 'fa-dumbbell',
    color: '#2ecc71',
    good: true,
  },
];

// Chance de um evento ocorrer ao descansar (20%)
export const EVENT_CHANCE = 0.20;

export function rollRandomEvent(): RanchEvent {
  return RANCH_EVENTS[Math.floor(Math.random() * RANCH_EVENTS.length)];
}

// Aplica o efeito do evento ao estado do jogo
export interface EventEffectResult {
  goldDelta: number;
  hpDelta: number;
  energyDelta: number;
  happinessDelta: number;
  hungerDelta: number;
  expDelta: number;
  // Para eventos especiais
  statGain?: { stat: 'attack' | 'defense' | 'speed' | 'magic'; amount: number };
  // Para wild_visit: se false (não combate), perde 10% do ouro
  wildVisitLoseGold?: boolean;
}

export function applyEventEffect(event: RanchEvent, monsterMaxHp?: number, monsterExpNext?: number, monsterExp?: number): EventEffectResult {
  const result: EventEffectResult = {
    goldDelta: 0,
    hpDelta: 0,
    energyDelta: 0,
    happinessDelta: 0,
    hungerDelta: 0,
    expDelta: 0,
  };
  switch (event.type) {
    case 'gold_windfall':
      result.goldDelta = 50;
      break;
    case 'free_feast':
      result.hungerDelta = 40; // reduzido de 50
      result.happinessDelta = 15; // reduzido de 30
      break;
    case 'energy_boost':
      result.energyDelta = 100;
      break;
    case 'mysterious_traveler':
      result.goldDelta = 30;
      break;
    case 'good_weather':
      result.hpDelta = 9999; // full heal
      break;
    case 'bad_weather':
      result.energyDelta = -15;
      break;
    case 'wild_visit':
      // Se não combate, perde 10% do ouro (tratado pelo caller)
      result.wildVisitLoseGold = true;
      break;
    case 'lucky_find':
      result.goldDelta = 20;
      break;
    case 'sick_monster':
      // -10% do HP máximo (não mais flat -20)
      result.hpDelta = monsterMaxHp ? -Math.floor(monsterMaxHp * 0.10) : -20;
      break;
    case 'inspiration':
      // +15% da EXP necessária para o próximo nível
      result.expDelta = monsterExpNext ? Math.floor(monsterExpNext * 0.15) : 30;
      break;
    case 'food_poisoning':
      // -5% do HP máximo, -20% da fome (fome é 0-100, então -20 flat)
      result.hpDelta = monsterMaxHp ? -Math.floor(monsterMaxHp * 0.05) : -10;
      result.hungerDelta = -20;
      break;
    case 'hidden_training':
      // +3 em um stat aleatório, gasta energia (-10), sem custo de ouro
      // Maior chance de stat mais baixo, mas sem excluir o mais alto
      result.energyDelta = -10;
      break;
  }
  return result;
}

// Seleciona um stat para o treino escondido — maior chance para stats mais baixos
export function pickHiddenTrainingStat(m: {
  attack: number; defense: number; speed: number; magic: number;
}): 'attack' | 'defense' | 'speed' | 'magic' {
  const stats: Array<{ key: 'attack' | 'defense' | 'speed' | 'magic'; val: number }> = [
    { key: 'attack', val: m.attack },
    { key: 'defense', val: m.defense },
    { key: 'speed', val: m.speed },
    { key: 'magic', val: m.magic },
  ];
  // Ordena por valor (menor primeiro) — stats mais baixos têm prioridade
  stats.sort((a, b) => a.val - b.val);
  // Pesos: menor=40%, 2º=30%, 3º=20%, maior=10% (não exclui o maior)
  const weights = [40, 30, 20, 10];
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < stats.length; i++) {
    r -= weights[i];
    if (r <= 0) return stats[i].key;
  }
  return stats[0].key;
}
