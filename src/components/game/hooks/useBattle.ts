/* eslint-disable react-hooks/immutability */
'use client';

// Hook useBattle — extrai toda a lógica de combate do RunaRancher.tsx.
// Recebe todas as dependências do parent via `params` (setters de estado,
// helpers de save/quests/achievements, SFX, etc.) — não declara estado
// próprio nem importa setters do parent.
//
// Mantém o padrão vanilla do jogo: lê/muta gsRef.current diretamente e
// chama `rerender()` para disparar re-renders.

import { maxEnergy, rollAncientEssence, rollRecipeDrop } from '../loot';
import { useCallback } from 'react';
import type { Enemy, Monster, ToastType, BattleState } from '../types';
import type { LevelUpResult } from '../gameLogic';
import type { CombatEvent } from '../combatEvents';
import type { QuestType } from '../quests';
import type { GS } from '../ui';
import { authFetch } from '@/lib/auth-context';
import type { PvpVisualEvent } from '@/lib/pvpBattleResolver';

import { formatGold, EL } from '../data';
import type { ElementKey } from '../types';
import { makeFormKey, gBE } from '../monsterDraw';
import {
  generateEnemy,
  checkLevelUp,
  rollSadRefusal,
  monsterAge,
  addToGallery,
  getCurableHpMax,
  clampHpToCurable,
  applyStatCap,
  addTempBuff,
  getEffAttack,
  getEffDefense,
  getEffMagic,
  getEffSpeed,
  BATTLE_START_ENERGY,
  BATTLE_STREAK_ENERGY,
  BATTLE_ACTION_ENERGY,
} from '../gameLogic';
import { getElementMultiplier, getElementRelation, getSkillElementMultiplier, getUnstableElementMultiplier } from '../elementTypes';
import { rollCombatEvent } from '../combatEvents';
import { BOSS_MONSTERS, rollBoss, getRoute, getRaidBoss, FORGOTTEN_REALM_ALPHA_REQUIREMENT } from '../battleRoutes';
import { getBiomeForRoute, getBiomeElementBias, rollBiomeBiasedElement } from '../combatBiomes';
import { getItemDef, generateItemUid } from '../itemsData';
import { TIERED_AMULETS, tierDrop } from '../equipTiers';
import { DUNGEON_DISCOVERY_CHANCE, DUNGEON_MIN_STREAK, DUNGEON_TYPES, getRoomEnemy, clearCurrentRoom } from '../dungeonLogic';
import { DARK_REWARD_MULT } from '../dungeonConfig';
import type { DungeonType } from '../types';
import { resolveSkillEffect, resolveSkillEffectCtx } from '../effects/skillEffectResolver';
import { SFX, stopHeartbeatLoop } from '../sound';
import { Music, battleTrack } from '../music';
import { getWeekNumber, setMonthlyQuestProgress } from '../quests';
import { SKILLS, ELEMENTAL_SKILLS, getSkillCooldown, getUnstableSkill, type Skill } from '../skills';
import * as PlaytestLog from '../playtestLog';
import { getGuild, trackGuildKill, applyRankBonus, buildPreyEnemy, findPreyClue, preyClues, PREY_CLUES } from '../guildLogic';
import { getColiseum, startTournament, getPlayerNextMatch, resolvePlayerMatch, getActiveTournamentForToday } from '../coliseumLogic';
import { buildColiseumEnemy, getTitleRoundCount } from '../coliseum';
import { pixelEffects } from '../pixelEffects';

// v0.39: Helper para mapear coordenadas do canvas de batalha (840x280) para
// coordenadas da viewport. O canvas é redimensionado via CSS (width:100%), então
// window.innerWidth * 0.72 não corresponde à posição real do monstro inimigo.
// Esta função encontra o canvas de batalha e converte as coordenadas internas
// (0..840, 0..280) para coordenadas da viewport.
//
// v0.41.x (bugfix): o seletor anterior `.rr-env-canvas` retornava o PRIMEIRO
// canvas com essa classe no DOM — que é o canvas da tela de Reveal (oculto via
// `display:none` quando screen !== 'reveal'). `getBoundingClientRect()` de um
// elemento `display:none` retorna zeros, fazendo com que todos os efeitos de
// combate (magicHit, swordSlash, etc.) aparecessem no canto superior esquerdo
// (0,0). O seletor agora usa `.rr-battle-canvas-wrap canvas` — único wrapper
// exclusivo da BattleScreen — garantindo que sempre retornamos o canvas correto.
function battleCanvasToViewport(canvasX: number, canvasY: number): { x: number; y: number } {
  const canvas = document.querySelector('.rr-battle-canvas-wrap canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    // Fallback: estimativa antiga (imprecisa, mas não quebra)
    return { x: window.innerWidth * 0.72, y: window.innerHeight * 0.45 };
  }
  const rect = canvas.getBoundingClientRect();
  // v0.41.x: se o canvas estiver oculto (display:none) ou sem tamanho, usa fallback
  // para evitar coordenadas (0,0) que colocariam efeitos no canto superior esquerdo.
  if (rect.width === 0 || rect.height === 0) {
    return { x: window.innerWidth * 0.72, y: window.innerHeight * 0.45 };
  }
  const scaleX = rect.width / 840;
  const scaleY = rect.height / 280;
  return {
    x: rect.left + canvasX * scaleX,
    y: rect.top + canvasY * scaleY,
  };
}

// ===== Task: biomas afetam APENAS o elemento dos inimigos das rotas =====
// (sem efeito em stats ou recompensas — não desequilibra)
// Aplica o viés de elemento do bioma em inimigos de rotas NÃO-elementais
// (normal/hard/extreme). Inimigos tendem a ser dos 3 elementos nativos do bioma.
// Rotas elementais/RAID já forçaram seu elemento (ignoram o viés).
function applyBiomeElementBias(enemy: Enemy, routeId: string | undefined): void {
  if (!routeId) return;
  const biome = getBiomeForRoute(routeId);
  if (!biome) return;
  const route = getRoute(routeId);
  // Vies de elemento: apenas rotas sem forcedElement (normal/hard/extreme).
  if (!route?.forcedElement) {
    const bias = getBiomeElementBias(biome.id);
    const el = rollBiomeBiasedElement(bias);
    if (el) enemy.element = el;
  }
}

// ===== Tipos das dependências (espelham tipos usados em RunaRancher.tsx) =====

export interface BattleWarning {
  type: 'low_hp' | 'powerful';
  enemyName: string;
  enemyLevel: number;
  hpPct: number;
}

export interface DeathModalData {
  name: string;
  cause: 'battle' | 'oldage' | 'starvation';
  age: number;
  level: number;
  galleryKey?: string;
  maxStreak?: number;
  totalWins?: number;
}

export interface CosmicResultData {
  name: string;
  chargesLeft: number;
  hasCharge?: boolean;
}

export interface RouteConqueredData {
  routeId: string;
  routeName: string;
  reward: number;
  fragmentoElement?: string; // FIX 0809-91: elemento do fragmento dropado (se houver)
}

// ===== 0809-78b: Fragmento Elemental (Phase 3) =====
// Modal exibido quando um boss T2 RAID é derrotado e o Fragmento Elemental
// "dropa" (5% base + 2% per boss kill, max 15%). O jogador escolhe aprender
// a Ultimate Instável do elemento (Sim) ou descartar o fragmento (Não).
export interface FragmentoModalData {
  element: ElementKey;
  skillName: string;
  skillDescription: string;
  alreadyHasUnstable: boolean;
  currentUnstableName?: string;
}

export interface UseBattleParams {
  gsRef: React.MutableRefObject<GS>;
  safe: <T,>(fn: () => T, errMsg?: string) => T | undefined;
  addToast: (message: string, type?: ToastType) => void;
  rerender: () => void;
  showScreen: (id: string) => void;
  autoSave: () => void;
  applyDailyEffects: (gs: GS, m: Monster, isResting?: boolean) => boolean;
  recordMonthlyStatDay: (gs: GS, m: Monster) => void;
  showWeekStartMessage: (week: number) => void;
  refreshRanchMusic: () => void;
  flushQuestPopupQueue: () => void;
  checkAndUnlockAchievements: () => void;
  unlockAchievement: (id: string) => void;
  trackQuest: (type: QuestType, amount?: number) => void;
  spawnDmgNumber: (val: number, type: 'player' | 'enemy' | 'miss' | 'heal' | 'crit', side: 'player' | 'enemy') => void;
  triggerShake: (side: 'player' | 'enemy') => void;
  spawnEffect: (kind: string, side: 'player' | 'enemy', ctx: Record<string, any>) => void;
  updateVignettes: () => void;
  setBattleWarning: (w: BattleWarning | null) => void;
  setBattleEventState: (s: CombatEvent | null) => void;
  setLevelUpData: (d: LevelUpResult | null) => void;
  setDeathModal: (d: DeathModalData | null) => void;
  setRewindAnim: (v: boolean) => void;
  setCosmicResult: (v: CosmicResultData | null) => void;
  battleEventState: CombatEvent | null;
  // LIST-0609-BATCH3: callback para exibir o modal "Rota Conquistada!" quando o
  // boss elemental da rota é derrotado.
  setRouteConquered: (d: RouteConqueredData | null) => void;
  setCombatResultModal: (s: { title: string; message: string; icon: string; color: string } | null) => void;
  // 0809-78b: callback para exibir o modal "Fragmento Elemental" quando o boss
  // T2 RAID é derrotado e o fragmento dropa (5% + 2% per kill, max 15%).
  setFragmentoModal: (d: FragmentoModalData | null) => void;
  // v0.15.0.23: callback para exibir NPC dialog quando o monstro morre em combate
  // durante o tutorial (step 6). O NPC explica que o inimigo era forte e encaminha
  // para a etapa de invocação, conforme o tutorial já seguia.
  setTutorialCombatDeathNPC: (text: string | null) => void;
  // v0.35.2: callback para abrir o modal de resultado do torneio do coliseu.
  // Chamado após vitória/derrota em batalha do coliseu (endBattle).
  setTournamentResultModal?: (open: boolean) => void;
  // v0.41: callback para exibir o modal de descoberta de masmorra.
  // Triggered em continueBattle quando streak >= 3 e 5% de chance.
  setDungeonDiscovery?: (d: { type: DungeonType } | null) => void;
}

