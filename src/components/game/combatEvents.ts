// Sistema consolidado de Eventos de Combate Contínuo — Runa Rancher
// Une os antigos "battle events" (que estavam em RunaRancher.tsx) e os
// "route events" (que estavam em battleRoutes.ts) em um único arquivo.
//
// Estes eventos ocorrem durante batalhas contínuas (após vencer, antes de
// continuar para a próxima luta) ou como recompensas pós-vitória.

// ===== Tipos =====

export interface CombatEventEffect {
  energy?: number;
  gold?: number;
  hp?: number;
  hpPct?: number; // cura % do HP máximo (ex: 15 = +15% maxHp)
  stat?: 'attack' | 'defense' | 'speed' | 'magic';
  statBonus?: number;
  trap?: boolean;
  randomOutcome?: 'fake_chest' | 'trap'; // resultado probabilístico
  tempBuffRune?: boolean; // Runa de Poder: buff temporário 1 semana
}

export interface CombatEvent {
  type: string;
  title: string;
  flavor: string;
  icon: string;
  color: string;
  acceptLabel: string;
  acceptIcon: string;
  acceptEffect: CombatEventEffect;
}

// ===== Eventos de Combate (com escolha do jogador, 25% após vitória) =====

export const COMBAT_EVENTS: { event: CombatEvent; weight: number }[] = [
  // Recuperação de energia — pequena (comum) — 25%
  { weight: 25, event: {
    type: 'energy_small', title: 'Cristal de Energia',
    flavor: 'Um pequeno cristal pulsante repousa no chão. Ele emite uma luz azul suave.',
    icon: 'fa-bolt', color: '#5dade2',
    acceptLabel: 'Absorver cristal (+25 energia)', acceptIcon: 'fa-hand-holding',
    acceptEffect: { energy: 25 },
  }},
  // Recuperação de energia — média — 15%
  { weight: 15, event: {
    type: 'energy_medium', title: 'Fonte Arcana',
    flavor: 'Uma fonte de energia arcana brota do solo, irradiando poder mágico.',
    icon: 'fa-bolt-lightning', color: '#3498db',
    acceptLabel: 'Beber da fonte (+60 energia)', acceptIcon: 'fa-hand-holding-droplet',
    acceptEffect: { energy: 60 },
  }},
  // Recuperação de energia — máxima (rara) — 4%
  { weight: 4, event: {
    type: 'energy_full', title: 'Núcleo Arcano',
    flavor: 'Um núcleo de energia pura flutua no ar, irradiando uma luz dourada intensa. Uma descoberta extremamente rara!',
    icon: 'fa-fire-flame-curved', color: '#f0c040',
    acceptLabel: 'Absorver núcleo (+100 energia!)', acceptIcon: 'fa-hand-holding-magic',
    acceptEffect: { energy: 100 },
  }},
  // Bau de tesouro — 12%
  { weight: 12, event: {
    type: 'chest', title: 'Baú do Tesouro',
    flavor: 'Um baú ornamentado repousa entre as rochas. Suas fechaduras brilham com magia antiga.',
    icon: 'fa-treasure-chest', color: '#f0c040',
    acceptLabel: 'Abrir baú (+50 ouro)', acceptIcon: 'fa-key',
    acceptEffect: { gold: 50 },
  }},
  // Grande baú (raro) — 3%
  { weight: 3, event: {
    type: 'great_chest', title: 'Grande Baú do Tesouro',
    flavor: 'Um baú colossal repousa em meio a pilares de ouro. Sua magnificência é inconfundível — uma descoberta extremamente rara!',
    icon: 'fa-treasure-chest', color: '#ffd700',
    acceptLabel: 'Abrir grande baú (+200 ouro!)', acceptIcon: 'fa-key',
    acceptEffect: { gold: 200 },
  }},
  // Bau suspeito — 8% — 50% vazio, 30% armadilha (-5% ouro, -10% HP), 20% +100 ouro
  { weight: 8, event: {
    type: 'fake_chest', title: 'Baú Suspeito',
    flavor: 'Um baú chamativo chama sua atenção, mas algo parece errado... O brilho é estranho demais.',
    icon: 'fa-box-archive', color: '#8B4513',
    acceptLabel: 'Abrir mesmo assim (risco!)', acceptIcon: 'fa-triangle-exclamation',
    acceptEffect: { randomOutcome: 'fake_chest' },
  }},
  // Comida — 12% — +15% do HP máximo
  { weight: 12, event: {
    type: 'food', title: 'Frutas Silvestres',
    flavor: 'Árvores próximas carregam frutas exuberantes que exalam um aroma doce e restaurador.',
    icon: 'fa-apple-whole', color: '#2ecc71',
    acceptLabel: 'Colher frutas (+15% HP)', acceptIcon: 'fa-hand-holding',
    acceptEffect: { hpPct: 15 },
  }},
  // Armadilha — 5% — 75% cair (-10% HP), 25% escapar +15% XP do XP necessário
  // Task 2B: o efeito tem `trap: true` — o modal de batalha esconde o botão
  // "Ignorar" e força o jogador a aceitar (tentar escapar). Antes, o jogador
  // podia clicar "Ignorar" e não sofrer dano nenhum.
  { weight: 5, event: {
    type: 'trap', title: 'Armadilha Antiga',
    flavor: 'Você pisa em uma placa solta. Um estalo mecânico ecoa pelo corredor.',
    icon: 'fa-bomb', color: '#e74c3c',
    acceptLabel: 'Tentar escapar', acceptIcon: 'fa-person-running',
    acceptEffect: { randomOutcome: 'trap', trap: true },
  }},
  // Runa mágica — 7% — buff temporário +8 por 1 semana (bypassa cap)
  { weight: 7, event: {
    type: 'rune', title: 'Runa de Poder',
    flavor: 'Uma runa antiga brilha na parede, pulsando com energia arcana. Tocá-la concede poder temporário por uma semana.',
    icon: 'fa-wand-sparkles', color: '#b388ff',
    acceptLabel: 'Tocar na runa (+8 buff temporário!)', acceptIcon: 'fa-hand-sparkles',
    acceptEffect: { tempBuffRune: true },
  }},
];

// ===== Funções de Roll =====

// Rola um evento de combate (com escolha do jogador) — 25% de chance após vitória.
// Retorna null se nenhum evento ocorrer.
export function rollCombatEvent(): CombatEvent | null {
  const total = COMBAT_EVENTS.reduce((sum, e) => sum + e.weight, 0);
  let r = Math.random() * total;
  for (const { event, weight } of COMBAT_EVENTS) {
    r -= weight;
    if (r <= 0) return event;
  }
  return COMBAT_EVENTS[0].event;
}
