// =============================================================================
// guildLogic.ts — Mutações de estado da Guilda
// =============================================================================
// Funções puras que operam sobre o estado do jogo (gs). Cada função recebe o
// gs mutável e retorna um objeto descrevendo o resultado (sucesso/erro + msg).
//
// As funções são chamadas pelo RunaRancher.tsx (callbacks de GuildModal) e por
// useBattle.ts (tracking de kills + aplicação de bônus de rank).
// =============================================================================

import type { GuildState, GuildMissionType, RankId, ElementKey, Enemy } from './types';
import {
  COUNTER_POTION_POOL, COUNTER_ELIXIR_POOL,
  getRankForPR,
  GUILD_RANKS,
  getNextRank,
  buildMission,
  MISSION_COOLDOWN_DAYS,
  PREY_MISSION_TABLE,
  TOKEN_COSTS,
  GUILD_RECIPES,
  FUSION_CATALYST_IDS,
  ELEMENTAL_FRAGMENT_IDS,
  PREY_CATALOG,
  getPreyForDay,
  getElementalTargetForWeek,
  createInitialGuildState,
} from './guild';
import { getWeekNumber } from './quests';
import { TRAIN_TIERS } from './data';
import { generateItemUid, getItemDef } from './itemsData';

// ===== Result type padronizado =====
export interface GuildOpResult {
  ok: boolean;
  message: string;
  toastType?: 'info' | 'success' | 'danger' | 'gold';
}

// ===== Helpers de estado =====
export function getGuild(gs: any): GuildState {
  if (!gs.guild) {
    gs.guild = createInitialGuildState(gs.day || 1);
  }
  return gs.guild as GuildState;
}

export function getGuildRank(gs: any) {
  const g = getGuild(gs);
  return getRankForPR(g.reputation);
}

// ===== Aceitar missão =====
// Regras:
//   - Apenas 1 missão ativa por vez (todas as categorias compartilham o slot).
//   - Cooldown da categoria precisa ter expirado (nextXDay <= currentDay).
//   - Se a missão ativa expirou ou foi completada/abandonada, libera o slot.
export function canAcceptMission(gs: any, type: GuildMissionType, currentDay: number): GuildOpResult {
  const g = getGuild(gs);
  // Limpa missão expirada ou claim pendente
  cleanupActiveMission(g, currentDay);
  if (g.activeMission && !g.activeMission.claimed) {
    return {
      ok: false,
      message: 'Você já tem uma missão ativa. Conclua ou abandone antes de aceitar outra.',
      toastType: 'danger',
    };
  }
  const cooldownDay = type === 'elemental' ? g.nextElementalDay
    : type === 'alpha' ? g.nextAlphaDay
    : g.nextPreyDay;
  if (currentDay < cooldownDay) {
    const days = cooldownDay - currentDay;
    return {
      ok: false,
      message: `Esta missão está em cooldown. Disponível em ${days} dia${days === 1 ? '' : 's'}.`,
      toastType: 'info',
    };
  }
  return { ok: true, message: '' };
}

export function acceptMission(gs: any, type: GuildMissionType, currentDay: number): GuildOpResult {
  const check = canAcceptMission(gs, type, currentDay);
  if (!check.ok) return check;
  const g = getGuild(gs);
  const rank = getRankForPR(g.reputation);
  const mission = buildMission(type, rank.id, currentDay);
  g.activeMission = mission;
  return {
    ok: true,
    message: `Missão aceita: ${MISSION_TITLE(type)} (${mission.target} alvo${mission.target === 1 ? '' : 's'}).`,
    toastType: 'success',
  };
}

