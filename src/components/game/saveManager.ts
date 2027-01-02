import { SAVE_VERSION } from './data';
import type { Monster, SaveSlotData } from './types';
import { rollRarity } from './rarity';
import { computeStatCaps } from './gameLogic';
import { learnSkill } from './skills';
import { createInitialGuildState } from './guild';
import { createInitialColiseumState } from './coliseum';

const SLOT_KEY = 'runa_rancher_slot_';
export const TOTAL_SLOTS = 3;
export const AUTO_SLOT = 99; // slot especial para auto-save LOCAL (offline)
export const ONLINE_AUTO_SLOT = 98; // slot especial para cache do save ONLINE (não sobrescreve o local)

// ===== Criptografia simples de saves (XOR + Base64) =====
// Previne edição casual via DevTools. Não é cryptographicamente seguro, mas
// dificulta cheating. Suporta saves legados em texto plano (backward compat).
const SAVE_MAGIC = 'RR2:'; // prefixo que identifica saves criptografados
const SAVE_SECRET = 0x52484E41; // "RHNA" em hex — chave base

// Deriva chave por slot (cada slot tem chave ligeiramente diferente)
function deriveKey(slot: number): number {
  return SAVE_SECRET ^ (slot * 0x9E3779B9); // multiplicador áureo
}

// XOR cipher + Base64. Converte string JSON → string criptografada.
function encryptSave(data: string, slot: number): string {
  const key = deriveKey(slot);
  const bytes = new TextEncoder().encode(data);
  const xored = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    xored[i] = bytes[i] ^ ((key >> (i % 4 * 8)) & 0xFF);
  }
  // Converte para Base64
  let binary = '';
  for (let i = 0; i < xored.length; i++) binary += String.fromCharCode(xored[i]);
  return SAVE_MAGIC + btoa(binary);
}

// Descriptografa: tenta o formato novo (com magic prefix). Se falhar, assume texto plano (legado).
function decryptSave(raw: string, slot: number): string | null {
  // Formato novo (criptografado)
  if (raw.startsWith(SAVE_MAGIC)) {
    try {
      const b64 = raw.slice(SAVE_MAGIC.length);
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const key = deriveKey(slot);
      const decoded = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) {
        decoded[i] = bytes[i] ^ ((key >> (i % 4 * 8)) & 0xFF);
      }
      return new TextDecoder().decode(decoded);
    } catch {
      return null;
    }
  }
  // Formato legado (texto plano JSON) — retorna como está
  return raw;
}

export function getSlotKey(slot: number): string {
  return SLOT_KEY + slot;
}

export function readSlot(slot: number): SaveSlotData | null {
  try {
    const raw = localStorage.getItem(getSlotKey(slot));
    if (!raw) return null;
    const jsonStr = decryptSave(raw, slot);
    if (!jsonStr) return null;
    const data = JSON.parse(jsonStr) as SaveSlotData;
    if (!data || typeof data !== 'object') return null;
    return data;
  } catch {
    return null;
  }
}

export function writeSlot(slot: number, data: SaveSlotData): boolean {
  try {
    const json = JSON.stringify(data);
    const encrypted = encryptSave(json, slot);
    localStorage.setItem(getSlotKey(slot), encrypted);
    return true;
  } catch {
    return false;
  }
}

export function listAllSlots(): (SaveSlotData | null)[] {
  const result: (SaveSlotData | null)[] = [];
  for (let i = 0; i < TOTAL_SLOTS; i++) {
    result.push(readSlot(i));
  }
  return result;
}

