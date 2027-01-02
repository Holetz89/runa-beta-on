// =============================================================================
// GUILDA — Sistema de Reputação, Missões e Balcão
// =============================================================================
// Referência: GUILDA_DESIGN.md / GUILD_VALUES.md
//
// Estrutura:
//   - 6 Ranks (Recreta → Lenda), cada um com PR necessário, cor e bônus passivo
//   - 3 Tipos de missão:
//       · elemental (semanal): eliminar X inimigos elementais
//       · alpha     (quinzenal): eliminar 5 ALFAs
//       · prey      (mensal): eliminar 1 PREY (novo tipo de inimigo, mais forte que ALFA)
//   - Tokens da guilda: ganhos por missão + bônus semanal por rank; gastos em
//     receitas de crafting, equipamentos do balcão (alternativa ao ouro) e
//     fragmentos elementais.
//   - Balcão quinzenal: 2 equipamentos (amuletos) ofertados a cada 15 dias,
//     escalonados por rank do jogador.
//   - Essência de Presa: material único dropado por PREYs, usado em receitas
//     exclusivas da guilda.
//
// Regras:
//   - 1 missão ativa por vez no total (não por categoria).
//   - Validade de missão: 15 dias. Após expirar, slot é liberado.
//   - Cooldowns: elemental=7 dias, alpha=15 dias, prey=30 dias após completar/expirar.
//   - PR (Pontos de Reputação): acumula para subir de rank. Não decai.
// =============================================================================

import { tieredAmuletIds } from './equipTiers';
import type { ElementKey, ItemStatBonus, ItemDef } from './types';
import { getWeekNumber } from './quests';

// ===== Rotação elemental semanal =====
// Determinística por semana: cada semana foca um elemento diferente.
// Usada pela missão "Eliminação Elemental" para informar qual elemento caçar.
export const ELEMENTAL_ROTATION: ElementKey[] = ['ignis', 'terra', 'aqua', 'ventus', 'umbra', 'lux'];
export function getElementalTargetForWeek(week: number): ElementKey {
  return ELEMENTAL_ROTATION[((week % ELEMENTAL_ROTATION.length) + ELEMENTAL_ROTATION.length) % ELEMENTAL_ROTATION.length];
}

// ===== Catálogo de PREYs — feras raras e exclusivas =====
// Cada PREY é um monstro único com nome próprio, elemento, forma visual e perfil de stats.
// Ao aceitar uma missão de Caça de Presa, um PREY é selecionado do catálogo (determinístico
// por dia) para que o jogador saiba exatamente o que vai enfrentar.
export interface PreyDef {
  id: string;
  name: string;
  title: string;
  element: ElementKey;
  form: 1 | 2;
  color: string;
  icon: string;
  description: string;
  // Perfil de stats: multiplicadores aplicados sobre o scaling base (1.0 = padrão).
  // Permite que cada PREY tenha um estilo de luta diferente (tanque, glass cannon, etc.).
  statProfile: { atk: number; def: number; spd: number; mag: number };
  // skillId: referência opcional a uma skill do skills.ts que a PREY pode usar em batalha.
  // (O sistema de enemy turn pode usar isso no futuro para ataques especiais de PREY.)
  skillId?: string;
}

export const PREY_CATALOG: PreyDef[] = [
  {
    id: 'prey_pyrognathus',
    name: 'Pyrognathus',
    title: 'O Dente de Brasa',
    element: 'ignis',
    form: 2,
    color: '#ff4500',
    icon: 'fa-fire-flame-curved',
    description: 'Uma fera reptiliana cujo hálito derrete rocha. Suas presas brilham como brasas vivas.',
    statProfile: { atk: 1.4, def: 0.9, spd: 1.1, mag: 1.2 },
  },
  {
    id: 'prey_glaciella',
    name: 'Glaciella',
    title: 'A Dona do Gelo',
    element: 'aqua',
    form: 2,
    color: '#5dade2',
    icon: 'fa-snowflake',
    description: 'Predadora das profundezas congeladas. Seu toque cristaliza a alma.',
    statProfile: { atk: 1.0, def: 1.3, spd: 0.9, mag: 1.4 },
  },
  {
    id: 'prey_terrakor',
    name: 'Terrakor',
    title: 'O Baluarte Vivo',
    element: 'terra',
    form: 2,
    color: '#8B6914',
    icon: 'fa-mountain',
    description: 'Um colosso de pedra e musgo que dorme por séculos. Quando acorda, a terra treme.',
    statProfile: { atk: 0.9, def: 1.6, spd: 0.6, mag: 0.8 },
  },
  {
    id: 'prey_zephyra',
    name: 'Zephyra',
    title: 'A Garra Veloz',
    element: 'ventus',
    form: 1,
    color: '#8899AA',
    icon: 'fa-feather-pointed',
    description: 'Uma águia espectral de asas cortantes. Mais rápida que o olho pode seguir.',
    statProfile: { atk: 1.2, def: 0.7, spd: 1.6, mag: 1.0 },
  },
  {
    id: 'prey_umbrahk',
    name: 'Umbrahk',
    title: 'O Espreitador',
    element: 'umbra',
    form: 2,
    color: '#6B3A7D',
    icon: 'fa-ghost',
    description: 'Uma sombra viva que se alimenta do medo. Ninguém que a viu de perto voltou para contar.',
    statProfile: { atk: 1.1, def: 1.0, spd: 1.3, mag: 1.3 },
  },
  {
    id: 'prey_lumiear',
    name: 'Lumiear',
    title: 'A Besta Radiante',
    element: 'lux',
    form: 1,
    color: '#FFD700',
    icon: 'fa-sun',
    description: 'Uma criatura de luz pura. Sua presença queima os ímpios e cura os justos.',
    statProfile: { atk: 1.0, def: 1.1, spd: 1.1, mag: 1.5 },
  },
  {
    id: 'prey_magmaq',
    name: 'Magmaq',
    title: 'O Senhor de Lava',
    element: 'ignis',
    form: 2,
    color: '#ff6b35',
    icon: 'fa-volcano',
    description: 'Um titã de magma que dorme nos vulcões. Seu sangue é lava viva.',
    statProfile: { atk: 1.5, def: 1.3, spd: 0.5, mag: 1.1 },
  },
  {
    id: 'prey_abyssalis',
    name: 'Abyssalis',
    title: 'O Predador Abissal',
    element: 'aqua',
    form: 2,
    color: '#1a5276',
    icon: 'fa-water',
    description: 'Uma fera das trevas oceânicas. Seus olhos brilham nas profundezas sem luz.',
    statProfile: { atk: 1.3, def: 1.2, spd: 1.0, mag: 1.3 },
  },
];