// ===== Abandonar missão ativa =====
// Abandona sem recompensas. Aplica cooldown reduzido (metade) para evitar farms
// instantâneos de categorias.
export function abandonMission(gs: any, currentDay: number): GuildOpResult {
  const g = getGuild(gs);
  if (!g.activeMission) {
    return { ok: false, message: 'Nenhuma missão ativa para abandonar.', toastType: 'danger' };
  }
  const type = g.activeMission.type;
  g.activeMission = null;
  // Cooldown reduzido (metade) ao abandonar
  const cd = Math.ceil(MISSION_COOLDOWN_DAYS[type] / 2);
  setCooldown(g, type, currentDay + cd);
  return {
    ok: true,
    message: `Missão abandonada. Próxima disponível em ${cd} dias.`,
    toastType: 'info',
  };
}

// ===== Tracking de kills (chamado pelo useBattle ao vencer) =====
// type='elemental' → qualquer vitória em batalha normal (não-ALFA, não-PREY, não-raid).
// type='alpha'     → vitória contra ALFA (b.isBoss && !isPrey && !isRaidBoss).
// type='prey'      → vitória contra PREY (b.isPrey).
// enemyElement: elemento do inimigo derrotado. Para missões elementais, só conta
// se o elemento do inimigo corresponde ao targetElement da missão.
export function trackGuildKill(gs: any, type: GuildMissionType, count: number = 1, currentDay: number, enemyElement?: ElementKey): boolean {
  const g = getGuild(gs);
  if (!g.activeMission) return false;
  cleanupActiveMission(g, currentDay);
  // a limpeza pode encerrar a missão (expirada ou já resgatada)
  if (!g.activeMission || g.activeMission.claimed) return false;
  if (g.activeMission.type !== type) return false;
  if (g.activeMission.completed) return false;

  // v0.34.1: Para missões elementais, só conta se o elemento do inimigo corresponde
  // ao targetElement da missão. Se a missão não tiver targetElement (save legado),
  // conta qualquer elemento (backward compat).
  if (type === 'elemental' && g.activeMission.targetElement) {
    if (enemyElement !== g.activeMission.targetElement) return false;
  }

  g.activeMission.progress = Math.min(g.activeMission.target, g.activeMission.progress + count);
  if (g.activeMission.progress >= g.activeMission.target) {
    g.activeMission.completed = true;
    return true; // sinaliza que acabou de completar
  }
  return false;
}

// ===== Reivindicar recompensas de missão completada =====
// Aplica ouro, EXP, tokens, PR e drops. Seta cooldown da categoria.
// Retorna info detalhada para o modal exibir um popup de recompensas.
export interface MissionClaimResult extends GuildOpResult {
  rewards?: {
    gold: number;
    exp: number;
    tokens: number;
    pr: number;
    drops?: string[];
    newRank?: RankId;
    rankedUp?: boolean;
  };
}