export function migrateMonster(m: Partial<Monster>, fv: number): Monster {
  const baseElement = (m.element || 'ignis') as Monster['element'];
  // maxLevel aleatório baseado em seed — se já existir, mantém
  const seed = m.seed != null ? m.seed : Math.floor(Math.random() * 1_000_000);
  let maxLevel = m.maxLevel;
  if (!maxLevel || maxLevel < 5) {
    // faixa entre 25 e 60 — define o teto do monstro
    maxLevel = 25 + (seed % 36);
  }
  // raridade: se não existir (save antigo), deriva da seed
  let rarity = m.rarity;
  if (!rarity) {
    rarity = rollRarity(seed);
  }
  // stat caps: se não existirem (save antigo), computa do zero
  // Usa valores base FIXOS (não m.attack etc.) pois esses já estão inflados por level-ups
  // e dariam caps inflados demais para saves legados.
  const baseStats = { attack: 10, defense: 9, speed: 9, magic: 10 };
  const caps = computeStatCaps(baseStats, maxLevel, seed);
  const monster: Monster = {
    name: m.name || '?',
    element: baseElement,
    bodyElement: (m.bodyElement || null) as Monster['bodyElement'],
    colorElement: (m.colorElement || null) as Monster['colorElement'],
    fusionData: (m.fusionData || null) as Monster['fusionData'],
    form: (m.form != null ? m.form : 0) as Monster['form'],
    // ===== Task 2-a: Variante A/B (default 'a' para saves legados) =====
    // Formas 2 e 3 ignoram variant (fica undefined ou 'a', gBK produz chave sem sufixo).
    // Formas 0 e 1 recebem 'a' como default para que gBK produza 'ignis_0a' etc.,
    // que aponta para a função original 'ignis_0' via alias no catálogo BS.
    variant: (m.variant === 'b' ? 'b' : 'a') as Monster['variant'],
    level: m.level || 1,
    exp: m.exp || 0,
    expNext: m.expNext || (m.level || 1) * 25 + 25,
    hp: m.hp != null ? m.hp : 0,
    maxHp: m.maxHp || 55,
    attack: m.attack != null ? m.attack : 10,
    defense: m.defense != null ? m.defense : 9,
    speed: m.speed != null ? m.speed : 9,
    magic: m.magic != null ? m.magic : 10,
    hunger: m.hunger != null ? m.hunger : 80,
    happiness: m.happiness != null ? m.happiness : 70,
    // nunca acima do máximo (corrige saves com energia estourada)
    energy: Math.min(m.energy != null ? m.energy : 90, m.maxEnergy || 100),
    maxEnergy: m.maxEnergy,
    overloadExpires: m.overloadExpires,
    defending: false,
    maxLevel,
    birthDay: m.birthDay != null ? m.birthDay : 1,
    activeDays: m.activeDays != null ? m.activeDays : undefined,
    frozenDay: m.frozenDay != null ? m.frozenDay : undefined,
    lastPetDay: m.lastPetDay != null ? m.lastPetDay : 0,
    seed,
    // favoriteFoodIdx: 0-7 (índice em FOODS, agora 8 comidas). Determinístico por seed.
    // Cada monstro tem UMA comida favorita individual (não por elemento).
    // Antes era 0-5 (6 comidas) — agora 0-7 (8 comidas, adicionadas Ração e Suplemento).
    favoriteFoodIdx: m.favoriteFoodIdx != null ? m.favoriteFoodIdx : (seed % 8),
    // favHappyBonus: 3-8 (determinístico por seed). Default 5 para saves legados.
    // Antes era um bônus fixo de +5 — agora variável por monstro.
    favHappyBonus: m.favHappyBonus != null ? m.favHappyBonus : 5,
    rarity,
    maxAttack: m.maxAttack != null ? m.maxAttack : caps.maxAttack,
    maxDefense: m.maxDefense != null ? m.maxDefense : caps.maxDefense,
    maxSpeed: m.maxSpeed != null ? m.maxSpeed : caps.maxSpeed,
    maxMagic: m.maxMagic != null ? m.maxMagic : caps.maxMagic,
    tempBuffs: (m.tempBuffs || undefined) as Monster['tempBuffs'],
    tempBuffExpires: m.tempBuffExpires as Monster['tempBuffExpires'],
    generation: m.generation != null ? m.generation : 1, // G1 default para saves legados
    ebano: m.ebano === true ? true : undefined,
    guildTonics: Array.isArray(m.guildTonics) ? m.guildTonics : undefined,
    shiny: m.shiny ?? false, // Task 1E: shiny default false para saves legados
    // Task 2C: skills default [] para saves legados. Monstros criados antes desta
    // task não terão skills — elas serão adicionadas conforme subirem de nível (5/10/15),
    // OU retroativamente em applySave (que aprende a básica Lvl 1 e as elementais
    // correspondentes ao nível atual do monstro, para não punir monstros já leveled).
    skills: m.skills ?? [],
    // FIX 0809-63: elixirPerMonster default {} para saves legados (monstros criados
    // antes de o contador ser movido para dentro do Monster não têm o campo).
    elixirPerMonster: m.elixirPerMonster ?? {},
    // 0809-78b: unstableSkill default null para saves legados. Skill Ultimate
    // Instável aprendida via Fragmento Elemental (drop em boss T2 RAID).
    unstableSkill: m.unstableSkill ?? null,
    // v0.16.0: equippedItemId/fusionItemId default null para saves legados.
    // v0.34.2: equippedItemDefId/fusionItemDefId agora persistidos (antes eram runtime-only).
    equippedItemId: m.equippedItemId ?? null,
    equippedItemDefId: (m as any).equippedItemDefId ?? (m as any)._equippedItemDefId ?? null,
    fusionItemId: m.fusionItemId ?? null,
    fusionItemDefId: (m as any).fusionItemDefId ?? (m as any)._fusionItemDefId ?? null,
    // v0.44.5: flag de fusão exclusiva real — pass-through SEM default.
    // undefined = monstro de save antigo (comportamento legado preservado).
    isExclusiveFusion: (m as any).isExclusiveFusion,
    // v0.46: Recorde PvP POR MONSTRO (amistosos online) — default 0 para saves
    // legados (o antigo friendlyStats global do coliseu foi removido com a aposta).
    pvpWins: m.pvpWins ?? 0,
    pvpLosses: m.pvpLosses ?? 0,
  };
  // FIX 0809-82: backfill de skills perdidas para monstros que passaram do nível
  // sem aprender (bug do getMonsterElements retornando [] para híbridos exclusivos).
  // Roda ao carregar o save para que monstros já leveled recebam as skills faltantes.
  if (monster.skills && monster.seed != null && monster.level >= 10) {
    const skillsArr = monster.skills.slice();
    if (monster.level >= 10 && skillsArr.length < 3) {
      const lvl10Id = learnSkill(monster.seed, monster as any, 10);
      if (lvl10Id && !skillsArr.includes(lvl10Id)) skillsArr.push(lvl10Id);
    }
    if (monster.level >= 15 && skillsArr.length < 4) {
      const lvl15Id = learnSkill(monster.seed, monster as any, 15);
      if (lvl15Id && !skillsArr.includes(lvl15Id)) skillsArr.push(lvl15Id);
    }
    monster.skills = skillsArr;
  }
  return monster;
}