// Seleciona um PREY do catálogo deterministicamente por dia.
// Como a missao prey tem cooldown de 30 dias, cada ciclo dará um PREY diferente.
export function getPreyForDay(day: number): PreyDef {
  return PREY_CATALOG[((day % PREY_CATALOG.length) + PREY_CATALOG.length) % PREY_CATALOG.length];
}

// ===== Ranks =====
export type RankId = 'recruta' | 'aprendiz' | 'cacador' | 'veterano' | 'elite' | 'lenda';

export interface RankDef {
  id: RankId;
  name: string;
  prRequired: number;       // PR necessário para ALCANÇAR este rank
  color: string;             // cor hex do banner/insígnia
  icon: string;              // classe Font Awesome da insígnia
  emoji: string;
  // Bônus passivos aplicados a todas as batalhas:
  goldBonusPct: number;      // ex: 0.05 = +5% ouro
  expBonusPct: number;       // ex: 0.05 = +5% EXP
  // Tokens gratuitos por semana (reivindicáveis pelo jogador):
  weeklyTokens: number;
  // Balcão de equipamentos: POOL de amuletos disponíveis para este rank.
  // A cada 15 dias (ou ao subir de rank), 2 amuletos são sorteados deste pool.
  // O pool tem variedade (ATK puro, DEF puro, HPmax+stat, misto) para que a
  // rotatividade seja significativa.
  counterAmuletPool: string[];
  counterGoldPrice: number;
  // Token price é fixo em 5 para todas as compras de balcão.
}

export const GUILD_RANKS: RankDef[] = [
  {
    id: 'recruta',
    name: 'Recruta',
    prRequired: 0,
    color: '#8B5A2B', // marrom
    icon: 'fa-shield-halved',
    emoji: '🥉',
    goldBonusPct: 0,
    expBonusPct: 0,
    weeklyTokens: 0,
    counterAmuletPool: [
      'guild_amulet_recruta_atk',    // +5 ATK
      'guild_amulet_recruta_def',    // +5 DEF
      'guild_amulet_recruta_mixed',  // +3 ATK +3 DEF
      'guild_amulet_recruta_hp_atk', // +15 HP +3 ATK
      'guild_amulet_recruta_hp_def', // +15 HP +3 DEF
      'guild_amulet_recruta_hp_spd', // +20 HP +2 SPD +2 MAG
    ],
    counterGoldPrice: 200,
  },
  {
    id: 'aprendiz',
    name: 'Aprendiz',
    prRequired: 20,
    color: '#7d7d7d', // cinza
    icon: 'fa-shield',
    emoji: '🥈',
    goldBonusPct: 0.05,
    expBonusPct: 0.05,
    weeklyTokens: 1,
    counterAmuletPool: [
      'guild_amulet_aprendiz_atk',    // +7 ATK
      'guild_amulet_aprendiz_def',    // +7 DEF
      'guild_amulet_aprendiz_mixed',  // +4 ATK +4 DEF
      'guild_amulet_aprendiz_hp_atk', // +25 HP +4 ATK
      'guild_amulet_aprendiz_hp_def', // +25 HP +4 DEF
      'guild_amulet_aprendiz_hp_spd', // +30 HP +3 SPD +3 MAG
    ],
    counterGoldPrice: 350,
  },
  {
    id: 'cacador',
    name: 'Caçador',
    prRequired: 60,
    color: '#27ae60', // verde
    icon: 'fa-crosshairs',
    emoji: '🎯',
    goldBonusPct: 0.08,
    expBonusPct: 0.08,
    weeklyTokens: 2,
    counterAmuletPool: [
      'guild_amulet_cacador_atk',    // +10 ATK
      'guild_amulet_cacador_def',    // +10 DEF
      'guild_amulet_cacador_mixed',  // +6 ATK +6 DEF
      'guild_amulet_cacador_hp_atk', // +40 HP +5 ATK
      'guild_amulet_cacador_hp_def', // +40 HP +5 DEF
      'guild_amulet_cacador_hp_spd', // +50 HP +4 SPD +4 MAG
      ...tieredAmuletIds(15),
    ],
    counterGoldPrice: 500,
  },
  {
    id: 'veterano',
    name: 'Veterano',
    prRequired: 200,
    color: '#2980b9', // azul
    icon: 'fa-medal',
    emoji: '🔵',
    goldBonusPct: 0.1,
    expBonusPct: 0.1,
    weeklyTokens: 3,
    counterAmuletPool: [
      'guild_amulet_veterano_atk',    // +15 ATK
      'guild_amulet_veterano_def',    // +15 DEF
      'guild_amulet_veterano_mixed',  // +9 ATK +9 DEF
      'guild_amulet_veterano_hp_atk', // +60 HP +7 ATK
      'guild_amulet_veterano_hp_def', // +60 HP +7 DEF
      'guild_amulet_veterano_hp_spd', // +70 HP +5 SPD +5 MAG
      ...tieredAmuletIds(15),
    ],
    counterGoldPrice: 800,
  },
  {
    id: 'elite',
    name: 'Elite',
    prRequired: 600,
    color: '#8e44ad', // roxo
    icon: 'fa-crown',
    emoji: '🟣',
    goldBonusPct: 0.13,
    expBonusPct: 0.13,
    weeklyTokens: 5,
    counterAmuletPool: [
      'guild_amulet_elite_atk',    // +20 ATK +5 SPD
      'guild_amulet_elite_def',    // +20 DEF +5 MAG
      'guild_amulet_elite_mixed',  // +12 ATK +12 DEF
      'guild_amulet_elite_hp_atk', // +90 HP +10 ATK +3 SPD
      'guild_amulet_elite_hp_def', // +90 HP +10 DEF +3 MAG
      'guild_amulet_elite_hp_spd', // +100 HP +6 SPD +6 MAG
      ...tieredAmuletIds(25),
    ],
    counterGoldPrice: 1200,
  },
  {
    id: 'lenda',
    name: 'Lenda',
    prRequired: 800,
    color: '#daa520', // dourado
    icon: 'fa-trophy',
    emoji: '🟡',
    goldBonusPct: 0.15,
    expBonusPct: 0.15,
    weeklyTokens: 8,
    counterAmuletPool: [
      'guild_amulet_lenda_atk',    // +25 ATK +10 SPD
      'guild_amulet_lenda_def',    // +25 DEF +10 MAG
      'guild_amulet_lenda_mixed',  // +16 ATK +16 DEF
      'guild_amulet_lenda_hp_atk', // +130 HP +13 ATK +5 SPD
      'guild_amulet_lenda_hp_def', // +130 HP +13 DEF +5 MAG
      'guild_amulet_lenda_hp_spd', // +150 HP +8 SPD +8 MAG
      ...tieredAmuletIds(25),
    ],
    counterGoldPrice: 2000,
  },
];

