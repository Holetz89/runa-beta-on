// Sistema de Rotas de Combate do Runa Rancher
// Diferentes caminhos com dificuldade e recompensas variadas

import type { ElementKey } from './types';

export type RouteType = 'normal' | 'hard' | 'extreme' | 'elemental' | 'boss' | 'raid';

export interface BattleRoute {
  id: string;
  type: RouteType;
  name: string;
  description: string;
  icon: string;
  cost: number; // custo em ouro para entrar (0 para normal)
  difficultyMult: number; // multiplicador de stats dos inimigos
  rewardMult: number; // multiplicador de recompensas
  forcedElement?: string; // elemento forçado para rota elemental
  // LIST-0609-BATCH3: elemento tipado para rotas elementais.
  // Espelha forcedElement mas com tipagem forte (ElementKey) — usado para
  // selecionar o boss elemental correto na 6ª batalha da rota.
  element?: ElementKey;
  bossChance?: number; // chance de encontrar um boss (0-1)
  minLevel: number; // nível mínimo do monstro para entrar na rota
  maxEnemyLevel: number; // nível máximo dos inimigos gerados nesta rota
}

export const BATTLE_ROUTES: BattleRoute[] = [
  {
    id: 'normal',
    type: 'normal',
    name: 'Trilha Selvagem',
    description: 'Inimigos comuns para treinar seus monstros.',
    icon: 'fa-route',
    cost: 0,
    difficultyMult: 1.0,
    rewardMult: 1.0,
    minLevel: 1,
    maxEnemyLevel: 10,
  },
  // ===== Task: variações de rotas básicas (2-3 por semana) =====
  // MESMA dificuldade dentro de cada tier — só muda nome/descrição/bioma.
  // A dificuldade é 100% determinada pelo tier (normal=1.0x, hard=1.5x, extreme=2.0x),
  // e o elemento dos inimigos é direcionado pelo bioma onde a rota aparece.
  // Selecionadas 2-3 por semana via getAvailableNormalRoutes(week).
  {
    id: 'normal_meadow',
    type: 'normal',
    name: 'Clareira Tranquila',
    description: 'Prados abertos onde criaturas dóceis pastam.',
    icon: 'fa-leaf',
    cost: 0,
    difficultyMult: 1.0,
    rewardMult: 1.0,
    minLevel: 1,
    maxEnemyLevel: 10,
  },
  {
    id: 'normal_grove',
    type: 'normal',
    name: 'Bosque Sombrio',
    description: 'Árvores antigas escondem criaturas furtivas.',
    icon: 'fa-tree',
    cost: 0,
    difficultyMult: 1.0,
    rewardMult: 1.0,
    minLevel: 1,
    maxEnemyLevel: 10,
  },
  {
    id: 'normal_shore',
    type: 'normal',
    name: 'Costa Brumosa',
    description: 'Praias névoas onde monstros marinhos emergem.',
    icon: 'fa-water',
    cost: 0,
    difficultyMult: 1.0,
    rewardMult: 1.0,
    minLevel: 1,
    maxEnemyLevel: 10,
  },
  {
    id: 'normal_ridge',
    type: 'normal',
    name: 'Cumes Baixos',
    description: 'Elevações rochosas com predadores ágeis.',
    icon: 'fa-mountain-sun',
    cost: 0,
    difficultyMult: 1.0,
    rewardMult: 1.0,
    minLevel: 1,
    maxEnemyLevel: 10,
  },
  {
    id: 'hard',
    type: 'hard',
    name: 'Campos do Conflito',
    description: 'Inimigos mais fortes aguardam os corajosos.',
    icon: 'fa-skull',
    cost: 0,
    difficultyMult: 1.5,
    rewardMult: 1.8,
    minLevel: 10,
    maxEnemyLevel: 20,
  },
  // Variações hard (mesma dificuldade 1.5x)
  {
    id: 'hard_ruins',
    type: 'hard',
    name: 'Ruinas Antigas',
    description: 'Estruturas desmoronadas guardam predadores territoriais.',
    icon: 'fa-archway',
    cost: 0,
    difficultyMult: 1.5,
    rewardMult: 1.8,
    minLevel: 10,
    maxEnemyLevel: 20,
  },
  {
    id: 'hard_caverns',
    type: 'hard',
    name: 'Cavernas Profundas',
    description: 'Túneis escuros onde criaturas subterrâneas reinam.',
    icon: 'fa-cave',
    cost: 0,
    difficultyMult: 1.5,
    rewardMult: 1.8,
    minLevel: 10,
    maxEnemyLevel: 20,
  },
  {
    id: 'extreme',
    type: 'extreme',
    name: 'Estepes do Pesar',
    description: 'Apenas os mais poderosos ousam entrar.',
    icon: 'fa-skull-crossbones',
    cost: 100,
    difficultyMult: 2.0,
    rewardMult: 3.0,
    minLevel: 20,
    maxEnemyLevel: 30,
  },
  // Variação extreme (mesma dificuldade 2.0x)
  {
    id: 'extreme_void',
    type: 'extreme',
    name: 'Abismo do Vazio',
    description: 'Fendas dimensionais liberam horrores indescritíveis.',
    icon: 'fa-bullseye',
    cost: 100,
    difficultyMult: 2.0,
    rewardMult: 3.0,
    minLevel: 20,
    maxEnemyLevel: 30,
  },
  // ===== Reino Esquecido =====
  // Rota lendária de alto nível — desbloqueia somente após derrotar 5 alfas/bosses
  // na dificuldade anterior (extreme). Reutiliza o tipo 'extreme' para o styling,
  // mas é exibida em seção própria ("Rotas Lendárias") no modal de seleção.
  // Custo 250 ouros, multiplicadores 2.5x dificuldade / 4.0x recompensa.
  // 5% de chance de boss (mais alta que o padrão de 2%).
  {
    id: 'forgotten_realm',
    type: 'extreme',
    name: 'Reino Esquecido',
    description: 'Um reino ancestral onde apenas os mais poderosos ousam pisar. Requer 5 alfas derrotados.',
    icon: 'fa-dungeon',
    cost: 250,
    difficultyMult: 2.5,
    rewardMult: 4.0,
    minLevel: 30,
    maxEnemyLevel: 50,
    bossChance: 0.05,
  },
  {
    id: 'ignis_route',
    type: 'elemental',
    name: 'Vulcao Ardente',
    description: 'Apenas inimigos Ignis nesta area.',
    icon: 'fa-fire',
    cost: 50,
    difficultyMult: 1.2,
    rewardMult: 1.5,
    forcedElement: 'ignis',
    element: 'ignis',
    minLevel: 5,
    maxEnemyLevel: 15,
  },
  {
    id: 'aqua_route',
    type: 'elemental',
    name: 'Abismo Aquatico',
    description: 'Apenas inimigos Aqua nesta area.',
    icon: 'fa-water',
    cost: 50,
    difficultyMult: 1.2,
    rewardMult: 1.5,
    forcedElement: 'aqua',
    element: 'aqua',
    minLevel: 5,
    maxEnemyLevel: 15,
  },
  {
    id: 'terra_route',
    type: 'elemental',
    name: 'Deserto Antigo',
    description: 'Apenas inimigos Terra nesta area.',
    icon: 'fa-mountain',
    cost: 50,
    difficultyMult: 1.2,
    rewardMult: 1.5,
    forcedElement: 'terra',
    element: 'terra',
    minLevel: 5,
    maxEnemyLevel: 15,
  },
  {
    id: 'umbra_route',
    type: 'elemental',
    name: 'Floresta Sombria',
    description: 'Apenas inimigos Umbra nesta area.',
    icon: 'fa-moon',
    cost: 50,
    difficultyMult: 1.2,
    rewardMult: 1.5,
    forcedElement: 'umbra',
    element: 'umbra',
    minLevel: 5,
    maxEnemyLevel: 15,
  },
  {
    id: 'lux_route',
    type: 'elemental',
    name: 'Templo Radiante',
    description: 'Apenas inimigos Lux nesta area.',
    icon: 'fa-sun',
    cost: 50,
    difficultyMult: 1.2,
    rewardMult: 1.5,
    forcedElement: 'lux',
    element: 'lux',
    minLevel: 5,
    maxEnemyLevel: 15,
  },
  {
    id: 'ventus_route',
    type: 'elemental',
    name: 'Pico Ventoso',
    description: 'Apenas inimigos Ventus nesta area.',
    icon: 'fa-wind',
    cost: 50,
    difficultyMult: 1.2,
    rewardMult: 1.5,
    forcedElement: 'ventus',
    element: 'ventus',
    minLevel: 5,
    maxEnemyLevel: 15,
  },
  // ===== 0809-78b: RAID Tier 2 (Phase 2) =====
  // 6 rotas RAID, uma por elemento. Desbloqueio: completar a rota T1 elemental
  // correspondente pela PRIMEIRA vez na semana (apenas 1 RAID por semana).
  // Estrutura: 10 inimigos (1-7 normais/elite, 8-9 guardiões form 2, 10 boss).
  // Persistência: raidProgress[routeId] salva defeatedEnemies entre sessões.
  // Custo: 300 ouros por entrada de sessão. minLevel 15. maxEnemyLevel 30.
  {
    id: 'raid_ignis',
    type: 'raid',
    name: 'RAID: Conclave das Chamas',
    description: 'Sequência de inimigos poderosos + chefe elemental.',
    icon: 'fa-fire',
    cost: 300,
    difficultyMult: 1.5,
    rewardMult: 3.0,
    forcedElement: 'ignis',
    element: 'ignis',
    minLevel: 15,
    maxEnemyLevel: 30,
  },
  {
    id: 'raid_aqua',
    type: 'raid',
    name: 'RAID: Abismo Profundo',
    description: 'Sequência de inimigos poderosos + chefe elemental.',
    icon: 'fa-water',
    cost: 300,
    difficultyMult: 1.5,
    rewardMult: 3.0,
    forcedElement: 'aqua',
    element: 'aqua',
    minLevel: 15,
    maxEnemyLevel: 30,
  },
  {
    id: 'raid_terra',
    type: 'raid',
    name: 'RAID: Bastião da Terra',
    description: 'Sequência de inimigos poderosos + chefe elemental.',
    icon: 'fa-mountain',
    cost: 300,
    difficultyMult: 1.5,
    rewardMult: 3.0,
    forcedElement: 'terra',
    element: 'terra',
    minLevel: 15,
    maxEnemyLevel: 30,
  },
  {
    id: 'raid_umbra',
    type: 'raid',
    name: 'RAID: Trono das Sombras',
    description: 'Sequência de inimigos poderosos + chefe elemental.',
    icon: 'fa-moon',
    cost: 300,
    difficultyMult: 1.5,
    rewardMult: 3.0,
    forcedElement: 'umbra',
    element: 'umbra',
    minLevel: 15,
    maxEnemyLevel: 30,
  },
  {
    id: 'raid_lux',
    type: 'raid',
    name: 'RAID: Sanctum Radiante',
    description: 'Sequência de inimigos poderosos + chefe elemental.',
    icon: 'fa-sun',
    cost: 300,
    difficultyMult: 1.5,
    rewardMult: 3.0,
    forcedElement: 'lux',
    element: 'lux',
    minLevel: 15,
    maxEnemyLevel: 30,
  },
  {
    id: 'raid_ventus',
    type: 'raid',
    name: 'RAID: Ciclone Eterno',
    description: 'Sequência de inimigos poderosos + chefe elemental.',
    icon: 'fa-wind',
    cost: 300,
    difficultyMult: 1.5,
    rewardMult: 3.0,
    forcedElement: 'ventus',
    element: 'ventus',
    minLevel: 15,
    maxEnemyLevel: 30,
  },
];