export function getIncompatIssues(fromVer: number, toVer: number): string[] {
  const issues: string[] = [];
  if (fromVer < 2) {
    issues.push('Adicionado nível máximo aleatório por monstro.');
    issues.push('Adicionado idade e carinho diário.');
    issues.push('Sistema de galeria de formas.');
  }
  if (fromVer < toVer) {
    issues.push('Outras melhorias de balanceamento e UI.');
  }
  return issues;
}

// ===== Helper centralizado: pré-carrega TODOS os campos persistíveis de um SaveSlotData num GS =====
// CORREÇÃO 0809-29: antes, a pré-carga do save online (downloadOnlineSave) restaurava apenas
// ~15 campos, deixando ~12 de fora (goldSeedPlantDay, weather, fusionsToday, etc.). Isso
// causava dessincronização: ao recarregar a página e fazer login, esses campos ficavam com
// defaults do INITIAL_GS, e o próximo autoSave sobrescrevia o save online com estado parcial.
//
// Este helper centraliza TODA a restauração de campos persistíveis, eliminando a duplicação
// entre applySave (caminho completo) e downloadOnlineSave (pré-carga). Ambos chamam este
// helper agora, garantindo que NUNCA mais haverá dessincronização entre os caminhos.
//
// O helper NÃO toca em: screen, battle, battleStreak, happyHopUntil, hasPetted, hasCryoed,
// hasFusedExclusive, hasFusedLegendary, hasDied, soundEnabled, tutorialSeen, weekStartDismissed,
// tempStorage, freezerSel, _battleSnapshot — esses são runtime/UI state, não persistíveis.
//
// Parâmetros:
//   gs   — estado do jogo mutável (será modificado in-place)
//   data — SaveSlotData com os campos a restaurar
//   day  — dia atual do jogo (usado para resetar fusionsToday se o dia mudou)
export function preloadSaveFields(gs: any, data: SaveSlotData, day: number): void {
  // ===== Campos base =====
  gs.day = data.day || 1;
  gs.gold = data.gold || 100;
  gs.wins = data.wins || 0;
  gs.gallery = new Set(data.gallery || []);
  gs.achievements = new Set(data.achievements || []);
  gs.totalSummons = data.totalSummons || 0;
  gs.summonWeek = data.summonWeek ?? -1;
  gs.summonUses = data.summonUses || 0;
  gs.totalFusions = data.totalFusions || 0;
  gs.totalWins = data.totalWins || 0;
  gs.maxStreak = data.maxStreak || 0;

  // ===== Quests (diárias/semanais/mensais) =====
  gs.dailyQuests = data.dailyQuests || null;
  if (gs.dailyQuests && !gs.dailyQuests.previousQuests) gs.dailyQuests.previousQuests = [];
  gs.weeklyQuests = data.weeklyQuests || null;
  if (gs.weeklyQuests && !gs.weeklyQuests.previousQuests) gs.weeklyQuests.previousQuests = [];
  gs.monthlyQuests = data.monthlyQuests || null;
  if (gs.monthlyQuests && !gs.monthlyQuests.previousQuests) gs.monthlyQuests.previousQuests = [];

  // ===== Semente de Ouro =====
  gs.lastGoldSeedWeek = (data as any).lastGoldSeedWeek != null ? (data as any).lastGoldSeedWeek : -1;
  gs.goldSeedPlantDay = (data as any).goldSeedPlantDay != null ? (data as any).goldSeedPlantDay : -1;
  gs.goldSeedKills = (data as any).goldSeedKills || 0;

  // ===== Contadores para conquistas =====
  gs.happinessDaysAbove80 = (data as any).happinessDaysAbove80 || 0;
  gs.hungerDaysAbove80 = (data as any).hungerDaysAbove80 || 0;
  gs.maxBattleStreak = (data as any).maxBattleStreak || 0;
  gs.tutorialStep = (data as any).tutorialStep ?? -1;
  gs.mapTutorialSeen = (data as any).mapTutorialSeen ?? false;  // Task: restaura tutorial do mapa visto

  // ===== Eventos e histórico =====
  gs.pendingEvent = data.pendingEvent || null;
  gs.battleHistory = data.battleHistory || [];

  // ===== Anti-abuso de fusão (limite diário) =====
  gs.fusionsToday = (data as any).fusionsToday || 0;
  gs.lastFusionDay = (data as any).lastFusionDay || 0;
  // Reseta contador se o dia do save for diferente do dia atual carregado
  if (gs.lastFusionDay !== day) {
    gs.fusionsToday = 0;
    gs.lastFusionDay = day;
  }

  // ===== Anti-abuso de elixires/tônicos/poção/banquete/cristal EXP =====
  // Legacy: elixirUses era Record<string, number> — converte para {} se for tipo errado
  const rawElixirUses = (data as any).elixirUses;
  gs.elixirUses = typeof rawElixirUses === 'object' ? rawElixirUses : {};
  gs.elixirWeek = (data as any).elixirWeek != null ? (data as any).elixirWeek : -1;
  // FIX 0809-63: elixirPerMonster agora vive dentro do Monster, não em GS.
  // É serializado/desserializado automaticamente com o monstro (em gs.monster e gs.freezer).
  // Contadores semanais (tonicUses, etc.) continuam em GS.
  gs.tonicUses = (data as any).tonicUses || 0;
  gs.tonicWeek = (data as any).tonicWeek != null ? (data as any).tonicWeek : -1;
  gs.lastEnergyPotionWeek = (data as any).lastEnergyPotionWeek != null ? (data as any).lastEnergyPotionWeek : -1;
  gs.lastFeastWeek = (data as any).lastFeastWeek != null ? (data as any).lastFeastWeek : -1;
  gs.expCrystalUses = (data as any).expCrystalUses || 0;
  gs.expCrystalWeek = (data as any).expCrystalWeek != null ? (data as any).expCrystalWeek : -1;

  // ===== Pity system lendário =====
  gs.summonsSinceLegendary = (data as any).summonsSinceLegendary != null ? (data as any).summonsSinceLegendary : 0;

  // ===== Contador de "vistas" por forma =====
  gs.formCounts = (data as any).formCounts || {};

  // ===== Reino Esquecido (Task 8) — alfas derrotados =====
  gs.chaptersRead = (data as any).chaptersRead ?? 0;
  gs.alphaKills = (data as any).alphaKills != null ? (data as any).alphaKills : 0;

  // ===== Energia Cósmica =====
  gs.cosmicProgress = (data as any).cosmicProgress != null ? (data as any).cosmicProgress : 5;
  gs.cosmicCharges = (data as any).cosmicCharges != null ? (data as any).cosmicCharges : 1;

  // ===== Contador de "Tratar" (medicamento) =====
  gs.treatCount = (data as any).treatCount != null ? (data as any).treatCount : 0;

  // ===== Clima de chuva =====
  gs.weather = (data as any).weather === 'rain' ? 'rain' : null;
  gs.weatherDaysLeft = (data as any).weatherDaysLeft != null ? (data as any).weatherDaysLeft : 0;

  // ===== Bônus de arco-íris (chuva) — Rework 0809-31 =====
  // Migration: campo legacy `rainbowUsed: boolean` → `rainbowBlessedStats: []`.
  // Saves antigos não têm o array — inicializa vazio (sem arco-íris ativo).
  if (Array.isArray((data as any).rainbowBlessedStats)) {
    gs.rainbowBlessedStats = (data as any).rainbowBlessedStats;
  } else {
    gs.rainbowBlessedStats = [];
  }
  gs.rainbowWeek = (data as any).rainbowWeek != null ? (data as any).rainbowWeek : -1;

  // ===== Rotas elementais conquistadas (resetadas a cada semana) =====
  gs.completedElementalRoutes = Array.isArray((data as any).completedElementalRoutes)
    ? (data as any).completedElementalRoutes
    : [];

  // ===== Conquistas visualizadas (badge de "novas") =====
  gs.lastSeenAchievementsCount = (data as any).lastSeenAchievementsCount || 0;
  gs.seenAchievements = new Set(Array.isArray((data as any).seenAchievements) ? (data as any).seenAchievements : []);

  // ===== 0809-78b: RAID Tier 2 (Phase 2) =====
  // raidProgress: mapa de routeId → { defeatedEnemies, weekOpened, expiresWeek, openedDay }.
  // Saves antigos não têm o campo — inicializa vazio (sem raids em andamento).
  if ((data as any).raidProgress && typeof (data as any).raidProgress === 'object') {
    gs.raidProgress = (data as any).raidProgress;
  } else {
    gs.raidProgress = {};
  }
  // bossKillCounts: contador de boss kills por elemento — bad luck protection
  // para drop de Fragmento Elemental. Cap em 5 kills (15% max chance).
  if ((data as any).bossKillCounts && typeof (data as any).bossKillCounts === 'object') {
    gs.bossKillCounts = (data as any).bossKillCounts;
  } else {
    gs.bossKillCounts = {};
  }
  // raidOpenedDay: dia em que um RAID foi aberto pela primeira vez (-1 = nenhum).
  // Usado para timeout de 10 dias sem completion.
  gs.raidOpenedDay = (data as any).raidOpenedDay != null ? (data as any).raidOpenedDay : -1;

  // ===== v0.16.0: Sistema de Inventário =====
  // Carrega o estado do inventário do save. Saves antigos não têm o campo —
  // inicializa vazio (sem itens, sem equipamentos, sem receitas aprendidas).
  if ((data as any).inventory && typeof (data as any).inventory === 'object') {
    const inv = (data as any).inventory;
    gs.inventory = {
      stackable: (inv.stackable && typeof inv.stackable === 'object') ? inv.stackable : {},
      equipments: Array.isArray(inv.equipments) ? inv.equipments : [],
      learnedRecipes: Array.isArray(inv.learnedRecipes) ? inv.learnedRecipes : [],
    };
  } else {
    gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
  }

  // ===== v0.34: Guilda =====
  // Carrega o estado da guilda. Se o save for legado (sem guild), inicializa com
  // createInitialGuildState (PR=0, sem missão ativa, sem ofertas). O dia atual
  // é passado para inicializar cooldowns/offers consistentes.
  if (data.guild && typeof data.guild === 'object') {
    gs.guild = { ...createInitialGuildState(day), ...data.guild };
  } else {
    gs.guild = createInitialGuildState(day);
  }
  // ===== v0.35: Coliseu =====
  // Carrega o estado do coliseu. Se o save for legado (sem coliseum), inicializa vazio.
  if (data.coliseum && typeof data.coliseum === 'object') {
    gs.coliseum = { ...createInitialColiseumState(), ...data.coliseum };
  } else {
    gs.coliseum = createInitialColiseumState();
  }
  // ===== v0.46: MIGRAÇÃO — fim do formato de 6 participantes =====
  // O suporte a brackets de 6 (pré-v0.44.9, com byes) foi REMOVIDO do código.
  //   Um activeTournament legado nesse formato não pode mais ser resolvido — a
  //   migração ANULA o torneio (o jogador perde a inscrição, sem reembolso —
  //   hardcore/oldschool; o evento foi há várias versões). Condições de anulação:
  //   - bracket.participants não é potência de 2 (ex: 6), OU
  //   - bracket/activeTournament sem lista de participantes (pré-v0.35.5), OU
  //   - qualquer participante com isBye (slots fantasma do formato de 6).
  if (gs.coliseum && gs.coliseum.activeTournament) {
    const at: any = gs.coliseum.activeTournament;
    const count: number = at.bracket?.participants ?? 0;
    const isPow2 = count >= 4 && (count & (count - 1)) === 0;
    const hasParticipants = Array.isArray(at.participants) && at.participants.length > 0;
    const hasBye = Array.isArray(at.participants) && at.participants.some((p: any) => p?.isBye);
    if (!isPow2 || !hasParticipants || hasBye) {
      console.warn(`[migração v0.46] Torneio em andamento com bracket legado de ${count} participantes anulado (fim do formato de 6).`);
      gs.coliseum.activeTournament = null;
    }
  }
  // ===== v0.41: Masmorra ativa (FIX v0.42 — antes não era desserializada: a
  //   masmorra sumia ao carregar um save, apesar do tipo já ter o campo) =====
  if ((data as any).dungeon && typeof (data as any).dungeon === 'object' && Array.isArray((data as any).dungeon.rooms)) {
    gs.dungeon = (data as any).dungeon;
  } else {
    gs.dungeon = undefined;
  }
  // v0.41.7: Favor do Deus esquecido (pedestal da masmorra)
  (gs as any).mortos = (data as any).mortos ?? [];
  gs.ebanoMark = (data as any).ebanoMark === true;
  gs.trainingTier = (data as any).trainingTier ?? 0;
  gs.trainingPick = (data as any).trainingPick ?? undefined;
  gs.pedestalFavor = (data as any).pedestalFavor != null ? (data as any).pedestalFavor : 0;
}