export function claimMissionRewards(gs: any, currentDay: number): MissionClaimResult {
  const g = getGuild(gs);
  if (!g.activeMission) {
    return { ok: false, message: 'Nenhuma missão ativa.', toastType: 'danger' };
  }
  const m = g.activeMission;
  if (m.claimed) {
    return { ok: false, message: 'Missão já resgatada.', toastType: 'danger' };
  }
  // Missão expirada sem completar NÃO pode ser resgatada.
  if (currentDay > m.expiresDay && !m.completed) {
    g.activeMission = null;
    return {
      ok: false,
      message: 'A missão expirou sem ser completada. Você perdeu a recompensa.',
      toastType: 'danger',
    };
  }
  if (!m.completed) {
    return { ok: false, message: 'Missão ainda não completada.', toastType: 'danger' };
  }

  // ===== Aplica recompensas =====
  const r = m.rewards;
  const prevRank = getRankForPR(g.reputation);
  gs.gold += r.gold;
  // EXP é aplicada ao monstro ativo (se houver) — caller verifica.
  g.tokens += r.tokens;
  g.reputation += r.pr;
  g.totalPR += r.pr;
  const newRank = getRankForPR(g.reputation);
  const rankedUp = newRank.id !== prevRank.id;

  // Aplica drops (essência, catalysts, etc.)
  if (r.drops && r.drops.length > 0) {
    if (!gs.inventory) {
      gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
    }
    for (const dropId of r.drops) {
      const def = getItemDef(dropId);
      if (!def) continue;
      if (def.category === 'equipment' || def.category === 'fusion_catalyst') {
        gs.inventory.equipments.push({ uid: generateItemUid(), itemId: dropId });
      } else {
        gs.inventory.stackable[dropId] = (gs.inventory.stackable[dropId] || 0) + 1;
      }
    }
  }

  // Catalyst bônus para PREY Veterano+ (1 aleatório dos 7 catalysts do jogo)
  if (m.type === 'prey') {
    const preyTable = PREY_MISSION_TABLE[m.rank];
    if (preyTable.dropsCatalyst && Math.random() < (preyTable.catalystChance ?? 0)) {
      const catalystId = FUSION_CATALYST_IDS[Math.floor(Math.random() * FUSION_CATALYST_IDS.length)];
      gs.inventory.equipments.push({ uid: generateItemUid(), itemId: catalystId });
    }
    // Lenda: 2 essências extras (sempre)
    if (preyTable.rareCatalyst) {
      gs.inventory.stackable['prey_essence'] = (gs.inventory.stackable['prey_essence'] || 0) + 2;
    }
  }

  // Atualiza contadores de conclusão
  if (m.type === 'elemental') g.completedElemental++;
  else if (m.type === 'alpha') g.completedAlpha++;
  else g.completedPrey++;

  // Seta cooldown
  setCooldown(g, m.type, currentDay + MISSION_COOLDOWN_DAYS[m.type]);
  g.activeMission = null;

  return {
    ok: true,
    message: rankedUp
      ? `Missão completada! Subiu para ${newRank.name}! (+${r.pr} PR)`
      : `Missão completada! +${r.gold} ouro, +${r.exp} EXP, +${r.tokens} tokens, +${r.pr} PR.`,
    toastType: 'gold',
    rewards: {
      gold: r.gold,
      exp: r.exp,
      tokens: r.tokens,
      pr: r.pr,
      drops: r.drops,
      newRank: newRank.id,
      rankedUp,
    },
  };
}

// ===== Reivindicar tokens semanais (bônus por rank) =====
// Verifica se a semana mudou desde o último claim. Aplica tokens conforme rank.
export function claimWeeklyTokens(gs: any, currentDay: number): GuildOpResult {
  const g = getGuild(gs);
  const currentWeek = getWeekNumber(currentDay);
  if (g.tokensClaimedWeek === currentWeek) {
    return { ok: false, message: 'Tokens semanais já reivindicados nesta semana.', toastType: 'info' };
  }
  const rank = getRankForPR(g.reputation);
  if (rank.weeklyTokens <= 0) {
    g.tokensClaimedWeek = currentWeek;
    return { ok: false, message: 'Seu rank atual não concede tokens semanais.', toastType: 'info' };
  }
  g.tokens += rank.weeklyTokens;
  g.tokensClaimedWeek = currentWeek;
  return {
    ok: true,
    message: `+${rank.weeklyTokens} tokens semanais recebidos (rank ${rank.name}).`,
    toastType: 'success',
  };
}

export function canClaimWeeklyTokens(gs: any, currentDay: number): boolean {
  const g = getGuild(gs);
  const currentWeek = getWeekNumber(currentDay);
  return g.tokensClaimedWeek !== currentWeek && getRankForPR(g.reputation).weeklyTokens > 0;
}