// Bosses — 1 por elemento, chance baixíssima de aparecer
export interface BossMonster {
  id: string;
  element: string;
  name: string;
  title: string;
  icon: string;
  color: string;
  level: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  magic: number;
  form: number;
  galleryKey: string; // chave para galeria
  bossArt: string; // função de desenho especial
  isBossMonster?: boolean; // true se for um Boss de Runa (para galeria)
}

export const BOSS_MONSTERS: BossMonster[] = [
  {
    id: 'boss_ignis',
    element: 'ignis',
    name: 'Ifrit Eterno',
    title: 'Senhor das Chamas Primordiais',
    icon: 'fa-fire',
    color: '#ff4500',
    level: 99,
    maxHp: 500,
    attack: 80,
    defense: 40,
    speed: 50,
    magic: 90,
    form: 2,
    galleryKey: 'boss_ignis',
    bossArt: 'boss_ignis',
  },
  {
    id: 'boss_terra',
    element: 'terra',
    name: 'Golem Milenar',
    title: 'Guardiao da Terra Antiga',
    icon: 'fa-mountain',
    color: '#8b6914',
    level: 99,
    maxHp: 600,
    attack: 70,
    defense: 80,
    speed: 30,
    magic: 50,
    form: 2,
    galleryKey: 'boss_terra',
    bossArt: 'boss_terra',
  },
  {
    id: 'boss_aqua',
    element: 'aqua',
    name: 'Leviata Profundo',
    title: 'Soberano dos Abismos',
    icon: 'fa-water',
    color: '#008b8b',
    level: 99,
    maxHp: 550,
    attack: 75,
    defense: 50,
    speed: 60,
    magic: 85,
    form: 2,
    galleryKey: 'boss_aqua',
    bossArt: 'boss_aqua',
  },
  {
    id: 'boss_ventus',
    element: 'ventus',
    name: 'Zefiro Celeste',
    title: 'Voz dos Ventos Eternos',
    icon: 'fa-wind',
    color: '#8899aa',
    level: 99,
    maxHp: 450,
    attack: 85,
    defense: 35,
    speed: 90,
    magic: 80,
    form: 2,
    galleryKey: 'boss_ventus',
    bossArt: 'boss_ventus',
  },
  {
    id: 'boss_umbra',
    element: 'umbra',
    name: 'Pesadelo Rei',
    title: 'Tirano das Sombras',
    icon: 'fa-moon',
    color: '#6b3a7d',
    level: 99,
    maxHp: 520,
    attack: 78,
    defense: 45,
    speed: 70,
    magic: 88,
    form: 2,
    galleryKey: 'boss_umbra',
    bossArt: 'boss_umbra',
  },
  {
    id: 'boss_lux',
    element: 'lux',
    name: 'Seraph Radiante',
    title: 'Anjo da Luz Dourada',
    icon: 'fa-sun',
    color: '#daa520',
    level: 99,
    maxHp: 480,
    attack: 82,
    defense: 42,
    speed: 75,
    magic: 92,
    form: 2,
    galleryKey: 'boss_lux',
    bossArt: 'boss_lux',
  },
];