// Retorna o rank efetivo do jogador baseado no PR acumulado.
export function getRankForPR(pr: number): RankDef {
  let result = GUILD_RANKS[0];
  for (const r of GUILD_RANKS) {
    if (pr >= r.prRequired) result = r;
  }
  return result;
}

export function getNextRank(rank: RankDef): RankDef | null {
  const idx = GUILD_RANKS.findIndex((r) => r.id === rank.id);
  if (idx < 0 || idx >= GUILD_RANKS.length - 1) return null;
  return GUILD_RANKS[idx + 1];
}

// ===== Missões =====
export type GuildMissionType = 'elemental' | 'alpha' | 'prey';

export interface GuildMissionRewards {
  gold: number;
  exp: number;
  tokens: number;
  pr: number;
  drops?: string[]; // ItemIds de drops adicionais (ex: prey_essence, catalyst_*)
}

export interface GuildMission {
  type: GuildMissionType;
  acceptedDay: number;
  expiresDay: number;
  rank: RankId;       // snapshot do rank do jogador quando aceitou
  target: number;
  progress: number;
  rewards: GuildMissionRewards;
  clues?: number; // pistas da Presa já encontradas
  completed: boolean;  // true quando cumpriu o alvo (mas ainda não resgatou)
  claimed: boolean;    // true quando resgatou recompensas
  // v0.34.1: Elemental — qual elemento deve ser caçado nesta semana.
  // Determinístico por semana (getElementalTargetForWeek). Só vitórias contra
  // inimigos deste elemento contam para o progresso da missão.
  targetElement?: ElementKey;
  // v0.34.1: Prey — qual PREY do catálogo será caçada.
  // Determinístico por dia (getPreyForDay). Permite que o jogador saiba
  // qual fera vai enfrentar antes de aceitar a missão.
  preyId?: string;
}

// Tabela de alvos/recompensas por rank para Eliminação Elemental (semanal)
// Alvos: nº de inimigos elementais a abater.
export const ELEMENTAL_MISSION_TABLE: Record<RankId, { target: number; gold: number; exp: number }> = {
  recruta:  { target: 7,  gold: 80,  exp: 50 },
  aprendiz: { target: 9,  gold: 120, exp: 75 },
  cacador:  { target: 11, gold: 170, exp: 110 },
  veterano: { target: 14, gold: 240, exp: 160 },
  elite:    { target: 18, gold: 350, exp: 230 },
  lenda:    { target: 25, gold: 500, exp: 330 },
};

// Abates de Ameaças (quinzenal): sempre 5 ALFAs.
// Nível do ALFA escala com rank (+N vs player level).
export const ALPHA_MISSION_TABLE: Record<RankId, { levelDelta: number; gold: number; tokens: number }> = {
  recruta:  { levelDelta: 0, gold: 100,  tokens: 2 },
  aprendiz: { levelDelta: 1, gold: 150,  tokens: 2 },
  cacador:  { levelDelta: 2, gold: 250,  tokens: 2 },
  veterano: { levelDelta: 3, gold: 400,  tokens: 2 },
  elite:    { levelDelta: 4, gold: 600,  tokens: 2 },
  lenda:    { levelDelta: 5, gold: 1000, tokens: 2 },
};