// ===== Balcão quinzenal =====
// A cada 15 dias (ou na primeira visita, OU quando o rank do jogador muda),
// gera 2 ofertas de amuletos baseadas no rank atual.
// v0.34.1: Agora sorteia 2 amuletos do POOL do rank (6 variantes por rank),
// dando variedade real à rotatividade quinzenal.
export function refreshCounterOffersIfNeeded(gs: any, currentDay: number): boolean {
  const g = getGuild(gs);
  const rank = getRankForPR(g.reputation);
  // Detecta mudança de rank desde o último refresh:
  // - counterRefreshDay < 0 = nunca refreshado
  // - OU as ofertas existentes não pertencem ao pool do rank atual (player subiu de rank)
  const rankChanged = g.counterOffers.length > 0
    && !g.counterOffers.every((o: any) => rank.counterAmuletPool.includes(o.itemId));
  if (g.counterRefreshDay < 0 || currentDay - g.counterRefreshDay >= 15 || g.counterOffers.length === 0 || rankChanged) {
    refreshCounterOffers(gs, currentDay);
    return true;
  }
  // Saves antigos: preenche só os consumíveis, sem trocar os amuletos do ciclo.
  if (!g.consumableOffers?.length) {
    g.consumableOffers = rollConsumableOffers();
    return true;
  }
  return false;
}

function rollConsumableOffers() {
  return [COUNTER_POTION_POOL, COUNTER_ELIXIR_POOL].map(
    (pool) => ({ ...pool[Math.floor(Math.random() * pool.length)] }),
  );
}

export function buyCounterConsumable(gs: any, offerIdx: number): GuildOpResult {
  const g = getGuild(gs);
  const offer = g.consumableOffers?.[offerIdx];
  if (!offer) return { ok: false, message: 'Oferta inválida.', toastType: 'danger' };
  if (offer.stock <= 0) return { ok: false, message: 'Esgotado neste ciclo.', toastType: 'danger' };
  if (g.tokens < offer.tokenPrice) {
    return { ok: false, message: `Tokens insuficientes (precisa ${offer.tokenPrice}).`, toastType: 'danger' };
  }
  g.tokens -= offer.tokenPrice;
  offer.stock--;
  if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
  gs.inventory.stackable[offer.itemId] = (gs.inventory.stackable[offer.itemId] || 0) + 1;
  return {
    ok: true,
    message: `${getItemDef(offer.itemId)?.name || 'Item'} adquirido! Adicionado ao inventário.`,
    toastType: 'gold',
  };
}

export function refreshCounterOffers(gs: any, currentDay: number): void {
  const g = getGuild(gs);
  const rank = getRankForPR(g.reputation);
  // Sorteia 2 amuletos distintos do pool do rank (sem repetição no mesmo ciclo).
  const pool = [...rank.counterAmuletPool];
  const picks: string[] = [];
  for (let i = 0; i < 2 && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    picks.push(pool.splice(idx, 1)[0]);
  }
  g.counterOffers = picks.map((itemId) => ({
    itemId,
    goldPrice: rank.counterGoldPrice,
    tokenPrice: TOKEN_COSTS.counterEquipment,
    bought: false,
  }));
  g.consumableOffers = rollConsumableOffers();
  g.counterRefreshDay = currentDay;
}

// Compra uma oferta do balcão com ouro OU tokens.
// payment: 'gold' | 'tokens'
export function buyCounterOffer(gs: any, offerIdx: number, payment: 'gold' | 'tokens'): GuildOpResult {
  const g = getGuild(gs);
  if (offerIdx < 0 || offerIdx >= g.counterOffers.length) {
    return { ok: false, message: 'Oferta inválida.', toastType: 'danger' };
  }
  const offer = g.counterOffers[offerIdx];
  if (offer.bought) {
    return { ok: false, message: 'Este item já foi comprado neste ciclo.', toastType: 'danger' };
  }
  if (payment === 'gold') {
    if (gs.gold < offer.goldPrice) {
      return { ok: false, message: `Ouro insuficiente (precisa ${offer.goldPrice}).`, toastType: 'danger' };
    }
    gs.gold -= offer.goldPrice;
  } else {
    if (g.tokens < offer.tokenPrice) {
      return { ok: false, message: `Tokens insuficientes (precisa ${offer.tokenPrice}).`, toastType: 'danger' };
    }
    g.tokens -= offer.tokenPrice;
  }
  // Adiciona o amuleto ao inventário como equipment instance
  if (!gs.inventory) {
    gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
  }
  const uid = generateItemUid();
  gs.inventory.equipments.push({ uid, itemId: offer.itemId });
  offer.bought = true;
  const def = getItemDef(offer.itemId);
  return {
    ok: true,
    message: `${def?.name || 'Item'} adquirido! Adicionado ao inventário.`,
    toastType: 'gold',
  };
}