export const BOSS_CHANCE = 0.02; // 2% de chance de aparecer um boss

// ===== Reino Esquecido =====
// Número de alfas/bosses que precisam ser derrotados para desbloquear a rota
// lendária "Reino Esquecido". A contagem é rastreada em `gs.alphaKills` e
// incrementada em `onBattleWin` quando o inimigo era um boss (`b.isBoss` ou `e.isBossMonster`).
export const FORGOTTEN_REALM_ALPHA_REQUIREMENT = 5;

// Gera um boss aleatório com nível baseado na rota atual + stats do jogador.
// `playerLevel`: nível do monstro do jogador — usado para escalar o nível do boss.
// `playerMaxHp`: HP máximo do jogador — boss HP = max(500, floor(playerMaxHp * 3)).
// `bossChanceOverride` (opcional) permite que rotas específicas tenham chance
// de boss diferente da global (ex: "Reino Esquecido" tem 5% vs 2% global).
// ===== REBALANCE v0.9.5: Boss stats baseados nos inimigos da rota (não no player) =====
// Calcula os stats médios de um inimigo da rota (sem streak, sem difficultyMult).
// O boss terá 3× esses valores — escala naturalmente com a rota, não com o jogador.
function computeRouteEnemyBaseStats(routeMaxLevel: number): {
  hp: number; attack: number; defense: number; speed: number; magic: number;
} {
  // Usa o nível MÁXIMO da rota (não a metade) — o boss deve ser mais forte que
  // qualquer inimigo normal/ALFA que apareça na rota, incluindo streak alto.
  const avgLevel = Math.max(1, routeMaxLevel);
  const scale = 1 + (avgLevel - 1) * 0.08;
  // Stats base do generateEnemy (valores médios sem random):
  return {
    hp: Math.floor(112 * scale),        // (100 + 25/2) = 112
    attack: Math.floor(21 * scale),     // (18 + 6/2) = 21
    defense: Math.floor(14 * scale),    // (12 + 4/2) = 14
    speed: Math.floor(14 * scale),     // (12 + 5/2) ≈ 14
    magic: Math.floor(21 * scale),      // (18 + 6/2) = 21
  };
}