// Caça de Presa (mensal): 1 PREY. PREY é mais forte que ALFA, mais fraco que BOSS.
export const PREY_MISSION_TABLE: Record<RankId, {
  levelDelta: number;
  hpMult: number;        // multiplicador do maxHp do player (PREY tem HP próprio)
  gold: number;
  drops: string[];
  // Veterano+: dropa também um fusion_catalyst (aleatório dos 7 catalysts do jogo).
  dropsCatalyst?: boolean;
  catalystChance?: number; // chance do drop (0–1)
  rareCatalyst?: boolean; // Lenda: catalyst raro (ja que todos os catalysts sao legendary, "raro" = 2 essências extras)
}> = {
  recruta:  { levelDelta: 2, hpMult: 1.3, gold: 200,  drops: ['prey_essence'] },
  aprendiz: { levelDelta: 3, hpMult: 1.4, gold: 300,  drops: ['prey_essence'] },
  cacador:  { levelDelta: 4, hpMult: 1.5, gold: 500,  drops: ['prey_essence'] },
  veterano: { levelDelta: 5, hpMult: 1.7, gold: 800,  drops: ['prey_essence'], dropsCatalyst: true, catalystChance: 0.05 },
  elite:    { levelDelta: 6, hpMult: 2.0, gold: 1200, drops: ['prey_essence'], dropsCatalyst: true, catalystChance: 0.08 },
  lenda:    { levelDelta: 8, hpMult: 2.5, gold: 2000, drops: ['prey_essence'], dropsCatalyst: true, catalystChance: 0.12, rareCatalyst: true },
};

// PR ganho por missão (fixo por tipo, não por rank)
export const MISSION_PR_REWARDS: Record<GuildMissionType, number> = {
  elemental: 3,
  alpha: 5,
  prey: 10,
};

// Tokens ganhos por missão (fixos por tipo)
export const MISSION_TOKEN_REWARDS: Record<GuildMissionType, number> = {
  elemental: 1,
  alpha: 2,
  prey: 5,
};

// Validade e cooldowns (em dias)
export const MISSION_VALIDITY_DAYS = 15;
export const MISSION_COOLDOWN_DAYS: Record<GuildMissionType, number> = {
  elemental: 7,
  alpha: 15,
  prey: 30,
};

// Categorias de missão (para exibição no quadro)
export const MISSION_CATALOG: {
  type: GuildMissionType;
  title: string;
  icon: string;
  cadence: string; // texto curto de frequência
  description: string;
}[] = [
  {
    type: 'elemental',
    title: 'Eliminação Elemental',
    icon: 'fa-fire-flame-simple',
    cadence: 'Semanal',
    description: 'Elimine inimigos de um elemento específico. Só vitórias do elemento-alvo contam.',
  },
  {
    type: 'alpha',
    title: 'Abates de Ameaças',
    icon: 'fa-skull-crossbones',
    cadence: 'Quinzenal',
    description: 'Elimine 5 ALFAs. Eles são inimigos fortes encontrados em diversas rotas.',
  },
  {
    type: 'prey',
    title: 'Caça de Presa',
    icon: 'fa-paw',
    cadence: 'Mensal',
    description: '',
  },
];

// ===== Tokens: custos de compra =====
export const TOKEN_COSTS = {
  recipeBasic: 3,
  recipeRare: 8,
  recipeEpic: 15,
  counterEquipment: 5, // alternativa ao ouro no balcão
  elementalFragment: 2, // fragmento elemental escolhido
} as const;

// Receitas vendidas pela guilda (aprendidas via tokens).
// Cada receita requer essência de presa + ouro + (opcional) fragmentos elementais.
export interface GuildRecipeOffer {
  id: string;                  // recipeId = resultItemId
  resultItemId: string;
  name: string;
  tier: 'basic' | 'rare' | 'epic';
  tokenCost: number;
  goldCost: number;
  materials: Record<string, number>; // ingredientes de crafting
  description: string;
  // v0.34.1: Rank mínimo para visualizar/comprar esta receita.
  // Receitas de tier básico são acessíveis desde o Recruta; raras exigem Caçador+;
  // épicas exigem Elite+. Filtrado na UI — se o rank não for compatível, a receita
  // não aparece na listagem do balcão.
  minRank: RankId;
}

// ===== Tônicos permanentes: 3 níveis × 4 atributos, um uso de cada por monstro =====
export interface GuildTonic {
  id: string; recipeId: string; name: string; description: string; color: string;
  stat: 'attack' | 'defense' | 'speed' | 'magic';
  kind: 'buff_atk' | 'buff_def' | 'buff_spd' | 'buff_mag';
  amount: number;
  tier: 'basic' | 'rare' | 'epic';
  tokenCost: number; goldCost: number; materials: Record<string, number>;
  minRank: 'recruta' | 'cacador' | 'elite';
}

const TONIC_STATS = [
  { key: 'atk', label: 'ATK', stat: 'attack', fragment: 'fragment_ignis' },
  { key: 'def', label: 'DEF', stat: 'defense', fragment: 'fragment_terra' },
  { key: 'spd', label: 'SPD', stat: 'speed', fragment: 'fragment_ventus' },
  { key: 'mag', label: 'MAG', stat: 'magic', fragment: 'fragment_aqua' },
] as const;

// `old` é o atributo que mantém o id antigo (saves e receitas já aprendidas continuam valendo)
const TONIC_TIERS = [
  { base: 'apprentice', old: 'atk', of: 'do Aprendiz', amount: 6, tier: 'basic', tokenCost: 3, goldCost: 80, essence: 1, fragments: 1, extra: {}, minRank: 'recruta', color: '#9e9e9e' },
  { base: 'hunter', old: 'spd', of: 'do Caçador', amount: 12, tier: 'rare', tokenCost: 8, goldCost: 200, essence: 3, fragments: 2, extra: {}, minRank: 'cacador', color: '#27ae60' },
  { base: 'legend', old: 'mag', of: 'da Elite', amount: 18, tier: 'epic', tokenCost: 15, goldCost: 500, essence: 5, fragments: 0, extra: { ancient_shard: 1, essence_crystal: 2 }, minRank: 'elite', color: '#8e44ad' },
] as const;