// ===== Comprar receita com tokens =====
// Adiciona a receita a learnedRecipes. O crafting real é feito no Inventário.
export function buyRecipe(gs: any, recipeId: string): GuildOpResult {
  const g = getGuild(gs);
  const offer = GUILD_RECIPES.find((r) => r.id === recipeId);
  if (!offer) {
    return { ok: false, message: 'Receita inválida.', toastType: 'danger' };
  }
  if (g.tokens < offer.tokenCost) {
    return { ok: false, message: `Tokens insuficientes (precisa ${offer.tokenCost}).`, toastType: 'danger' };
  }
  if (!gs.inventory) {
    gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
  }
  if (gs.inventory.learnedRecipes.includes(recipeId)) {
    return { ok: false, message: 'Receita já aprendida.', toastType: 'info' };
  }
  g.tokens -= offer.tokenCost;
  gs.inventory.learnedRecipes.push(recipeId);
  return {
    ok: true,
    message: `Receita "${offer.name}" aprendida! Fabricável no Inventário.`,
    toastType: 'success',
  };
}

// ===== Comprar fragmento elemental com tokens (compra múltipla) =====
// v0.34.1: Agora suporta compra múltipla (quantity param) — o jogador pode
// comprar vários fragmentos de uma vez, como na loja.
export function buyElementalFragment(gs: any, fragmentId: string, quantity: number = 1): GuildOpResult {
  const g = getGuild(gs);
  const frag = ELEMENTAL_FRAGMENT_IDS.find((f) => f.id === fragmentId);
  if (!frag) {
    return { ok: false, message: 'Fragmento inválido.', toastType: 'danger' };
  }
  const totalCost = TOKEN_COSTS.elementalFragment * quantity;
  if (g.tokens < totalCost) {
    return { ok: false, message: `Tokens insuficientes (precisa ${totalCost} para ${quantity}x).`, toastType: 'danger' };
  }
  if (!gs.inventory) {
    gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
  }
  g.tokens -= totalCost;
  gs.inventory.stackable[fragmentId] = (gs.inventory.stackable[fragmentId] || 0) + quantity;
  return {
    ok: true,
    message: `+${quantity} ${frag.name} adicionado(s) ao inventário.`,
    toastType: 'success',
  };
}

// ===== Treinos avançados =====
// Compra única: exige rank e um monstro ativo no nível pedido; depois vale para qualquer monstro.
export function buyTraining(gs: any, monsterLevel: number): { ok: boolean; message: string } {
  const g = getGuild(gs);
  const next = (gs.trainingTier ?? 0) + 1;
  const tier = TRAIN_TIERS[next];
  if (!tier) return { ok: false, message: 'Você já tem todos os treinos.' };
  const rankIdx = (id: string) => GUILD_RANKS.findIndex((r) => r.id === id);
  if (rankIdx(getRankForPR(g.reputation).id) < rankIdx(tier.rank)) return { ok: false, message: `Requer rank ${GUILD_RANKS[rankIdx(tier.rank)].name}.` };
  if (monsterLevel < tier.level) return { ok: false, message: `Requer monstro ativo Nv.${tier.level}.` };
  if (gs.gold < tier.price || g.tokens < tier.tokens) return { ok: false, message: `Precisa de ${tier.price} ouro e ${tier.tokens} tokens.` };
  gs.gold -= tier.price;
  g.tokens -= tier.tokens;
  gs.trainingTier = next;
  gs.trainingPick = next;
  return { ok: true, message: `Treino ${tier.name} liberado!` };
}