// ===== Boss stats = 2.5× inimigo base da rota (ANTES de difficultyMult/streak) =====
// FIX 0809-60: boss nível baseado em minLevel da rota (+10-15), não maxEnemyLevel.
// Aparecimento requer playerLevel >= minLevel + 5 (avaliação de risco pelo jogador).
// FIX 0809-81: bossMult reduzido de 4 para 2.5 — bosses tinham HP absurdamente alto
// (948 HP no T1, 3710 HP no T2 RAID) — impossíveis de matar em combate razoável.
function buildBossFromRoute(
  base: BossMonster,
  route: BattleRoute | undefined,
): BossMonster {
  const routeMaxLevel = route?.maxEnemyLevel || 30;
  const routeMinLevel = route?.minLevel || 1;
  const enemyBase = computeRouteEnemyBaseStats(routeMaxLevel);
  const bossMult = 2.25; // FIX 0809-93: era 2.5, reduzido 0.25
  // Boss level = minLevel da rota + 10-15 (desafio baseado no mínimo, não no máximo)
  const bossLevel = routeMinLevel + 10 + Math.floor(Math.random() * 6); // +10 a +15
  return {
    ...base,
    level: bossLevel,
    maxHp: Math.floor(enemyBase.hp * bossMult),
    attack: Math.floor(enemyBase.attack * bossMult),
    defense: Math.floor(enemyBase.defense * bossMult),
    speed: Math.floor(enemyBase.speed * bossMult),
    magic: Math.floor(enemyBase.magic * bossMult),
    isBossMonster: true,
  };
}