export const GUILD_TONICS: GuildTonic[] = TONIC_TIERS.flatMap((t) => TONIC_STATS.map((s) => {
  const suffix = s.key === t.old ? t.base : `${t.base}_${s.key}`;
  const materials: Record<string, number> = { prey_essence: t.essence, ...t.extra };
  if (t.fragments) materials[s.fragment] = t.fragments;
  return {
    id: `guild_tonic_${suffix}`,
    recipeId: `guild_recipe_tonic_${suffix}`,
    name: `Tônico de ${s.label} ${t.of}`,
    description: `+${t.amount} ${s.label} permanente (sobe também o teto). 1 uso por monstro.`,
    color: t.color, stat: s.stat, kind: `buff_${s.key}` as const, amount: t.amount,
    tier: t.tier, tokenCost: t.tokenCost, goldCost: t.goldCost, materials, minRank: t.minRank,
  };
}));

const tonicOffers = (tier: GuildTonic['tier']): GuildRecipeOffer[] =>
  GUILD_TONICS.filter((t) => t.tier === tier).map((t) => ({
    id: t.recipeId, resultItemId: t.id, name: t.name, tier: t.tier, tokenCost: t.tokenCost,
    goldCost: t.goldCost, materials: t.materials, description: t.description, minRank: t.minRank,
  }));

export const GUILD_RECIPES: GuildRecipeOffer[] = [
  // ----- Básicas (3 tokens, Recreta+) -----
  ...tonicOffers('basic'),
  {
    id: 'guild_recipe_potion_greater',
    resultItemId: 'potion_hp_greater',
    name: 'Poção Maior (Receita)',
    tier: 'basic',
    tokenCost: 3,
    goldCost: 60,
    materials: { prey_essence: 1, fragment_ignis: 2 },
    description: 'Cura 80 HP. Receita de crafting — fabricável no Inventário.',
    minRank: 'recruta',
  },
  // ----- Raras (8 tokens, Cacador+) -----
  ...tonicOffers('rare'),
  {
    id: 'guild_recipe_potion_supreme',
    resultItemId: 'potion_hp_supreme',
    name: 'Poção Suprema (Receita)',
    tier: 'rare',
    tokenCost: 8,
    goldCost: 200,
    materials: { prey_essence: 2, fragment_terra: 2 },
    description: 'Cura 350 HP. Receita de crafting — fabricável no Inventário.',
    minRank: 'cacador',
  },
  {
    id: 'guild_recipe_amulet_balance',
    resultItemId: 'guild_amulet_balance_rare',
    name: 'Amuleto Equilibrado (Receita)',
    tier: 'rare',
    tokenCost: 8,
    goldCost: 150,
    materials: { prey_essence: 3, essence_crystal: 1 },
    description: 'Amuleto: +6 ATK, +6 DEF, +6 SPD, +6 MAG.',
    minRank: 'cacador',
  },
  // ----- Épicas (15 tokens, Elite+) -----
  ...tonicOffers('epic'),
  {
    id: 'guild_recipe_amulet_ascendant',
    resultItemId: 'guild_amulet_ascendant',
    name: 'Amuleto Ascendente (Receita)',
    tier: 'epic',
    tokenCost: 15,
    goldCost: 600,
    materials: { prey_essence: 5, ancient_shard: 1, essence_crystal: 2 },
    description: 'Amuleto épico: +12 ATK, +12 DEF, +5 SPD, +5 MAG.',
    minRank: 'elite',
  },
];

// ===== Balcão de equipamentos (quinzenal) =====
// 2 itens ofertados a cada 15 dias, rank-tier.
// ItemIds referenciam amuletos definidos em itemsData.ts (GUILD_AMULET_ITEMS).
export interface GuildCounterOffer {
  itemId: string;
  goldPrice: number;
  tokenPrice: number;
  // comprado: rastreia se este offer ja foi comprado neste ciclo
  bought: boolean;
}

// ===== Balcão: consumíveis (somente tokens) =====
// A cada ciclo do balcão: 1 poção + 1 elixir temporário, com estoque limitado.
export interface GuildConsumableOffer {
  itemId: string;
  tokenPrice: number;
  stock: number; // unidades restantes neste ciclo
}
export const COUNTER_POTION_POOL: GuildConsumableOffer[] = [
  { itemId: 'potion_hp_medium', tokenPrice: 1, stock: 3 },
  { itemId: 'potion_energy',    tokenPrice: 2, stock: 3 },
  { itemId: 'potion_hp_full',   tokenPrice: 3, stock: 3 },
  { itemId: 'antidote',         tokenPrice: 1, stock: 3 },
  { itemId: 'shield_potion',    tokenPrice: 2, stock: 3 },
  { itemId: 'berserk_potion',   tokenPrice: 2, stock: 3 },
];
export const COUNTER_ELIXIR_POOL: GuildConsumableOffer[] = [
  { itemId: 'temp_elixir_atk', tokenPrice: 4, stock: 2 },
  { itemId: 'temp_elixir_def', tokenPrice: 4, stock: 2 },
  { itemId: 'temp_elixir_spd', tokenPrice: 4, stock: 2 },
  { itemId: 'temp_elixir_mag', tokenPrice: 4, stock: 2 },
];