export function useBattle(params: UseBattleParams) {
  const {
    gsRef,
    safe,
    addToast,
    rerender,
    showScreen,
    autoSave,
    applyDailyEffects,
    recordMonthlyStatDay,
    showWeekStartMessage,
    refreshRanchMusic,
    flushQuestPopupQueue,
    checkAndUnlockAchievements,
    unlockAchievement,
    trackQuest,
    spawnDmgNumber,
    triggerShake,
    spawnEffect,
    updateVignettes,
    setBattleWarning,
    setBattleEventState,
    setLevelUpData,
    setDeathModal,
    setRewindAnim,
    setCosmicResult,
    battleEventState,
    setRouteConquered,
    setCombatResultModal,
    setFragmentoModal,
    setTutorialCombatDeathNPC,
    setTournamentResultModal,
    setDungeonDiscovery,
  } = params;

  // ===== Battle =====
  const startBattle = useCallback((routeId?: string) => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      // 0809-78b: rotas RAID não devem entrar por startBattle — fluxo dedicado em startRaidBattle.
      // Se recebida uma rota raid, redireciona para startRaidBattle.
      if (routeId) {
        const routePeek = getRoute(routeId);
        if (routePeek && routePeek.type === 'raid') {
          startRaidBattle(routeId);
          return;
        }
      }
      if (!m || m.hp <= 0 || m.energy < BATTLE_START_ENERGY) {
        addToast('Sem energia!', 'danger');
        SFX.error();
        return;
      }
      if (rollSadRefusal(m)) {
        addToast(`${m.name} se recusou a fazer o que você pediu, pois está triste.`, 'danger');
        SFX.error();
        // monstros infiéis contam o dia
        gs.day++;
        autoSave();
        if (applyDailyEffects(gs, m)) {
          rerender();
          return;
        }
        rerender();
        return;
      }
      const route = routeId ? getRoute(routeId) : undefined;
      // verifica nível mínimo da rota (definido em battleRoutes.ts)
      if (route && route.minLevel && m.level < route.minLevel) {
        addToast(`Requer nível ${route.minLevel}`, 'danger');
        SFX.error(); return;
      }
      // LIST-0609-BATCH3: bloqueia entrada em rotas elementais já conquistadas na semana.
      // Defensivo — o modal de seleção já desabilita essas rotas, mas check duplo aqui.
      if (route && route.type === 'elemental' && gs.completedElementalRoutes?.includes(route.id)) {
        addToast('Esta rota elemental já foi conquistada esta semana!', 'danger');
        SFX.error();
        return;
      }
      // cobra custo da rota
      if (route && route.cost > 0) {
        if (gs.gold < route.cost) {
          addToast('Sem ouro para a rota!', 'danger');
          SFX.error();
          return;
        }
        gs.gold -= route.cost;
        trackQuest('spend_gold', route.cost);
      }
      m.energy -= BATTLE_START_ENERGY;
      // ===== Snapshot pré-batalha (para Energia Cósmica — rewind em caso de morte) =====
      // Deep copy do monstro ANTES de qualquer dano de batalha.
      gs._battleSnapshot = JSON.parse(JSON.stringify(m));
      m.defending = false;
      gs.battleStreak = 0;
      // LIST-0609-BATCH3: rastreia rota elemental em andamento.
      // - currentRouteId: ID da rota se for elemental, senão null.
      // - currentRouteBattleCount: nº de vitórias consecutivas nesta rota (inicia em 0).
      // Após 5 vitórias (count=5), a próxima batalha (6ª) spawn o boss elemental forçado.
      const isElementalRoute = route?.type === 'elemental';
      // checa boss (2% chance) — nível do boss = maxEnemyLevel da rota + 10
      // Rotas lendárias (Reino Esquecido) têm bossChance próprio (5%) que sobrepõe a global.
      // Passa m.level e m.maxHp para escalar o boss ao jogador (HP = max(500, 3x playerMaxHp)).
      // Rotas elementais NÃO rolam boss aleatório nas 5 primeiras batalhas — o boss
      // elemental da rota é forçado na 6ª batalha (após 5 vitórias).
      const boss = !isElementalRoute ? rollBoss(route, route?.bossChance, m.level, m.maxHp) : null;
      let enemy: Enemy;
      if (boss) {
        enemy = {
          name: boss.name,
          element: boss.element as any,
          bodyElement: null,
          colorElement: null,
          fusionData: null,
          form: boss.form as any,
          level: boss.level,
          maxHp: boss.maxHp,
          hp: boss.maxHp,
          attack: boss.attack,
          defense: boss.defense,
          speed: boss.speed,
          magic: boss.magic,
          defending: false,
          isBossMonster: true,
        };
        addToast(`⚠ BOSS: ${boss.name} apareceu! ${boss.title}`, 'gold');
      } else {
        enemy = generateEnemy(m.level, 0, route?.maxEnemyLevel);
        // aplica multiplicador de dificuldade da rota
        if (route) {
          enemy.maxHp = Math.floor(enemy.maxHp * route.difficultyMult);
          enemy.hp = enemy.maxHp;
          enemy.attack = Math.floor(enemy.attack * route.difficultyMult);
          enemy.defense = Math.floor(enemy.defense * route.difficultyMult);
          enemy.magic = Math.floor(enemy.magic * route.difficultyMult);
          // força elemento da rota elemental
          if (route.forcedElement) {
            enemy.element = route.forcedElement as any;
          }
        }
        // Task: biomas afetam APENAS o elemento (viés) dos inimigos de rotas não-elementais.
        applyBiomeElementBias(enemy, routeId);
      }
      gs.battle = {
        player: { monster: m, hp: m.hp, maxHp: m.maxHp, happiness: m.happiness, energy: m.energy },
        enemy,
        scenery: routeId ? getBiomeForRoute(routeId)?.envType : undefined,
        turn: 'player',
        log: [],
        done: false,
        won: false,
        animTime: 0,
        streak: 0,
        playerDied: false,
        isBoss: !!boss,
        routeMaxLevel: route?.maxEnemyLevel,
        difficultyMult: route?.difficultyMult ?? 1.0, // BUG FIX 0809-48: armazena para aplicar no streak
        routeName: route?.name ?? 'Trilha Selvagem', // Playtest log: nome da rota para o log
        turnNumber: 0,
        currentTurnStart: 0,
        // Task 2C: skills — cooldowns e buffs resetados a cada batalha
        skillCooldowns: {},
        playerBuffs: {},
        // LIST-0609-BATCH2: charged attack state (reset a cada batalha)
        isCharging: false,
        chargingSkill: null,
        enemyCharging: false,
        // LIST-0609-BATCH3: rastreia rota elemental em andamento.
        currentRouteId: isElementalRoute ? route!.id : null,
        currentRouteBattleCount: 0,
        isElementalBoss: false,
      };
      if (boss) {
        gs.battle.log.push({ msg: `⚠ ${boss.name} — ${boss.title} (Nv.${boss.level})` });
      } else {
        gs.battle.log.push({ msg: `Um ${enemy.name} selvagem apareceu! (Nv.${enemy.level})` });
      }
      SFX.battleStart();
      showScreen('battle');
      // ===== Task 2A: tracking de conquista "forgotten_realm" =====
      // Desbloqueada ao entrar pela primeira vez na rota lendária Reino Esquecido.
      if (routeId === 'forgotten_realm') {
        unlockAchievement('forgotten_realm');
      }
      checkAndUnlockAchievements();
    }, 'Erro ao iniciar batalha');
  }, [addToast, showScreen, autoSave, applyDailyEffects, rerender, trackQuest, unlockAchievement, checkAndUnlockAchievements]);

  // ===== 0809-78b: RAID Tier 2 (Phase 2) =====
  // Helper: gera um inimigo RAID baseado na posição (1-10).
  // - Posição 1-7: normal/elite do elemento da rota (generateEnemy com m.level + 1).
  // - Posição 8-9: GUARDIÃO (form 2, stats ×1.5).
  // - Posição 10: BOSS ELEMENTAL GUARDIÃO (form 3, HP ×2.5, stats ×2.0) via getRaidBoss.
  // difficultyMult da rota (1.5×) é aplicado a TODOS os inimigos (exceto o boss,
  // cujos stats já são computados pelo getRaidBoss com base na rota).
  const generateRaidEnemy = (routeId: string, position: number, m: Monster): Enemy => {
    const route = getRoute(routeId);
    if (!route) throw new Error('Rota RAID não encontrada: ' + routeId);
    // Posição 10 = BOSS
    if (position === 10) {
      const raidBoss = getRaidBoss(routeId);
      if (raidBoss) {
        return {
          name: raidBoss.name,
          element: raidBoss.element as any,
          bodyElement: null,
          colorElement: null,
          fusionData: null,
          form: raidBoss.form as any,
          level: raidBoss.level,
          maxHp: raidBoss.maxHp,
          hp: raidBoss.maxHp,
          attack: raidBoss.attack,
          defense: raidBoss.defense,
          speed: raidBoss.speed,
          magic: raidBoss.magic,
          defending: false,
          isBossMonster: true,
        };
      }
    }
    // Posição 1-9: gera inimigo normal/elite (RNG decide se é ALFA)
    const enemy = generateEnemy(m.level + 1, 0, route.maxEnemyLevel);
    // Força o elemento da rota
    if (route.forcedElement) {
      enemy.element = route.forcedElement as any;
    }
    // FIX 0809-79: REMOVIDO o forçar de GUARDIÃO (form 2) nas posições 8-9.
    // Agora o RNG do generateEnemy gerencia qual inimigo é ALFA.
    // O difficultyMult da rota já aplica desafio crescente.
    // Aplica difficultyMult da rota (1.5×) a TODOS os inimigos não-boss
    const diffMult = route.difficultyMult ?? 1.0;
    if (diffMult > 1.0) {
      enemy.maxHp = Math.floor(enemy.maxHp * diffMult);
      enemy.hp = enemy.maxHp;
      enemy.attack = Math.floor(enemy.attack * diffMult);
      enemy.defense = Math.floor(enemy.defense * diffMult);
      enemy.magic = Math.floor(enemy.magic * diffMult);
    }
    // Task: biomas afetam APENAS o elemento (viés) — rotas RAID já forçam elemento, então é no-op.
    applyBiomeElementBias(enemy, routeId);
    return enemy;
  };

  // ===== 0809-78b: startRaidBattle (Phase 2) =====
  // Inicia uma sessão RAID Tier 2. Verifica:
  // - Ouro suficiente (300g por entrada)
  // - RAID dentro do window (gs.day - openedDay <= 14 dias)
  // - Monster nível >= 15 (minLevel da rota)
  // FIX 0809-79: removida restrição de monstro curado — responsabilidade do jogador
  // Gera inimigo na posição `defeatedEnemies + 1` (1-indexed).
  // Streak inicial = defeatedEnemies (streak persiste entre sessões via raidProgress).
  const startRaidBattle = useCallback((routeId: string) => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      if (!m) return;
      const route = getRoute(routeId);
      if (!route || route.type !== 'raid') {
        addToast('Rota RAID inválida!', 'danger');
        SFX.error();
        return;
      }
      // Verifica level mínimo
      if (m.level < (route.minLevel || 15)) {
        addToast(`Requer nível ${route.minLevel}!`, 'danger');
        SFX.error();
        return;
      }
      // FIX 0809-79: REMOVIDA restrição de monstro curado.
      // A responsabilidade de curar é do jogador — ele pode entrar com HP/energia baixos
      // se quiser (mas vai sofrer as consequências). Antes bloqueava mesmo HP cheio
      // por causa do cap curável (envelhecimento) que reduz maxHp.
      // Verifica ouro
      if (gs.gold < route.cost) {
        addToast(`Precisa de ${formatGold(route.cost)} ouros para entrar no RAID!`, 'danger');
        SFX.error();
        return;
      }
      // Verifica janela de tempo (Opção B: fim da semana seguinte à vitória T1)
      // FIX 0809-79: converte expiração para DIAS (era semana).
      // Raid expira quando gs.day > openedDay + 14 (2 semanas = semana A + semana B completa)
      const progress = gs.raidProgress?.[routeId];
      if (progress) {
        const daysSinceOpen = gs.day - progress.openedDay;
        const maxDays = 14; // Opção B: semana A + semana B
        if (daysSinceOpen > maxDays) {
          addToast(`O RAID expirou (${maxDays} dias sem conclusão).`, 'danger');
          SFX.error();
          return;
        }
        // Dias restantes para expiração (info útil para o jogador)
        const daysLeft = maxDays - daysSinceOpen;
        if (daysLeft <= 3) {
          addToast(`⚠ RAID expira em ${daysLeft} dia(s)!`, 'gold');
        }
      } else {
        // Sem progresso = RAID não foi desbloqueado (a UI deveria esconder este botão).
        addToast('RAID não desbloqueado — conclua a rota elemental T1 primeiro!', 'danger');
        SFX.error();
        return;
      }
      // Deduz o custo da entrada
      gs.gold -= route.cost;
      trackQuest('spend_gold', route.cost);
      m.energy -= BATTLE_START_ENERGY;
      // Snapshot pré-batalha (para Energia Cósmica)
      gs._battleSnapshot = JSON.parse(JSON.stringify(m));
      m.defending = false;
      // Streak inicial = defeatedEnemies (streak persiste entre sessões via raidProgress)
      const initialStreak = progress.defeatedEnemies;
      gs.battleStreak = initialStreak;
      // Gera inimigo na posição `defeatedEnemies + 1`
      const nextPos = progress.defeatedEnemies + 1;
      const enemy = generateRaidEnemy(routeId, nextPos, m);
      const isBoss = nextPos === 10;
      gs.battle = {
        player: { monster: m, hp: m.hp, maxHp: m.maxHp, happiness: m.happiness, energy: m.energy },
        enemy,
        turn: 'player',
        log: [],
        done: false,
        won: false,
        animTime: 0,
        streak: initialStreak,
        playerDied: false,
        isBoss,
        routeMaxLevel: route.maxEnemyLevel,
        difficultyMult: route.difficultyMult,
        routeName: route.name,
        turnNumber: 0,
        currentTurnStart: 0,
        skillCooldowns: {},
        playerBuffs: {},
        isCharging: false,
        chargingSkill: null,
        enemyCharging: false,
        // 0809-78b: marca como RAID — proceedToNextBattle usa generateRaidEnemy
        currentRouteId: routeId,
        currentRouteBattleCount: progress.defeatedEnemies,
        isElementalBoss: false,
      } as any;
      // Adiciona flag isRaid para o proceedToNextBattle detectar
      (gs.battle as any).isRaid = true;
      if (isBoss) {
        (gs.battle as any).log.push({ msg: `⚠ BOSS ELEMENTAL GUARDIÃO: ${enemy.name} apareceu! (Nv.${enemy.level})`, color: '#ff6b35' });
        addToast(`⚠ BOSS ELEMENTAL GUARDIÃO: ${enemy.name}!`, 'gold');
      } else {
        (gs.battle as any).log.push({ msg: `RAID Batalha ${nextPos}/10: ${enemy.name} (Nv.${enemy.level})` });
      }
      SFX.battleStart();
      showScreen('battle');
      Music.play(battleTrack(gs.battle));
      checkAndUnlockAchievements();
      // Playtest log: registra início de combate
      PlaytestLog.logCombatStart(gs, gs.battle);
      if (PlaytestLog.isActive() && m) {
        for (const s of Object.values(SKILLS)) {
          if (m.level >= (s.levelReq ?? 0)) {
            PlaytestLog.registerAvailableSkill(s.name);
          }
        }
      }
    }, 'Erro ao iniciar RAID');
  }, [addToast, showScreen, rerender, trackQuest, checkAndUnlockAchievements]);

  // ===== v0.41: startDungeonBattle =====
  // Inicia uma batalha contra o monstro de uma sala da masmorra.
  // O inimigo já está gerado e armazenado em room.monster (criado na geração BSP
  // ou repovoado). Esta função apenas monta o BattleState com flag isDungeon.
  // NÃO consome energia extra (a masmorra já custou energia para entrar/mover/buscar).
  const startDungeonBattle = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      const d = gs.dungeon;
      if (!m) { addToast('Nenhum monstro ativo!', 'danger'); SFX.error(); return; }
      if (m.hp <= 0) { addToast('Seu monstro está derrotado!', 'danger'); SFX.error(); return; }
      if (!d) { addToast('Nenhuma masmorra ativa!', 'danger'); return; }
      const enemy = getRoomEnemy(d, d.currentRoomId);
      if (!enemy) { addToast('Nenhum inimigo nesta sala.', 'info'); return; }
      // Custo de batalha em sequência (a sala já exigiu a energia ao entrar).
      m.energy = Math.max(0, m.energy - BATTLE_STREAK_ENERGY);
      // v0.41.3: player DEVE ser { monster, hp, maxHp, ... } — BattleScreen acessa
      //   b.player.monster.name. Antes era `player: m` (monstro direto) → crash.
      const b = {
        scenery: d.dark ? 'dungeon_dark' : 'dungeon',
        player: { monster: m, hp: m.hp, maxHp: m.maxHp, happiness: m.happiness, energy: m.energy },
        enemy: { ...enemy, hp: enemy.maxHp, defending: false },
        turn: 'player' as const,
        log: [{ msg: `Você entrou em combate na masmorra! Um ${enemy.name} (Nv.${enemy.level}) apareceu!` }],
        done: false,
        won: false,
        animTime: 0,
        streak: gs.dungeonStreak ?? 0,
        playerDied: false,
        isBoss: !!(enemy as any).isBossMonster,
        routeMaxLevel: d.level + 3,
        difficultyMult: 1,
        routeName: 'Masmorra',
        turnNumber: 0,
        currentTurnStart: 0,
        currentRouteId: d.id,
        currentRouteBattleCount: 0,
        skillCooldowns: {} as Record<string, number>,
        playerBuffs: {} as Record<string, any>,
        isCharging: false,
        chargingSkill: null as any,
        enemyCharging: false,
        isElementalBoss: false,
        cosmicRewound: false,
      } as any;
      (b as any).isDungeon = true;
      gs.battle = b;
      showScreen('battle');
      Music.play(battleTrack(b));
    }, 'Erro ao iniciar batalha de masmorra');
  }, [addToast, showScreen, rerender]);

  // ===== v0.34: startPreyBattle =====
  // Inicia uma batalha especial contra uma PREY (fera rara) — missão mensal da guilda.
  // Pré-requisitos (verificados antes de chamar esta função pelo GuildModal):
  //   - Há uma missão ativa do tipo 'prey' e não completada.
  //   - Jogador tem monstro vivo.
  // Diferenças vs batalha normal:
  //   - Inimigo é gerado via buildPreyEnemy (HP escalado por rank, sempre umbra/forma 2).
  //   - b.isPrey = true → onBattleWin usa trackGuildKill('prey') e NÃO dropa itens normais.
  //   - Sem streak, sem continueBattle (batalha única).
  //   - Energia é consumida (BATTLE_START_ENERGY) — custo normal de batalha.
  const startPreyBattle = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      if (!m) {
        addToast('Nenhum monstro ativo!', 'danger');
        SFX.error();
        return;
      }
      if (m.hp <= 0) {
        addToast('Seu monstro está derrotado! Trate-o primeiro.', 'danger');
        SFX.error();
        return;
      }
      if (m.energy < BATTLE_START_ENERGY) {
        addToast(`Energia insuficiente (precisa ${BATTLE_START_ENERGY}).`, 'danger');
        SFX.error();
        return;
      }
      const guild = getGuild(gs);
      const mission = guild.activeMission;
      if (!mission || mission.type !== 'prey' || mission.completed) {
        addToast('Nenhuma missão de PREY ativa.', 'danger');
        SFX.error();
        return;
      }
      if (preyClues(mission) < PREY_CLUES) {
        addToast(`Ainda faltam pistas da Presa (${preyClues(mission)}/${PREY_CLUES}). Vença lutas para encontrá-las.`, 'info');
        SFX.error();
        return;
      }
      // Constrói inimigo PREY baseado no rank da missão (snapshot do rank quando aceitou)
      // v0.34.1: Usa preyId da missão para selecionar a PREY do catálogo.
      const enemy = buildPreyEnemy(m.level, m.maxHp, mission.rank, mission.preyId);
      // Consome energia + snapshot
      m.energy -= BATTLE_START_ENERGY;
      gs._battleSnapshot = JSON.parse(JSON.stringify(m));
      m.defending = false;
      gs.battleStreak = 0;
      gs.battle = {
        player: { monster: m, hp: m.hp, maxHp: m.maxHp, happiness: m.happiness, energy: m.energy },
        enemy,
        turn: 'player',
        log: [{ msg: `⚠ PREY: ${enemy.name} — ${enemy.maxHp} HP, Nv.${enemy.level} (${enemy.element}). Cace com cuidado!`, color: '#8e44ad' }],
        done: false,
        won: false,
        animTime: 0,
        streak: 0,
        playerDied: false,
        isBoss: true, // PREY é tratada como boss para scaling de recompensas, mas isPrey distingue
        isPrey: true,
        routeName: 'Caçada de Presa',
        turnNumber: 0,
        currentTurnStart: 0,
        skillCooldowns: {},
        playerBuffs: {},
        isCharging: false,
        chargingSkill: null,
        enemyCharging: false,
      };
      addToast(`⚠ PREY: ${enemy.name} apareceu!`, 'gold');
      SFX.battleStart();
      Music.play('boss'); // PREY usa o tema de chefe
      showScreen('battle');
      checkAndUnlockAchievements();
      PlaytestLog.logCombatStart(gs, gs.battle);
    }, 'Erro ao iniciar batalha PREY');
  }, [addToast, showScreen, rerender, checkAndUnlockAchievements]);

  // ===== v0.35: startTournamentBattle =====
  // Inicia uma batalha do torneio do coliseu. Se não há torneio ativo, cria o
  // bracket primeiro (startTournament). Depois encontra o próximo match do
  // jogador e gera o inimigo via buildColiseumEnemy.
  // b.isColiseum = true → onBattleWin chama resolvePlayerMatch (avança bracket ou elimina).
  const startTournamentBattle = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      if (!m) {
        addToast('Nenhum monstro ativo!', 'danger');
        SFX.error();
        return;
      }
      if (m.hp <= 0) {
        addToast('Seu monstro está derrotado! Trate-o primeiro.', 'danger');
        SFX.error();
        return;
      }
      // v0.39: Batalhas do torneio NÃO consomem energia inicial — o jogador pode
      //   lutar todas as rodadas do torneio num único dia sem ficar sem energia.
      //   A energia ainda é consumida por ações durante a batalha (skills, etc.).
      //   Não verificamos BATTLE_START_ENERGY aqui (removido o check de energia).
      const col = getColiseum(gs);
      // Se não há torneio ativo, tenta iniciar um
      if (!col.activeTournament) {
        const today = getActiveTournamentForToday(gs);
        if (!today) {
          addToast('Não há torneio acontecendo hoje. Consulte o calendário.', 'danger');
          SFX.error();
          return;
        }
        const startResult = startTournament(gs, today);
        if (!startResult.ok) {
          addToast(startResult.message, startResult.toastType || 'danger');
          SFX.error();
          return;
        }
        addToast(startResult.message, startResult.toastType || 'info');
        // Primeiro mostra a chave sorteada; a luta começa pelo botão dela.
        if (setTournamentResultModal) {
          autoSave();
          showScreen('coliseum');
          setTournamentResultModal(true);
          rerender();
          return;
        }
      }
      // Encontra o próximo match do jogador
      const nextMatch = getPlayerNextMatch(gs);
      if (!nextMatch) {
        addToast('Nenhum match pendente. O torneio pode ter terminado.', 'info');
        return;
      }
      // ===== v0.44.7: HP pré-semifinal (regra da disputa de 3º lugar) =====
      // Ao ENTRAR na semi, grava o HP atual do monstro. Ao entrar na bronze,
      //   restaura esse valor — a luta pelo 3º vale o HP que restava ANTES da
      //   semi (não o resto pós-derrota). Usa max() para não invalidar poções
      //   usadas entre uma luta e outra.
      // v0.45: rodadas derivadas do tamanho da chave (16 participantes =
      //   semi no round 2, bronze no round 4).
      const act = col.activeTournament as any;
      const _titleRounds = getTitleRoundCount(col.activeTournament.bracket.participants);
      const _semiRound = _titleRounds - 2;
      const _bronzeRound = _titleRounds;
      if (nextMatch.round === _semiRound) {
        act.playerPreSemiHp = m.hp;
      } else if (nextMatch.round === _bronzeRound && typeof act.playerPreSemiHp === 'number' && act.playerPreSemiHp > 0) {
        m.hp = Math.min(m.maxHp, Math.max(m.hp, Math.floor(act.playerPreSemiHp)));
      }
      // Determina qual participante é o oponente
      const playerIdx = col.activeTournament.bracket.playerParticipantIdx;
      const oppIdx = nextMatch.participantA === playerIdx ? nextMatch.participantB : nextMatch.participantA;
      if (oppIdx == null) {
        addToast('Oponente não definido ainda.', 'info');
        return;
      }
      // Busca dados do oponente do estado do torneio
      const opponents = col.activeTournament.opponents;
      // O índice do oponente nos participantes pode não corresponder ao índice
      // no array opponents (que são apenas os N-1 oponentes, sem o jogador).
      // Reconstrói a lista de participantes para mapear corretamente.
      // participants: [opp0, opp1, ..., oppN-2, player] — embaralhados no startTournament.
      // Como não guardamos a ordem embaralhada, usamos os dados do match (nameA/nameB).
      const oppName = nextMatch.participantA === playerIdx ? nextMatch.nameB : nextMatch.nameA;
      const oppElement = nextMatch.participantA === playerIdx ? nextMatch.elementB : nextMatch.elementA;
      const oppTier = nextMatch.participantA === playerIdx ? nextMatch.tierB : nextMatch.tierA;
      // Busca o oponente pelo nome no array opponents (fallback: gera stats aproximados)
      const oppData = opponents.find((o: any) => o.name === oppName);
      // O oponente entra com a vida que sobrou das lutas anteriores.
      const oppHpPct = (col.activeTournament.participants || []).find((p: any) => p.name === oppName)?.hpPct;
      const enemy = buildColiseumEnemy({
        name: oppName || 'Oponente',
        element: oppElement || 'ignis',
        form: oppData?.form || 0,
        level: oppData?.level || m.level,
        statPoints: oppData?.statPoints || (50 + (m.level * 5)),
        archetype: oppData?.archetype,
        hpPct: oppHpPct,
      });
      // Campeões: rivais com magias próprias do elemento.
      if (col.activeTournament?.type === 'champion') {
        (enemy as any).spells = ELEMENTAL_SKILLS[enemy.element as ElementKey]
          .filter((s) => s.category === 'offensive').slice(-3).map((s) => s.name);
      }
      // v0.39: Não consome energia inicial em batalhas de torneio (só snapshot).
      gs._battleSnapshot = JSON.parse(JSON.stringify(m));
      m.defending = false;
      gs.battleStreak = 0;
      gs.battle = {
        player: { monster: m, hp: m.hp, maxHp: m.maxHp, happiness: m.happiness, energy: m.energy },
        enemy,
        turn: 'player',
        log: [{ msg: `🏆 Torneio do Coliseu: ${enemy.name} entrou na arena! (Nv.${enemy.level})`, color: '#daa520' }],
        done: false,
        won: false,
        animTime: 0,
        streak: 0,
        playerDied: false,
        isBoss: false,
        isColiseum: true,
        isFinal: nextMatch.round === _titleRounds - 1, // a final tem trilha própria
        routeName: 'Coliseu',
        turnNumber: 0,
        currentTurnStart: 0,
        skillCooldowns: {},
        playerBuffs: {},
        isCharging: false,
        chargingSkill: null,
        enemyCharging: false,
      };
      addToast(`⚔ ${enemy.name} entrou na arena!`, 'gold');
      SFX.battleStart();
      showScreen('battle'); // a tela escolhe a trilha do coliseu
      checkAndUnlockAchievements();
      PlaytestLog.logCombatStart(gs, gs.battle);
    }, 'Erro ao iniciar batalha do coliseu');
  }, [addToast, showScreen, rerender, checkAndUnlockAchievements]);

  // ===== v0.40: startPvpBattle — inicia batalha PvP usando a BattleScreen existente =====
  // Busca o estado da batalha do servidor, converte o snapshot do oponente em Enemy,
  // e cria um BattleState com isPvP=true. O polling (usePvpBattle) sincroniza o estado.
  // v0.45 (fix PVP beep/blink na revanche): o placeholder é semeado com HP/energia
  //   CHEIOS — o servidor SEMPRE começa duelos com HP cheio (monsterToPvpSnapshot
  //   usa hp: maxHp). Antes semeava m.hp (stale — ex. 30% após uma derrota), o
  //   updateVignettes via HP baixo e ligava beep/vignette na revanche com HP cheio.
  // v0.45 (fix PVP "Perdedor nao ve as acoes finais"): recebe isHost para gravar
  //   pvpMySide — usado no mapeamento de alvo dos eventos visuais e no resultado
  //   da resposta da própria ação.
  const startPvpBattle = useCallback(async (sessionCode: string, isHost: boolean) => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      if (!m) {
        addToast('Nenhum monstro ativo!', 'danger');
        SFX.error();
        return;
      }
      // Não consome energia inicial em PvP (igual ao coliseu)
      gs._battleSnapshot = JSON.parse(JSON.stringify(m));
      m.defending = false;
      gs.battleStreak = 0;
      // Busca o estado inicial da batalha do servidor
      // (será atualizado pelo polling do usePvpBattle no RunaRancher)
      // Por ora, cria um BattleState placeholder; o RunaRancher sincroniza via pvpSyncBattle
      gs.battle = {
        // v0.45: HP/energia CHEIOS (o servidor começa duelos assim — ver
        //   monsterToPvpSnapshot). Nunca semear HP/energia stale do save local.
        player: { monster: m, hp: m.maxHp, maxHp: m.maxHp, happiness: m.happiness, energy: (m as any).maxEnergy || 100 },
        enemy: {
          name: 'Oponente', element: 'ignis', bodyElement: null, colorElement: null,
          fusionData: null, form: 0, level: 1, maxHp: 100, hp: 100,
          attack: 10, defense: 10, speed: 10, magic: 10, defending: false,
          isBossMonster: false,
        },
        turn: 'player',
        log: [{ msg: `⚔ Batalha PvP iniciada! Código: ${sessionCode}`, color: '#daa520' }],
        done: false,
        won: false,
        animTime: 0,
        streak: 0,
        playerDied: false,
        isBoss: false,
        isColiseum: false,
        isPvP: true,
        pvpSessionCode: sessionCode,
        pvpIsMyTurn: false,
        pvpMySide: isHost ? 'A' : 'B',
        pvpLocalName: (() => {
          try {
            const token = localStorage.getItem('rr_token');
            if (!token) return 'Você';
            const payload = JSON.parse(atob(token.split('.')[1]));
            return payload.username || 'Você';
          } catch { return 'Você'; }
        })(),
        pvpOpponentName: 'Oponente',
        routeName: 'Coliseu (PvP)',
        turnNumber: 0,
        currentTurnStart: 0,
        skillCooldowns: {},
        playerBuffs: {},
        isCharging: false,
        chargingSkill: null,
        enemyCharging: false,
      };
      addToast(`⚔ Batalha PvP: ${sessionCode}`, 'gold');
      SFX.battleStart();
      Music.play(battleTrack(gs.battle));
      showScreen('battle');
    }, 'Erro ao iniciar batalha PvP');
  }, [addToast, showScreen, rerender]);

  // ===== Eventos de combate contínuo (consolidados em combatEvents.ts) =====
  // rollCombatEvent() retorna um evento aleatório com pesos definidos.
  // 25% de chance de evento entre combates (em continueBattle).
  // Route events (15% pós-vitória, aplicados automaticamente) estão em combatEvents.ts também.

  // v0.41.11: continueBattle agora SÓ avança para a próxima batalha.
  //   Os eventos (dungeon discovery + combat event) foram movidos para onBattleWin,
  //   onde ocorrem logo após a vitória (antes do botão "Continuar" aparecer).
  //   continueBattle é chamado quando o jogador clica "Continuar Lutando" ou quando
  //   um evento é aceito/rejeitado — em ambos os casos, só precisa gerar o próximo inimigo.
  const continueBattle = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      const b = gs.battle;
      const m = gs.monster;
      if (!b || !m) return;
      proceedToNextBattle(gs, b, m);
    }, 'Erro ao continuar batalha');
  }, [addToast, rerender]);

  // Helper: prosseguir para próxima batalha (com modal de aviso)
  const proceedToNextBattle = (gs: GS, b: any, m: any) => {
    // Task 2B: continueBattle agora custa 6 de energia (era 7).
    // Threshold alinhado ao novo custo — o jogador pode continuar com exatamente 6.
    if (m.energy < 6) {
      addToast('Sem energia!', 'danger');
      SFX.error();
      return;
    }
    if (rollSadRefusal(m)) {
      addToast(`${m.name} se recusou a fazer o que você pediu, pois está triste.`, 'danger');
      SFX.error();
      return;
    }
    // Task 2B: custo reduzido de Math.floor(BATTLE_START_ENERGY / 2) (=7) para 6.
    m.energy -= 6;
    b.streak = (b.streak || 0) + 1;
    gs.battleStreak = b.streak;
    if (b.streak > gs.maxStreak) gs.maxStreak = b.streak;

    // ===== 0809-78b: RAID Tier 2 (Phase 2) =====
    // Em RAID, o próximo inimigo é gerado por generateRaidEnemy baseado na posição
    // (raidProgress[routeId].defeatedEnemies + 1). Não rola boss aleatório.
    if (b.isRaid && b.currentRouteId) {
      const raidRouteId = b.currentRouteId;
      const progress = gs.raidProgress?.[raidRouteId];
      if (!progress) {
        addToast('RAID não encontrado!', 'danger');
        SFX.error();
        return;
      }
      const nextPos = progress.defeatedEnemies + 1;
      // Não deve exceder 10 (após boss, raid é completa em onBattleWin).
      if (nextPos > 10) {
        addToast('RAID já concluída!', 'gold');
        endBattle();
        return;
      }
      const enemy = generateRaidEnemy(raidRouteId, nextPos, m);
      const isBoss = nextPos === 10;
      // Modal de aviso se for boss ou guardião (form 2) — RAID sempre avisa nesses casos
      const isPowerful = isBoss || enemy.form === 2;
      const hpPct = m.hp / m.maxHp;
      if (isPowerful) {
        b.done = false; b.won = false; // Task: fechar "Continuar Lutando" antes do modal
        setBattleWarning({ type: 'powerful', enemyName: enemy.name, enemyLevel: enemy.level, hpPct });
        (b as any)._pendingEnemy = enemy;
        (b as any)._pendingIsBoss = isBoss;
        (b as any)._pendingIsElementalBoss = false;
        (b as any)._pendingIsRaidBoss = isBoss;
        rerender();
        return;
      } else if (hpPct < 0.30) {
        b.done = false; b.won = false; // Task: fechar "Continuar Lutando" antes do modal
        setBattleWarning({ type: 'low_hp', enemyName: enemy.name, enemyLevel: enemy.level, hpPct });
        (b as any)._pendingEnemy = enemy;
        (b as any)._pendingIsBoss = false;
        (b as any)._pendingIsElementalBoss = false;
        (b as any)._pendingIsRaidBoss = false;
        rerender();
        return;
      }
      startPendingBattle(gs, b, m, enemy, isBoss, false);
      return;
    }

    // FIX 0809-78: Tier 1 elemental routes agora têm 8 batalhas sem boss.
    // Posições 1-4: normais, 5-6: ELITE (form 2), 7-8: GUARDIÕES (form 2, stats ×1.3)
    // O boss elemental foi removido do Tier 1 (migra para Tier 2 RAID).
    const isElementalRoute = b.currentRouteId != null;
    // checa boss aleatório (2% chance) — apenas em rotas NÃO elementais
    const streakRoute = b.currentRouteId ? getRoute(b.currentRouteId) : undefined;
    const fallbackRoute = streakRoute || (b.routeMaxLevel ? { minLevel: 1, maxEnemyLevel: b.routeMaxLevel, difficultyMult: b.difficultyMult ?? 1.0 } as any : undefined);
    const contBoss = !isElementalRoute ? rollBoss(fallbackRoute, undefined, m.level, m.maxHp) : null;
    let enemy: Enemy;
    if (contBoss) {
      enemy = {
        name: contBoss.name,
        element: contBoss.element as any,
        bodyElement: null, colorElement: null, fusionData: null,
        form: contBoss.form as any,
        level: contBoss.level, maxHp: contBoss.maxHp, hp: contBoss.maxHp,
        attack: contBoss.attack, defense: contBoss.defense, speed: contBoss.speed, magic: contBoss.magic,
        defending: false, isBossMonster: true,
      };
    } else {
      enemy = generateEnemy(m.level, b.streak, b.routeMaxLevel);
      // BUG FIX 0809-48: aplica difficultyMult da rota a TODOS os inimigos do streak
      const diffMult = b.difficultyMult ?? 1.0;
      if (diffMult > 1.0) {
        enemy.maxHp = Math.floor(enemy.maxHp * diffMult);
        enemy.hp = enemy.maxHp;
        enemy.attack = Math.floor(enemy.attack * diffMult);
        enemy.defense = Math.floor(enemy.defense * diffMult);
        enemy.magic = Math.floor(enemy.magic * diffMult);
      }
      // Para rotas elementais, força o elemento da rota nos inimigos.
      if (isElementalRoute) {
        const route = getRoute(b.currentRouteId);
        if (route?.forcedElement) {
          enemy.element = route.forcedElement as any;
        }
        // FIX 0809-79: REMOVIDO o forçar de ELITE/GUARDIÃO nas posições 5-8.
        // Agora o RNG do generateEnemy gerencia qual inimigo é ALFA (form 2).
        // A escala natural do streak + difficultyMult já cria desafio crescente.
        // Antes, posições 5-6 eram sempre ALFA (form 2 forçado) e 7-8 GUARDIÕES (stats ×1.3-2.0),
        // o que criava muros intransponíveis (ALFA Lvl 10 com 627 HP vs player 229 HP).
      }
      // Task: biomas afetam APENAS o elemento (viés) dos inimigos de rotas não-elementais.
      applyBiomeElementBias(enemy, b.currentRouteId ?? undefined);
    }
    // ===== Modal de aviso antes de iniciar a batalha =====
    // Prioridade: BOSS > ALFA/GUARDIÃO > vida baixa
    const isElementalBossBattle = false; // FIX 0809-78: T1 não tem boss elemental (migrado para T2)
    const isPowerful = !!contBoss || enemy.form === 2;
    const hpPct = m.hp / m.maxHp;
    if (isPowerful) {
      b.done = false; b.won = false; // Task: fechar "Continuar Lutando" antes do modal
      setBattleWarning({ type: 'powerful', enemyName: enemy.name, enemyLevel: enemy.level, hpPct });
      (b as any)._pendingEnemy = enemy;
      (b as any)._pendingIsBoss = !!contBoss;
      (b as any)._pendingIsElementalBoss = false;
      rerender();
      return;
    } else if (hpPct < 0.30) {
      b.done = false; b.won = false; // Task: fechar "Continuar Lutando" antes do modal
      setBattleWarning({ type: 'low_hp', enemyName: enemy.name, enemyLevel: enemy.level, hpPct });
      (b as any)._pendingEnemy = enemy;
      (b as any)._pendingIsBoss = false;
      (b as any)._pendingIsElementalBoss = false;
      rerender();
      return;
    }
    startPendingBattle(gs, b, m, enemy, !!contBoss, false);
  };

  // Helper: inicia a batalha com o enemy já gerado
  // isElementalBoss: true quando esta batalha é o boss elemental forçado da rota
  // (6ª batalha da sequência). Toca a música `elemental_boss` (vs `boss` para
  // bosses aleatórios rolados via rollBoss).
  const startPendingBattle = (gs: GS, b: any, m: any, enemy: Enemy, isBoss: boolean, isElementalBoss = false) => {
    b.enemy = enemy;
    b.isBoss = isBoss;
    // LIST-0609-BATCH3: marca se a batalha atual é o boss elemental da rota.
    // Usado em onBattleWin para disparar o modal "Rota Conquistada!" + 300 ouro.
    b.isElementalBoss = isElementalBoss;
    b.turn = 'player';
    b.done = false;
    b.won = false;
    b.log = [];
    b.player = { monster: m, hp: m.hp, maxHp: m.maxHp, happiness: m.happiness, energy: m.energy };
    // Task 2C: resetar cooldowns e buffs de skills a cada batalha da sequência
    // EXCETO skills Mestre (lvl 25) e super (lvl 15) — elas compartilham cooldown entre
    // batalhas do streak (0809-44: super agora também persiste).
    if (!b.masterSkillCooldowns) b.masterSkillCooldowns = {};
    b.skillCooldowns = { ...b.masterSkillCooldowns }; // restaura cooldowns persistentes da batalha anterior
    b.playerBuffs = {};
    // BUG FIX 0809-56: limpar debuffs do monstro entre batalhas do streak.
    // Antes, debuffs (stunned/atkReduced/defReduced/slowed/burn/blinded/petrified)
    // persistiam no monstro entre batalhas porque startPendingBattle não os limpava.
    // endBattle limpa, mas não é chamado entre batalhas do streak (só ao voltar ao rancho).
    // Sintoma: debuffs de monstros diferentes se arrastavam por 3+ streaks.
    const mp = m as any;
    if (mp.origAttack != null) { mp.attack = mp.origAttack; mp.origAttack = null; }
    if (mp.origDefense != null) { mp.defense = mp.origDefense; mp.origDefense = null; }
    if (mp.origSpeed != null) { mp.speed = mp.origSpeed; mp.origSpeed = null; }
    mp.stunned = false; mp.stunTurns = undefined;
    mp.petrified = false; mp.petrifyTurns = undefined;
    mp.blinded = false; mp.blindTurns = undefined;
    mp.defReduced = false; mp.defReduceTurns = undefined;
    mp.atkReduced = false; mp.atkReduceTurns = undefined;
    mp.slowed = false; mp.slowTurns = undefined;
    mp.burnStacks = 0; mp.burnTurns = undefined; mp.burnPotency = undefined;
    mp.skipNextTurn = false;
    mp.lifeLeechNext = false;
    // LIST-0609-BATCH2: resetar estados de charge e stun ao iniciar nova batalha
    b.isCharging = false;
    b.chargingSkill = null;
    b.enemyCharging = false;
    if (isElementalBoss) {
      // Boss elemental da rota — loga com aviso especial de BOSS ELEMENTAL.
      b.log.push({ msg: `⚠ BOSS ELEMENTAL: ${enemy.name} apareceu! (Nv.${enemy.level})`, color: '#ff6b35' });
    } else if (b.streak > 0) {
      b.log.push({ msg: `Um ${enemy.name} apareceu! (Nv.${enemy.level}) — Sequência: ${b.streak + 1}` });
    } else {
      b.log.push({ msg: `Um ${enemy.name} apareceu! (Nv.${enemy.level})` });
    }
    SFX.battleStart();
    rerender();
    checkAndUnlockAchievements();
    Music.play(battleTrack(b));
    // ===== Playtest log: registra início de combate =====
    PlaytestLog.logCombatStart(gs, b);
    // ===== Playtest log: registra skills disponíveis (para listar as nunca usadas) =====
    if (PlaytestLog.isActive() && m) {
      for (const s of Object.values(SKILLS)) {
        if (m.level >= (s.levelReq ?? 0)) {
          PlaytestLog.registerAvailableSkill(s.name);
        }
      }
    }
  };

  const handleBattleEventChoice = useCallback((accepted: boolean) => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      const b = gs.battle;
      if (!m || !b || !battleEventState) return;
      if (accepted) {
        const eff = battleEventState.acceptEffect as any;
        if (eff.energy) { m.energy = Math.min(maxEnergy(m), m.energy + eff.energy); }
        if (eff.gold) { gs.gold = Math.max(0, gs.gold + eff.gold); }
        if (eff.hp) {
          // respeita cap curável (não cura acima do teto) — dano (hp<0) não é limitado
          const curableCap = getCurableHpMax(m, gs.day);
          if (eff.hp > 0) {
            m.hp = Math.max(0, Math.min(curableCap, m.hp + eff.hp));
          } else {
            m.hp = Math.max(0, m.hp + eff.hp);
          }
        }
        // HP percentual (Frutas Silvestres: +15% do HP máximo)
        if (eff.hpPct) {
          const curableCap = getCurableHpMax(m, gs.day);
          const healAmt = Math.floor(m.maxHp * eff.hpPct / 100);
          m.hp = Math.min(curableCap, m.hp + healAmt);
        }
        // Resultado probabilístico (Baú Suspeito, Armadilha Antiga) — com modal/toast de resultado
        if (eff.randomOutcome === 'fake_chest') {
          const roll = Math.random();
          if (roll < 0.50) {
            SFX.error();
            setCombatResultModal({ title: 'Baú Vazio', message: 'O baú estava vazio! Que decepção...', icon: 'fa-box-open', color: '#95a5a6' });
          } else if (roll < 0.80) {
            const goldLoss = Math.floor(gs.gold * 0.05);
            const hpLoss = Math.floor(m.maxHp * 0.10);
            gs.gold = Math.max(0, gs.gold - goldLoss);
            m.hp = Math.max(0, m.hp - hpLoss);
            SFX.error();
            setCombatResultModal({ title: 'Armadilha!', message: `O baú explodiu! -${goldLoss} ouro, -${hpLoss} HP`, icon: 'fa-bomb', color: '#e74c3c' });
          } else {
            gs.gold += 100;
            const extraId = Math.random() < 0.5 ? rollAncientEssence() : 'biofruit_charge';
            if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
            gs.inventory.stackable[extraId] = (gs.inventory.stackable[extraId] || 0) + 1;
            SFX.achievement();
            setCombatResultModal({ title: 'Tesouro!', message: `O baú continha 100 ouros e 1x ${getItemDef(extraId)?.name}!`, icon: 'fa-coins', color: '#ffd700' });
          }
        }
        if (eff.randomOutcome === 'trap') {
          const roll = Math.random();
          if (roll < 0.75) {
            const hpLoss = Math.floor(m.maxHp * 0.10);
            m.hp = Math.max(0, m.hp - hpLoss);
            SFX.error();
            setCombatResultModal({ title: 'Armadilha Ativada', message: `${m.name} perdeu ${hpLoss} HP!`, icon: 'fa-bomb', color: '#e74c3c' });
          } else {
            const expGain = Math.floor(m.expNext * 0.15);
            m.exp += expGain;
            SFX.achievement();
            setCombatResultModal({ title: 'Escapou!', message: `${m.name} escapou da armadilha! +${expGain} EXP de adrenalina!`, icon: 'fa-person-running', color: '#2ecc71' });
          }
        }
        // Runa de Poder: buff temporário (+8 em stat aleatório, 1 semana, bypassa cap)
        if (eff.tempBuffRune) {
          const stats: Array<'attack' | 'defense' | 'speed' | 'magic'> = ['attack', 'defense', 'speed', 'magic'];
          const stat = stats[Math.floor(Math.random() * 4)];
          addTempBuff(m, stat, 8, gs.day);
          SFX.achievement();
        }
        if (eff.stat && eff.statBonus) {
          (m as any)[eff.stat] += eff.statBonus;
          // aplica stat cap
          if (eff.stat === 'attack' || eff.stat === 'defense' || eff.stat === 'speed' || eff.stat === 'magic') {
            applyStatCap(m, eff.stat as 'attack' | 'defense' | 'speed' | 'magic');
          }
        }
        if (eff.trap) { SFX.error(); }
        else if (!eff.randomOutcome && !eff.tempBuffRune && !eff.hpPct) SFX.feed();
      } else {
        // Evento ignorado — sem toast (informação já visível no contexto)
      }
      setBattleEventState(null);
      proceedToNextBattle(gs, b, m);
    }, 'Erro ao processar evento de batalha');
  }, [addToast, rerender, checkAndUnlockAchievements, battleEventState]);

  const addBattleLog = useCallback((msg: string, color?: string) => {
    const b = gsRef.current.battle;
    if (!b) return;
    b.log.push({ msg, color });
    if (b.log.length > 30) b.log.shift();
    rerender();
  }, [rerender]);

  // Registra a batalha no histórico (uma vez por batalha), com o monstro que lutou.
  const recordBattle = useCallback((b: any, result: 'win' | 'lose' | 'flee', goldEarned?: number, expEarned?: number) => {
    const gs = gsRef.current;
    if (b.recorded) return;
    b.recorded = true;
    gs.battleHistory.unshift({
      day: gs.day,
      result,
      enemyName: b.enemy.name,
      enemyLevel: b.enemy.level,
      streak: b.streak,
      enemyElement: b.enemy.element,
      goldEarned,
      expEarned,
      monsterSeed: b.player.monster.seed,
    });
    if (gs.battleHistory.length > 100) gs.battleHistory.length = 100;
  }, []);

  const onBattleWin = useCallback(() => {
    const gs = gsRef.current;
    const b = gs.battle;
    if (!b) return;
    const m = b.player.monster;
    const e = b.enemy;
    // recompensas escalonadas por streak (curva logarítmica, cap ×3.0)
    // FIX 0809-78: cap elevado de 2.5 para 3.0 para compensar as 8 batalhas do Tier 1
    const streakMult = Math.min(3.0, 1 + Math.log2(1 + (b.streak || 0)) * 0.7);
    // Anti-farm: reduz XP/gold para inimigos abaixo do nível do jogador
    // Streak já dá bônus, então não há bônus para inimigo acima — só penalização abaixo
    const levelDiff = e.level - m.level;
    let xpGoldMult: number;
    if (levelDiff >= 0) xpGoldMult = 1.0;              // mesmo nível ou acima: normal (streak já bonus)
    else xpGoldMult = Math.max(0.5, 1.0 + levelDiff * 0.2); // abaixo: -20%/nível, min 50%
    // diff=-1 → 0.8, diff=-2 → 0.6, diff=-3+ → 0.5
    // Bosses dão 2× XP (recompensa por vencer o desafio maior) — gold normal
    const bossExpMult = b.isBoss ? 2 : 1;
    // FIX 0809-49: difficultyMult da rota aumenta recompensas proporcionalmente.
    // Antes, rotas lendárias (×2.5 stats) davam a MESMA recompensa que rotas normais.
    // Agora o risco (inimigo mais forte) é proporcional à recompensa, mas não na mesma escala:
    // aplicamos METADE do difficultyMult como bônus (ex: ×2.5 stats → ×1.75 recompensa).
    // Isso evita que rotas difíceis deem recompensas excessivas, mas ainda recompensa o risco.
    const diffMult = b.difficultyMult ?? 1.0;
    const rewardMult = 1.0 + (diffMult - 1.0) / 2; // metade do bônus: 2.5→1.75, 2.0→1.5, 1.5→1.25

    // ===== v0.40/v0.46: Batalha PvP — não dá recompensas normais (v0.46: sem aposta;
//   o recorde vitórias/derrotas é aplicado no monstro pelo efeito raiz do RunaRancher) =====
    // O estado da batalha (HP, vencedor) já foi resolvido no servidor. Aqui só marcamos como done.
    if (b.isPvP) {
      b.done = true;
      b.won = b.pvpIsMyTurn; // se ainda era meu turno quando acabou, venci (placeholder)
      // O PvpBattleSync já atualizou b.won/b.playerDied com o resultado real do servidor
      autoSave();
      return; // skip todas as recompensas/drops normais
    }

    // ===== v0.35: Batalha do Coliseu — resolve match do torneio (sem recompensas normais) =====
    // Torneios do coliseu NÃO dão ouro/EXP/drops normais. As recompensas vêm do bracket
    // (resolvePlayerMatch → finishTournament distribui ouro, tokens, itens, PR).
    // Ainda aplicamos fadiga de batalha (fome -5) e sincronizamos energia/felicidade.
    if (b.isColiseum) {
      const result = resolvePlayerMatch(gs, true);
      addBattleLog(result.message, result.toastType === 'gold' ? '#daa520' : result.toastType === 'danger' ? '#e74c3c' : '#5dade2');
      if (result.ok) SFX.victory();
      // v0.39: Rastreia conquistas e desafios do coliseu
      const col = getColiseum(gs);
      if (result.ok) {
        // Conta vitória do coliseu para achievements/quests
        if (!col.coliseumWinCount) col.coliseumWinCount = 0;
        col.coliseumWinCount++;
        // Conta vitórias com o mesmo monstro
        if (m.name) {
          if (!m.coliseumWins) m.coliseumWins = 0;
          m.coliseumWins++;
        }
        // Desafios mensais
        trackQuest('coliseum_battles', 1);
        trackQuest('coliseum_wins', 1);
        // Conquistas de contagem
        if (col.coliseumWinCount === 1) unlockAchievement('coliseum_first_win');
        if (col.coliseumWinCount >= 10) unlockAchievement('coliseum_10_wins');
        if (col.coliseumWinCount >= 100) unlockAchievement('coliseum_100_wins');
        if (m.coliseumWins >= 20) unlockAchievement('coliseum_20_same');
        // Conquista: vencer sem usar energético
        if (col.activeTournament && !col.energyDrinkUsed) {
          // Marca que venceu uma batalha sem energético (para checar ao final do torneio)
          if (!col._wonWithoutEnergy) col._wonWithoutEnergy = true;
        }
        // Conquista: campeão regional/grand/ascension/champion
        if (col.activeTournament?.bracket?.playerPlacement === 1 && col.activeTournament?.bracket?.finished) {
          const tType = col.activeTournament.type;
          if (tType === 'regional') unlockAchievement('coliseum_regional_champ');
          if (tType === 'grand') unlockAchievement('coliseum_grand_champ');
          if (tType === 'ascension') unlockAchievement('coliseum_ascension_champ');
          if (tType === 'champion') unlockAchievement('coliseum_champion_champ');
          // Conquista: vencer o torneio sem energético
          if (!col.energyDrinkUsed) unlockAchievement('coliseum_no_energy');
        }
        // Conquista secreta: monstro recém-invocado (dia 0) participando de torneio
        if (m.birthDay === gs.day) {
          unlockAchievement('coliseum_fresh_summon');
        }
      }
      // Fadiga de batalha
      m.hunger = Math.max(0, m.hunger - 5);
      b.player.energy = m.energy;
      b.player.happiness = m.happiness;
      autoSave();
      return; // skip todas as recompensas/drops normais
    }

    // ===== v0.41: Batalha de Masmorra — limpa a sala, revela nível, dá recompensas =====
    // Diferenças vs batalha normal:
    //   - Recompensas escaladas pelo nível da masmorra (não streak).
    //   - Boss da masmorra dá recompensa generosa (ouro + EXP ×3).
    //   - Após vitória, volta à tela da masmorra (não proceedToNextBattle).
    //   - NÃO consome o dia (igual ao coliseu/raid).
    if ((b as any).isDungeon && gs.dungeon) {
      const d = gs.dungeon;
      const isBossRoom = d.currentRoomId === d.bossRoomId;
      // Recompensas: base + nível da masmorra; boss ×3.
      const darkMult = d.dark ? DARK_REWARD_MULT : 1;
      // Sequência da visita (mesma curva das rotas) e bônus de rank da guilda.
      const dBonus = applyRankBonus(gs,
        Math.floor((8 + d.level * 4 + Math.random() * 8) * (isBossRoom ? 3 : 1) * darkMult * streakMult),
        Math.floor((15 + d.level * 6 + Math.random() * 8) * (isBossRoom ? 3 : 1) * darkMult * streakMult));
      const dGold = dBonus.gold;
      const dExp = dBonus.exp;
      gs.dungeonStreak = (b.streak || 0) + 1;
      gs.gold += dGold;
      m.exp += dExp;
      gs.wins++;
      gs.totalWins++;
      recordBattle(b, 'win', dGold, dExp);
      addBattleLog(`Vitória na masmorra! +${dGold} ouro, +${dExp} EXP. (Sequência ${gs.dungeonStreak})${isBossRoom ? ' BOSS DERROTADO!' : ''}`, isBossRoom ? '#ffd700' : '#2ecc71');
      // Limpa a sala atual e revela o nível da masmorra (primeiro combate).
      clearCurrentRoom(d);
      // Drops do boss: chance de catalisador + ouro extra.
      if (isBossRoom) {
        const bossBonusGold = Math.round((100 + d.level * 10) * darkMult);
        // Equipamento do boss: 20% (30% na sombria), já no nível da masmorra.
        if (gs.inventory && Math.random() < (d.dark ? 0.3 : 0.2)) {
          const eqId = tierDrop(TIERED_AMULETS[Math.floor(Math.random() * TIERED_AMULETS.length)], d.level, Math.random);
          gs.inventory.equipments.push({ uid: generateItemUid(), itemId: eqId });
          addBattleLog(`O boss deixou cair: ${getItemDef(eqId)?.name ?? eqId}!`, '#b388ff');
        }
        gs.gold += bossBonusGold;
        addBattleLog(`Bônus do boss: +${bossBonusGold} ouro!`, '#ffd700');
        // Catalisador ao derrotar o boss: 8% (15% na masmorra sombria).
        // v0.44.6: inclui os catalisadores CATALYST-ONLY (Pena Celeste, Olho do Deserto).
        if (Math.random() < (d.dark ? 0.15 : 0.08)) {
          const catalysts = ['catalyst_inferno', 'catalyst_tempest', 'catalyst_eclipse', 'catalyst_prism', 'catalyst_crypt', 'catalyst_abyss', 'catalyst_shadowflame', 'catalyst_phoenix', 'catalyst_mirage'];
          const catId = catalysts[Math.floor(Math.random() * catalysts.length)];
          if (gs.inventory) {
            gs.inventory.equipments.push({ uid: generateItemUid(), itemId: catId });
            const def = getItemDef(catId);
            addBattleLog(`O boss deixou cair: ${def?.name ?? catId}!`, '#b388ff');
            addToast(`Boss dropou: ${def?.name ?? 'Catalisador'}!`, 'gold');
          }
        }
        if (gs.inventory) {
          if (Math.random() < 0.5) {
            const essId = rollAncientEssence();
            gs.inventory.stackable[essId] = (gs.inventory.stackable[essId] || 0) + 1;
            addBattleLog(`+1 ${getItemDef(essId)?.name}!`, '#c77dff');
          }
          const recipeName = rollRecipeDrop(gs.inventory.learnedRecipes);
          if (recipeName) {
            addBattleLog(`Receita aprendida: ${recipeName}!`, '#38d9a9');
            addToast(`Receita aprendida: ${recipeName}!`, 'gold');
          }
        }
        addToast('Boss da masmorra derrotado!', 'gold');
        SFX.victory();
      }
      // Fadiga leve
      m.hunger = Math.max(0, m.hunger - 5);
      b.player.energy = m.energy;
      b.player.happiness = m.happiness;
      b.done = true;
      b.won = true;
      autoSave();
      // Volta à tela da masmorra (não proceedToNextBattle).
      // A tela de batalha detecta b.done e mostra o botão "Continuar".
      return;
    }

    // ===== v0.34: aplica bônus de rank da guilda (ouro/EXP) =====
    // Bônus passivo do rank atual do jogador: +5%/+10%/+15% ouro ou EXP conforme o rank.
    // Aplicado ANTES de adicionar ao total — afeta recompensa exibida no log.
    let goldReward = Math.floor((5 + e.level * 3 + Math.floor(Math.random() * 5)) * streakMult * xpGoldMult * rewardMult);
    let expReward = Math.floor((10 + e.level * 5 + Math.floor(Math.random() * 5)) * streakMult * xpGoldMult * bossExpMult * rewardMult);
    const guildBonus = applyRankBonus(gs, goldReward, expReward);
    goldReward = guildBonus.gold;
    expReward = guildBonus.exp;
    gs.gold += goldReward;
    m.exp += expReward;
    gs.wins++;
    gs.totalWins++;
    // Semente de Ouro: conta kills enquanto a semente está crescendo
    if (gs.goldSeedPlantDay >= 0) {
      gs.goldSeedKills++;
    }
    // NÃO avança o dia ao vencer batalha — o dia avança ao voltar para o rancho (endBattle)
    autoSave();
    m.hunger = Math.max(0, m.hunger - 5); // leve consumo de fome por batalha
    b.player.energy = m.energy;
    b.player.happiness = m.happiness;
    // ===== Playtest log: registra fim de combate (vitória) =====
    PlaytestLog.logCombatEnd(gs, b, 'win', {
      gold: goldReward,
      exp: expReward,
      leveledUp: m.exp >= m.expNext,
      newLevel: m.exp >= m.expNext ? m.level + 1 : undefined,
    });
    addBattleLog(`Vitória! +${formatGold(goldReward)} ouro, +${expReward} EXP. (Sequência ${b.streak + 1})`);
    SFX.victory();
    trackQuest('battle_wins', 1);
    // ===== v0.34: rastreia progresso de missões da guilda =====
    // - PREY (b.isPrey) → categoria 'prey' (target = 1, completa com 1 vitória)
    // - ALFA/boss (b.isBoss) → categoria 'alpha' (target = 5)
    // - Qualquer outra vitória → categoria 'elemental' (target varia por rank)
    // IMPORTANTE: b.isPrey tem precedência sobre b.isBoss (PREY também é marcada como boss).
    const clue = !b.isPrey && !b.isPvP ? findPreyClue(gs, gs.day) : null;
    if (clue) {
      addBattleLog(`🔎 ${clue}`, '#8e44ad');
      addToast(clue, 'gold');
    }
    if (b.isPrey) {
      const completed = trackGuildKill(gs, 'prey', 1, gs.day, e.element);
      if (completed) {
        addBattleLog('⚠ PREY abatida! Volte à guilda para resgatar recompensas.', '#8e44ad');
        addToast('PREY derrotada! Missão completa — resgate na guilda.', 'gold');
        SFX.achievement();
      }
    } else if (b.isBoss) {
      const completed = trackGuildKill(gs, 'alpha', 1, gs.day, e.element);
      if (completed) {
        addBattleLog('⚠ ALFA eliminado! Missão de Ameaças completa — resgate na guilda.', '#e74c3c');
        addToast('Missão de Ameaças completa — resgate na guilda!', 'gold');
        SFX.achievement();
      }
    } else {
      const completed = trackGuildKill(gs, 'elemental', 1, gs.day, e.element);
      if (completed) {
        addBattleLog('Eliminação Elemental completa — resgate na guilda!', '#27ae60');
        addToast('Missão Elemental completa — resgate na guilda!', 'gold');
        SFX.achievement();
      }
    }
    // ===== v0.17: Drop aleatório de itens e materiais ao vencer batalhas =====
    // Chance base: 8% item consumível, 20% material. Bosses: 15% item, 40% material.
    // Itens dropados escalam com o nível do inimigo (inimigos mais fortes = itens melhores).
    const isBossWin = b.isBoss || (e as any).isBossMonster;
    const itemDropChance = isBossWin ? 0.15 : 0.08;
    const materialDropChance = isBossWin ? 0.40 : 0.20;
    if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
    // --- Material drop ---
    if (Math.random() < materialDropChance) {
      const elemMats: Record<string, string> = {
        ignis: 'fragment_ignis', terra: 'fragment_terra', aqua: 'fragment_aqua',
        ventus: 'fragment_ventus', umbra: 'fragment_ignis', lux: 'fragment_aqua',
      };
      const matPool = [elemMats[e.element] || 'fragment_ignis', 'fragment_ignis', 'fragment_aqua', 'fragment_terra', 'fragment_ventus'];
      if (e.level >= 10) matPool.push('essence_crystal', 'essence_crystal');
      if (e.level >= 20) matPool.push('ancient_shard');
      const matId = matPool[Math.floor(Math.random() * matPool.length)];
      const matQty = isBossWin ? 2 + Math.floor(Math.random() * 3) : 1 + Math.floor(Math.random() * 2);
      gs.inventory.stackable[matId] = (gs.inventory.stackable[matId] || 0) + matQty;
      const matDef = getItemDef(matId);
      if (matDef) {
        addBattleLog(`+${matQty}x ${matDef.name}!`, matDef.color);
        addToast(`+${matQty}x ${matDef.name}`, 'gold');
      }
    }
    if (isBossWin) {
      if (Math.random() < 0.35) {
        const essId = rollAncientEssence();
        gs.inventory.stackable[essId] = (gs.inventory.stackable[essId] || 0) + 1;
        addBattleLog(`+1 ${getItemDef(essId)?.name}!`, '#c77dff');
        addToast(`Item encontrado: ${getItemDef(essId)?.name}!`, 'gold');
      }
      const recipeName = rollRecipeDrop(gs.inventory.learnedRecipes);
      if (recipeName) {
        addBattleLog(`Receita aprendida: ${recipeName}!`, '#38d9a9');
        addToast(`Receita aprendida: ${recipeName}!`, 'gold');
      }
    }
    // --- Item drop ---
    if (Math.random() < itemDropChance) {
      let itemPool: string[];
      if (e.level >= 15) {
        itemPool = ['potion_hp_full', 'berserk_potion', 'shield_potion', 'scroll_power_ignis', 'scroll_power_aqua', 'scroll_power_lux', 'scroll_berserk', 'scroll_shield'];
      } else if (e.level >= 8) {
        itemPool = ['potion_hp_medium', 'potion_energy', 'bomb_fire', 'bomb_ice', 'antidote', 'shield_potion'];
      } else {
        itemPool = ['potion_hp_small', 'potion_hp_small', 'antidote'];
      }
      const itemId = itemPool[Math.floor(Math.random() * itemPool.length)];
      const itemDef = getItemDef(itemId);
      if (itemDef) {
        if (itemDef.category === 'equipment' || itemDef.category === 'fusion_catalyst') {
          const uid = generateItemUid();
          gs.inventory.equipments.push({ uid, itemId });
        } else {
          gs.inventory.stackable[itemId] = (gs.inventory.stackable[itemId] || 0) + 1;
        }
        addBattleLog(`+1 ${itemDef.name}!`, itemDef.color);
        addToast(`Item encontrado: ${itemDef.name}!`, 'gold');
        SFX.achievement();
      }
    }
    recordBattle(b, 'win', goldReward, expReward);
    // se for um Boss de Runa, adiciona à galeria (detecta por isBossMonster flag)
    if ((e as any).isBossMonster) {
      const bossEntry = BOSS_MONSTERS.find((b) => b.name === e.name);
      if (bossEntry && !gs.gallery.has(bossEntry.galleryKey)) {
        gs.gallery.add(bossEntry.galleryKey);
        addToast(`Boss ${e.name} derrotado! Forma adicionada à galeria!`, 'gold');
        SFX.achievement();
      }
    }
    // ===== Reino Esquecido (Task 8) =====
    // Incrementa o contador de alfas/bosses derrotados. Desbloqueia a rota
    // lendária "Reino Esquecido" ao atingir FORGOTTEN_REALM_ALPHA_REQUIREMENT (5).
    // Detecta boss via `b.isBoss` (BattleState) ou `e.isBossMonster` (Enemy).
    if (b.isBoss || (e as any).isBossMonster) {
      const prev = gs.alphaKills || 0;
      gs.alphaKills = prev + 1;
      // Avisa ao jogador quando o requisito acaba de ser atingido (somente no
      // exato momento do desbloqueio — não dispara novamente em kills seguintes).
      if (prev + 1 === FORGOTTEN_REALM_ALPHA_REQUIREMENT) {
        addToast(`Reino Esquecido desbloqueado! ${gs.alphaKills} alfas derrotados.`, 'gold');
        SFX.achievement();
      }
      // Desafios contam só os Alfas do período (não o total acumulado).
      trackQuest('alpha_kills', 1);
    }
    // ===== Task 1A: tracking do desafio mensal 'streak_max' =====
    // maxBattleStreak nunca era atualizado — agora é incrementado a cada vitória
    // com base no streak atual (b.streak + 1 = nº de vitórias consecutivas após
    // esta vitória). Sincronizado com o desafio mensal via setMonthlyQuestProgress.
    {
      const currentStreak = (b.streak || 0) + 1;
      if (currentStreak > gs.maxBattleStreak) {
        gs.maxBattleStreak = currentStreak;
        if (gs.monthlyQuests) {
          setMonthlyQuestProgress(gs.monthlyQuests, 'streak_max', gs.maxBattleStreak);
        }
      }
    }
    // Route events (pós-vitória) foram DESCONTINUADOS — eram redundantes com os
    // combat events (que já têm baús, armadilhas, etc via modal com escolha).
    // if (Math.random() < 0.15) { ... rollRouteEvent() ... } — removido
    // ===== 0809-78b: RAID Tier 2 — progressão e conclusão (Phase 2) =====
    // Em batalhas RAID, incrementa raidProgress[routeId].defeatedEnemies após vitória.
    // Se a vitória foi contra o boss (posição 10), a RAID é concluída:
    // - Recompensa especial (300g + rota marcada como concluída para a semana)
    // - Rolagem de drop de Fragmento Elemental (Phase 3)
    if ((b as any).isRaid && b.currentRouteId) {
      const raidRouteId = b.currentRouteId;
      const progress = gs.raidProgress?.[raidRouteId];
      if (progress) {
        progress.defeatedEnemies = (progress.defeatedEnemies ?? 0) + 1;
        // Sincroniza b.currentRouteBattleCount para o playtest log
        b.currentRouteBattleCount = progress.defeatedEnemies;
        // Se chegou a 10, o boss foi derrotado → RAID completa
        if (progress.defeatedEnemies >= 10) {
          const routeReward = 300;
          trackQuest('boss_kills', 1);
          gs.gold += routeReward;
          const routeInfo = getRoute(raidRouteId);
          const routeName = routeInfo?.name ?? 'RAID';
          addBattleLog(`⚡ RAID CONCLUÍDA! +${formatGold(routeReward)} ouro!`, '#ff6b35');
          addToast(`⚡ ${routeName} CONCLUÍDA! +${formatGold(routeReward)} ouro!`, 'gold');
          SFX.achievement();
          // ===== Phase 3: Fragmento Elemental drop roll =====
          // Base 5% + 2% per boss kill (per elemento), max 5 kills (cap 15%).
          // Bad luck protection: contado em gs.bossKillCounts[element].
          const elemKey = routeInfo?.element;
          let fragmentoDropou = false;
          if (elemKey) {
            const kills = gs.bossKillCounts?.[elemKey] ?? 0;
            const bonusPct = Math.min(5, kills) * 0.02; // 2% per kill, max 5 kills = 10%
            const dropChance = Math.min(0.15, 0.05 + bonusPct); // base 5% + bonus, cap 15%
            // Incrementa o contador ANTES da roll (conta este boss kill)
            gs.bossKillCounts = { ...(gs.bossKillCounts || {}), [elemKey]: kills + 1 };
            const rolled = Math.random() < dropChance;
            fragmentoDropou = rolled;
            if (rolled) {
              const unstable = getUnstableSkill(elemKey as ElementKey);
              const alreadyHas = !!m.unstableSkill;
              const currentUnstable = alreadyHas && m.unstableSkill
                ? SKILLS[m.unstableSkill]?.name
                : undefined;
              addBattleLog(`✦ FRAGMENTO ELEMENTAL de ${elemKey.toUpperCase()} obtido!`, '#9b59b6');
              addToast(`✦ Fragmento Elemental de ${elemKey.toUpperCase()}!`, 'gold');
              // Modal: Sim → aprender Ultimate Instável | Não → descartar
              setFragmentoModal({
                element: elemKey as ElementKey,
                skillName: unstable.name,
                skillDescription: unstable.description,
                alreadyHasUnstable: alreadyHas,
                currentUnstableName: currentUnstable,
              });
            } else {
              addBattleLog(`Nenhum fragmento dropou. Chance era ${(dropChance * 100).toFixed(0)}%.`, '#95a5a6');
            }
          }
          // Marca rota como concluída para a semana (não pode reentrar)
          const completedList = Array.isArray(gs.completedElementalRoutes) ? gs.completedElementalRoutes : [];
          if (!completedList.includes(raidRouteId)) {
            gs.completedElementalRoutes = [...completedList, raidRouteId];
          }
          // Limpa o progresso do RAID (concluído)
          if (gs.raidProgress) {
            delete gs.raidProgress[raidRouteId];
          }
          // ===== v0.16.5 Fase 4: Catalyst drop (10% chance) =====
          // Ao concluir um RAID elemental, 10% de chance de dropar um catalyst
          // relacionado ao elemento do boss. O catalyst permite forçar fusão exclusiva.
          // v0.44.6: cada elemento sorteia entre TODOS os catalisadores que o envolvem
          // (inclui os novos CATALYST-ONLY: Pena Celeste / Olho do Deserto).
          if (elemKey && Math.random() < 0.10) {
            const catalystMap: Record<string, string[]> = {
              ignis: ['catalyst_inferno', 'catalyst_shadowflame', 'catalyst_phoenix'],
              aqua: ['catalyst_tempest', 'catalyst_prism', 'catalyst_abyss'],
              terra: ['catalyst_abyss', 'catalyst_crypt', 'catalyst_mirage'],
              ventus: ['catalyst_inferno', 'catalyst_tempest', 'catalyst_mirage'],
              lux: ['catalyst_eclipse', 'catalyst_prism', 'catalyst_phoenix'],
              umbra: ['catalyst_eclipse', 'catalyst_crypt', 'catalyst_shadowflame'],
            };
            const pool = catalystMap[elemKey];
            const catalystId = pool ? pool[Math.floor(Math.random() * pool.length)] : undefined;
            if (catalystId) {
              if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
              const uid = generateItemUid();
              gs.inventory.equipments.push({ uid, itemId: catalystId });
              const catDef = getItemDef(catalystId);
              addBattleLog(`✦ CATALISADOR obtido: ${catDef?.name || catalystId}!`, '#daa520');
              addToast(`✦ Catalisador dropou! ${catDef?.name || ''}`, 'gold');
              SFX.achievement();
            }
          }
          // FIX 0809-91: passa info do fragmento para o modal de Rota Conquistada
          // Se o fragmento dropou, mostra "Você encontrou um fragmento elemental!" no modal
          setRouteConquered({
            routeId: raidRouteId, routeName, reward: routeReward,
            fragmentoElement: fragmentoDropou ? elemKey : undefined,
          });
          b.done = true;
          b.won = true;
          (b as any).isRaid = false;
          b.currentRouteId = null;
          b.currentRouteBattleCount = 0;
          b.isElementalBoss = false;
          autoSave();
          rerender();
          return;
        }
      }
    }
    // ===== FIX 0809-78: Tier 1 elemental routes — 8 batalhas, sem boss =====
    // Para batalhas em rotas elementais (T1), incrementa o contador de vitórias.
    // Após 8 vitórias (currentRouteBattleCount >= 8), a rota é concluída com 200g.
    // O boss elemental foi removido do T1 (migrado para T2 RAID).
    // 0809-78b: Ao concluir T1 pela PRIMEIRA vez na semana, desbloqueia RAID T2
    // do elemento correspondente (1 RAID por semana).
    if (b.currentRouteId && !(b as any).isRaid) {
      b.currentRouteBattleCount = (b.currentRouteBattleCount ?? 0) + 1;
      if ((b.currentRouteBattleCount ?? 0) >= 8) {
        // Recompensa especial: +200 ouro + rota marcada como concluída (desbloqueia T2)
        const routeReward = 200;
        gs.gold += routeReward;
        const completedList = Array.isArray(gs.completedElementalRoutes) ? gs.completedElementalRoutes : [];
        if (!completedList.includes(b.currentRouteId)) {
          gs.completedElementalRoutes = [...completedList, b.currentRouteId];
        }
        const routeInfo = getRoute(b.currentRouteId);
        const routeName = routeInfo?.name ?? 'Rota Elemental';
        addBattleLog(`ROTA CONQUISTADA! +${formatGold(routeReward)} ouro de recompensa!`, '#ff6b35');
        // 0809-78b: desbloqueia RAID T2 do mesmo elemento (se for a PRIMEIRA
        // rota elemental concluída esta semana — apenas 1 RAID por semana).
        const routeElem = routeInfo?.element;
        const raidRouteId = routeElem ? `raid_${routeElem}` : null;
        if (raidRouteId) {
          const raidProgress = gs.raidProgress || {};
          const existingRaid = raidProgress[raidRouteId];
          const currentWeek = getWeekNumber(gs.day);
          // FIX 0809-88+90: libera RAID se:
          // 1. Não há RAID deste elemento em andamento (ou está expirado)
          // 2. Não há NENHUM RAID ativo (não-expirado) de qualquer elemento (1 por semana)
          // 3. Esta rota não foi completada antes (evita refazer)
          const openedThisWeek = (gs.raidOpenedDay ?? -1) > 0 && getWeekNumber(gs.raidOpenedDay as number) === currentWeek;
          const stillOpen = !!existingRaid && currentWeek <= existingRaid.expiresWeek;
          const wasAlreadyCompleted = completedList.length > 1
            && completedList.slice(0, -1).includes(b.currentRouteId);
          if (!stillOpen && !openedThisWeek && !wasAlreadyCompleted) {
            raidProgress[raidRouteId] = {
              defeatedEnemies: 0,
              weekOpened: currentWeek,
              expiresWeek: currentWeek + 2,
              openedDay: gs.day,
            };
            gs.raidProgress = raidProgress;
            gs.raidOpenedDay = gs.day;
            addToast(`⚡ RAID Tier 2 (${routeElem?.toUpperCase()}) desbloqueada!`, 'gold');
          } else if (stillOpen) {
            addToast('A RAID deste elemento já está aberta no mapa.', 'info');
          } else if (openedThisWeek) {
            addToast('Só abre uma RAID por semana.', 'info');
          }
        }
        addToast(`Rota ${routeName} conquistada! +${formatGold(routeReward)} ouro!`, 'gold');
        SFX.achievement();
        setRouteConquered({ routeId: b.currentRouteId, routeName, reward: routeReward });
        b.done = true;
        b.won = true;
        b.currentRouteId = null;
        b.currentRouteBattleCount = 0;
        b.isElementalBoss = false;
        autoSave();
        rerender();
        return;
      }
    }
    if (m.exp >= m.expNext) {
      setTimeout(() => {
        const res = checkLevelUp(m, gs.day);
        if (res.triggered && res.result) {
          setLevelUpData(res.result);
          SFX.levelUp();
          if (res.result.isCrit) SFX.critical();
          b.player.maxHp = m.maxHp;
          b.player.hp = m.hp;
          // Atualiza vinhetas após level-up (HP restaurado remove red vignette)
          updateVignettes();
          rerender();
        } else if ((res.result as any)?.maxedOut) {
          addToast(`${m.name} atingiu o nível máximo (${m.maxLevel})!`, 'gold');
          SFX.achievement();
        }
      }, 500);
    }
    // ===== Sincroniza HP do monstro com HP da batalha =====
    // Dano de batalha reduz b.player.hp, mas NÃO m.hp (que só é atualizado em
    // level up ou route event). Sem isso, proceedToNextBattle lê m.hp stale
    // (cheio) e efetivamente cura o monstro ao continuar lutando.
    // Após route event / level up, b.player.hp == m.hp já (ambos sincronizados),
    // então esta linha é no-op nesses casos. No caso normal (sem evento/level up),
    // aplica o dano de batalha em m.hp.
    m.hp = Math.max(0, Math.floor(b.player.hp));
    clampHpToCurable(m, gs.day);
    // v0.41.11: Eventos aleatórios agora ocorrem logo após a vitória, ANTES do
    //   botão "Continuar Lutando" aparecer. Isto permite que bônus (energia, cura)
    //   sejam aplicados antes de o jogador decidir continuar ou parar.
    //   Apenas em batalhas normais (não raid/coliseu/PvP/dungeon — estes retornam cedo).
    if (!(b as any).isRaid) {
      // Dungeon discovery (10%, independente)
      if (setDungeonDiscovery && !gs.dungeon && (b.streak || 0) >= DUNGEON_MIN_STREAK && Math.random() < DUNGEON_DISCOVERY_CHANCE) {
        const dType = DUNGEON_TYPES[Math.floor(Math.random() * DUNGEON_TYPES.length)].type;
        setDungeonDiscovery({ type: dType });
        SFX.achievement();
      }
      // Combat event (25%)
      if (Math.random() < 0.25) {
        const event = rollCombatEvent();
        if (event) {
          setBattleEventState(event);
          SFX.achievement();
          trackQuest('battle_events', 1);
          if (event.type === 'chest' || event.type === 'great_chest') trackQuest('chests_found', 1);
        }
      }
    }
    checkAndUnlockAchievements();
  }, [addBattleLog, addToast, rerender, checkAndUnlockAchievements, trackQuest, autoSave, updateVignettes, setRouteConquered, setFragmentoModal, setBattleEventState, setDungeonDiscovery]);

  const enemyTurn = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      const b = gs.battle;
      if (!b || b.done) return;
      const m = b.player.monster;
      const e = b.enemy as any;
      // ===== Playtest log: captura HP do player antes do ataque do inimigo =====
      const _playerHpBeforeEnemyTurn = PlaytestLog.isActive() ? Math.round(b.player.hp) : 0;
      e.defending = false;
      // ===== LIST-0609-BATCH2: stunned → skip turn =====
      // Defender counter (10% normal, 20% charged) ou skill stun (te_tremor/te_quake) aplica
      // `e.stunned = true`. Quando ativo, inimigo perde o turno e o log exibe mensagem verde.
      // (Historicamente o flag era setado mas NÃO verificado — bug preexistente agora corrigido.)
      if (e.stunned) {
        addBattleLog(`${b.enemy.name} está atordoado e não pode agir!`, '#2ecc71');
        processDebuffs(b);
        b.turn = 'player';
        rerender();
        return;
      }
      // petrified: skip turn
      if (e.petrified) {
        addBattleLog(`${b.enemy.name} está petrificado e não pode agir!`);
        processDebuffs(b);
        b.turn = 'player';
        rerender();
        return;
      }
      // blinded: 40% chance to miss
      if (e.blinded && Math.random() < 0.4) {
        addBattleLog(`${b.enemy.name} errou o golpe por estar cego!`);
        processDebuffs(b);
        b.turn = 'player';
        rerender();
        return;
      }
      // ===== LIST-0609-BATCH2: Enemy charged attacks =====
      // Se o inimigo está carregando (b.enemyCharging), este é o turno de desferir o
      // ataque carregado: sempre ataque físico (não-mágico) com +30% de dano.
      // Se o player está defendendo: dano reduzido a 25% do original (75% de mitigação
      // total) e 20% de chance do inimigo ser atordoado (perde o próximo turno).
      // Reset b.enemyCharging após desferir.
      const isChargedAttack = !!b.enemyCharging;
      if (isChargedAttack) {
        // ===== Unleash charged attack =====
        const elMult = getElementMultiplier(b.enemy.element, gBE(m));
        // Always physical (basic attack) per task spec
        const def = m.defending ? getEffDefense(m) * 1.5 : getEffDefense(m);
        let dmg = Math.max(2, Math.floor((b.enemy.attack - Math.floor(def * 0.45) + Math.floor(Math.random() * 4) - 1) * elMult));
        // +30% charged bonus
        dmg = Math.floor(dmg * 1.3);
        let dmgWithoutDefMult = 0;
        if (m.defending) {
          dmgWithoutDefMult = dmg;
          // Charged + defend: 75% total reduction (final = 25% of original)
          // Item #3: "the charged attack is reduced by 75% total (50% defend + 25% extra mitigation)"
          dmg = Math.floor(dmg * 0.25);
          // 20% chance to stun enemy when defending against charged attack
          if (Math.random() < 0.20) {
            e.stunned = true;
            e.stunTurns = 1;
            addBattleLog(`${b.enemy.name} foi atordoado ao atacar ${m.name} defendendo!`, '#2ecc71');
          }
          // ===== Conquista: Defender ataque carregado =====
          unlockAchievement('defend_charged');
        }
        // life leech (player pode ter ganho lifeLeechNext via umbra magic anterior)
        const mp = m as any;
        if (mp.lifeLeechNext) {
          const heal = Math.floor(dmg * 0.5);
          const curableCap = getCurableHpMax(m, gs.day);
          b.player.hp = Math.min(curableCap, b.player.hp + heal);
          m.hp = Math.min(curableCap, m.hp + heal);
          mp.lifeLeechNext = false;
          addBattleLog(`${m.name} absorveu ${heal} HP!`, '#2ecc71');
        }
        // SHIELD — absorve dano antes de atingir o HP
        if (b.playerBuffs?.shield && b.playerBuffs.shield > 0 && dmg > 0) {
          const absorbed = Math.min(b.playerBuffs.shield, dmg);
          b.playerBuffs.shield -= absorbed;
          dmg -= absorbed;
          if (absorbed > 0) {
            addBattleLog(`Escudo absorveu ${absorbed} de dano!`, '#2ecc71');
          }
          if (b.playerBuffs.shield <= 0) {
            b.playerBuffs.shield = undefined;
            b.playerBuffs.shieldTurns = undefined;
          }
        }
        const hpBefore = b.player.hp;
        b.player.hp -= dmg;
        if (m.defending && dmgWithoutDefMult > dmg && b.player.hp > 0 && (hpBefore - dmgWithoutDefMult) <= 0) {
          unlockAchievement('survive_defend');
        }
        // REFLECT DAMAGE — reflete % do dano (ou valor mínimo baseado em stat, o que for maior)
        if (b.playerBuffs?.reflectDamage && dmg > 0 && b.playerBuffs.reflectTurns && b.playerBuffs.reflectTurns > 0) {
          const reflectedPercent = Math.max(1, Math.floor(dmg * b.playerBuffs.reflectDamage));
          const reflectedStatVal = b.playerBuffs.reflectStat || 0;
          const reflected = Math.max(reflectedPercent, reflectedStatVal);
          e.hp -= reflected;
          addBattleLog(`${m.name} refletiu ${reflected} de dano!`, '#2ecc71');
          spawnDmgNumber(reflected, 'enemy', 'enemy');
        }
        const rel = getElementRelation(b.enemy.element, gBE(m));
        const relTag = rel.type === 'strong' ? ' (SUPER EFETIVO!)' : rel.type === 'weak' ? ' (pouco efetivo)' : '';
        // Charged damage log in RED
        if (dmg > 0) {
          addBattleLog(`${b.enemy.name} desferiu ATAQUE CARREGADO! Causou ${dmg} de dano${relTag}.`, '#e74c3c');
        } else {
          addBattleLog(`${b.enemy.name} desferiu ATAQUE CARREGADO mas o escudo protegeu ${m.name}!`, '#e74c3c');
        }
        if (dmg > 0) {
          spawnDmgNumber(dmg, 'player', 'player');
          triggerShake('player');
        }
        if (rel.type === 'strong') SFX.critical();
        else SFX.hit();
        // Reset enemyCharging após desferir
        b.enemyCharging = false;
        // process debuffs (burn damage etc)
        processDebuffs(b);
        if (b.player.hp <= 0) {
          b.player.hp = 0;
          b.done = true;
          b.won = false;
          b.playerDied = true;
          addBattleLog(`${m.name} foi derrotado...`);
          SFX.defeat();
          // ===== Playtest log: registra turno do inimigo + fim de combate (derrota) =====
          PlaytestLog.logTurn({
            b, m, actor: 'enemy', action: 'attack',
            damageReceived: Math.max(0, (m.maxHp) - Math.floor(b.player.hp)),
          });
          PlaytestLog.logCombatEnd(gs, b, 'lose');
        } else {
          // ===== Playtest log: registra turno do inimigo (player sobreviveu) =====
          PlaytestLog.logTurn({ b, m, actor: 'enemy', action: 'attack' });
          b.turn = 'player';
        }
        updateVignettes();
        rerender();
        return;
      }
      // ===== LIST-0609-BATCH2: 15% chance per turn to start charging =====
      // Tutorial: força carregamento no turno 2, impede no turno 1
      const isTutBat = gsRef.current.tutorialStep === 6;
      const tutTurn2 = isTutBat && (b.turnNumber || 0) === 2;
      const tutPrevent = isTutBat && (b.turnNumber || 0) < 2;
      const shouldCharge = tutTurn2 || (!isTutBat && Math.random() < 0.15);
      if (!b.enemyCharging && !tutPrevent && shouldCharge) {
        b.enemyCharging = true;
        addBattleLog(`${b.enemy.name} está preparando um ataque carregado!`, '#5dade2');
        // Avisa com SFX para o player se preparar (pode defender no próximo turno)
        SFX.click();
        processDebuffs(b);
        b.turn = 'player';
        rerender();
        return;
      }
      // ===== Task 9: inimigos podem usar magia de debuff (menos frequente) =====
      // Antes: 35% de chance de magia, sem aplicar debuffs.
      // Agora: 20% de chance de magia (mais raro que o ataque físico).
      // Quando usa magia, 25% de chance de aplicar debuff no player (vs 40% + MAG-DEF do player).
      // O debuff é determinado pelo elemento do inimigo (e.element) — mesma função applyMagicDebuff.
      const spells: string[] | undefined = e.spells;
      const useMagic = Math.random() < (spells ? 0.45 : 0.20);
      const spell = useMagic && spells?.length ? spells[Math.floor(Math.random() * spells.length)] : null;
      const elMult = getElementMultiplier(b.enemy.element, gBE(m));
      let dmg: number;
      let dmgWithoutDefMult = 0;
      // v0.17.4: Esquiva do player
      const dodgeChance = calcDodgeChance(b, m, b.enemy.speed);
      if (Math.random() < dodgeChance) {
        addBattleLog(`${m.name} esquivou do ataque!`, '#2ecc71');
        spawnDmgNumber(0, 'miss', 'player');
        SFX.click();
        spawnEffect('miss', 'player', {});
        processDebuffs(b);
        b.turn = 'player';
        rerender();
        return;
      }
      if (useMagic) {
        // Dano mágico: magic do inimigo contra defense pura do player * 0.4
        // (mesma proporção usada pelo player em ataques mágicos)
        dmg = Math.max(1, Math.floor((b.enemy.magic - Math.floor(m.defense * 0.4) + Math.floor(Math.random() * 5) - 2) * elMult));
        if (spell) dmg = Math.floor(dmg * 1.25);
        if (m.defending) {
          dmgWithoutDefMult = dmg;
          dmg = Math.floor(dmg * 0.6);
        }
      } else {
        // Dano físico: attack do inimigo contra defesa efetiva do player * 0.45
        const def = m.defending ? getEffDefense(m) * 1.5 : getEffDefense(m);
        dmg = Math.max(2, Math.floor((b.enemy.attack - Math.floor(def * 0.45) + Math.floor(Math.random() * 4) - 1) * elMult));
        if (m.defending) {
          dmgWithoutDefMult = dmg;
          dmg = Math.floor(dmg * 0.6);
        }
      }
      // life leech (player pode ter ganho lifeLeechNext via umbra magic anterior)
      const mp = m as any;
      if (mp.lifeLeechNext) {
        const heal = Math.floor(dmg * 0.5);
        const curableCap = getCurableHpMax(m, gs.day);
        b.player.hp = Math.min(curableCap, b.player.hp + heal);
        m.hp = Math.min(curableCap, m.hp + heal);
        mp.lifeLeechNext = false;
        addBattleLog(`${m.name} absorveu ${heal} HP!`, '#2ecc71');
      }
      // ===== Task 2C: SHIELD — absorve dano antes de atingir o HP =====
      // b.playerBuffs.shield é um valor absoluto (número). Subtraído do dano, e o
      // próprio shield é reduzido pelo valor absorvido. Se sobrar dano, aplica no HP.
      if (b.playerBuffs?.shield && b.playerBuffs.shield > 0 && dmg > 0) {
        const absorbed = Math.min(b.playerBuffs.shield, dmg);
        b.playerBuffs.shield -= absorbed;
        dmg -= absorbed;
        if (absorbed > 0) {
          addBattleLog(`Escudo absorveu ${absorbed} de dano!`, '#2ecc71');
        }
        if (b.playerBuffs.shield <= 0) {
          b.playerBuffs.shield = undefined;
          b.playerBuffs.shieldTurns = undefined;
        }
      }
      // ===== UI-ACHIEVEMENTS-BATCH: Proteção Divina =====
      // Detecta se a defesa salvou o player de morrer: HP antes > dmg sem defesa, mas HP antes <= dmg sem defesa.
      // Só conta se o player sobreviver (HP final > 0) — caso contrário é morte normal.
      const hpBefore = b.player.hp;
      b.player.hp -= dmg;
      if (m.defending && dmgWithoutDefMult > dmg && b.player.hp > 0 && (hpBefore - dmgWithoutDefMult) <= 0) {
        unlockAchievement('survive_defend');
      }
      // ===== LIST-0609-BATCH2: Defender counter stun =====
      // Quando o player está defendendo e recebe um ataque normal (não-charged), há
      // 10% de chance do inimigo ser atordoado e perder o próximo turno.
      if (m.defending && dmg > 0 && !e.stunned && Math.random() < 0.10) {
        e.stunned = true;
        e.stunTurns = 1;
        addBattleLog(`${b.enemy.name} foi atordoado ao atacar ${m.name} defendendo!`, '#2ecc71');
      }
      // ===== Task 2C: REFLECT DAMAGE — reflete % do dano recebido de volta ao inimigo =====
      // ig_shield (Escudo Flamejante) reflete 50% por 3 turnos. Aplica-se APÓS o dano
      // ser computado (e APÓS o shield absorver), usando o dano efetivamente sofrido.
      // LIST-0609-BATCH2: ig_thorns (Armadura de Espinhos) adiciona uma garantia mínima
      // baseada em stats — reflected = max(percentReflect, statReflect).
      if (b.playerBuffs?.reflectDamage && dmg > 0 && b.playerBuffs.reflectTurns && b.playerBuffs.reflectTurns > 0) {
        const reflectedPercent = Math.max(1, Math.floor(dmg * b.playerBuffs.reflectDamage));
        const reflectedStatVal = b.playerBuffs.reflectStat || 0;
        const reflected = Math.max(reflectedPercent, reflectedStatVal);
        e.hp -= reflected;
        addBattleLog(`${m.name} refletiu ${reflected} de dano!`, '#2ecc71');
        spawnDmgNumber(reflected, 'enemy', 'enemy');
        // Não decrementa reflectTurns aqui — já é decrementado no decrementSkillCooldowns do turno do player.
      }
      // ===== Task 2C: DEBUFF IMMUNE — imune a debuffs negativos (te_monolith, etc.) =====
      // Se ativo, o debuff que o inimigo aplicaria é cancelado.
      let debuffWasBlocked = false;
      // === Task 9: aplica debuff quando o inimigo usa magia ===
      // Chance base 25% (vs 40% + MAG-DEF do player) — cap 50%.
      // Assinatura: applyMagicDebuff(element, defender, attacker, logFn).
      // Aqui: attacker = inimigo (e), defender = monstro do player (m).
      if (useMagic) {
        const debuffChance = spell ? 0.4 : 0.25;
        if (Math.random() < debuffChance) {
          if (b.playerBuffs?.debuffImmune && b.playerBuffs.debuffImmune > 0) {
            debuffWasBlocked = true;
            addBattleLog(`${m.name} resistiu ao debuff (imune)!`, '#2ecc71');
          } else {
            applyMagicDebuff(b.enemy.element, m as any, e as any, addBattleLog);
          }
        }
      }
      const rel = getElementRelation(b.enemy.element, gBE(m));
      const relTag = rel.type === 'strong' ? ' (SUPER EFETIVO!)' : rel.type === 'weak' ? ' (pouco efetivo)' : '';
      // Mensagem de dano — informa o ELEMENTO da magia usada pelo inimigo
      const enemyElInfo = EL[b.enemy.element as ElementKey];
      const magicName = spell ? spell : useMagic ? `magia ${enemyElInfo?.name || b.enemy.element}` : 'ataque';
      const chargedTag = isChargedAttack ? ' ATAQUE CARREGADO!' : '';
      const logColor = isChargedAttack ? '#e74c3c' : undefined;
      if (dmg > 0) {
        addBattleLog(`${b.enemy.name} usou ${magicName}${chargedTag}! Causou ${dmg} de dano${relTag}.`, logColor);
      } else if (!debuffWasBlocked) {
        addBattleLog(`${b.enemy.name} usou ${magicName}${chargedTag} mas o escudo protegeu ${m.name}!`, logColor);
      }
      if (dmg > 0) {
        // damage number no player + shake (só se levou dano)
        spawnDmgNumber(dmg, 'player', 'player');
        triggerShake('player');
        spawnEffect('attackHit', 'player', { magnitude: dmg, element: b.enemy.element });
      }
      if (rel.type === 'strong') SFX.critical();
      else if (useMagic) SFX.magic();
      else SFX.hit();
      // process debuffs (burn damage etc)
      processDebuffs(b);
      if (useMagic) applyEquipDamage(b, m, dmg, 'returnMagicPct');
      // Reflexo, retorno ou queimadura podem derrubar o inimigo no turno dele.
      if (b.player.hp > 0 && e.hp <= 0) {
        e.hp = 0;
        b.done = true;
        b.won = true;
        onBattleWin();
        rerender();
        return;
      }
      if (b.player.hp <= 0) {
        b.player.hp = 0;
        b.done = true;
        b.won = false;
        b.playerDied = true;
        addBattleLog(`${m.name} foi derrotado...`);
        SFX.defeat();
        // ===== Playtest log: registra turno do inimigo + fim de combate (derrota) =====
        PlaytestLog.logTurn({
          b, m, actor: 'enemy', action: useMagic ? 'magic' : 'attack',
          damageReceived: Math.max(0, _playerHpBeforeEnemyTurn - Math.floor(b.player.hp)),
        });
        PlaytestLog.logCombatEnd(gs, b, 'lose');
      } else {
        // ===== Playtest log: registra turno do inimigo (player sobreviveu) =====
        // FIX 0809-74: antes este logTurn estava missing no path de ataque normal.
        // O inimigo causava dano e aplicava debuffs (ex: defReduce do aqua) mas o turno
        // não era logado — o HP do player caía sem explicação no log.
        PlaytestLog.logTurn({
          b, m, actor: 'enemy', action: useMagic ? 'magic' : 'attack',
          damageReceived: Math.max(0, _playerHpBeforeEnemyTurn - Math.floor(b.player.hp)),
        });
        b.turn = 'player';
      }
      updateVignettes();
      rerender();
    }, 'Erro no turno inimigo');
  }, [addBattleLog, rerender, spawnDmgNumber, triggerShake, updateVignettes, unlockAchievement]);

  // ===== Apply magic debuff =====
  // Aplica o efeito de debuff baseado no ELEMENTO do atacante (usado pela ação 'magic').
  // O segundo argumento (enemy) é o ALVO do debuff (defensor), e o terceiro (player) é o atacante.
  // Esse espelhamento confuso de nomes é histórico — mantido para não quebrar chamadas existentes.
  const applyMagicDebuff = (element: string, enemy: Enemy, player: Monster, log: (msg: string) => void) => {
    const e = enemy as any;
    const p = player as any;
    switch (element) {
      case 'ignis': { // queimadura: % do HP max do alvo por turno, escala com MAG do atacante
        e.burnStacks = (e.burnStacks || 0) + 1;
        e.burnTurns = 3;
        // burnPctBase = porcentagem base do HP max do alvo por stack por turno.
        // Escala com MAG do atacante, com cap para evitar scaling infinito.
        // MAG 10 -> 1.5%, MAG 50 -> 3.5%, MAG 100 -> 5% (cap).
        // burnStacks (1-3) multiplicam isso em processDebuffs (1x, 2x, 3x).
        const magStat = (p as any).magic || 10;
        const burnPctBase = Math.min(0.05, 0.01 + (magStat * 0.0005));
        e.burnPotency = burnPctBase;
        log(`${enemy.name} está queimando! (~${(burnPctBase * 100).toFixed(1)}% HP máx/turno por stack)`);
        break;
      }
      case 'ventus': // atordoamento: reduz ataque por 50% por 2 turnos
        if (!e.stunned) {
          e.stunned = true;
          e.stunTurns = 2;
          // BUG FIX 0809-51: só salva origAttack se ainda não foi salvo por outro debuff.
          if (e.origAttack == null) e.origAttack = enemy.attack;
          enemy.attack = Math.floor(enemy.attack * 0.5);
          log(`${enemy.name} foi atordoado! ATK reduzido.`);
        }
        break;
      case 'terra': // petrificar: inimigo não age por 2 rodadas
        if (!e.petrified) {
          e.petrified = true;
          e.petrifyTurns = 2;
          log(`${enemy.name} foi petrificado! Não poderá agir!`);
        }
        break;
      case 'lux': // redução de precisão: 40% chance de errar por 3 turnos
        e.blinded = true;
        e.blindTurns = 3;
        log(`${enemy.name} foi cegado! Pode errar golpes.`);
        break;
      case 'umbra': // life leech: cura 50% do dano causado no próximo ataque
        p.lifeLeechNext = true;
        log(`${player.name} absorverá vida no próximo ataque!`);
        break;
      case 'aqua': // redução de defesa
        if (!e.defReduced) {
          e.defReduced = true;
          e.defReduceTurns = 3;
          // BUG FIX 0809-51: só salva origDefense se ainda não foi salvo por outro debuff.
          if (e.origDefense == null) e.origDefense = enemy.defense;
          enemy.defense = Math.floor(enemy.defense * 0.6);
          log(`${enemy.name} teve a defesa reduzida!`);
        }
        break;
    }
  };

  // ===== Task 2C: Apply debuff by type (skills) =====
  // Aplica um debuff de TIPO explícito (não element-keyed como applyMagicDebuff).
  // Usado por skills que têm efeito.debuff.type. `target` é o alvo (geralmente o inimigo,
  // mas pode ser o player para debuffs negativos recebidos).
  const applyDebuffByType = (
    type: string,
    target: any,
    turns: number,
    potency: number,
    log: (msg: string) => void,
  ) => {
    const name = target.name || 'alvo';
    switch (type) {
      case 'burn': {
        target.burnStacks = (target.burnStacks || 0) + 1;
        target.burnTurns = Math.max(target.burnTurns || 0, turns);
        // burnPotency agora armazena uma PORCENTAGEM do HP max do alvo por stack por turno
        // (0.05 = 5%). Skills passam potency como valor flat (3..8); interpretamos como
        // percent e impomos um piso de 1% e teto de 10% por stack para evitar degeneracao.
        const burnPctSkill = Math.min(0.1, Math.max(0.01, (potency || 5) / 100));
        target.burnPotency = burnPctSkill;
        log(`${name} está queimando! (~${(burnPctSkill * 100).toFixed(1)}% HP máx/turno por stack)`);
        break;
      }
      case 'stun':
        if (!target.stunned) {
          target.stunned = true;
          target.stunTurns = turns;
          // BUG FIX 0809-51: só salva origAttack se ainda não foi salvo por outro debuff.
          // Antes, se o player tinha stun + atkReduced ao mesmo tempo, o segundo sobrescrevia
          // origAttack com o valor já reduzido, e endBattle restaurava para o valor errado.
          if (target.origAttack == null) target.origAttack = target.attack;
          target.attack = Math.floor(target.attack * 0.5);
          log(`${name} foi atordoado! ATK reduzido.`);
        }
        break;
      case 'petrify':
        if (!target.petrified) {
          target.petrified = true;
          target.petrifyTurns = turns;
          log(`${name} foi petrificado! Não poderá agir!`);
        }
        break;
      case 'blind':
        target.blinded = true;
        target.blindTurns = Math.max(target.blindTurns || 0, turns);
        log(`${name} foi cegado! Pode errar golpes.`);
        break;
      case 'defReduced':
        if (!target.defReduced) {
          target.defReduced = true;
          target.defReduceTurns = turns;
          // BUG FIX 0809-51: só salva origDefense se ainda não foi salvo por outro debuff.
          if (target.origDefense == null) target.origDefense = target.defense;
          target.defense = Math.floor(target.defense * (1 - (potency || 0.4)));
          log(`${name} teve a defesa reduzida!`);
        }
        break;
      case 'atkReduced':
        if (!target.atkReduced) {
          target.atkReduced = true;
          target.atkReduceTurns = turns;
          // BUG FIX 0809-51: só salva origAttack se ainda não foi salvo por outro debuff.
          if (target.origAttack == null) target.origAttack = target.attack;
          target.attack = Math.floor(target.attack * (1 - (potency || 0.4)));
          log(`${name} teve o ATK reduzido em ${Math.round((potency || 0.4) * 100)}%!`);
        }
        break;
      case 'slow':
        if (!target.slowed) {
          target.slowed = true;
          target.slowTurns = turns;
          // BUG FIX 0809-51: só salva origSpeed se ainda não foi salvo por outro debuff.
          if (target.origSpeed == null) target.origSpeed = target.speed;
          target.speed = Math.floor(target.speed * 0.7);
          log(`${name} teve a velocidade reduzida!`);
        }
        break;
    }
  };

  // ===== Process debuffs at turn end =====
  const processDebuffs = (b: any) => {
    const e = b.enemy as any;
    // burn damage — burnPotency agora e uma PORCENTAGEM do HP max (0.05 = 5%) por stack
    // por turno. Default 2% se nao definido. Minimo de 3 HP/turno para nao ficar irrelevante
    // contra inimigos de HP muito baixo (early game).
    if (e.burnStacks && e.burnTurns > 0) {
      const burnPct = (e.burnPotency || 0.02) * e.burnStacks;
      const burnDmg = Math.max(3, Math.floor(e.maxHp * burnPct));
      e.hp -= burnDmg;
      b.log.push({ msg: `${b.enemy.name} sofreu ${burnDmg} de dano de queimadura.` });
      e.burnTurns--;
      if (e.burnTurns <= 0) { e.burnStacks = 0; }
    }
    // stun wears off
    if (e.stunned && e.stunTurns > 0) {
      e.stunTurns--;
      if (e.stunTurns <= 0) {
        e.stunned = false;
        enemy_restoreStat(e, 'attack');
      }
    }
    // petrify wears off
    if (e.petrified && e.petrifyTurns > 0) {
      e.petrifyTurns--;
      if (e.petrifyTurns <= 0) e.petrified = false;
    }
    // blind wears off
    if (e.blinded && e.blindTurns > 0) {
      e.blindTurns--;
      if (e.blindTurns <= 0) e.blinded = false;
    }
    // def reduction wears off
    if (e.defReduced && e.defReduceTurns > 0) {
      e.defReduceTurns--;
      if (e.defReduceTurns <= 0) {
        e.defReduced = false;
        enemy_restoreStat(e, 'defense');
      }
    }
    // atk reduction wears off (Task 2C)
    if (e.atkReduced && e.atkReduceTurns > 0) {
      e.atkReduceTurns--;
      if (e.atkReduceTurns <= 0) {
        e.atkReduced = false;
        enemy_restoreStat(e, 'attack');
      }
    }
    // slow wears off (Task 2C)
    if (e.slowed && e.slowTurns > 0) {
      e.slowTurns--;
      if (e.slowTurns <= 0) {
        e.slowed = false;
        if (e.origSpeed) { e.speed = e.origSpeed; e.origSpeed = null; }
      }
    }
  };

  function enemy_restoreStat(e: any, stat: string) {
    if (stat === 'attack' && e.origAttack) { e.attack = e.origAttack; e.origAttack = null; }
    if (stat === 'defense' && e.origDefense) { e.defense = e.origDefense; e.origDefense = null; }
    if (stat === 'speed' && e.origSpeed) { e.speed = e.origSpeed; e.origSpeed = null; }
  }

  // ===== v0.17.4: Sistema de Crítico e Esquiva =====
  // v0.34.2: getEquippedStatBonus — retorna TODOS os bônus de stats do equipamento.
  // Usado por getBuffedStat para aplicar atkBonus/defBonus/spdBonus/magicBonus em batalha.
  // FIX CRÍTICO: antes estes bônus eram definidos nos itens mas NUNCA aplicados.
  const getEquippedStatBonus = (m: Monster) => {
    const itemId = (m as any).equippedItemDefId as string | undefined;
    if (!itemId) return null;
    const def = getItemDef(itemId);
    return def?.statBonus || null;
  };
  // Pingentes que causam dano: Sombra (extra sobre o golpe) e Retorno (sobre magia recebida).
  const applyEquipDamage = (b: any, m: Monster, base: number, kind: 'doubleShadowPct' | 'returnMagicPct') => {
    const itemId = (m as any).equippedItemDefId as string | undefined;
    const def = itemId ? getItemDef(itemId) : null;
    const pct = def?.[kind];
    if (!def || !pct || base <= 0 || b.enemy.hp <= 0) return;
    const dmg = Math.max(1, Math.floor(base * pct));
    b.enemy.hp -= dmg;
    addBattleLog(`${dmg} de dano causado pelo equipamento ${def.name}.`, def.color);
    spawnDmgNumber(dmg, 'enemy', 'enemy');
  };
  const getEquippedCritBonus = (m: Monster): number => {
    const sb = getEquippedStatBonus(m);
    return sb?.critBonus || 0;
  };
  const getEquippedDodgeBonus = (m: Monster): number => {
    const sb = getEquippedStatBonus(m);
    return sb?.dodgeBonus || 0;
  };
  const calcCritChance = (m: Monster): number => 0.05 + getEquippedCritBonus(m);
  const calcDodgeChance = (battle: BattleState, m: Monster, enemySpeed: number): number => {
    const playerSpeed = getBuffedStat(battle, m, 'speed');
    if (enemySpeed <= 0 || playerSpeed <= 0) return 0;
    const ratio = playerSpeed / enemySpeed;
    let base = 0.05 + (ratio - 1) * 0.30;
    base = Math.max(0, Math.min(0.20, base));
    return base + getEquippedDodgeBonus(m);
  };

  // ===== Task 2C: helpers para skills em batalha =====

  // Retorna o valor efetivo de um stat do player, aplicando buffs de skill ativos
  // (playerBuffs em BattleState — battle-local, não persistido). Não inclui tempBuffs
  // (que são da camada pós-cap persistida no monstro) — getEffAttack etc. já somam isso.
  // v0.34.2: getEffAttack/Defense/Speed/Magic agora incluem bônus de equipamento.
  const getBuffedStat = (b: any, m: Monster, stat: 'attack' | 'defense' | 'speed' | 'magic'): number => {
    let val: number;
    if (stat === 'attack') val = getEffAttack(m);
    else if (stat === 'defense') val = getEffDefense(m);
    else if (stat === 'speed') val = getEffSpeed(m);
    else val = getEffMagic(m);
    const buff = b.playerBuffs?.[stat];
    if (buff && buff.turns > 0) {
      val = Math.floor(val * (1 + (buff.mult || 0)));
    }
    return val;
  };

  // ===== LIST-0609-BATCH2: parseStatFormula =====
  // Interpreta uma fórmula de stats como '1.5*spd+1.0*mag' ou '0.2*maxHp' e
  // retorna o valor numérico computado a partir dos stats do player (e opcionalmente
  // do inimigo, para stats como 'emaxHp'). Suporta múltiplos termos somados (split '+').
  // Stats suportados: atk, def, spd, mag (com buffs de skill aplicados), maxHp (player),
  // ehp (HP atual do inimigo), emaxHp (maxHp do inimigo).
  // Retorna 0 se a fórmula for inválida ou vazia.
  const parseStatFormula = (b: any, m: Monster, e: Enemy | null, formula: string): number => {
    if (!formula || typeof formula !== 'string') return 0;
    let total = 0;
    // Split em '+' — não suporta subtração (todos os exemplos do task usam soma).
    const terms = formula.split('+');
    for (const term of terms) {
      const trimmed = term.trim();
      // Padrão: <mult>*<statKey> (mult é decimal positivo, statKey é alfanumérico).
      const match = trimmed.match(/^(\d*\.?\d+)\*([a-zA-Z]+)$/);
      if (!match) continue;
      const mult = parseFloat(match[1]);
      const statKey = match[2].toLowerCase();
      let statVal = 0;
      if (statKey === 'atk') statVal = getBuffedStat(b, m, 'attack');
      else if (statKey === 'def') statVal = getBuffedStat(b, m, 'defense');
      else if (statKey === 'spd') statVal = getBuffedStat(b, m, 'speed');
      else if (statKey === 'mag') statVal = getBuffedStat(b, m, 'magic');
      else if (statKey === 'maxhp') statVal = m.maxHp;
      else if (statKey === 'ehp' && e) statVal = Math.max(0, e.hp);
      else if (statKey === 'emaxhp' && e) statVal = e.maxHp;
      total += mult * statVal;
    }
    return total;
  };

  // Decrementa cooldowns e buffs de skill no início de cada turno do player.
  // Cooldowns: cada turno -1 (floor 0). Player pode reusar a skill quando cooldown = 0.
  // Buffs: turns -1; quando chega a 0, o buff expira (mult volta a 0).
  // BUG FIX 0809-43: masterSkillCooldowns também é decrementado aqui, para que o cooldown
  // de skills Mestre (lvl 25) e super (lvl 15) persista CORRETAMENTE entre batalhas do
  // mesmo streak. Antes, apenas skillCooldowns era decrementado — ao iniciar nova batalha,
  // masterSkillCooldowns (nunca decrementado) restaurava o valor original, ignorando os turnos
  // passados com ataques básicos. Sintoma: atacar para matar o monstro não reduzia o cooldown
  // da skill Mestre/super na próxima batalha.
  const decrementSkillCooldowns = (b: any) => {
    if (b.skillCooldowns) {
      for (const id of Object.keys(b.skillCooldowns)) {
        if (b.skillCooldowns[id] > 0) {
          b.skillCooldowns[id] = Math.max(0, b.skillCooldowns[id] - 1);
        }
      }
    }
    // Sincroniza masterSkillCooldowns com skillCooldowns — skills Mestre (25) e super (15)
    // persistem o cooldown entre batalhas, e o valor deve refletir os turnos passados
    // (incluindo ataques básicos).
    if (b.masterSkillCooldowns) {
      for (const id of Object.keys(b.masterSkillCooldowns)) {
        const currentCd = b.skillCooldowns?.[id] ?? 0;
        b.masterSkillCooldowns[id] = currentCd;
        // Limpa entradas com cooldown 0 (skill já disponível — não precisa persistir)
        if (b.masterSkillCooldowns[id] <= 0) {
          delete b.masterSkillCooldowns[id];
        }
      }
    }
    if (b.playerBuffs) {
      const pb = b.playerBuffs;
      const stats: ('attack' | 'defense' | 'speed' | 'magic')[] = ['attack', 'defense', 'speed', 'magic'];
      for (const s of stats) {
        if (pb[s] && pb[s].turns > 0) {
          pb[s].turns--;
          if (pb[s].turns <= 0) pb[s] = undefined;
        }
      }
      // LIST-0609-BATCH2: shield expiry por turno (te_bulwark dura 3 turnos)
      if (pb.shieldTurns != null && pb.shieldTurns > 0) {
        pb.shieldTurns--;
        if (pb.shieldTurns <= 0) {
          pb.shield = undefined;
          pb.shieldTurns = undefined;
        }
      }
      if (pb.reflectTurns != null && pb.reflectTurns > 0) {
        pb.reflectTurns--;
        if (pb.reflectTurns <= 0) {
          pb.reflectDamage = undefined;
          pb.reflectTurns = undefined;
          pb.reflectStat = undefined;
        }
      }
      if (pb.debuffImmune != null && pb.debuffImmune > 0) {
        pb.debuffImmune--;
        if (pb.debuffImmune <= 0) pb.debuffImmune = 0;
      }
    }
  };

  // Aplica todos os efeitos de uma skill ao estado de batalha.
  // Centraliza a lógica para evitar duplicação com o branch 'skill' do battleAction.
  // LIST-0609-BATCH2: chargeMult (default 1.0) — multiplicador extra de dano aplicado
  // quando o player está em estado de "charge" (carregou no turno anterior). 1.5 = +50%.
  // addLog aceita cor opcional para colorir entradas do log (BattleLogEntry.color).
  const applySkillEffect = (
    b: any,
    m: Monster,
    e: Enemy,
    skill: Skill,
    addLog: (msg: string, color?: string) => void,
    chargeMult: number = 1.0,
    runeMult: number = 1.0,
  ): number => {
    // Retorna o dano causado (para lifeLeech e reflectDamage opcional)
    let damageDealt = 0;
    const eff = skill.effect;
    // FIX 0809-73: skills usam multiplicador elemental AMPLIFICADO (1.8/0.5/1.0) vs
    // ataque básico (1.3/0.8/1.0). Skills superiores quando super eficaz, piores quando
    // pouco eficaz — recompensa o uso tático de skill + elemento certo.
    // 0809-78b: Ultimate Instável usa multiplicador REDUZIDO (1.4/0.75/1.0) — metade
    // do amplificador. Trade-off: dano base alto mas eficácia elemental menos acentuada.
    const isUnstableSkill = skill.id.startsWith('unstable_');
    const noElement = skill.id === 'eb_soma_zero'; // não tem forte nem fraco
    const elMult = noElement ? 1 : isUnstableSkill
      ? getUnstableElementMultiplier(gBE(m), e.element)
      : getSkillElementMultiplier(gBE(m), e.element);
    // === DAMAGE ===
    if (eff.damage && eff.damageType) {
      // LIST-0609-BATCH2: damage pode ser número (multiplicador de stat único) ou
      // string (fórmula mista como '1.5*spd+1.0*mag'). No caso de string, o dano
      // base é computado por parseStatFormula — não usa damageType para escolher stat.
      let baseDamage: number;
      let damageMult: number;
      if (typeof eff.damage === 'string') {
        // Fórmula mista: parseStatFormula computa o valor absoluto a partir dos stats.
        // damageMult não se aplica (a fórmula já inclui os multiplicadores).
        baseDamage = parseStatFormula(b, m, e, eff.damage);
        damageMult = 1.0;
      } else {
        // Comportamento existente: damage é um multiplicador sobre o stat base.
        let baseStat: number;
        if (eff.damageType === 'physical') baseStat = getBuffedStat(b, m, 'attack');
        else if (eff.damageType === 'speed') baseStat = getBuffedStat(b, m, 'speed');
        else baseStat = getBuffedStat(b, m, 'magic'); // magical
        baseDamage = baseStat;
        damageMult = eff.damage;
      }
      // Defesa ignorada (0..1) — só se aplica à porção de defesa usada (0.6 physical, 0.4 magical, 0.5 speed)
      const defFraction = eff.damageType === 'physical' ? 0.6 : eff.damageType === 'speed' ? 0.5 : 0.4;
      const ignoreFactor = 1 - (eff.ignoreDefense || 0);
      const effDef = Math.floor(e.defense * defFraction * ignoreFactor);
      const rand = eff.damageType === 'magical' ? 5 : 4;
      let dmg = Math.max(1, Math.floor((baseDamage - effDef + Math.floor(Math.random() * rand) - 2) * elMult * damageMult));
      // LIST-0609-BATCH2: charge bonus (player carregou no turno anterior)
      if (chargeMult > 1) {
        dmg = Math.floor(dmg * chargeMult);
      }
      dmg = Math.max(1, Math.floor(dmg * runeMult));
      if (e.defending) dmg = Math.floor(dmg * 0.6);
      const enemyHpBeforeAttack = e.hp;
      e.hp -= dmg;
      damageDealt = dmg;
      // Overkill (mesma lógica do ataque normal)
      if (enemyHpBeforeAttack >= e.maxHp * 0.9 && e.hp <= 0) {
        unlockAchievement('overkill');
      }
      const rel = noElement ? { ...getElementRelation(gBE(m), e.element), type: 'neutral' as const } : getElementRelation(gBE(m), e.element);
      const relTag = rel.type === 'strong' ? ' (SUPER EFETIVO!)' : rel.type === 'weak' ? ' (pouco efetivo)' : '';
      // LIST-0609-BATCH2: log colorido para charged/super-efetivo
      const logColor = chargeMult > 1 ? '#e74c3c' : rel.type === 'strong' ? '#ff6b35' : undefined;
      const chargedTag = chargeMult > 1 ? ' (CARREGADO!)' : '';
      addLog(`${m.name} usou ${skill.name}! Causou ${dmg} de dano${chargedTag}${relTag}.`, logColor);
      spawnDmgNumber(dmg, 'enemy', 'enemy');
      triggerShake('enemy');
      // Task: usar efeito específico da skill (não genérico magicHit)
      const skillEffectKind = resolveSkillEffect(skill);
      const skillEffectCtx = resolveSkillEffectCtx(skill);
      spawnEffect(skillEffectKind, 'enemy', { magnitude: dmg, relation: rel.type, ...skillEffectCtx });
      // v0.37: Efeito pixel art elaborado para skills de nível alto
      // Mapeia skill.id → efeito visual único
      const SKILL_EFFECT_MAP: Record<string, string> = {
        // Nível 25 (ultimates elementais)
        'ig_apocalypse': 'apocalypseFlame',
        'te_titanomachia': 'titanomachy',
        'aq_maelstrom': 'maelstrom',
        've_tempestade': 'tempestade',
        'um_annihilation': 'annihilation',
        'lu_judgement': 'judgement',
        // Nível 20 (ultimates instáveis)
        'unstable_ignis': 'apocalypseFlame',
        'unstable_terra': 'titanomachy',
        'unstable_aqua': 'maelstrom',
        'unstable_ventus': 'tempestade',
        'unstable_umbra': 'annihilation',
        'unstable_lux': 'judgement',
        // Nível 15 (skills elementais avançadas)
        'ig_inferno': 'inferno',
        'ig_eruption': 'inferno',
        'te_monolith': 'titanomachy',
        'te_tremor': 'titanomachy',
        'aq_tsunami': 'maelstrom',
        'aq_tsunami2': 'maelstrom',
        've_cyclone': 'tempestade',
        've_hurricane': 'tempestade',
        'um_curse': 'annihilation',
        'um_shadowflame': 'annihilation',
        'lu_blessing': 'judgement',
        'lu_smite': 'judgement',
        // Fusions lvl 15
        'mx_ignis_ult': 'inferno',
        'mx_terra_ult': 'titanomachy',
        'mx_aqua_ult': 'maelstrom',
        'mx_ventus_ult': 'tempestade',
        'mx_umbra_ult': 'annihilation',
        'mx_lux_ult': 'judgement',
        'eb_soma_zero': 'annihilation',
      };
      const elaborateEffect = SKILL_EFFECT_MAP[skill.id];
      // v0.39: Posição do efeito alinhada ao monstro inimigo real (conversão canvas→viewport)
      const enemyPos = battleCanvasToViewport(605, 126); // canvas coords: w*0.72=605, h*0.45=126
      const effectX = enemyPos.x;
      const effectY = enemyPos.y;
      const effectSeed = Date.now() & 0xffff;
      const effectPalette = skill.color ? [skill.color, '#ffffff'] : undefined;
      if (elaborateEffect) {
        // Efeito elaborado (nível 15/20/25)
        pixelEffects.spawn(elaborateEffect, { x: effectX, y: effectY, scale: 1.5, palette: effectPalette, seed: effectSeed });
      } else {
        // Efeito padrão para skills de nível baixo
        pixelEffects.spawn('magicHit', { x: effectX, y: effectY, scale: 1.3, palette: effectPalette, seed: effectSeed });
      }
      if (chargeMult > 1 || rel.type === 'strong') SFX.critical();
      else SFX.magic();
      // === EXTRA ATTACK (ataca 2x) ===
      if (eff.extraAttack && e.hp > 0) {
        const dmg2 = Math.max(1, Math.floor(dmg * 0.8));
        e.hp -= dmg2;
        damageDealt += dmg2;
        addLog(`${skill.name} atingiu 2x! Segundo golpe: ${dmg2} de dano.`);
        spawnDmgNumber(dmg2, 'enemy', 'enemy');
        triggerShake('enemy');
      }
    }
    // === DEBUFF (aplicado ao inimigo) ===
    if (eff.debuff) {
      const chance = eff.debuff.chance;
      if (Math.random() < chance) {
        applyDebuffByType(eff.debuff.type, e, eff.debuff.turns, eff.debuff.potency, addLog);
      }
    }
    // === BUFF (aplicado ao player, em b.playerBuffs) ===
    // Magias neutras: a runa fortalece também bônus, cura e escudo.
    const supportMult = skill.element === 'general' ? runeMult : 1;
    if (eff.buff) {
      if (!b.playerBuffs) b.playerBuffs = {};
      const stat = eff.buff.stat;
      // Acumula multiplicadores se já houver buff ativo (soma os multiplicadores).
      const current = b.playerBuffs[stat];
      const newMult = (current?.mult || 0) + eff.buff.amount * supportMult;
      const newTurns = Math.max(current?.turns || 0, eff.buff.turns);
      b.playerBuffs[stat] = { mult: newMult, turns: newTurns };
      addLog(`${m.name} ganhou +${Math.round(eff.buff.amount * supportMult * 100)}% ${eff.buff.stat.toUpperCase()} por ${eff.buff.turns} turno(s).`);
      spawnEffect(resolveSkillEffect(skill), 'player', { ...resolveSkillEffectCtx(skill) });
    }
    // === HEAL (cura % do HP máximo, respeitando cap curável) ===
    if (eff.heal) {
      const curableCap = getCurableHpMax(m, gsRef.current.day);
      const healAmt = Math.floor(m.maxHp * eff.heal * supportMult);
      const before = b.player.hp;
      b.player.hp = Math.min(curableCap, b.player.hp + healAmt);
      const healed = b.player.hp - before;
      if (healed > 0) {
        spawnDmgNumber(healed, 'heal', 'player');
        addLog(`${m.name} recuperou ${healed} HP!`, '#2ecc71');
        spawnEffect(resolveSkillEffect(skill), 'player', { magnitude: healed, ...resolveSkillEffectCtx(skill) });
      }
    }
    // === SHIELD (absorve X de dano, sobrescreve shield anterior se maior) ===
    // LIST-0609-BATCH2: shield pode ser número (absoluto) ou string (fórmula mista).
    // shieldDuration define quantos turnos o escudo dura antes de expirar (default 2).
    if (eff.shield !== undefined && eff.shield !== null && eff.shield !== '') {
      let shieldValue: number;
      if (typeof eff.shield === 'string') {
        shieldValue = Math.floor(parseStatFormula(b, m, e, eff.shield));
      } else {
        shieldValue = eff.shield;
      }
      shieldValue = Math.floor(shieldValue * supportMult);
      if (shieldValue > 0) {
        if (!b.playerBuffs) b.playerBuffs = {};
        const prev = b.playerBuffs.shield || 0;
        b.playerBuffs.shield = Math.max(prev, shieldValue);
        b.playerBuffs.shieldTurns = eff.shieldDuration || 2;
        addLog(`${m.name} ganhou escudo absorvendo ${b.playerBuffs.shield} de dano por ${b.playerBuffs.shieldTurns} turno(s).`, '#2ecc71');
        spawnEffect(resolveSkillEffect(skill), 'player', { magnitude: shieldValue, ...resolveSkillEffectCtx(skill) });
      }
    }
    // === SELF HEAL (LIST-0609-BATCH2: cura baseada em fórmula, ex: '0.2*maxHp') ===
    // Diferente de `heal` (fração 0..1 do maxHp), selfHeal é uma fórmula completa.
    if (eff.selfHeal) {
      const healAmt = Math.floor(parseStatFormula(b, m, e, eff.selfHeal));
      if (healAmt > 0) {
        const curableCap = getCurableHpMax(m, gsRef.current.day);
        const before = b.player.hp;
        // ===== Overheal check: se HP antes da cura já estava no max, é overheal =====
        if (before >= curableCap) {
          unlockAchievement('overheal');
        }
        b.player.hp = Math.min(curableCap, b.player.hp + healAmt);
        const healed = b.player.hp - before;
        if (healed > 0) {
          spawnDmgNumber(healed, 'heal', 'player');
          addLog(`${m.name} recuperou ${healed} HP!`, '#2ecc71');
        }
      }
    }
    // === CURE DEBUFF (remove debuffs negativos do player) ===
    if (eff.cureDebuff) {
      const mp = m as any;
      let removed = 0;
      if (mp.burnStacks) { mp.burnStacks = 0; mp.burnTurns = 0; removed++; }
      if (mp.stunned) { mp.stunned = false; if (mp.origAttack) { mp.attack = mp.origAttack; mp.origAttack = null; } removed++; }
      if (mp.petrified) { mp.petrified = false; removed++; }
      if (mp.blinded) { mp.blinded = false; mp.blindTurns = 0; removed++; }
      if (mp.defReduced) { mp.defReduced = false; if (mp.origDefense) { mp.defense = mp.origDefense; mp.origDefense = null; } removed++; }
      if (mp.atkReduced) { mp.atkReduced = false; if (mp.origAttack) { mp.attack = mp.origAttack; mp.origAttack = null; } removed++; }
      if (mp.slowed) { mp.slowed = false; if (mp.origSpeed) { mp.speed = mp.origSpeed; mp.origSpeed = null; } removed++; }
      addLog(removed > 0 ? `${m.name} teve ${removed} debuff(s) removido(s)!` : `${m.name} estava limpa de debuffs.`, '#2ecc71');
    }
    // === STEAL STAT (drena stat do inimigo permanentemente, soma ao player) ===
    if (eff.stealStat) {
      const stealAmount = Math.floor((e as any)[eff.stealStat] * 0.30);
      if (stealAmount > 0) {
        (e as any)[eff.stealStat] = Math.max(1, (e as any)[eff.stealStat] - stealAmount);
        // soma ao stat base do player (não usa cap, pois é roubo direto)
        (m as any)[eff.stealStat] = (m as any)[eff.stealStat] + stealAmount;
        // BUG FIX 0809-53: se o player está debuffado (ex: stun reduziu attack para 50%,
        // origAttack = valor original), o steal soma a m.attack (reduzido) mas não a origAttack.
        // Quando endBattle restaura m.attack = origAttack, o steal é PERDIDO.
        // Somar também a origXxx para preservar o steal.
        const mp = m as any;
        if (eff.stealStat === 'attack' && mp.origAttack != null) mp.origAttack += stealAmount;
        else if (eff.stealStat === 'defense' && mp.origDefense != null) mp.origDefense += stealAmount;
        else if (eff.stealStat === 'speed' && mp.origSpeed != null) mp.origSpeed += stealAmount;
        addLog(`${m.name} drenou ${stealAmount} de ${eff.stealStat.toUpperCase()} de ${e.name}!`);
      }
    }
    // === REFLECT DAMAGE (configura buff de reflexão) ===
    // LIST-0609-BATCH2: reflectDuration opcional (default 3 turnos). reflectStat
    // opcional — formula mixed-stat usada como garantia mínima de reflect (dano
    // refletido nunca será menor que o valor computado da fórmula).
    if (eff.reflectDamage) {
      if (!b.playerBuffs) b.playerBuffs = {};
      b.playerBuffs.reflectDamage = eff.reflectDamage;
      b.playerBuffs.reflectTurns = eff.reflectDuration || 3;
      if (eff.reflectStat) {
        b.playerBuffs.reflectStat = Math.floor(parseStatFormula(b, m, e, eff.reflectStat));
      }
      addLog(`${m.name} refletirá ${Math.round(eff.reflectDamage * 100)}% do dano recebido!`, '#2ecc71');
    }
    // === DEBUFF IMMUNE (imunidade a debuffs por N turnos) ===
    if (eff.debuffImmune) {
      if (!b.playerBuffs) b.playerBuffs = {};
      b.playerBuffs.debuffImmune = Math.max(b.playerBuffs.debuffImmune || 0, eff.debuffImmune);
      addLog(`${m.name} está imune a debuffs por ${eff.debuffImmune} turno(s).`, '#2ecc71');
    }
    // === FLEE GUARANTEED (próxima fuga sempre funciona) ===
    if (eff.fleeGuaranteed) {
      if (!b.playerBuffs) b.playerBuffs = {};
      b.playerBuffs.fleeGuaranteed = true;
      addLog(`${m.name} poderá fugir de qualquer batalha!`, '#2ecc71');
    }
    // === LIFE LEECH (cura % do dano causado) ===
    if (eff.lifeLeech && damageDealt > 0) {
      const curableCap = getCurableHpMax(m, gsRef.current.day);
      const healAmt = Math.floor(damageDealt * eff.lifeLeech);
      const before = b.player.hp;
      b.player.hp = Math.min(curableCap, b.player.hp + healAmt);
      const healed = b.player.hp - before;
      if (healed > 0) {
        spawnDmgNumber(healed, 'heal', 'player');
        addLog(`${m.name} drenou ${healed} HP!`, '#2ecc71');
      }
    }
    if (noElement) {
      const cost = Math.floor(m.maxHp * 0.2);
      b.player.hp = Math.max(1, b.player.hp - cost);
      m.hp = Math.max(1, m.hp - cost);
      spawnDmgNumber(cost, 'player', 'player');
      addLog(`Soma Zer0 consumiu ${cost} de HP de ${m.name}.`, '#e74c3c');
    }
    // ===== 0809-78b: Ultimate Instável recoil (Phase 4) =====
    // Aplicado APÓS todos os efeitos da skill. Recoil é elemental — cada elemento
    // tem um efeito colateral negativo (lux é o único positivo: cura 10% HP).
    // Recoil NÃO mata o monstro (HP floor em 1) exceto ignis que causa dano direto.
    if (isUnstableSkill) {
      const elemKey = skill.element as ElementKey;
      const mp = m as any;
      const curableCap = getCurableHpMax(m, gsRef.current.day);
      switch (elemKey) {
        case 'ignis': {
          // -5% HP máximo (dano direto, não mata)
          const recoilDmg = Math.max(1, Math.floor(m.maxHp * 0.05));
          const newHp = Math.max(1, b.player.hp - recoilDmg);
          const lost = b.player.hp - newHp;
          b.player.hp = newHp;
          m.hp = Math.max(1, m.hp - lost);
          spawnDmgNumber(lost, 'player', 'player');
          addLog(`◈ Recoil: ${m.name} sofreu ${lost} de dano da instabilidade!`, '#e74c3c');
          break;
        }
        case 'terra': {
          // Petrifica o próprio monstro por 1 turno (perde o próximo turno)
          if (!mp.petrified) {
            mp.petrified = true;
            mp.petrifyTurns = 1;
            addLog(`◈ Recoil: ${m.name} foi petrificado pela instabilidade!`, '#e74c3c');
          }
          break;
        }
        case 'aqua': {
          // -20% SPD por 2 turnos
          if (!mp.slowed) {
            mp.slowed = true;
            mp.slowTurns = 2;
            if (mp.origSpeed == null) mp.origSpeed = m.speed;
            m.speed = Math.floor(m.speed * 0.8);
            addLog(`◈ Recoil: ${m.name} teve a velocidade reduzida em 20% por 2 turnos!`, '#e74c3c');
          }
          break;
        }
        case 'ventus': {
          // -30% ATK por 1 turno
          if (!mp.atkReduced) {
            mp.atkReduced = true;
            mp.atkReduceTurns = 1;
            if (mp.origAttack == null) mp.origAttack = m.attack;
            m.attack = Math.floor(m.attack * 0.7);
            addLog(`◈ Recoil: ${m.name} teve o ataque reduzido em 30% por 1 turno!`, '#e74c3c');
          }
          break;
        }
        case 'umbra': {
          // Perde 10% da EXP acumulada (não abaixo de 0)
          const expLoss = Math.floor(m.exp * 0.10);
          if (expLoss > 0) {
            m.exp = Math.max(0, m.exp - expLoss);
            addLog(`◈ Recoil: ${m.name} perdeu ${expLoss} EXP pela instabilidade!`, '#e74c3c');
          }
          break;
        }
        case 'lux': {
          // Recoil POSITIVO: cura 10% HP (lux é o único sem penalidade)
          const healAmt = Math.floor(m.maxHp * 0.10);
          const before = b.player.hp;
          b.player.hp = Math.min(curableCap, b.player.hp + healAmt);
          const healed = b.player.hp - before;
          if (healed > 0) {
            spawnDmgNumber(healed, 'heal', 'player');
            addLog(`◈ Bênção: ${m.name} recuperou ${healed} HP da instabilidade!`, '#2ecc71');
          }
          break;
        }
      }
    }
    applyEquipDamage(b, m, damageDealt, 'doubleShadowPct');
    return damageDealt;
  };

  // ===== v0.45 (fix PVP "Perdedor nao ve as acoes finais"): playPvpEvents =====
  // Reproduz os eventos visuais de um turno PvP (vindos do servidor) reutilizando
  // os MESMOS mecanismos do PvE: números flutuantes (spawnDmgNumber), tremida de
  // tela (triggerShake), efeitos de canvas (spawnEffect — attackHit/buff/debuff/
  // defend/heal) e SFX (sound.ts). Os alvos chegam como 'A'/'B' e são mapeados
  // para 'player'/'enemy' conforme o lado do jogador local.
  // Usado em dois pontos: (1) resposta imediata da própria ação (battleAction
  // PvP) e (2) poll do PvpBattleSync (ações do oponente) via handler onEvents.
  const playPvpEvents = useCallback((events: PvpVisualEvent[], mySide: 'A' | 'B') => {
    for (const ev of events) {
      const side: 'player' | 'enemy' = ev.target === mySide ? 'player' : 'enemy';
      switch (ev.type) {
        case 'damage': {
          if (ev.amount != null) spawnDmgNumber(ev.amount, side, side);
          triggerShake(side);
          spawnEffect('attackHit', side, { magnitude: ev.amount ?? 0 });
          // Mesma convenção do PvE: SFX.attack() quando o alvo é o inimigo,
          // SFX.hit() quando quem sofre o golpe é o monstro do jogador.
          if (side === 'player') SFX.hit(); else SFX.attack();
          break;
        }
        case 'crit': {
          // Crítico = versão acentuada: número dourado maior (classe CSS
          // rr-dmg-crit já existente) + shake + SFX de crit.
          if (ev.amount != null) spawnDmgNumber(ev.amount, 'crit', side);
          triggerShake(side);
          spawnEffect('attackHit', side, { magnitude: ev.amount ?? 0, isCrit: true });
          SFX.critical();
          break;
        }
        case 'heal': {
          if (ev.amount != null) spawnDmgNumber(ev.amount, 'heal', side);
          spawnEffect('heal', side, { magnitude: ev.amount ?? 0 });
          SFX.heal();
          break;
        }
        case 'shield': {
          spawnEffect('defend', side, {});
          SFX.defend();
          break;
        }
        case 'buff': {
          spawnEffect('buff', side, {});
          break;
        }
        case 'debuff': {
          spawnEffect('debuff', side, {});
          break;
        }
        case 'charge': {
          // Carga de skill: aura de buff + clique suave (mesma convenção do
          // PvE para primeira utilização de charged skill).
          spawnEffect('buff', side, {});
          SFX.click();
          break;
        }
        case 'flee': {
          // Fuga: sem visual — o log cobre ("X fugiu da batalha!").
          break;
        }
      }
    }
  }, [spawnDmgNumber, triggerShake, spawnEffect]);

  const battleAction = useCallback(
    (action: 'attack' | 'magic' | 'defend' | 'flee' | 'skill' | 'charge', skillId?: string, runeMult: number = 1) => {
      safe(() => {
        const gs = gsRef.current;
        const b = gs.battle;
        if (!b || b.done || b.turn !== 'player') return;

        // ===== v0.40: PvP — envia ação para o servidor em vez de resolver local =====
        if (b.isPvP && b.pvpSessionCode) {
          // v0.45 (fix PVP "Skill invalida."): guarda contra duplo envio enquanto
          //   a resposta não chega — o turno local agora só vira DEPOIS da
          //   resposta, então sem o guard o jogador poderia empilhar POSTs.
          if (b.pvpActionInFlight) return;
          b.pvpActionInFlight = true;
          // Envia a ação via API; o PvpBattleSync atualiza o BattleState no próximo poll
          const pvpAction: any = { type: action, skillId };
          const sessionCode = b.pvpSessionCode;
          authFetch('/api/pvp/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: sessionCode, action: pvpAction }),
          }).then(async (res) => {
            const data = await res.json();
            // Re-lê a batalha: o estado pode ter mudado durante o await (fim
            // detectado pelo poll, troca de tela) — só muta se ainda for esta.
            const bb = gsRef.current.battle;
            if (!bb || !bb.isPvP || bb.pvpSessionCode !== sessionCode) return;
            bb.pvpActionInFlight = false;
            if (!data.ok) {
              // v0.45 (fix PVP): ação REJEITADA (skill inválida, cooldown,
              //   energia...) — o turno CONTINUA do jogador, que pode tentar
              //   outra ação. Antes o turno virava às cegas aqui e o jogador
              //   ficava travado até o próximo poll corrigir.
              addToast(data.error || 'Erro ao enviar ação PvP.', 'danger');
              return;
            }
            const st = data.battleState;
            if (st) {
              // v0.45 (fix PVP): log sincronizado NA HORA — o ator vê a própria
              //   ação sem esperar o poll de 2.5s (mesma transformação do
              //   PvpBattleSync: últimas 20 entradas + currentTurnStart).
              if (Array.isArray(st.log)) {
                bb.log = st.log.map((entry: { msg: string; color?: string }) => ({ msg: entry.msg, color: entry.color })).slice(-20);
                bb.currentTurnStart = Math.max(0, bb.log.length - 3);
              }
              // v0.45 (fix PVP): reproduz os eventos visuais imediatamente
              //   (número de dano, tremida, SFX) e marca a versão reproduzida
              //   para o PvpBattleSync não duplicar no próximo poll.
              const v = st.logVersion ?? st.turnNumber;
              if (Array.isArray(data.events) && data.events.length > 0 && bb.pvpPlayedEventsVersion !== v) {
                bb.pvpPlayedEventsVersion = v;
                playPvpEvents(data.events, bb.pvpMySide ?? 'A');
              }
              if (st.status === 'finished') {
                // KO/fuga decidiram a partida — mostra o resultado na hora (o
                // PvpBattleSync confirma e dispara o endBattle no próximo poll).
                const mySide = bb.pvpMySide ?? 'A';
                bb.done = true;
                bb.won = st.winner === mySide;
                bb.playerDied = st.winner != null && st.winner !== mySide;
              } else {
                // Ação aceita: passa a vez ao oponente
                bb.pvpIsMyTurn = false;
                bb.turn = 'enemy';
              }
              updateVignettes();
              rerender();
            } else {
              // Sem estado na resposta (não deveria acontecer) — turno do oponente
              bb.pvpIsMyTurn = false;
              bb.turn = 'enemy';
            }
          }).catch(() => {
            b.pvpActionInFlight = false;
            addToast('Erro de conexão PvP.', 'danger');
          });
          return; // não resolve localmente — o servidor resolve
        }

        const m = b.player.monster;
        const e = b.enemy;
        m.defending = false;
        // ===== Task 2C: decrementa cooldowns e buffs de skill no início do turno do player =====
        // Faz o cooldown progredir a cada turno: usa skill no turno 1 (cd=3), no turno 2 vira 2,
        // turno 3 vira 1, turno 4 vira 0 (disponível novamente). Mesma lógica para duração de buffs.
        decrementSkillCooldowns(b);
        // Novo turno: incrementa turnNumber e marca onde o turno atual começa no log.
        // O battle-log usa isso para destacar apenas o turno atual (entradas anteriores ficam dimmed).
        b.turnNumber = (b.turnNumber || 0) + 1;
        b.currentTurnStart = b.log.length;
        // ===== Task 2C: ação 'skill' tem custo de energia próprio (skill.energyCost) =====
        // Em vez de BATTLE_ACTION_ENERGY (2) fixo. Skills básicas custam 3, supers 7-8.
        let energyCost = BATTLE_ACTION_ENERGY;
        let skill: Skill | undefined;
        if (action === 'skill' && skillId) {
          skill = SKILLS[skillId];
          if (!skill) {
            addToast('Skill inválida!', 'danger');
            SFX.error();
            return;
          }
          // verifica cooldown
          const cd = (b.skillCooldowns || {})[skillId] || 0;
          if (cd > 0) {
            addToast(`${skill.name} em cooldown (${cd} turno(s))!`, 'danger');
            SFX.error();
            return;
          }
          // verifica energia — aplicada abaixo apenas se a ação NÃO for charge
          if (m.energy < skill.energyCost) {
            addToast(`Sem energia para ${skill.name}! (${skill.energyCost})`, 'danger');
            SFX.error();
            return;
          }
          // 0809-78b: Ultimate Instável requer HP >= 15% do máximo
          // Skill poderosa mas perigosa — não pode ser usada à beira da morte.
          if (skill.id.startsWith('unstable_') && m.hp < m.maxHp * 0.15) {
            addToast('⚠ HP muito baixo para Ultimate Instável!', 'danger');
            SFX.error();
            return;
          }
          // Soma Zer0 cobra 20% da vida: não pode ser o golpe que mata o próprio monstro
          if (skill.id === 'eb_soma_zero' && b.player.hp <= Math.floor(m.maxHp * 0.2)) {
            addToast('⚠ HP muito baixo para Soma Zer0!', 'danger');
            SFX.error();
            return;
          }
          energyCost = skill.energyCost;
        }
        // ===== LIST-0609-BATCH2: Charged attacks system =====
        // Detecta se esta ação é uma "charge action" (entra em charging sem causar dano):
        //   - action === 'skill' && skill.chargeTurns === 1 && !b.isCharging → primeira
        //     utilização de uma skill charged (precisa de 1 turno de carga).
        // Charge actions NÃO consomem energia (apenas custam o turno). O cooldown da
        // skill NÃO é aplicado na fase de carga — só quando ela desferir dano.
        const isChargeSkillFirstUse = !!(action === 'skill' && skill && skill.chargeTurns === 1 && !b.isCharging);
        if (!isChargeSkillFirstUse) {
          // FIX 0809-79: punição por atacar sem energia.
          // Se o player ataca/magic/defend com EN 0, sofre 2% maxHp de dano (exaustão).
          // A condição é simples: se EN já é 0 ANTES da ação, pune.
          if ((action === 'attack' || action === 'magic' || action === 'defend') && m.energy <= 0) {
            const exhaustionDmg = Math.max(1, Math.floor(m.maxHp * 0.02));
            b.player.hp = Math.max(0, b.player.hp - exhaustionDmg);
            addBattleLog(`${m.name} está exausto! Sofreu ${exhaustionDmg} de dano por esforço além do limite.`, '#e74c3c');
            spawnDmgNumber(exhaustionDmg, 'player', 'player');
            SFX.error();
            // Mantém EN em 0 (não vai negativo)
            b.player.energy = 0;
          } else {
            // Custo normal de energia
            m.energy = Math.max(0, m.energy - energyCost);
            b.player.energy = m.energy;
          }
        }
        // ===== Sad refusal: monstros tristes podem recusar atacar/usar magia/skill/defender =====
        // A energia já foi gasta (acima), mas o monstro "falha" a ação — perde o turno.
        // FUGIR (flee) NUNCA é recusado — é direito garantido do jogador (com a devida chance).
        // CHARGE (primeira utilização de skill carregada) também não é recusado — é só preparação.
        if (action !== 'flee' && !isChargeSkillFirstUse && rollSadRefusal(m)) {
          addBattleLog(`${m.name} se recusou a atacar por estar triste! O turno foi perdido.`, '#e74c3c');
          SFX.error();
          // Consome o charge state se estava carregando
          b.isCharging = false;
          b.chargingSkill = null;
          // Passa o turno para o inimigo (mesmo fluxo das ações normais)
          processDebuffs(b);
          b.turn = 'enemy';
          rerender();
          updateVignettes();
          setTimeout(() => enemyTurn(), 800);
          return;
        }
        // Multiplicador de dano aplicado a ações de dano quando o player já está charging
        // (carregou no turno anterior). 1.5 = +50% de dano.
        const chargeMult = b.isCharging ? 1.5 : 1.0;
        if (isChargeSkillFirstUse && skill) {
          // ===== Charged skill — primeira utilização (fase de carga) =====
          // Sem dano, sem cooldown. Player precisa reusar a skill no próximo turno para
          // desferir o ataque carregado com bônus de +50%.
          b.isCharging = true;
          b.chargingSkill = skill.id;
          addBattleLog(`${m.name} está preparando ${skill.name}...`, '#5dade2');
          SFX.click();
        } else if (action === 'attack') {
          const elMult = getElementMultiplier(gBE(m), e.element);
          let dmg = Math.max(1, Math.floor((getBuffedStat(b, m, 'attack') - Math.floor(e.defense * 0.6) + Math.floor(Math.random() * 4) - 2) * elMult));
          if (chargeMult > 1) { dmg = Math.floor(dmg * chargeMult); }
          // v0.17.4: Crítico
          const isCrit = Math.random() < calcCritChance(m);
          if (isCrit) { dmg = Math.floor(dmg * 1.5); }
          if (e.defending) dmg = Math.floor(dmg * 0.5);
          const enemyHpBeforeAttack = e.hp;
          e.hp -= dmg;
          if (enemyHpBeforeAttack >= e.maxHp * 0.9 && e.hp <= 0) { unlockAchievement('overkill'); }
          const rel = getElementRelation(gBE(m), e.element);
          const relTag = rel.type === 'strong' ? ' (SUPER EFETIVO!)' : rel.type === 'weak' ? ' (pouco efetivo)' : '';
          const chargedTag = chargeMult > 1 ? ' (CARREGADO!)' : '';
          const critTag = isCrit ? ' (CRÍTICO!)' : '';
          const logColor = isCrit ? '#ff6b35' : chargeMult > 1 ? '#e74c3c' : rel.type === 'strong' ? '#ff6b35' : undefined;
          addBattleLog(`${m.name} atacou! Causou ${dmg} de dano${chargedTag}${critTag}${relTag}.`, logColor);
          spawnDmgNumber(dmg, 'enemy', 'enemy');
          applyEquipDamage(b, m, dmg, 'doubleShadowPct');
          triggerShake('enemy');
          spawnEffect('attackHit', 'enemy', { magnitude: dmg, isCrit, isCharged: chargeMult > 1, relation: rel.type, element: gBE(m) });
          // v0.39: Efeito pixel art de sword slash no inimigo (alinhado ao canvas)
          const slashPos = battleCanvasToViewport(605, 126);
          pixelEffects.spawn('swordSlash', { x: slashPos.x, y: slashPos.y, scale: isCrit ? 1.5 : 1.0, angle: -0.3, seed: Date.now() & 0xffff });
          if (isCrit || chargeMult > 1 || rel.type === 'strong') SFX.critical();
          else SFX.attack();
          b.isCharging = false;
          b.chargingSkill = null;
        } else if (action === 'magic') {
          const elMult = getElementMultiplier(gBE(m), e.element);
          let dmg = Math.max(1, Math.floor((getBuffedStat(b, m, 'magic') - Math.floor(e.defense * 0.4) + Math.floor(Math.random() * 5) - 2) * elMult));
          if (chargeMult > 1) { dmg = Math.floor(dmg * chargeMult); }
          // v0.17.4: Crítico
          const isCrit = Math.random() < calcCritChance(m);
          if (isCrit) { dmg = Math.floor(dmg * 1.5); }
          dmg = Math.max(1, Math.floor(dmg * runeMult));
          if (e.defending) dmg = Math.floor(dmg * 0.6);
          e.hp -= dmg;
          const rel = getElementRelation(gBE(m), e.element);
          const relTag = rel.type === 'strong' ? ' (SUPER EFETIVO!)' : rel.type === 'weak' ? ' (pouco efetivo)' : '';
          const chargedTag = chargeMult > 1 ? ' (CARREGADO!)' : '';
          const logColor = chargeMult > 1 ? '#e74c3c' : rel.type === 'strong' ? '#ff6b35' : undefined;
          addBattleLog(`${m.name} usou magia! Causou ${dmg} de dano mágico${chargedTag}${relTag}.`, logColor);
          spawnDmgNumber(dmg, 'enemy', 'enemy');
          applyEquipDamage(b, m, dmg, 'doubleShadowPct');
          triggerShake('enemy');
          // v0.39: Efeito pixel art de magic hit no inimigo (alinhado ao canvas)
          const magicPos = battleCanvasToViewport(605, 126);
          pixelEffects.spawn('magicHit', { x: magicPos.x, y: magicPos.y, scale: 1.2, palette: ['#5dade2', '#ffffff'], seed: Date.now() & 0xffff });
          if (chargeMult > 1 || rel.type === 'strong') SFX.critical();
          else SFX.magic();
          // === DEBUFFS de magia ===
          // chance base: 40% + (MAG - DEF) * 1%, max 80%
          const debuffChance = Math.min(0.8, 0.4 + Math.max(0, (getBuffedStat(b, m, 'magic') - e.defense) * 0.01));
          if (Math.random() < debuffChance) {
            applyMagicDebuff(gBE(m), e, m, addBattleLog);
            if (m.fusionData && m.bodyElement && m.colorElement) {
              // fusão exclusiva: aplica debuff do segundo elemento também
              const secondEl = m.colorElement;
              applyMagicDebuff(secondEl, e, m, addBattleLog);
            }
          }
          // Consume o charge state após ação de dano
          b.isCharging = false;
          b.chargingSkill = null;
        } else if (action === 'defend') {
          m.defending = true;
          addBattleLog(`${m.name} se defendeu! Dano reduzido.`, '#2ecc71');
          SFX.defend();
          spawnEffect('defend', 'player', {});
          // LIST-0609-BATCH2: defender preserva o estado de charge (player pode desferir
          // o ataque carregado no próximo turno). Trabalho em equipe: defende e ataca.
        } else if (action === 'flee') {
          // Chance de fuga baseada em SPD: 66% se SPD igual, 100% se SPD do player >= 2x do inimigo.
          // Fórmula linear: chance = 66 + (playerSpeed/enemySpeed - 1) * 34, clamp [0.66, 1.0].
          // Task 2C: ve_tailwind (Vento Favoravel) concede fleeGuaranteed — fuga sempre funciona.
          const playerSpd = getBuffedStat(b, m, 'speed');
          const enemySpd = e.speed;
          const spdRatio = enemySpd > 0 ? playerSpd / enemySpd : 2; // se inimigo sem speed, 100%
          // ratio 1.0 → 66%, ratio 2.0 → 100%, interpolado linearmente
          let fleeChance = Math.min(1.0, Math.max(0.66, 0.66 + (spdRatio - 1) * 0.34));
          if (b.playerBuffs?.fleeGuaranteed) {
            fleeChance = 1.0;
            addBattleLog(`${m.name} tem Vento Favorável — fuga garantida!`, '#5dade2');
          }
          if (Math.random() < fleeChance) {
            addBattleLog(`Conseguiu fugir! (${Math.round(fleeChance * 100)}% de chance)`, '#5dade2');
            SFX.flee();
            b.done = true;
            recordBattle(b, 'flee');
            // ===== Playtest log: registra turno do player (fuga) + fim de combate (fuga) =====
            PlaytestLog.logTurn({ b, m, actor: 'player', action: 'flee' });
            PlaytestLog.logCombatEnd(gsRef.current, b, 'flee');
            rerender();
            return;
          } else {
            addBattleLog(`Não conseguiu fugir! (${Math.round(fleeChance * 100)}% de chance)`, '#e74c3c');
            SFX.error();
            // ===== Playtest log: registra turno do player (fuga falhou) =====
            PlaytestLog.logTurn({ b, m, actor: 'player', action: 'flee-fail' });
          }
          // Flee falhou preserva o estado de charge (player ainda pode atacar carregado).
        } else if (action === 'skill' && skill) {
          // ===== Task 2C: executa a skill e aplica todos os efeitos =====
          // applySkillEffect centraliza: damage, debuff, buff, heal, shield, cureDebuff,
          // stealStat, reflectDamage, extraAttack, ignoreDefense, debuffImmune, fleeGuaranteed, lifeLeech.
          // LIST-0609-BATCH2: passa chargeMult para aplicar +50% quando b.isCharging.
          applySkillEffect(b, m, e, skill, addBattleLog, chargeMult, runeMult);
          // define cooldown: 3 turnos para elementais/exclusivas, 2 para gerais, 1 para básicas, 4 para Mestre
          if (!b.skillCooldowns) b.skillCooldowns = {};
          b.skillCooldowns[skill.id] = getSkillCooldown(skill);
          // Skills com cooldown compartilhado entre batalhas do mesmo streak:
          // - Mestre (lvl 25): cooldown longo (4 turnos), persiste para evitar spam entre batalhas
          // - super (lvl 15): cooldown médio (3 turnos), agora também persiste (0809-44)
          // - Ultimate Instável (lvl 20): cooldown 5 turnos, persiste (0809-78b)
          // Básicas (1) e Gerais (5) resetam a cada batalha — não persistem.
          if (skill.levelReq === 25 || skill.levelReq === 15 || skill.id === 'eb_soma_zero' || skill.id.startsWith('unstable_')) {
            if (!b.masterSkillCooldowns) b.masterSkillCooldowns = {};
            b.masterSkillCooldowns[skill.id] = b.skillCooldowns[skill.id];
          }
          // Consome fleeGuaranteed após uso (a skill ve_tailwind só garante 1 fuga — não é persistente).
          // Nota: o jogador não fugiu aqui, mas o flag fica disponível para a próxima ação 'flee'.
          // Não resetamos aqui — o flag só é consumido ao realmente fugir (no branch 'flee' acima).
          // Consume o charge state após ação de dano (skill executada com charge bonus)
          b.isCharging = false;
          b.chargingSkill = null;
        }
        if (e.hp <= 0) {
          e.hp = 0;
          b.done = true;
          b.won = true;
          // === Kill moment: fanfarra de vitória REMOVIDA (FIX 0809-95) ===
        // Era playFanfare() mas causava crashes de áudio no mobile (Tone.js v15).
        // Funcionava em ~10% dos casos e só gerava conflitos.
          onBattleWin();
          rerender();
          return;
        }
        // ===== Playtest log: captura o turno do player (após ação, antes do inimigo) =====
        // Só registra se ainda não terminou (vitória já logada em onBattleWin).
        const _effRel = (action === 'attack' || action === 'magic')
          ? getElementRelation(gBE(m), e.element).type
          : undefined;
        PlaytestLog.logTurn({
          b, m,
          actor: 'player',
          action,
          skillName: skill?.name,
          // dano aproximado: não temos o valor exato aqui (calculado inline), mas HP do inimigo baixou
          // Para análise de ritmo, o HP após é mais útil que o dano exato.
          elementalEfficacy: _effRel === 'strong' ? 'super' : _effRel === 'weak' ? 'weak' : 'normal',
        });
        // FIX 0809-79: check de morte por exaustão (punição de EN 0 pode matar)
        if (b.player.hp <= 0) {
          b.player.hp = 0;
          b.done = true;
          b.won = false;
          b.playerDied = true;
          addBattleLog(`${m.name} morreu de exaustão!`, '#e74c3c');
          SFX.defeat();
          PlaytestLog.logTurn({
            b, m, actor: 'player', action: 'exhaustion-death',
            damageReceived: 0,
          });
          PlaytestLog.logCombatEnd(gs, b, 'lose');
          rerender();
          return;
        }
        b.turn = 'enemy';
        rerender();
        setTimeout(() => enemyTurn(), 800);
      }, 'Erro na ação de batalha');
    },
    [addBattleLog, rerender, onBattleWin, enemyTurn, spawnDmgNumber, triggerShake, updateVignettes, unlockAchievement],
  );

  // ===== Energia Cósmica: revive o monstro com 1 HP. Custa 1 carga.
  // Cargas: 0 ou 1. Progresso: 0-5 (a cada dia ativo +1, aos 5 ganha 1 carga).
  const cosmicEnergyAvailable = useCallback(() => {
    const gs = gsRef.current;
    return (gs.cosmicCharges ?? 1) >= 1;
  }, []);

  const rewindBattle = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      // Não requer gs.battle — pode ser chamado do death modal (após endBattle já ter limpado a batalha).
      // Só precisa do snapshot (preservado mesmo após endBattle).
      if (!cosmicEnergyAvailable()) {
        addToast('Energia Cósmica ainda não recarregou.', 'danger');
        return;
      }
      if (!gs._battleSnapshot) {
        addToast('Snapshot de batalha não encontrado.', 'danger');
        return;
      }
      // Dispara animação de rewind
      setRewindAnim(true);
      SFX.error(); // efeito sonoro de "rebobinar"
      setTimeout(() => {
        safe(() => {
          // Restaura monstro do snapshot (deep copy para não mutar o original)
          const snapshot = gs._battleSnapshot!;
          const restored = JSON.parse(JSON.stringify(snapshot));
          // Limpa debuffs do monstro restaurado
          const m = restored as any;
          m.burnStacks = 0; m.burnTurns = 0;
          m.stunned = false; m.stunTurns = 0;
          m.blinded = false; m.blindTurns = 0;
          m.defReduced = false; m.defReduceTurns = 0;
          m.atkReduced = false; m.atkReduceTurns = 0;
          m.defending = false;
          // Energia Cósmica APENAS revive o monstro — NÃO retrocede o jogo.
          // O dia já avançado permanece, o histórico de batalha permanece,
          // o ouro ganho permanece. O monstro volta com 1 HP (à beira da morte).
          m.hp = 1;
          // NÃO desfaz gs.day, NÃO remove entrada do histórico, NÃO remove da galeria.
          gs.monster = restored;
          gs.battle = null;
          gs.battleStreak = 0;
          gs.hasDied = false;
          gs._battleSnapshot = null;
          gs.cosmicCharges = 0; // gasta a carga
          gs.cosmicProgress = 0; // reseta o progresso (precisa de 5 dias para recarregar)
          setDeathModal(null);
          setRewindAnim(false);
          showScreen('ranch');
          // Modal de resultado (em vez de toast) — confirma que o monstro foi salvo.
          setCosmicResult({ name: restored.name as string, chargesLeft: gs.cosmicCharges ?? 0, hasCharge: gs.cosmicCharges >= 1 });
          SFX.achievement();
          // ===== UI-ACHIEVEMENTS-BATCH: usou Energia Cósmica =====
          unlockAchievement('used_cosmic');
          autoSave();
          updateVignettes();
          checkAndUnlockAchievements();
          rerender();
        }, 'Erro ao rebobinar');
      }, 1200); // duração da animação
    }, 'Erro ao usar Energia Cósmica');
  }, [addToast, autoSave, checkAndUnlockAchievements, cosmicEnergyAvailable, rerender, showScreen, unlockAchievement, updateVignettes]);

  const endBattle = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      const b = gs.battle;
      if (!b) return;
      const m = b.player.monster;
      // Cobre coliseu, PvP e masmorra; as demais já foram registradas (b.recorded).
      recordBattle(b, b.playerDied ? 'lose' : b.won ? 'win' : 'flee');
      // ===== v0.40: PvP — derrota NÃO mata o monstro (apenas desmaiou) =====
      // Restaura HP e volta ao coliseu. O recorde (por monstro) já foi aplicado pelo RunaRancher.
      if (b.isPvP) {
        if (b.playerDied) {
          m.hp = Math.max(1, Math.floor(m.maxHp * 0.3));
        } else if (b.won) {
          m.hp = Math.max(1, Math.floor(b.player.hp));
        }
        m.defending = false;
        gs.battle = null;
        gs.battleStreak = 0;
        stopHeartbeatLoop();
        document.body.classList.remove('rr-vignette-red', 'rr-vignette-dark');
        autoSave();
        showScreen('coliseum');
        SFX.click();
        rerender();
        return;
      }
      // ===== v0.35: Coliseu — derrota NÃO mata o monstro permanentemente =====
      // O jogador é apenas eliminado do torneio. Restaura HP para 1 e abre modal de resultado.
      if (b.playerDied && b.isColiseum) {
        const result = resolvePlayerMatch(gs, false);
        addToast(result.message, result.toastType || 'info');
        // Restaura HP do monstro (não morre — apenas perdeu o match)
        m.hp = Math.max(1, Math.floor(m.maxHp * 0.3));
        m.defending = false;
        gs.battle = null;
        gs.battleStreak = 0;
        stopHeartbeatLoop();
        document.body.classList.remove('rr-vignette-red', 'rr-vignette-dark');
        autoSave();
        // Volta ao coliseu e abre o modal de resultado do torneio
        showScreen('coliseum');
        if (setTournamentResultModal) setTournamentResultModal(true);
        SFX.error();
        rerender();
        return;
      }
      // ===== v0.45: FUGIR de partida do torneio = W.O. =====
      // Abandonar a arena no meio do match resolve a partida como DERROTA por
      //   W.O. (walkover). Regras de colocação idênticas à derrota normal:
      //   semi → cai para a bronze; final → vice; rodada inicial → eliminado.
      //   O monstro volta com METADE do HP restante (fugiu fisicamente).
      //   Não há retry: o match fica marcado como jogado no bracket.
      if (b.isColiseum && b.done && !b.won && !b.playerDied) {
        const result = resolvePlayerMatch(gs, false, { wo: true });
        addToast(result.message, result.toastType || 'info');
        m.hp = Math.max(1, Math.floor(b.player.hp / 2));
        m.defending = false;
        // Restaura stats debuffados (mesma limpeza do fluxo normal)
        const mp = m as any;
        if (mp.origAttack != null) { mp.attack = mp.origAttack; mp.origAttack = null; }
        if (mp.origDefense != null) { mp.defense = mp.origDefense; mp.origDefense = null; }
        if (mp.origSpeed != null) { mp.speed = mp.origSpeed; mp.origSpeed = null; }
        mp.stunned = false; mp.stunTurns = undefined;
        mp.petrified = false; mp.petrifyTurns = undefined;
        mp.blinded = false; mp.blindTurns = undefined;
        mp.defReduced = false; mp.defReduceTurns = undefined;
        mp.atkReduced = false; mp.atkReducedTurns = undefined;
        mp.slowed = false; mp.slowTurns = undefined;
        mp.burnStacks = 0; mp.burnTurns = undefined; mp.burnPotency = undefined;
        mp.skipNextTurn = false;
        gs.battle = null;
        gs.battleStreak = 0;
        stopHeartbeatLoop();
        document.body.classList.remove('rr-vignette-red', 'rr-vignette-dark');
        autoSave();
        // Volta ao coliseu e abre o placar do torneio
        showScreen('coliseum');
        if (setTournamentResultModal) setTournamentResultModal(true);
        SFX.error();
        rerender();
        return;
      }
      // ===== v0.41: Masmorra — derrota NÃO mata o monstro (desmaiou como no coliseu) =====
      // Restaura HP (30% se derrotado, HP atual se venceu) e volta à tela da masmorra.
      // NÃO avança o dia (a masmorra é explorada num único "turno" de exploração).
      if ((b as any).isDungeon && gs.dungeon) {
        if (b.playerDied) {
          m.hp = Math.max(1, Math.floor(m.maxHp * 0.3));
        } else if (b.won) {
          m.hp = Math.max(1, Math.floor(b.player.hp));
        } else {
          m.hp = Math.max(1, Math.floor(b.player.hp / 2)); // fugiu
        }
        m.defending = false;
        // Restaura stats debuffados (mesma lógica do fluxo normal abaixo).
        const mp = m as any;
        if (mp.origAttack != null) { mp.attack = mp.origAttack; mp.origAttack = null; }
        if (mp.origDefense != null) { mp.defense = mp.origDefense; mp.origDefense = null; }
        if (mp.origSpeed != null) { mp.speed = mp.origSpeed; mp.origSpeed = null; }
        mp.stunned = false; mp.stunTurns = undefined;
        mp.petrified = false; mp.petrifyTurns = undefined;
        mp.blinded = false; mp.blindTurns = undefined;
        mp.defReduced = false; mp.defReduceTurns = undefined;
        mp.atkReduced = false; mp.atkReduceTurns = undefined;
        mp.slowed = false; mp.slowTurns = undefined;
        mp.burnStacks = 0; mp.burnTurns = undefined; mp.burnPotency = undefined;
        mp.skipNextTurn = false;
        gs.battle = null;
        gs.battleStreak = 0;
        stopHeartbeatLoop();
        document.body.classList.remove('rr-vignette-red', 'rr-vignette-dark');
        autoSave();
        showScreen('dungeon');
        SFX.click();
        rerender();
        updateVignettes();
        return;
      }
      if (b.playerDied) {
        // morte permanente — o dia avança (estava fora lutando)
        const name = m.name;
        const diedLevel = m.level;
        const diedAge = monsterAge(m, gs.day);
        const diedKey = makeFormKey(m);
        // adiciona à galeria antes de remover o monstro
        addToGallery(m, gs.gallery);
        recordBattle(b, 'lose');
        // avança o dia mesmo com morte do monstro
        gs.day++;
        autoSave();
        gs.monster = null;
        gs.battle = null;
        gs.battleStreak = 0;
        gs.hasDied = true;
        // Para heartbeat + limpa vinheta (sem monstro ativo)
        stopHeartbeatLoop();
        document.body.classList.remove('rr-vignette-red', 'rr-vignette-dark');
        // Modal central de morte (substitui setErrorMsg/ErrorPopup)
        setDeathModal({ name, cause: 'battle', age: diedAge, level: diedLevel, galleryKey: diedKey, maxStreak: gs.maxStreak, totalWins: gs.totalWins });
        Music.play('death');
        showScreen('ranch');
        // v0.15.0.23: Tutorial — morte em combate (raro mas plausível contra alfa/boss).
        // Em vez de apenas mostrar o death modal, o NPC comenta que o inimigo era forte
        // e encaminha para a etapa de invocação, conforme o tutorial já seguia.
        // O NPCDialog aparece sobre o death modal (z-index 210 vs 130) e é dismissível
        // sem afetar o fluxo — após dismiss, o death modal permanece e o jogador clica
        // "Invocar Novo Monstro" para avançar ao step 8 (summon).
        if (gs.tutorialStep === 6) {
          setTutorialCombatDeathNPC('O inimigo era muito forte e seu monstro infelizmente caiu em combate. Mas não desanime, novato! Agora vou te ensinar a invocar seu próprio monstro.');
        }
        // ===== Task 2A: tracking de conquista "died_level_1" =====
        // Oculta — o jogador levou um monstro recém-invocado (nivel 1) para a
        // batalha e ele morreu. Tragicamente jovem.
        if (diedLevel === 1) {
          unlockAchievement('died_level_1');
        }
        checkAndUnlockAchievements();
        return;
      }
      if (b.won) {
        m.hp = Math.max(1, Math.floor(b.player.hp));
      } else {
        // Ao fugir (não-vitória), o monstro retorna com METADE do HP restante
        m.hp = Math.max(1, Math.floor(b.player.hp / 2));
      }
      m.defending = false;
      // ===== RESTAURAR STATS DEBUFFADOS DO JOGADOR (FIX: stats voltavam ao "padrão") =====
      // Durante a batalha, debuffs como 'stun' (ventus) e 'defReduced' (aqua) reduzem
      // m.attack / m.defense temporariamente e guardam o original em m.origAttack / m.origDefense.
      // Se a batalha termina antes do debuff expirar (fuga, vitória rápida), os stats
      // ficam permanentemente reduzidos. Aqui restauramos todos os originais.
      const mp = m as any;
      if (mp.origAttack != null) { mp.attack = mp.origAttack; mp.origAttack = null; }
      if (mp.origDefense != null) { mp.defense = mp.origDefense; mp.origDefense = null; }
      if (mp.origSpeed != null) { mp.speed = mp.origSpeed; mp.origSpeed = null; }
      // Limpa flags de debuff para não ficarem persistidas no save
      mp.stunned = false; mp.stunTurns = undefined;
      mp.petrified = false; mp.petrifyTurns = undefined;
      mp.blinded = false; mp.blindTurns = undefined;
      mp.defReduced = false; mp.defReduceTurns = undefined;
      mp.atkReduced = false; mp.atkReduceTurns = undefined;
      mp.slowed = false; mp.slowTurns = undefined;
      mp.burnStacks = 0; mp.burnTurns = undefined; mp.burnPotency = undefined;
      mp.skipNextTurn = false;
      // ===== Voltar ao rancho após batalha avança o dia (passou o dia lutando) =====
      // NÃO chamamos recordMonthlyStatDay aqui — applyDailyEffects já faz isso
      // internamente (linha 220 de useMonsterActions). Chamar antes de gs.day++
      // causa dupla contagem: cada batalha em sequência conta como 2 dias para
      // os desafios de 20 dias (felicidade/fome >= 90).
      // v0.35.2: Batalhas do coliseu NÃO avançam o dia — o torneio acontece em
      // um único dia. O jogador pode fazer múltiplas batalhas no mesmo dia.
      const prevWeek = getWeekNumber(gs.day);
      if (!b.isColiseum) {
        gs.day++;
      }
      autoSave();
      if (!b.isColiseum && applyDailyEffects(gs, m, true)) {
        // monstro se aposentou por idade — não há monstro ativo para retornar
        gs.battle = null;
        gs.battleStreak = 0;
        showScreen('ranch');
        rerender();
        updateVignettes();
        return;
      }
      const newWeek = getWeekNumber(gs.day);
      if (newWeek > prevWeek && !gs.weekStartDismissed?.[newWeek]) {
        showWeekStartMessage(newWeek);
      }
      gs.battle = null;
      gs.battleStreak = 0;
      // v0.35.4: Batalhas do coliseu voltam ao coliseu e abrem o PLACAR do torneio
      // (TournamentLiveModal) — não o modal de resultado. O placar permite continuar
      // lutando, ver o bracket, ou usar itens. NÃO volta ao rancho.
      if (b.isColiseum) {
        // Vencer uma luta do torneio devolve metade da vida perdida.
        if (b.won) {
          const cap = getCurableHpMax(m, gs.day);
          m.hp = Math.min(cap, m.hp + Math.floor(Math.max(0, cap - m.hp) * 0.5));
        }
        // Campeão: o tema da final segue tocando até sair do coliseu.
        gs.championTheme = !!b.won && (gs as any).coliseum?.activeTournament?.bracket?.playerPlacement === 1;
        showScreen('coliseum');
        if (setTournamentResultModal) setTournamentResultModal(true);
        rerender();
        updateVignettes();
        return;
      }
      // Tutorial: após vitória, mostra death modal (oldage) em vez de voltar ao rancho
      if (gs.tutorialStep === 6) {
        const m2 = gs.monster;
        if (m2) setDeathModal({ name: m2.name, cause: 'oldage', age: monsterAge(m2, gs.day), level: m2.level, galleryKey: makeFormKey(m2) });
        gs.monster = null;
        Music.play('death');
        showScreen('ranch');
        rerender();
        return;
      }
      showScreen('ranch');
      rerender();
      updateVignettes();
      checkAndUnlockAchievements();
      refreshRanchMusic();
      flushQuestPopupQueue();
    }, 'Erro ao finalizar batalha');
  }, [showScreen, checkAndUnlockAchievements, autoSave, applyDailyEffects, recordMonthlyStatDay, showWeekStartMessage, rerender, updateVignettes, refreshRanchMusic, flushQuestPopupQueue, unlockAchievement, setDeathModal, setTutorialCombatDeathNPC]);

  // ===== Level up close =====
  const closeLevelUp = useCallback(() => {
    setLevelUpData(null);
    const gs = gsRef.current;
    // ===== Task 1A: tracking do desafio 'level_up' =====
    trackQuest('level_up', 1);
    // checa level up em cadeia
    if (gs.monster && gs.monster.exp >= gs.monster.expNext) {
      setTimeout(() => {
        const res = checkLevelUp(gs.monster!, gs.day);
        if (res.triggered && res.result) {
          setLevelUpData(res.result);
          SFX.levelUp();
          if (res.result.isCrit) SFX.critical();
        } else if ((res.result as any)?.maxedOut) {
          addToast(`${gs.monster!.name} atingiu o nível máximo!`, 'gold');
          SFX.achievement();
        }
        rerender();
        updateVignettes();
        checkAndUnlockAchievements();
      }, 200);
    } else {
      // Task: se auto-skip está ativo e a batalha terminou (b.done), retomar o streak.
      // Antes, o auto-skip morria após a primeira chamada de continueBattle() e não
      // re-disparava quando o modal de level-up era fechado.
      const b = gs.battle;
      if (b && b.done && b.won && !b.playerDied && !b.isWildVisit && !b.isBoss) {
        // Verificar autoSkip via estado do React (não acessível aqui diretamente).
        // Solução: usar um flag no gs para o auto-skip ler.
        if ((gs as any)._autoSkipActive) {
          setTimeout(() => { continueBattle(); }, 300);
        }
      }
      rerender();
      updateVignettes();
      checkAndUnlockAchievements();
    }
  }, [addToast, rerender, checkAndUnlockAchievements, updateVignettes, trackQuest, continueBattle]);

  // ===== v0.16.0 Fase 2: uso de itens do inventário em batalha =====
  // Restaura o handler que havia sido perdido num rollback. Permite ao jogador
  // usar poções/bombas/escudos/pergaminhos consumíveis durante o combate.
  const useBattleItem = useCallback((itemId: string) => {
    safe(() => {
      const gs = gsRef.current;
      const b = gs.battle;
      if (!b || b.done || b.turn !== 'player') return;
      const def = getItemDef(itemId);
      if (!def || !def.effect) { addToast('Item inválido!', 'danger'); SFX.error(); return; }
      if (!def.usableInBattle) { addToast('Este item não pode ser usado em batalha!', 'danger'); SFX.error(); return; }
      const inv = gs.inventory;
      if (!inv) { addToast('Sem inventário!', 'danger'); SFX.error(); return; }
      const have = inv.stackable[itemId] || 0;
      if (have <= 0) { addToast('Você não tem este item!', 'danger'); SFX.error(); return; }
      inv.stackable[itemId] = have - 1;
      if (inv.stackable[itemId] <= 0) delete inv.stackable[itemId];

      const m = b.player.monster;
      const e = b.enemy as any;
      const eff = def.effect;
      // v0.16.2: não permite poção de cura com vida cheia
      if ((eff.kind === 'heal_hp' || eff.kind === 'heal_hp_pct') && b.player.hp >= b.player.maxHp) {
        addToast('Vida já está cheia!', 'danger');
        SFX.error();
        if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
        gs.inventory.stackable[itemId] = (gs.inventory.stackable[itemId] || 0) + 1;
        return;
      }
      let logMsg = `${def.name} usado!`;
      switch (eff.kind) {
        case 'heal_hp':
          if (eff.amount) {
            const before = b.player.hp;
            b.player.hp = Math.min(b.player.maxHp, b.player.hp + eff.amount);
            m.hp = b.player.hp;
            spawnDmgNumber(b.player.hp - before, 'heal', 'player');
            logMsg += ` +${b.player.hp - before} HP`;
          }
          break;
        case 'heal_hp_pct':
          if (eff.amount) {
            const heal = Math.floor(b.player.maxHp * (eff.amount / 100));
            const before = b.player.hp;
            b.player.hp = Math.min(b.player.maxHp, b.player.hp + heal);
            m.hp = b.player.hp;
            spawnDmgNumber(b.player.hp - before, 'heal', 'player');
            logMsg += ` +${b.player.hp - before} HP`;
          }
          break;
        case 'heal_energy':
          if (eff.amount) {
            const before = b.player.energy;
            b.player.energy = Math.min(maxEnergy(m), b.player.energy + eff.amount);
            m.energy = b.player.energy;
            logMsg += ` +${b.player.energy - before} energia`;
          }
          break;
        case 'cure_all_debuffs': {
          const mp = m as any;
          mp.burnStacks = 0; mp.stunned = false; mp.petrified = false; mp.blinded = false;
          mp.defReduced = false; mp.atkReduced = false; mp.slowed = false; mp.skipNextTurn = false;
          if (mp.origAttack != null) { mp.attack = mp.origAttack; mp.origAttack = null; }
          if (mp.origDefense != null) { mp.defense = mp.origDefense; mp.origDefense = null; }
          if (mp.origSpeed != null) { mp.speed = mp.origSpeed; mp.origSpeed = null; }
          logMsg += ' debuffs curados';
          break;
        }
        case 'damage_enemy': {
          const dmg = eff.amount || 30;
          let mult = 1.0;
          if (eff.element) mult = getElementMultiplier(eff.element, e.element);
          const finalDmg = Math.max(1, Math.floor(dmg * mult));
          e.hp = Math.max(0, e.hp - finalDmg);
          spawnDmgNumber(finalDmg, 'enemy', 'enemy');
          triggerShake('enemy');
          logMsg += ` ${finalDmg} de dano ao inimigo`;
          if (e.hp <= 0) {
            b.won = true;
            b.done = true;
            addBattleLog(logMsg, '#5bc0de');
            addBattleLog(`${b.enemy.name} foi derrotado!`, '#2ecc71');
            setTimeout(() => onBattleWin(), 500);
            rerender();
            return;
          }
          break;
        }
        case 'buff_atk':
          if (!b.playerBuffs) b.playerBuffs = {};
          b.playerBuffs.attack = { mult: (eff.amount || 50) / 100, turns: eff.buffTurns || 3 };
          if (itemId === 'berserk_potion') {
            b.playerBuffs.defense = { mult: -0.30, turns: eff.buffTurns || 3 };
          }
          logMsg += ` +${eff.amount || 50}% ATK`;
          break;
        case 'buff_def':
          if (!b.playerBuffs) b.playerBuffs = {};
          b.playerBuffs.defense = { mult: (eff.amount || 50) / 100, turns: eff.buffTurns || 3 };
          logMsg += ` +${eff.amount || 50}% DEF`;
          break;
        case 'buff_spd':
          if (!b.playerBuffs) b.playerBuffs = {};
          b.playerBuffs.speed = { mult: (eff.amount || 50) / 100, turns: eff.buffTurns || 3 };
          logMsg += ` +${eff.amount || 50}% SPD`;
          break;
        case 'buff_mag':
          if (!b.playerBuffs) b.playerBuffs = {};
          b.playerBuffs.magic = { mult: (eff.amount || 50) / 100, turns: eff.buffTurns || 3 };
          logMsg += ` +${eff.amount || 50}% MAG`;
          break;
        case 'buff_shield':
          if (!b.playerBuffs) b.playerBuffs = {};
          b.playerBuffs.shield = (b.playerBuffs.shield || 0) + (eff.amount || 30);
          b.playerBuffs.shieldTurns = eff.buffTurns || 3;
          logMsg += ` escudo +${eff.amount || 30}`;
          break;
      }
      if (itemId === 'smoke_bomb') {
        if (!b.playerBuffs) b.playerBuffs = {};
        b.playerBuffs.fleeGuaranteed = true;
        logMsg += ' fuga garantida!';
      }
      addBattleLog(logMsg, '#5bc0de');
      SFX.feed();
      addToast(logMsg, 'success');
      processDebuffs(b);
      b.turn = 'enemy';
      rerender();
      updateVignettes();
      setTimeout(() => enemyTurn(), 800);
    }, 'Erro ao usar item em batalha');
  }, [addToast, rerender, addBattleLog, spawnDmgNumber, triggerShake, updateVignettes, enemyTurn, onBattleWin, playPvpEvents]);

  return {
    startBattle,
    startRaidBattle,
    startPreyBattle,
    startTournamentBattle,
    startPvpBattle,
    startDungeonBattle,
    continueBattle,
    handleBattleEventChoice,
    addBattleLog,
    onBattleWin,
    enemyTurn,
    battleAction,
    // v0.45 (fix PVP): playback dos eventos visuais PvP — o RunaRancher o passa
    //   ao PvpBattleSync (prop onEvents) para reproduzir as ações do oponente.
    playPvpEvents,
    useBattleItem,
    cosmicEnergyAvailable,
    rewindBattle,
    endBattle,
    closeLevelUp,
    // Helper exposto porque é chamado do JSX do parent (modal de aviso de batalha — botão "Lutar")
    startPendingBattle,
  };
}