// ===== Aplicar bônus de rank (ouro/EXP) =====
// Chamado pelo useBattle no cálculo de recompensas.
export function applyRankBonus(gs: any, gold: number, exp: number): { gold: number; exp: number } {
  const g = getGuild(gs);
  const rank = getRankForPR(g.reputation);
  return {
    gold: Math.floor(gold * (1 + rank.goldBonusPct)),
    exp: Math.floor(exp * (1 + rank.expBonusPct)),
  };
}

// ===== Gerar inimigo PREY para a missão =====
// PREY = fera rara e exclusiva do catálogo (nome próprio, elemento, perfil de stats).
// HP = hpMult × player.maxHp; nível = player.level + levelDelta.
// v0.34.1: Agora usa PREY_CATALOG para identidade visual e perfil de stats.
export function buildPreyEnemy(playerLevel: number, playerMaxHp: number, rank: RankId, preyId?: string): Enemy {
  const t = PREY_MISSION_TABLE[rank];
  const lvl = playerLevel + t.levelDelta;
  const maxHp = Math.floor(playerMaxHp * t.hpMult);
  // Stats base escalonados por nível
  const baseAtk = 8 + lvl * 2;
  const baseDef = 6 + lvl * 1.8;
  const baseSpd = 5 + lvl * 1.5;
  const baseMag = 7 + lvl * 1.7;
  // Busca a PREY do catálogo (fallback para a primeira se não encontrada)
  const prey = preyId
    ? PREY_CATALOG.find((p) => p.id === preyId) || PREY_CATALOG[0]
    : PREY_CATALOG[0];
  return {
    name: prey.name,
    element: prey.element,
    bodyElement: null,
    colorElement: null,
    fusionData: null,
    form: prey.form as any,
    level: lvl,
    maxHp,
    hp: maxHp,
    // Aplica o perfil de stats da PREY (multiplicadores específicos por fera)
    attack: Math.floor(baseAtk * 1.3 * prey.statProfile.atk),
    defense: Math.floor(baseDef * 1.2 * prey.statProfile.def),
    speed: Math.floor(baseSpd * 1.1 * prey.statProfile.spd),
    magic: Math.floor(baseMag * 1.2 * prey.statProfile.mag),
    defending: false,
    isBossMonster: true,
  } as Enemy;
}

// ===== Cleanup: remove missão expirada/claimada =====
// Retorna true se algo mudou.
export function cleanupActiveMission(g: GuildState, currentDay: number): boolean {
  if (!g.activeMission) return false;
  const m = g.activeMission;
  // Se já foi claimada, limpa o slot (deixa pronto para próxima)
  if (m.claimed) {
    g.activeMission = null;
    return true;
  }
  // Se expirou sem ser completada, limpa e seta cooldown reduzido (metade)
  if (currentDay > m.expiresDay && !m.completed) {
    const cd = Math.ceil(MISSION_COOLDOWN_DAYS[m.type] / 2);
    setCooldown(g, m.type, currentDay + cd);
    g.activeMission = null;
    return true;
  }
  return false;
}

// ===== Helpers internos =====
function setCooldown(g: GuildState, type: GuildMissionType, day: number): void {
  if (type === 'elemental') g.nextElementalDay = day;
  else if (type === 'alpha') g.nextAlphaDay = day;
  else g.nextPreyDay = day;
}

function MISSION_TITLE(type: GuildMissionType): string {
  if (type === 'elemental') return 'Eliminação Elemental';
  if (type === 'alpha') return 'Abates de Ameaças';
  return 'Caça de Presa';
}