// ===== Helpers: gerar instância de missão =====
export function buildMission(
  type: GuildMissionType,
  rank: RankId,
  currentDay: number,
): GuildMission {
  const rewards: GuildMissionRewards = {
    gold: 0,
    exp: 0,
    tokens: MISSION_TOKEN_REWARDS[type],
    pr: MISSION_PR_REWARDS[type],
  };

  let target = 0;
  let targetElement: ElementKey | undefined;
  let preyId: string | undefined;

  if (type === 'elemental') {
    const t = ELEMENTAL_MISSION_TABLE[rank];
    target = t.target;
    rewards.gold = t.gold;
    rewards.exp = t.exp;
    // v0.34.1: elemento-alvo semanal (determinístico por semana).
    targetElement = getElementalTargetForWeek(getWeekNumber(currentDay));
    // v0.34.2: Essência de Presa vem de todas as missões da guilda.
    rewards.drops = ['prey_essence'];
  } else if (type === 'alpha') {
    const t = ALPHA_MISSION_TABLE[rank];
    target = 5;
    rewards.gold = t.gold;
    // v0.34.2: Essência de Presa vem de todas as missões da guilda.
    rewards.drops = ['prey_essence', 'prey_essence'];
  } else {
    const t = PREY_MISSION_TABLE[rank];
    target = 1;
    rewards.gold = t.gold;
    rewards.drops = [...t.drops, 'prey_essence', 'prey_essence', 'prey_essence']; // 3 essências (prey é a principal fonte)
    // v0.34.1: PREY específica do catálogo (determinística por dia).
    preyId = getPreyForDay(currentDay).id;
  }

  return {
    type,
    acceptedDay: currentDay,
    expiresDay: currentDay + MISSION_VALIDITY_DAYS,
    rank,
    target,
    progress: 0,
    rewards,
    completed: false,
    claimed: false,
    targetElement,
    preyId,
  };
}