export function rollBoss(
  route?: BattleRoute,
  bossChanceOverride?: number,
  playerLevel?: number,
  playerMaxHp?: number,
): BossMonster | null {
  const chance = bossChanceOverride != null ? bossChanceOverride : BOSS_CHANCE;
  if (Math.random() >= chance) return null;
  const base = BOSS_MONSTERS[Math.floor(Math.random() * BOSS_MONSTERS.length)];
  // FIX 0809-60: boss aparece se playerLevel >= minLevel + 5 (avaliação de risco).
  // Ex: rota 1 (minLevel=1) → boss a partir de lvl 6. Rota hard (minLevel=10) → lvl 15.
  // O jogador decide se fica (arrisca) ou foge — não é vitória garantida nem impossível.
  const minLevel = route?.minLevel || 1;
  if (playerLevel != null && playerLevel < minLevel + 5) return null;
  return buildBossFromRoute(base, route);
}

export function getRoute(routeId: string): BattleRoute | undefined {
  return BATTLE_ROUTES.find((r) => r.id === routeId);
}

// LIST-0609-BATCH3: Gera o boss elemental forçado da 6ª batalha de uma rota elemental.
// Diferente de rollBoss (que é aleatório), esta função sempre retorna o boss do
// elemento da rota (ex.: rota Ignis → Ifrit Eterno). O HP e os stats são escalados
// pelo nível do jogador (igual ao rollBoss) para manter o desafio apropriado.
// Retorna null se a rota não existir ou não tiver elemento definido.
export function getElementalRouteBoss(
  routeId: string,
  playerLevel?: number,
  playerMaxHp?: number,
): BossMonster | null {
  const route = getRoute(routeId);
  if (!route || !route.element) return null;
  const base = BOSS_MONSTERS.find((b) => b.element === route.element);
  if (!base) return null;
  // REBALANCE: stats baseados nos inimigos da rota elemental (3×), não no jogador.
  // Rotas elementais têm maxEnemyLevel ~5 (relativo), mas os inimigos escalam com
  // o nível do jogador. Usamos maxEnemyLevel da rota para calcular o base.
  const maxLv = route.maxEnemyLevel || 10;
  return buildBossFromRoute(base, route);
}

// Retorna as rotas normais/hard/extreme (não elementais nem lendárias).
// A rota "Reino Esquecido" (lendária) é excluída — ela é retornada por
// `getLegendaryRoutes()` e exibida em seção própria no modal de seleção.
export function getNormalRoutes(): BattleRoute[] {
  return BATTLE_ROUTES.filter(
    (r) =>
      (r.type === 'normal' || r.type === 'hard' || r.type === 'extreme') &&
      r.id !== 'forgotten_realm',
  );
}