// ===== Helper centralizado: serializa um GS num SaveSlotData =====
// CORREÇÃO 0809-29: antes, 4 caminhos de save (saveSlot, autoSave, exportSave, onSaveOnline)
// duplicavam a serialização manualmente, e o onSaveOnline omitia ~12 campos (goldSeedPlantDay,
// weather, elixirPerMonster, completedElementalRoutes, seenAchievements, etc.). Isso causava
// perda de dados ao salvar online manualmente.
//
// Este helper centraliza TODA a serialização, eliminando a duplicação. Todos os 4 caminhos
// chamam este helper agora, garantindo que NUNCA mais haverá dessincronização.
//
// Parâmetros:
//   gs        — estado do jogo (apenas leitura)
//   slotName  — nome do slot para metadados ('Slot N', 'Auto', 'Export', 'Online')
export function serializeSaveData(gs: any, slotName: string): SaveSlotData {
  return {
    version: SAVE_VERSION,
    day: gs.day,
    gold: gs.gold,
    wins: gs.wins,
    monster: gs.monster,
    freezer: gs.freezer,
    gallery: Array.from(gs.gallery || []),
    achievements: Array.from(gs.achievements || []),
    totalSummons: gs.totalSummons,
    summonWeek: gs.summonWeek,
    summonUses: gs.summonUses,
    totalFusions: gs.totalFusions,
    totalWins: gs.totalWins,
    maxStreak: gs.maxStreak,
    dailyQuests: gs.dailyQuests,
    weeklyQuests: gs.weeklyQuests,
    monthlyQuests: gs.monthlyQuests,
    lastGoldSeedWeek: gs.lastGoldSeedWeek ?? -1,
    goldSeedPlantDay: gs.goldSeedPlantDay ?? -1,
    goldSeedKills: gs.goldSeedKills || 0,
    happinessDaysAbove80: gs.happinessDaysAbove80 || 0,
    hungerDaysAbove80: gs.hungerDaysAbove80 || 0,
    maxBattleStreak: gs.maxBattleStreak || 0,
    pendingEvent: gs.pendingEvent,
    battleHistory: gs.battleHistory || [],
    fusionsToday: gs.fusionsToday || 0,
    lastFusionDay: gs.lastFusionDay || 0,
    // Anti-abuso (todos persistidos — sem dessincronização entre caminhos)
    // FIX 0809-63: elixirPerMonster não é mais serializado em GS — vive dentro do Monster.
    elixirUses: gs.elixirUses || {},
    elixirWeek: gs.elixirWeek ?? -1,
    tonicUses: gs.tonicUses || 0,
    tonicWeek: gs.tonicWeek ?? -1,
    lastEnergyPotionWeek: gs.lastEnergyPotionWeek ?? -1,
    lastFeastWeek: gs.lastFeastWeek ?? -1,
    expCrystalUses: gs.expCrystalUses || 0,
    expCrystalWeek: gs.expCrystalWeek ?? -1,
    // Pity system + contadores
    summonsSinceLegendary: gs.summonsSinceLegendary ?? 0,
    formCounts: gs.formCounts || {},
    alphaKills: gs.alphaKills ?? 0,
    chaptersRead: gs.chaptersRead ?? 0,
    cosmicProgress: gs.cosmicProgress ?? 5,
    cosmicCharges: gs.cosmicCharges ?? 1,
    treatCount: gs.treatCount ?? 0,
    // Clima + arco-íris
    weather: gs.weather,
    weatherDaysLeft: gs.weatherDaysLeft ?? 0,
    rainbowBlessedStats: gs.rainbowBlessedStats || [],
    rainbowWeek: gs.rainbowWeek ?? -1,
    // Rotas elementais
    completedElementalRoutes: gs.completedElementalRoutes || [],
    // Conquistas visualizadas
    lastSeenAchievementsCount: gs.lastSeenAchievementsCount || 0,
    seenAchievements: Array.from(gs.seenAchievements || []),
    // 0809-78b: RAID Tier 2 (Phase 2) + Fragmento Elemental (Phase 3)
    raidProgress: gs.raidProgress || {},
    bossKillCounts: gs.bossKillCounts || {},
    raidOpenedDay: gs.raidOpenedDay ?? -1,
    // v0.16.0: Serializa o estado completo do inventário (stackable + equipments + learnedRecipes).
    inventory: gs.inventory || { stackable: {}, equipments: [], learnedRecipes: [] },
    // v0.34: Serializa o estado da guilda (rank, tokens, missão ativa, cooldowns, balcão).
    guild: gs.guild || null,
    // v0.35: Serializa o estado do coliseu (inscrições, torneio ativo, histórico).
    coliseum: gs.coliseum || null,
    // v0.41: Serializa a masmorra ativa (FIX v0.42 — antes não era serializada: a
    //   masmorra sumia ao salvar/carregar, perdendo progresso de até 30 dias).
    dungeon: (gs as any).dungeon || null,
    // v0.41.7: Favor do Deus esquecido (pedestal da masmorra).
    ...{ mortos: (gs as any).mortos ?? [] },
    ...{ ebanoMark: gs.ebanoMark === true },
    ...{ trainingTier: gs.trainingTier ?? 0, trainingPick: gs.trainingPick },
    pedestalFavor: (gs as any).pedestalFavor ?? 0,
    savedAt: Date.now(),
    slotName,
    tutorialStep: gs.tutorialStep ?? -1,
    mapTutorialSeen: gs.mapTutorialSeen ?? false,  // Task: persiste tutorial do mapa visto
  };
}