// ===== Definição dos amuletos da guilda (também registrados em itemsData.ts) =====
// Estes defs são exportados para itemsData.ts mesclar em ALL_ITEMS.
// v0.34.1: variedade expandida — além dos amuletos ATK/DEF puros por rank,
// agora há variantes mistas (ATK+DEF) e HPmax+stat para dar sentido à rotatividade
// quinzenal do balcão.
export const GUILD_AMULET_DEFS: ItemDef[] = [
  // ===== Recruta (tier baixo, stats 3-5) =====
  makeGuildAmulet('guild_amulet_recruta_atk',    'Amuleto do Recruta (ATK)',     5, 0, 0, 0, 0, '#cd7f32', 'common'),
  makeGuildAmulet('guild_amulet_recruta_def',    'Amuleto do Recruta (DEF)',     0, 5, 0, 0, 0, '#cd7f32', 'common'),
  makeGuildAmulet('guild_amulet_recruta_mixed',  'Amuleto do Recruta (Misto)',  3, 3, 0, 0, 0, '#cd7f32', 'common'),
  makeGuildAmulet('guild_amulet_recruta_hp_atk', 'Talismã do Recruta (Vida+ATK)', 3, 0, 0, 0, 15, '#cd7f32', 'common'),
  makeGuildAmulet('guild_amulet_recruta_hp_def', 'Talismã do Recruta (Vida+DEF)', 0, 3, 0, 0, 15, '#cd7f32', 'common'),
  makeGuildAmulet('guild_amulet_recruta_hp_spd', 'Talismã do Recruta (Vida+Vel)', 0, 0, 2, 2, 20, '#cd7f32', 'common'),
  // ===== Aprendiz (tier médio-baixo, stats 4-7) =====
  makeGuildAmulet('guild_amulet_aprendiz_atk',    'Amuleto do Aprendiz (ATK)',     7, 0, 0, 0, 0, '#9e9e9e', 'uncommon'),
  makeGuildAmulet('guild_amulet_aprendiz_def',    'Amuleto do Aprendiz (DEF)',     0, 7, 0, 0, 0, '#9e9e9e', 'uncommon'),
  makeGuildAmulet('guild_amulet_aprendiz_mixed',  'Amuleto do Aprendiz (Misto)',  4, 4, 0, 0, 0, '#9e9e9e', 'uncommon'),
  makeGuildAmulet('guild_amulet_aprendiz_hp_atk', 'Talismã do Aprendiz (Vida+ATK)', 4, 0, 0, 0, 25, '#9e9e9e', 'uncommon'),
  makeGuildAmulet('guild_amulet_aprendiz_hp_def', 'Talismã do Aprendiz (Vida+DEF)', 0, 4, 0, 0, 25, '#9e9e9e', 'uncommon'),
  makeGuildAmulet('guild_amulet_aprendiz_hp_spd', 'Talismã do Aprendiz (Vida+Vel)', 0, 0, 3, 3, 30, '#9e9e9e', 'uncommon'),
  // ===== Caçador (tier médio, stats 5-10) =====
  makeGuildAmulet('guild_amulet_cacador_atk',    'Amuleto do Caçador (ATK)',     10, 0, 0, 0, 0, '#27ae60', 'uncommon'),
  makeGuildAmulet('guild_amulet_cacador_def',    'Amuleto do Caçador (DEF)',     0, 10, 0, 0, 0, '#27ae60', 'uncommon'),
  makeGuildAmulet('guild_amulet_cacador_mixed',  'Amuleto do Caçador (Misto)',   6, 6, 0, 0, 0, '#27ae60', 'uncommon'),
  makeGuildAmulet('guild_amulet_cacador_hp_atk', 'Talismã do Caçador (Vida+ATK)', 5, 0, 0, 0, 40, '#27ae60', 'uncommon'),
  makeGuildAmulet('guild_amulet_cacador_hp_def', 'Talismã do Caçador (Vida+DEF)', 0, 5, 0, 0, 40, '#27ae60', 'uncommon'),
  makeGuildAmulet('guild_amulet_cacador_hp_spd', 'Talismã do Caçador (Vida+Vel)', 0, 0, 4, 4, 50, '#27ae60', 'uncommon'),
  // ===== Veterano (tier médio-alto, stats 7-15) =====
  makeGuildAmulet('guild_amulet_veterano_atk',    'Amuleto do Veterano (ATK)',     15, 0, 0, 0, 0, '#2980b9', 'rare'),
  makeGuildAmulet('guild_amulet_veterano_def',    'Amuleto do Veterano (DEF)',     0, 15, 0, 0, 0, '#2980b9', 'rare'),
  makeGuildAmulet('guild_amulet_veterano_mixed',  'Amuleto do Veterano (Misto)',   9, 9, 0, 0, 0, '#2980b9', 'rare'),
  makeGuildAmulet('guild_amulet_veterano_hp_atk', 'Talismã do Veterano (Vida+ATK)', 7, 0, 0, 0, 60, '#2980b9', 'rare'),
  makeGuildAmulet('guild_amulet_veterano_hp_def', 'Talismã do Veterano (Vida+DEF)', 0, 7, 0, 0, 60, '#2980b9', 'rare'),
  makeGuildAmulet('guild_amulet_veterano_hp_spd', 'Talismã do Veterano (Vida+Vel)', 0, 0, 5, 5, 70, '#2980b9', 'rare'),
  // ===== Elite (tier alto, stats 10-20 + bônus secundário) =====
  makeGuildAmulet('guild_amulet_elite_atk',    'Amuleto de Elite (ATK)',     20, 0, 5, 0, 0, '#8e44ad', 'epic'),
  makeGuildAmulet('guild_amulet_elite_def',    'Amuleto de Elite (DEF)',     0, 20, 0, 5, 0, '#8e44ad', 'epic'),
  makeGuildAmulet('guild_amulet_elite_mixed',  'Amuleto de Elite (Misto)',   12, 12, 0, 0, 0, '#8e44ad', 'epic'),
  makeGuildAmulet('guild_amulet_elite_hp_atk', 'Talismã de Elite (Vida+ATK)', 10, 0, 3, 0, 90, '#8e44ad', 'epic'),
  makeGuildAmulet('guild_amulet_elite_hp_def', 'Talismã de Elite (Vida+DEF)', 0, 10, 0, 3, 90, '#8e44ad', 'epic'),
  makeGuildAmulet('guild_amulet_elite_hp_spd', 'Talismã de Elite (Vida+Vel)', 0, 0, 6, 6, 100, '#8e44ad', 'epic'),
  // ===== Lenda (tier máximo, stats 13-25 + bônus secundário maior) =====
  makeGuildAmulet('guild_amulet_lenda_atk',    'Amuleto de Lenda (ATK)',     25, 0, 10, 0, 0, '#daa520', 'legendary'),
  makeGuildAmulet('guild_amulet_lenda_def',    'Amuleto de Lenda (DEF)',     0, 25, 0, 10, 0, '#daa520', 'legendary'),
  makeGuildAmulet('guild_amulet_lenda_mixed',  'Amuleto de Lenda (Misto)',   16, 16, 0, 0, 0, '#daa520', 'legendary'),
  makeGuildAmulet('guild_amulet_lenda_hp_atk', 'Talismã de Lenda (Vida+ATK)', 13, 0, 5, 0, 130, '#daa520', 'legendary'),
  makeGuildAmulet('guild_amulet_lenda_hp_def', 'Talismã de Lenda (Vida+DEF)', 0, 13, 0, 5, 130, '#daa520', 'legendary'),
  makeGuildAmulet('guild_amulet_lenda_hp_spd', 'Talismã de Lenda (Vida+Vel)', 0, 0, 8, 8, 150, '#daa520', 'legendary'),
  // --- Amuleto equilibrado raro (receita da guilda) ---
  {
    id: 'guild_amulet_balance_rare',
    name: 'Amuleto do Equilíbrio',
    description: '+6 ATK, +6 DEF, +6 SPD, +6 MAG. Fabricado com Essência de Presa.',
    icon: 'fa-circle-nodes',
    category: 'equipment',
    rarity: 'rare',
    color: '#1abc9c',
    sellable: true,
    destroyable: false,
    sellPrice: 150,
    statBonus: { atkBonus: 6, defBonus: 6, speedBonus: 6, magicBonus: 6 },
  },
  // --- Amuleto ascendente épico (receita da guilda) ---
  {
    id: 'guild_amulet_ascendant',
    name: 'Amuleto Ascendente',
    description: '+12 ATK, +12 DEF, +5 SPD, +5 MAG. Relíquia de caçadores lendários.',
    icon: 'fa-khanda',
    category: 'equipment',
    rarity: 'epic',
    color: '#ff6b35',
    sellable: true,
    destroyable: false,
    sellPrice: 400,
    statBonus: { atkBonus: 12, defBonus: 12, speedBonus: 5, magicBonus: 5 },
  },
  // --- Tônicos permanentes da guilda (consumíveis de rancho que aumentam cap de stat) ---
  // Estes são itens que ao serem usados aplicam tempBuff permanente ao monstro ativo.
  // Implementação reusa o sistema de tônico existente (ver gameLogic.applyTonic).
  ...GUILD_TONICS.map((t) => makeGuildTonic(t)),
  // --- Fragmentos elementais (vendidos por tokens, escolhidos pelo jogador) ---
  // Reaproveita os fragmentos já definidos — aqui só os IDs para validação.
];