// ===== Task: rotação semanal de rotas básicas (2-3 por tier) =====
// Seleciona 2-3 rotas de cada tier (normal/hard/extreme) por semana, determinística
// por week number. MESMA dificuldade dentro de cada tier — só muda nome/descrição/bioma.
// O elemento dos inimigos é direcionado pelo bioma onde a rota aparece.
// Sempre inclui a rota base de cada tier (normal/hard/extreme) + 1-2 variações.
export function getAvailableNormalRoutes(week: number): BattleRoute[] {
  // Task: variação 1-3 rotas por tier por semana (determinística por week).
  // Exceto: elementais (sempre 3), raids (filtradas por progresso), extrema (sempre 1 fixa + 1 variação opcional).
  const pick = (routes: BattleRoute[], n: number, tierSeed: number): BattleRoute[] => {
    if (routes.length <= n) return routes;
    let seed = (week * 9301 + 49297 + tierSeed) % 233280;
    const rand = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const arr = [...routes];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr.slice(0, n);
  };
  // Task: quantidade variável 1-3 por semana (determinística por week + tier).
  const tierCount = (tierSeed: number): number => 1 + ((week * 9301 + 49297 + tierSeed) % 3);
  const normals = BATTLE_ROUTES.filter((r) => r.type === 'normal');
  const hards = BATTLE_ROUTES.filter((r) => r.type === 'hard');
  const extremes = BATTLE_ROUTES.filter((r) => r.type === 'extreme' && r.id !== 'forgotten_realm');
  return [...pick(normals, tierCount(1), 1), ...pick(hards, tierCount(2), 2), ...pick(extremes, tierCount(3), 3)];
}

// Retorna as rotas lendárias (atualmente apenas "Reino Esquecido").
// Essas rotas têm requisitos extras (ex: 5 alfas derrotados) além do nível,
// controlados pela renderização do modal — não por este filtro.
export function getLegendaryRoutes(): BattleRoute[] {
  return BATTLE_ROUTES.filter((r) => r.id === 'forgotten_realm');
}

// Retorna as 3 rotas elementais disponíveis para a semana atual
// (seleção determinística por semana — mesmas 3 rotas para todos os jogadores na mesma semana)
export function getAvailableElementalRoutes(week: number): BattleRoute[] {
  const elemental = BATTLE_ROUTES.filter((r) => r.type === 'elemental');
  // PRNG determinístico por semana
  let seed = (week * 9301 + 49297) % 233280;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  // Task: Fisher-Yates (NÃO usar .sort(() => rand() - 0.5) — instável entre chamadas)
  const arr = [...elemental];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, 3);
}

// ===== 0809-78b: RAID Tier 2 (Phase 2) =====
// Retorna as 6 rotas RAID (uma por elemento). A UI decide quais estão desbloqueadas
// e quais estão dentro do week window, com base em `raidProgress[routeId]`.
export function getRaidRoutes(): BattleRoute[] {
  return BATTLE_ROUTES.filter((r) => r.type === 'raid');
}

// ===== 0809-78b: RAID boss builder (Phase 2) =====
// Constrói o BOSS ELEMENTAL GUARDIÃO da 10ª batalha de uma rota RAID.
// Diferente do boss elemental T1 (form 2), o RAID boss é form 3, com:
// - HP ×2.5 (em relação ao boss retornado por getElementalRouteBoss)
// - Stats ×2.0 (attack/defense/speed/magic multiplicados por 2.0)
// - form: 3 (aparência mais imponente)
// Retorna null se a rota não existir ou não tiver elemento definido.
export function getRaidBoss(routeId: string): BossMonster | null {
  const base = getElementalRouteBoss(routeId);
  if (!base) return null;
  // FIX 0809-93: reduzido 0.25 — era HP 1.8x/stats 1.5x, agora HP 1.55x/stats 1.25x
  return {
    ...base,
    form: 3 as any,
    maxHp: Math.floor(base.maxHp * 1.55),
    attack: Math.floor(base.attack * 1.25),
    defense: Math.floor(base.defense * 1.25),
    speed: Math.floor(base.speed * 1.25),
    magic: Math.floor(base.magic * 1.25),
    isBossMonster: true,
  };
}