// ===== Info para UI: detalhes de uma missão candidata =====
// Retorna os valores que a missão TERIA se aceita agora (para exibir no quadro).
// v0.34.1: Agora inclui targetElement (para elemental) e preyInfo (para prey).
export function previewMission(type: GuildMissionType, gs: any, currentDay: number) {
  const g = getGuild(gs);
  const rank = getRankForPR(g.reputation);
  const m = buildMission(type, rank.id, currentDay);
  const cdDay = type === 'elemental' ? g.nextElementalDay
    : type === 'alpha' ? g.nextAlphaDay
    : g.nextPreyDay;
  const available = currentDay >= cdDay;
  const daysUntil = available ? 0 : (cdDay - currentDay);
  // v0.34.1: info adicional para UI
  let targetElement: ElementKey | undefined;
  let preyInfo: { name: string; title: string; element: ElementKey; icon: string; color: string; description: string; levelPreview: number } | undefined;
  if (type === 'elemental') {
    targetElement = m.targetElement || getElementalTargetForWeek(getWeekNumber(currentDay));
  } else if (type === 'prey') {
    const prey = m.preyId ? PREY_CATALOG.find((p) => p.id === m.preyId) : getPreyForDay(currentDay);
    const preyDef = prey || PREY_CATALOG[0];
    const preyLevelPreview = (gs.monster?.level || 1) + PREY_MISSION_TABLE[rank.id].levelDelta;
    preyInfo = {
      name: preyDef.name,
      title: preyDef.title,
      element: preyDef.element,
      icon: preyDef.icon,
      color: preyDef.color,
      description: preyDef.description,
      levelPreview: preyLevelPreview,
    };
  }
  return {
    mission: m,
    rank: rank.id,
    available,
    daysUntil,
    cooldownEndsDay: cdDay,
    targetElement,
    preyInfo,
  };
}

// ===== Tempo até próximo refresh do balcão =====
export function getCounterRefreshInfo(gs: any, currentDay: number): { daysUntilRefresh: number; justRefreshed: boolean } {
  const g = getGuild(gs);
  if (g.counterRefreshDay < 0) {
    return { daysUntilRefresh: 0, justRefreshed: false };
  }
  const elapsed = currentDay - g.counterRefreshDay;
  const daysUntilRefresh = Math.max(0, 15 - elapsed);
  return { daysUntilRefresh, justRefreshed: false };
}

// ===== Progresso para próximo rank (para barra de progresso) =====
export function getRankProgress(gs: any): {
  current: ReturnType<typeof getRankForPR>;
  next: ReturnType<typeof getNextRank> | null;
  prIntoCurrent: number; // PR investido no rank atual
  prNeededForNext: number; // PR total para o próximo rank
  pct: number; // 0..1 progresso para o próximo rank
} {
  const g = getGuild(gs);
  const current = getRankForPR(g.reputation);
  const next = getNextRank(current);
  if (!next) {
    return { current, next: null, prIntoCurrent: 0, prNeededForNext: 0, pct: 1 };
  }
  const prIntoCurrent = g.reputation - current.prRequired;
  const prNeededForNext = next.prRequired - current.prRequired;
  return {
    current,
    next,
    prIntoCurrent,
    prNeededForNext,
    pct: Math.min(1, prIntoCurrent / prNeededForNext),
  };
}

// ===== Pistas da Presa =====
// A caçada só libera depois de achar PREY_CLUES pistas, em qualquer luta vencida com a missão ativa.
export const PREY_CLUES = 3;
export const PREY_CLUE_CHANCE = 0.5;
const CLUE_TEXTS = ['pegadas frescas', 'marcas de garras num tronco', 'o rastro que leva à toca'];

export function preyClues(mission: { clues?: number } | null | undefined): number {
  return Math.min(PREY_CLUES, mission?.clues || 0);
}

/** Sorteia uma pista depois de uma vitória. Devolve a mensagem, ou null se nada foi achado. */
export function findPreyClue(gs: any, day: number): string | null {
  const m = gs.guild?.activeMission;
  if (!m || m.type !== 'prey' || m.completed || day > m.expiresDay) return null;
  const found = preyClues(m);
  if (found >= PREY_CLUES || Math.random() >= PREY_CLUE_CHANCE) return null;
  m.clues = found + 1;
  const tail = m.clues >= PREY_CLUES ? ' A Presa já pode ser caçada na guilda!' : '';
  return `Pista ${m.clues}/${PREY_CLUES} da Presa: ${CLUE_TEXTS[found]}.${tail}`;
}