function makeGuildAmulet(
  id: string,
  name: string,
  atk: number,
  def: number,
  spd: number,
  mag: number,
  hp: number,
  color: string,
  rarity: ItemDef['rarity'],
): ItemDef {
  const parts: string[] = [];
  if (hp) parts.push(`+${hp} HP`);
  if (atk) parts.push(`+${atk} ATK`);
  if (def) parts.push(`+${def} DEF`);
  if (spd) parts.push(`+${spd} SPD`);
  if (mag) parts.push(`+${mag} MAG`);
  // Ícone: prioriza o stat principal (HP > ATK > DEF > SPD/MAG)
  const icon = hp > 0 && atk === 0 && def === 0 ? 'fa-heart'
    : atk > 0 && def > 0 ? 'fa-circle-nodes'
    : atk > 0 ? 'fa-hand-fist'
    : 'fa-shield-halved';
  return {
    id,
    name,
    description: `${parts.join(', ')}. Fornecido pela Guilda.`,
    icon,
    category: 'equipment',
    rarity,
    color,
    sellable: true,
    destroyable: false,
    sellPrice: Math.round((atk + def) * 8 + (spd + mag) * 12 + hp * 0.8),
    statBonus: {
      hpBonus: hp || undefined,
      atkBonus: atk || undefined,
      defBonus: def || undefined,
      speedBonus: spd || undefined,
      magicBonus: mag || undefined,
    } as ItemStatBonus,
  };
}

function makeGuildTonic(t: GuildTonic): ItemDef {
  return {
    id: t.id,
    name: t.name,
    description: t.description,
    icon: 'fa-flask-vial',
    category: 'consumable',
    rarity: t.tier === 'basic' ? 'uncommon' : t.tier === 'rare' ? 'rare' : 'epic',
    color: t.color,
    sellable: false,
    destroyable: false,
    sellPrice: 0,
    usableInRanch: true,
    usableInBattle: false,
    effect: { kind: t.kind, amount: t.amount, buffTurns: 0 }, // aplicado em useInventoryItem
  };
}

// IDs de catalysts do jogo (para drop aleatório em PREY Veterano+)
// v0.44.6: inclui os CATALYST-ONLY (Pena Celeste, Olho do Deserto)
export const FUSION_CATALYST_IDS = [
  'catalyst_inferno',
  'catalyst_tempest',
  'catalyst_eclipse',
  'catalyst_prism',
  'catalyst_crypt',
  'catalyst_abyss',
  'catalyst_shadowflame',
  'catalyst_phoenix',
  'catalyst_mirage',
];

// Lista de fragmentos elementais (para compra com tokens)
export const ELEMENTAL_FRAGMENT_IDS: { id: string; element: ElementKey; name: string; icon: string; color: string }[] = [
  { id: 'fragment_ignis',  element: 'ignis',  name: 'Fragmento Ignis',  icon: 'fa-fire',    color: '#FF4500' },
  { id: 'fragment_aqua',   element: 'aqua',   name: 'Fragmento Aqua',   icon: 'fa-water',  color: '#008B8B' },
  { id: 'fragment_terra',  element: 'terra',  name: 'Fragmento Terra',  icon: 'fa-mountain',color: '#8B6914' },
  { id: 'fragment_ventus', element: 'ventus', name: 'Fragmento Ventus', icon: 'fa-wind',   color: '#8899AA' },
];

// Início: PR=0, sem missão ativa, sem ofertas
export function createInitialGuildState(currentDay: number): GuildState {
  return {
    reputation: 0,
    tokens: 0,
    tokensClaimedWeek: -1,
    activeMission: null,
    nextElementalDay: 0,
    nextAlphaDay: 0,
    nextPreyDay: 0,
    counterOffers: [],
    consumableOffers: [],
    counterRefreshDay: -1,
    completedElemental: 0,
    completedAlpha: 0,
    completedPrey: 0,
    visitedOnce: false,
    // PR histórico (total acumulado, mesmo após subir de rank — não decai)
    totalPR: 0,
  };
}

// ===== Estado persistido da Guilda =====
// Este tipo é re-exportado em types.ts e referenciado por SaveSlotData.guild.
// Estrutura:
//   - reputation: PR atual (define o rank)
//   - tokens: saldo atual
//   - tokensClaimedWeek: semana (getWeekNumber) em que tokens semanais foram reivindicados (-1 = nunca)
//   - activeMission: única missão ativa no total (todas as 3 categorias compartilham este slot)
//   - nextElementalDay/nextAlphaDay/nextPreyDay: dia em que cooldown da categoria expira (0 = disponível)
//   - counterOffers: 2 itens ofertados pelo balcão no ciclo atual (quinzenal)
//   - counterRefreshDay: dia em que o balcão foi refreshado pela última vez (-1 = nunca)
//   - completedElemental/Alpha/Prey: contadores de missões completadas por categoria (para estatísticas)
//   - visitedOnce: flag da primeira visita (tutorial)
//   - totalPR: histórico de PR acumulado (nunca decai — usado para estatísticas/conquistas)
export interface GuildState {
  reputation: number;
  tokens: number;
  tokensClaimedWeek: number;
  activeMission: GuildMission | null;
  nextElementalDay: number;
  nextAlphaDay: number;
  nextPreyDay: number;
  counterOffers: GuildCounterOffer[];
  consumableOffers?: GuildConsumableOffer[]; // ausente em saves antigos
  counterRefreshDay: number;
  completedElemental: number;
  completedAlpha: number;
  completedPrey: number;
  visitedOnce: boolean;
  totalPR: number;
}

// Rodízio dos tônicos: só um de cada nível por ciclo do balcão (15 dias),
// com atributos diferentes entre os níveis. As outras receitas ficam sempre.
export function guildRecipesInCycle(refreshDay: number): GuildRecipeOffer[] {
  const cycle = Math.floor(Math.max(0, refreshDay) / 15);
  const onOffer = new Set((['basic', 'rare', 'epic'] as const).map((tier, i) => {
    const pool = GUILD_TONICS.filter((t) => t.tier === tier);
    return pool[(cycle + i) % pool.length].recipeId;
  }));
  const tonics = new Set(GUILD_TONICS.map((t) => t.recipeId));
  return GUILD_RECIPES.filter((r) => !tonics.has(r.id) || onOffer.has(r.id));
}
