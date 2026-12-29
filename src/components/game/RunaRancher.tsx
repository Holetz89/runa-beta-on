'use client';
// Arquitetura do jogo: estado mutável em useRef + forceUpdate() para re-renders.
// É um padrão deliberado para jogos canvas com muitas mutações diretas.

import { summonsLeft, canDropMonster } from './summonLimit';
import { maxEnergy, applyOverload, expireOverload } from './loot';
import { isGod, setGod, syncGod } from './god';
import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import type { Monster, BattleState, SaveSlotData, ToastMsg, ToastType, Enemy, ElementKey } from './types';
import { SAVE_VERSION, GAME_VERSION, STAT_LABELS, formatGold, FOODS, EL } from './data';
import {
  drawMonster,
  drawRanchEnv,
  drawColiseumArena,
  gE,
  gBE,
  gET,
  gFN,
  getAllFormKeys,
} from './monsterDraw';
import { checkLevelUp, generateEnemy, monsterAge, addToGallery, clampHpToCurable, addTempBuff, MAX_TONICS_PER_WEEK, BATTLE_START_ENERGY, makeMonsterFromRune, type LevelUpResult, type RunePoint, type RuneAnalysis } from './gameLogic';
import { readSlot, writeSlot, migrateMonster, AUTO_SLOT, ONLINE_AUTO_SLOT, getSlotKey, preloadSaveFields, serializeSaveData } from './saveManager';
import {
  INITIAL_GS,
  ToastContainer,
  SaveSlotModal,
  GalleryModal,
  LevelUpModal,
  ErrorPopup,
  AchievementPopup,
  AchievementsModal,
  TutorialModal,
  NPCDialog,
  TutorialOverlay,
  QuestsModal,
  QuestCompletePopup,
  ConfirmModal,
  ShopModal,
  EventModal,
  SettingsModal,
  ElementTableModal,
  DetailedStatsModal,
  AgingWarningModal,
  ApexWarningModal,
  SadRefusalModal,
  MalnutritionWarningModal,
  MonsterDeathModal,
  LegacyDeathWarningModal,
  SkillsModal,
  useForceUpdate,
  type GS,
} from './ui';
import { SFX, initSoundState, toggleSound, isSoundEnabled, startHeartbeatLoop, stopHeartbeatLoop, setSfxVolume } from './sound';
import { generateRandomName } from './names';
import { Music, setMusicVolume, unlockMobileAudio, type TrackName } from './music';
import { ACHIEVEMENTS, checkAchievements, type AchievementContext, type Achievement } from './achievements';
import { maybeResetQuests, updateQuestProgress, claimQuest, maybeResetWeeklyQuests, updateWeeklyQuestProgress, claimWeeklyQuest, maybeResetMonthlyQuests, updateMonthlyQuestProgress, claimMonthlyQuest, getWeekNumber, isQuestComplete, type QuestType, type Quest } from './quests';
import { RARITIES } from './rarity';
import { getShopItem, applyItemEffect, getDynamicCost } from './shop';
import { type RanchEvent, type EventEffectResult, RANCH_EVENTS, applyEventEffect } from './events';
import { loadSettings, updateSetting, setSetting, type GameSettings, DEFAULT_SETTINGS } from './settings';
import { pixelEffects, PixelEffectLayer } from './pixelEffects';
import { getAvailableNormalRoutes, getAvailableElementalRoutes, getLegendaryRoutes, getRaidRoutes, FORGOTTEN_REALM_ALPHA_REQUIREMENT, BATTLE_ROUTES } from './battleRoutes';
import { getBiomeForRoute } from './combatBiomes';
import StoryJournal from './runas/StoryJournal';
import RevealFx from './runas/RevealFx';
import { openChapters } from './runas/story';
import { drawBattleScenery, drawContactShadow } from './runas/battleScenery';
import { strikeOffset, type Strike } from './runas/battleMotion';
import { type CombatEvent } from './combatEvents';
import { getSeason } from './calendar';
import { ranchScale, battlePlayerScale, battleEnemyScale, BATTLE_SPOT, battleFootY, SCALE } from './renderScale';
import { useAuth, authFetch } from '@/lib/auth-context';
import LoginModal from './LoginModal';
import UserProfileModal from './UserProfileModal';
import TitleScreen from './screens/TitleScreen';
import SummonScreen from './screens/SummonScreen';
import FusionScreen from './screens/FusionScreen';
import BattleScreen from './screens/BattleScreen';
import RanchScreen from './screens/RanchScreen';
import MapScreen, { drawWorldMap } from './screens/MapScreen';
import CityScreen, { drawCity } from './screens/CityScreen';
import ColiseumScreen from './screens/ColiseumScreen';
import DungeonScreen from './screens/DungeonScreen';
import { generateDungeon, checkDungeonExpiry, getDungeonTypeDef } from './dungeonLogic';
import type { DungeonType } from './types';
import { getEventItem, type EventItem } from './seasonalEvents';
import { InventoryModal } from './InventoryModal';
import { EquipmentModal } from './EquipmentModal';
import { GuildModal } from './GuildModal';
import { ColiseumModal, TournamentLiveModal, CalendarModal, SpectateTournamentModal } from './ColiseumModal';
import { PvpBattleSync } from './PvpBattleSync';
import { usePvpBattle } from './hooks/usePvpBattle';
import { getTournamentKey, TOURNAMENT_DEFS, getTournamentRewards } from './coliseum';
import { getColiseum, getActiveTournamentForToday } from './coliseumLogic';
import { useBattle, type CosmicResultData } from './hooks/useBattle';
import { useBattleEffects } from './effects/useBattleEffects';
import { useSaveSystem } from './hooks/useSaveSystem';
import { useMonsterActions } from './hooks/useMonsterActions';
import { useFusion } from './hooks/useFusion';
import { useRuneSystem } from './hooks/useRuneSystem';
import * as PlaytestLog from './playtestLog';
import { SKILLS } from './skills';
import { getItemDef, generateItemUid, CRAFTING_RECIPES, FUSION_CATALYST_ITEMS } from './itemsData';
import { exportItemsCsv, exportAchievementsCsv, exportSpellsCsv } from './csvExport';

const RANCH_CANVAS_W = 840;
const RANCH_CANVAS_H = 320;
// ===== World Map & City canvas dimensions (Task 3) =====
const MAP_CANVAS_W = 840;
// Task: canvas RETANGULAR (840×520) — ilha ocupa ~90% da altura, visível sem drag.
// Era 840×840 (quadrado) que só mostrava ~41% da altura da ilha.
const MAP_CANVAS_H = 520;
const CITY_CANVAS_W = 840;
const CITY_CANVAS_H = 360;
// v0.35: Coliseu — mesmas dimensões do canvas da cidade.
const COLISEUM_CANVAS_W = 840;
const COLISEUM_CANVAS_H = 360;

// ===== Season-aware ranch track selection (Task 0809-20) =====
// Verão (Summer) usa o track 'ranch_summer*' (RANCH_MELODY/BASS etc.).
// Outono/Inverno/Primavera usam 'ranch_<season>*' com melodias dedicadas.
// Prioridade: rain (chuva) > night (noite) > base (dia).
function ranchTrackFor(day: number, weather: 'rain' | null | undefined, isNight: boolean): TrackName {
  // Verão (Summer) usa o track 'ranch_summer*' (RANCH_MELODY/BASS etc.).
  // Outono/Inverno/Primavera usam 'ranch_<season>*' com melodias dedicadas.
  // Prioridade: rain (chuva) > night (noite) > base (dia).
  // NOTA: as chaves das tracks em musicData.ts usam nomes em INGLÊS (autumn/winter/spring),
  // mas getSeason().id retorna em PORTUGUÊS (outono/inverno/primavera).
  // Por isso fazemos a tradução aqui.
  const season = getSeason(day).id;
  const seasonEn: Record<string, string> = { verao: 'ranch_summer', outono: 'ranch_autumn', inverno: 'ranch_winter', primavera: 'ranch_spring' };
  const base = seasonEn[season] || 'ranch_summer';
  const suffix = weather === 'rain' ? '_rain' : (isNight ? '_night' : '');
  return `${base}${suffix}` as TrackName;
}

// ===== BattleLog: log de combate com destaque do turno atual =====
// Entradas do turno atual (currentTurnStart..end) aparecem em destaque (fonte maior, opacidade total).
// Entradas anteriores ficam dimmed e roláveis acima.
// LIST-0609-BATCH2: cada entrada agora é um objeto BattleLogEntry { msg, color? }.
// A cor é aplicada quando definida explicitamente; caso contrário, fallback por
// string match (SUPER EFETIVO → gold, Vitoria/morreu → green, fugir → blue).
function BattleLog({ battle }: { battle: BattleState | null }) {
  const logRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll para o final (mostra turno atual) sempre que o log muda.
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  });

  if (!battle) return null;

  const start = battle.currentTurnStart ?? 0;
  const history = battle.log.slice(0, start);
  const current = battle.log.slice(start);
  const turnNum = battle.turnNumber || 0;

  // Helper: extrai (msg, color) de uma entrada que pode ser string (legado) ou BattleLogEntry.
  // Legado: b.log.push('texto') — só acontece em código pré-BATCH2 que ainda não migrei.
  // Pós-BATCH2: b.log.push({ msg, color? }).
  const readEntry = (entry: any): { msg: string; color?: string } => {
    if (typeof entry === 'string') return { msg: entry };
    return { msg: entry?.msg ?? '', color: entry?.color };
  };

  // Helper: computa cor de fallback baseada em string match (legado, mantido p/ compat).
  const fallbackColor = (msg: string): string => {
    const isCrit = msg.includes('SUPER EFETIVO');
    const isWin = msg.includes('Vitoria') || msg.includes('morreu');
    const isFlee = msg.includes('fugir') || msg.includes('fugiu');
    if (isCrit) return '#ff6b35';
    if (isWin) return '#2ecc71';
    if (isFlee) return '#5dade2';
    return 'var(--rr-al)';
  };

  return (
    <div
      ref={logRef}
      id="battle-log"
      className="rr-battle-log rr-card mt-1 p-2"
      style={{
        // Altura fixa para acomodar 6 linhas do turno atual (15px font, lineHeight 1.35)
        // + separador + algumas linhas de histórico dimmed.
        // 6 linhas × ~20px = 120px + padding 16 + separador 20 + histórico ~40 = ~196px
        height: 200,
        width: '100%',
        overflowY: 'auto',
        fontSize: 14,
      }}
    >
      {/* Entradas de turnos anteriores — dimmed, consultáveis via rolagem */}
      {history.map((entry, i) => {
        const { msg } = readEntry(entry);
        return (
          <p
            key={i}
            style={{
              color: 'var(--rr-m)',
              marginBottom: 2,
              opacity: 0.45,
              fontSize: 12,
              lineHeight: 1.3,
            }}
          >
            {msg}
          </p>
        );
      })}
      {/* Separador de turno (se houver histórico e turno atual) */}
      {history.length > 0 && current.length > 0 && (
        <div
          style={{
            borderTop: '1px solid var(--rr-br)',
            margin: '4px 0',
            opacity: 0.5,
          }}
        >
          <span
            className="rr-font-cinzel"
            style={{
              fontSize: 10,
              color: 'var(--rr-a)',
              display: 'inline-block',
              marginTop: 2,
            }}
          >
            ── Turno {turnNum} ──
          </span>
        </div>
      )}
      {/* Entradas do turno atual — em destaque, com cor explícita do BattleLogEntry
          ou fallback por string match (SUPER EFETIVO/Vitoria/fugir). */}
      {current.map((entry, i) => {
        const { msg, color: explicitColor } = readEntry(entry);
        const fbColor = fallbackColor(msg);
        const color = explicitColor ?? fbColor;
        const isCrit = color === '#ff6b35';
        const isWin = color === '#2ecc71' && (msg.includes('Vitoria') || msg.includes('morreu'));
        const isChargedDmg = color === '#e74c3c';
        const glow = isCrit || isWin || isChargedDmg;
        return (
          <p
            key={`c${i}`}
            style={{
              color,
              marginBottom: 2,
              fontSize: 15,
              fontWeight: 700,
              lineHeight: 1.35,
              textShadow: glow ? '0 0 6px currentColor' : 'none',
            }}
          >
            {msg}
          </p>
        );
      })}
      {/* Placeholder se não há entradas */}
      {battle.log.length === 0 && (
        <p style={{ color: 'var(--rr-m)', fontSize: 12, opacity: 0.5 }}>Aguardando ação...</p>
      )}
    </div>
  );
}

// ===== Componente Principal =====

// Lista 0609: Console debug lock.
// Antes de `rr.pass('IDDQD')` ser executado, todas as funções do `rr` que MODIFICAM
// estado (setGold, addGold, setDay, advanceDay, setPity, maxPity, resetPity,
// addAlphaKills, resetCosmic, rain, setStat, maxStats, godMode, setAge, shiny,
// heal, fullheal, addExp, save, reload, clearSaves) retornam 'Console locked.'
// sem executar. Funções de LEITURA (gs, gold, day, monster, pity, alphaKills,
// cosmicCooldown, state, help) e a função `pass()` permanecem disponíveis sem senha.
// Resetado apenas no reload da página — é um simples feature flag em memória.
let consoleUnlocked = false;

// ===== Tutorial interativo (v0.15.0.21 — reconstruído do zero, SEM darkness) =====
interface TutorialCtx { miniPanel?: 'feeding' | 'training' | null; }
interface TutorialStep {
  npc?: string;
  spotlightSelectors?: (gs: any, ctx?: TutorialCtx) => string[];
  instruction?: string | ((gs: any, ctx?: TutorialCtx) => string);
  advanceButton?: string;
  check?: (gs: any) => boolean;
  groupAll?: boolean | ((gs: any, ctx?: TutorialCtx) => boolean);
}

const TUTORIAL_STEPS: TutorialStep[] = [
  { npc: 'Ei, novato. Bem-vindo ao Runa Rancher, eu sou o seu Veterano. Eu sinto muito pelo que aconteceu... Vamos ao Laboratório da sua família, lá tem um monstro ancestral no CRYO. Vamos despertá-lo do congelamento.', advanceButton: 'Vamos lá!' },
  { spotlightSelectors: (gs) => { if (gs.screen === 'fusion') { if (gs.freezerSel && gs.freezerSel.length === 1) return ['[data-tutorial="thaw"]']; return ['[data-tutorial="freezer-monster"]']; } return ['[data-tutorial="cryo"]']; },
    instruction: (gs) => { if (gs.screen === 'fusion') { if (gs.freezerSel && gs.freezerSel.length === 1) return 'Clique em "Descongelar"'; return 'Clique no monstro "Ancião"'; } return 'Clique em "Laboratório"'; },
    check: (gs) => !!gs.monster },
  { npc: 'Ele está com fome. A inanição causa dano e pode matá-lo! Então vamos cuidar dele!',
    spotlightSelectors: (gs, ctx) => ctx?.miniPanel === 'feeding' ? ['[data-tutorial="food-fav"]'] : ['[data-tutorial="hunger-bar"]', '[data-tutorial="feed"]'],
    instruction: (gs, ctx) => ctx?.miniPanel === 'feeding' ? `Clique em "${FOODS[gs.monster?.favoriteFoodIdx ?? 0]?.name || 'comida favorita'}" (favorito) — alimente 2x` : 'Clique em "Alimentar"',
    check: (gs) => { const m = gs.monster; if (!m) return false; const f = (m.statFeedDay === gs.day ? (m.statFeedsToday ?? 0) : 0); return f >= 2; } },
  { npc: 'Coitado. Ele foi congelado ainda ferido. Vamos "Tratar" dele um dia inteiro para curá-lo.',
    spotlightSelectors: () => ['[data-tutorial="hp-bar"]', '[data-tutorial="treat"]'],
    instruction: 'Clique em "Tratar" para curar',
    check: (gs) => !!gs.monster && gs.monster.hp >= gs.monster.maxHp * 0.8 },
  { npc: 'Agora vamos treiná-lo. O treinamento irá durar o dia inteiro e isso vai gastar a energia dele.',
    spotlightSelectors: (gs, ctx) => ctx?.miniPanel === 'training' ? ['.rr-train-item', '.rr-train-item', '.rr-train-item', '.rr-train-item'] : ['[data-tutorial="energy-bar"]', '[data-tutorial="train"]'],
    instruction: (gs, ctx) => ctx?.miniPanel === 'training' ? 'Clique em qualquer treino' : 'Clique em "Treinar"',
    groupAll: (gs, ctx) => ctx?.miniPanel === 'training',
    check: (gs) => !!gs.monster && (gs.monster.attack > 45 || gs.monster.defense > 35 || gs.monster.speed > 28 || gs.monster.magic > 40) },
  { npc: 'Hora de testar sua capacidade em batalha. Uma criatura selvagem foi avistada roubando alimentos do rancho!', advanceButton: 'Continuar',
    check: (gs) => !gs.battle && gs.wins > 0 },
  // Step 6.5 (não existe como step separado, mas a intro da batalha usa NPC text hardcoded no battleTutorialPhase effect)
  { npc: 'Infelizmente ele já estava muito fraco do congelamento e acabou não resistindo ao estresse. Mas você aprendeu o básico. Vem, vou te ensinar a invocar seu próprio monstro.', advanceButton: 'Sim!' },
  { npc: 'Desenhe uma runa na mandala. Experimente como cada forma atrai um elemento e cuide bem do seu novo monstro, novato.', advanceButton: 'Entendi!',
    check: (gs) => !!gs.monster && (gs.monster.activeDays ?? 0) === 0 && gs.tutorialStep === 8 },
];

export default function RunaRancher() {
  const gsRef = useRef<GS>(INITIAL_GS());
  const forceUpdate = useForceUpdate();
  const rerender = useCallback(() => forceUpdate(), [forceUpdate]);

  // ===== Save Online =====
  const { user, checkAuth } = useAuth();
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  // Modal de perfil do usuário (abre ao clicar no username na tela inicial)
  const [userProfileOpen, setUserProfileOpen] = useState(false);
  // Auto-save existe? (só verificável no client — evita hydration mismatch)
  // Declarado antes de downloadOnlineSave para que o callback possa referenciar setHasAutoSave.
  const [hasAutoSave, setHasAutoSave] = useState(false);
  // Loading state do botão "Continuar Online" (title screen) — feedback visual enquanto baixa do servidor
  const [onlineContinueLoading, setOnlineContinueLoading] = useState(false);
  // Informações do save online exibidas no botão de save manual dentro do SaveSlotModal:
  // - updatedAt: timestamp ISO retornado pela API (data/hora do último sync)
  // - monsterName: nome do monstro ativo no save online (null se não houver)
  const [onlineSaveInfo, setOnlineSaveInfo] = useState<{ updatedAt: string | null; monsterName: string | null }>({ updatedAt: null, monsterName: null });

  // Verifica autenticação ao montar
  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // ===== Download do save online ao fazer login =====
  // Baixa o save do servidor e grava no ONLINE_AUTO_SLOT (separado do AUTO_SLOT local)
  // para NÃO sobrescrever o auto-save offline do jogador.
  // Também atualiza onlineSaveInfo (data/hora + nome do monstro) para exibir no botão de save manual.
  const downloadOnlineSave = useCallback(async () => {
    try {
      const res = await authFetch('/api/save/sync', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.save && data.save.data) {
        const saveData = JSON.parse(data.save.data);
        // Cache do save online em slot SEPARADO (ONLINE_AUTO_SLOT=98) — não toca no AUTO_SLOT (99) local.
        writeSlot(ONLINE_AUTO_SLOT, saveData);
        // Pré-carrega os dados da conta no gsRef (sem trocar de tela) para que o
        // jogador possa abrir Conquistas / Galeria / Estatísticas imediatamente após
        // o login, sem precisar clicar "Continuar Online" primeiro.
        // Só faz isso se o gsRef está "fresco" (sem monstro ativo e sem freezer) E
        // ainda está na tela de título — se o jogador já começou um jogo novo
        // (foi para 'summon'/'ranch'/'battle') ou já tem partida, não sobrescreve.
        // FIX 0809-21: race condition onde "Começar" resetava o estado mas o
        // downloadOnlineSave (ainda em andamento) via o estado "fresco" e o
        // sobrescrevia com dados do save online.
        const gs = gsRef.current;
        if (!gs.monster && gs.freezer.length === 0 && gs.screen === 'title') {
          // ===== Pré-carga COMPLETA do save online no gsRef =====
          // CORREÇÃO 0809-29: antes, este bloco restaurava apenas ~15 campos manualmente,
          // deixando ~12 de fora (goldSeedPlantDay, weather, fusionsToday, summonsSinceLegendary,
          // completedElementalRoutes, etc.). Isso causava dessincronização: ao recarregar a
          // página e fazer login, esses campos ficavam com defaults do INITIAL_GS, e o próximo
          // autoSave sobrescrevia o save online com estado parcial (perdendo dados).
          //
          // Agora usamos preloadSaveFields (helper centralizado em saveManager.ts) que é o
          // MESMO usado pelo applySave (caminho "Continuar Online" / "Carregar Save").
          // Isso garante paridade total: nenhum campo pode ser esquecido.
          //
          // monster/freezer precisam de migrateMonster (não está no helper genérico).
          gs.monster = saveData.monster ? migrateMonster(saveData.monster, saveData.version || 1) : null;
          gs.freezer = (saveData.freezer || []).map((m: any) => migrateMonster(m, saveData.version || 1));
          preloadSaveFields(gs, saveData, saveData.day || 1);
          if (gs.monster) addToGallery(gs.monster, gs.gallery);
          for (const fm of gs.freezer) addToGallery(fm, gs.gallery);
          rerender();
        }
        // Atualiza as informações exibidas no botão de save manual (data/hora + nome do monstro)
        setOnlineSaveInfo({
          updatedAt: data.save.updatedAt || null,
          monsterName: saveData?.monster?.name || null,
        });
      } else {
        // Usuário logado mas sem save online ainda — limpa as informações e o cache online
        try { localStorage.removeItem(getSlotKey(ONLINE_AUTO_SLOT)); } catch { /* noop */ }
        setOnlineSaveInfo({ updatedAt: null, monsterName: null });
      }
    } catch { /* noop */ }
  }, [rerender]);

  // Quando o usuário faz login, baixa o save online
  useEffect(() => {
    if (user) {
      downloadOnlineSave();
    } else {
      // Logout: limpa as informações online E o cache local do save online
      // (ONLINE_AUTO_SLOT é separado do AUTO_SLOT local — não afeta o auto-save offline)
      setOnlineSaveInfo({ updatedAt: null, monsterName: null });
      try { localStorage.removeItem(getSlotKey(ONLINE_AUTO_SLOT)); } catch { /* noop */ }
    }
  }, [user, downloadOnlineSave]);

  // ===== userRef: espelha `user` num ref para uso dentro de callbacks com deps vazias =====
  // (autoSave tem [] deps para não recriar a cada login/logout; userRef.current sempre fresco)
  const userRef = useRef(user);
  useEffect(() => { userRef.current = user; }, [user]);

  // ===== Ranch seed: hash determinístico do user.id (árvores únicas por jogador) =====
  // Se não logado, usa seed 0 (posições padrão).
  // Recomputado a cada render — quando user muda (login/logout), o canvas re-renderiza.
  const ranchSeed = useMemo(() => {
    if (!user?.id) return 0;
    let h = 0;
    for (let i = 0; i < user.id.length; i++) {
      h = Math.imul(31, h) + user.id.charCodeAt(i) | 0;
    }
    return h >>> 0;
  }, [user?.id]);
  // ===== Ref para o ranchSeed — evita stale closure nos loops de animação =====
  // startRanchAnim/startBattleAnim usam useCallback com deps [] (capturam ranchSeed
  // do primeiro render). Se o usuário logar DEPOIS, o loop continua usando o valor
  // antigo (= 0 = não logado). O ref é atualizado via useEffect e lido dentro do loop.
  const ranchSeedRef = useRef(ranchSeed);
  useEffect(() => { ranchSeedRef.current = ranchSeed; }, [ranchSeed]);

  // ===== Online Save Button (componente inline no title screen) =====
  // Logado: mostra o username em verde (clicar = abre perfil do usuário, não logout direto).
  // Deslogado: mostra "Conectar" (clicar = abre LoginModal).
  const OnlineSaveButton = () => {
    if (user) {
      return (
        <button
          className="rr-btn rr-title-btn"
          onClick={() => setUserProfileOpen(true)}
          title="Ver perfil"
          style={{ borderColor: '#2ecc71', color: '#2ecc71' }}
        >
          <i className="fas fa-cloud mr-2"></i>{user.username}
        </button>
      );
    }
    return (
      <button
        className="rr-btn rr-title-btn"
        onClick={() => setLoginModalOpen(true)}
        title="Entrar / Criar conta"
      >
        <i className="fas fa-cloud-arrow-up mr-2"></i>Conectar
      </button>
    );
  };

  // Toasts
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const toastIdRef = useRef(0);
  const toast = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 2500);
  }, []);

  // Modais
  const [saveModalMode, setSaveModalMode] = useState<'save' | 'load' | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [achievementsOpen, setAchievementsOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialNPC, setTutorialNPC] = useState<string | null>(null);
  const [tutorialSpotlight, setTutorialSpotlight] = useState<{ selectors: string[]; instruction: string } | null>(null);
  const [battleTutorialPhase, setBattleTutorialPhase] = useState(0);
  const [skillPanelOpen, setSkillPanelOpen] = useState(false);

  // Detecta se o painel de skills da batalha está aberto (via MutationObserver)
  useEffect(() => {
    if (gsRef.current.tutorialStep !== 6) { setSkillPanelOpen(false); return; }
    const check = () => setSkillPanelOpen(!!document.querySelector('.rr-mini-backdrop'));
    check();
    const interval = setInterval(check, 100);
    return () => clearInterval(interval);
  });
  const [questsOpen, setQuestsOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  // v0.34: Modal da Guilda — abre pelo botão "Guilda" na cidade.
  const [guildOpen, setGuildOpen] = useState(false);
  // v0.35: Modal do Coliseu — abre pela administração ou calendário.
  const [coliseumModalOpen, setColiseumModalOpen] = useState(false);
  // v0.35: Modal do Portão do Coliseu — abre quando há torneio hoje e o jogador está inscrito.
  const [coliseumGateOpen, setColiseumGateOpen] = useState(false);
  // v0.44.4: modal de ESPECTADOR — torneio do dia visto por quem NÃO está inscrito
  const [spectateTournamentOpen, setSpectateTournamentOpen] = useState(false);
  // v0.16.0: Modal de Inventário — abre pelo botão "Inventario" no rancho.
  const [inventoryOpen, setInventoryOpen] = useState(false);
  // v0.44.7: aba inicial do inventário quando aberto a partir do botão
  //   "Equipar/Trocar" do modal de equipamento — já abre filtrando equipáveis
  //   (amuletos ou catalisadores), sem mostrar consumíveis como opções.
  const [inventoryInitialTab, setInventoryInitialTab] = useState<'equipment' | 'fusion_catalyst' | null>(null);
  // v0.16.1: Modal de Equipamento — abre pelo botão "Equip" no rancho.
  const [equipmentOpen, setEquipmentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [elementTableOpen, setElementTableOpen] = useState(false);
  // LIST-0609-BATCH3: modal de Magias (skills do monstro) — aberto pelo botão "MAGIAS"
  // no painel de stats do rancho.
  const [skillsModalOpen, setSkillsModalOpen] = useState(false);
  const [detailedStatsOpen, setDetailedStatsOpen] = useState(false);
  const [gameSettings, setGameSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
  const [confirmState, setConfirmState] = useState<{ title: string; message: string; confirmLabel: string; cancelLabel: string; onConfirm: () => void; danger: boolean } | null>(null);
  const [eventState, setEventState] = useState<{ event: RanchEvent; effects: EventEffectResult } | null>(null);
  // Modal de resultado de eventos de combate (baú, armadilha, etc)
  const [combatResultModal, setCombatResultModal] = useState<{ title: string; message: string; icon: string; color: string } | null>(null);
  const [weekStartMessage, setWeekStartMessage] = useState<number | null>(null);
  const [routeSelectOpen, setRouteSelectOpen] = useState(false);
  // ===== Task 3: World Map route detail modal =====
  // Rota selecionada no mapa-mundi (clicando num marcador brilhante).
  // Quando != null E mapRouteModalOpen == true, abre o modal de detalhe da rota
  // com um botão "Iniciar Batalha" que dispara startBattle/startRaidBattle.
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [mapRouteModalOpen, setMapRouteModalOpen] = useState(false);
  // Categorias de rotas: colapsáveis por seção (Normal, Elemental, Lendária)
  const [collapsedRouteSections, setCollapsedRouteSections] = useState<Set<string>>(new Set());
  const toggleRouteSection = useCallback((section: string) => {
    setCollapsedRouteSections(prev => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  }, []);
  const [statsExpanded, setStatsExpanded] = useState(true);
  // Toggle de formato de data: 'cumulative' (347D) | 'year' (A2 D47)
  const [dateDisplayMode, setDateDisplayMode] = useState<'cumulative' | 'year'>('cumulative');
  const [battleEventState, setBattleEventState] = useState<CombatEvent | null>(null);
  // Modal de aviso antes de iniciar próxima batalha (vida baixa ou ALFA/BOSS)
  const [battleWarning, setBattleWarning] = useState<{ type: 'low_hp' | 'powerful'; enemyName: string; enemyLevel: number; hpPct: number } | null>(null);
  // Modal da semente de ouro (progresso/colheita)
  const [goldSeedModal, setGoldSeedModal] = useState(false);
  const [levelUpData, setLevelUpData] = useState<LevelUpResult | null>(null);
  // v0.37: Helper que envolve setLevelUpData + SFX + pixelEffects (levelUp)
  const triggerLevelUp = useCallback((result: LevelUpResult) => {
    setLevelUpData(result);
    SFX.levelUp();
    // v0.37: Dispara efeito pixel art de level up
    const canvas = battleCanvasRef.current || ranchCanvasRef.current;
    if (canvas) {
      const r = canvas.getBoundingClientRect();
      pixelEffects.spawn('levelUp', {
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        seed: Date.now() & 0xffff,
        scale: 1.2,
      });
    } else {
      pixelEffects.spawn('levelUp', {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
        seed: Date.now() & 0xffff,
        scale: 1.2,
      });
    }
  }, []);
  const [fusionReveal, setFusionReveal] = useState<Monster | null>(null);
  const [loadWarning, setLoadWarning] = useState<{ from: number; to: number; issues: string[]; data: SaveSlotData } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [achievementPopup, setAchievementPopup] = useState<Achievement | null>(null);
  const achievementPopupQueueRef = useRef<Achievement[]>([]);
  // Aviso de envelhecimento (meia-vida) — dispara uma vez por monstro
  const [agingWarning, setAgingWarning] = useState<string | null>(null);
  // Ref Set de chaves "birthDay-maxLevel-seed" já alertadas (persiste entre re-renders sem salvar)
  const agingWarnedRef = useRef<Set<string>>(new Set());
  // Aviso de ápice (maturidade 30-50%) — dispara uma vez por monstro
  const [apexWarning, setApexWarning] = useState<string | null>(null);
  const apexWarnedRef = useRef<Set<string>>(new Set());
  // Modal de morte do monstro (combate, velhice ou inanição) — substitui ErrorPopup para esses eventos
  const [deathModal, mostrarMorte] = useState<{ name: string; cause: 'battle' | 'oldage' | 'starvation'; age: number; level: number; galleryKey?: string; maxStreak?: number; totalWins?: number } | null>(null);
  // guarda no save quem morreu (as 50 últimas), para o jogo de cartas
  const setDeathModal = useCallback((morte: typeof deathModal) => {
    if (morte) {
      const gs = gsRef.current as any;
      gs.mortos = [...(gs.mortos ?? []), { nome: morte.name, nivel: morte.level, causa: morte.cause, dia: gs.day }].slice(-50);
    }
    mostrarMorte(morte);
  }, []);
  // Modal de aviso de velhice ao carregar save legado (monstro vai morrer no próximo dia)
  const [legacyDeathWarning, setLegacyDeathWarning] = useState<{ name: string; age: number; level: number } | null>(null);
  // ===== Task 9: Sad refusal modal =====
  // Modal exibido quando o monstro se recusa a executar uma ação (comer/treinar)
  // porque está triste. Substitui o toast genérico por um aviso mais explicativo.
  const [sadRefusalModal, setSadRefusalModal] = useState<{ name: string; action: string } | null>(null);
  // ===== Task 10: Malnutrition warning modal =====
  // Aviso exibido quando HP≤1 + fome=0. No próximo dia com fome=0, o monstro morre.
  const [malnutritionWarning, setMalnutritionWarning] = useState<{ name: string } | null>(null);
  // Popup de desafio concluído (diário/semanal/mensal)
  const [questCompletePopup, setQuestCompletePopup] = useState<{ quest: Quest; kind: 'daily' | 'weekly' | 'monthly' } | null>(null);
  const questCompleteQueueRef = useRef<{ quest: Quest; kind: 'daily' | 'weekly' | 'monthly' }[]>([]);

  // Damage numbers (battle)
  const [dmgNumbers, setDmgNumbers] = useState<{ id: number; x: number; y: number; val: number; type: 'player' | 'enemy' | 'miss' | 'heal' | 'crit' }[]>([]);
  const dmgIdRef = useRef(0);

  // Particles (feeding/training)
  const [particles, setParticles] = useState<{ id: number; x: number; y: number; icon: string; color: string; px: number }[]>([]);
  const particleIdRef = useRef(0);

  // Battle shake state
  const [battleShake, setBattleShake] = useState<'player' | 'enemy' | null>(null);

  // Sound toggle state
  const [soundOn, setSoundOn] = useState(true);

  // (hasAutoSave declarado mais acima, junto ao bloco de Save Online)

  // Mini panels
  const [miniPanel, setMiniPanel] = useState<'feeding' | 'training' | null>(null);
  const [miniPanelPos, setMiniPanelPos] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);

  // Summon overlay
  const [summoning, setSummoning] = useState(false);
  const [summonFast, setSummonFast] = useState(false);

  // Fusão overlay
  const [fusing, setFusing] = useState(false);

  // Corações (carinho)
  const [hearts, setHearts] = useState<{ id: number; x: number; y: number; hx: number }[]>([]);
  const heartIdRef = useRef(0);

  // Float stats (números flutuantes)
  const [floatStats, setFloatStats] = useState<{ id: number; x: number; y: number; val: number; color: string; variant?: 'normal' | 'crit' | 'rainbow' }[]>([]);
  const floatIdRef = useRef(0);

  // Refs de canvas
  const runeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ranchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const battleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  // Task: posições dos monstros na tela de batalha (para o sistema de efeitos)
  const battleEffectPositions = useRef({ playerX: 235, playerY: 126, enemyX: 605, enemyY: 126 });
  const { spawnEffect, drawEffects, clearEffects } = useBattleEffects(battleCanvasRef, battleEffectPositions);
  // Task: ref para drawEffects — startBattleAnim é useCallback([]) e captura valor do primeiro render.
  // Usar ref garante que sempre chama a versão atual.
  const drawEffectsRef = useRef(drawEffects);
  drawEffectsRef.current = drawEffects;
  const revealCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const summonParticlesRef = useRef<HTMLCanvasElement | null>(null);
  const fusionRevealCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const freezerCanvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const freezerActiveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  // Task 3: World Map + City canvas refs
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cityCanvasRef = useRef<HTMLCanvasElement | null>(null);
  // v0.35: Canvas do Coliseu.
  const coliseumCanvasRef = useRef<HTMLCanvasElement | null>(null);
  // Task: zoom/drag refs for map (passed to MapScreen, read by startMapAnim)
  const mapZoomRef = useRef(1);
  const mapPanRef = useRef({ x: 0, y: 0 });

  // Rune drawing state
  const runeStrokesRef = useRef<RunePoint[][]>([]);
  const runeCurrentRef = useRef<RunePoint[]>([]);
  const runeDrawingRef = useRef(false);

  // Animation frames
  const animFramesRef = useRef<{ ranch: number | null; battle: number | null; reveal: number | null; summon: number | null; fusion: number | null; map: number | null; city: number | null }>({
    ranch: null,
    battle: null,
    reveal: null,
    summon: null,
    fusion: null,
    map: null,
    city: null,
  });

  // ===== Error handler global =====
  useEffect(() => {
    const handler = (e: ErrorEvent) => {
      const msg = e.message || 'Erro desconhecido';
      // FIX v0.15.0.22: suprime erros de timing do Tone.js v15 (OmniOscillator.start).
      // Esses erros são cosméticos — a música pode glitchear brevemente, mas o jogo
      // continua funcional. Não devem ser exibidos como ErrorPopup ao usuário.
      if (/Start time must be strictly greater|Tone\.js|OmniOscillator/i.test(msg)) {
        console.warn('[RunaRancher] Tone.js timing error (suppressed):', msg);
        return;
      }
      setErrorMsg(msg);
      console.error('[RunaRancher]', e.error || msg);
    };
    const unhandledRejection = (e: PromiseRejectionEvent) => {
      const msg = (e.reason && e.reason.message) || String(e.reason) || 'Erro assincrono';
      if (/Start time must be strictly greater|Tone\.js|OmniOscillator/i.test(msg)) {
        console.warn('[RunaRancher] Tone.js async timing error (suppressed):', msg);
        return;
      }
      setErrorMsg(msg);
      console.error('[RunaRancher] unhandled', e.reason);
    };
    window.addEventListener('error', handler);
    window.addEventListener('unhandledrejection', unhandledRejection);
    return () => {
      window.removeEventListener('error', handler);
      window.removeEventListener('unhandledrejection', unhandledRejection);
    };
  }, []);

  // Safe wrapper for actions that might throw
  const safe = useCallback(<T,>(fn: () => T, errMsg = 'Falha ao executar acao'): T | undefined => {
    try {
      return fn();
    } catch (e: any) {
      const msg = e?.message || errMsg;
      setErrorMsg(`${errMsg}: ${msg}`);
      console.error(e);
      return undefined;
    }
  }, []);

  // ===== Init sound + settings state (client-side only) =====
  useEffect(() => {
    initSoundState();
    setSoundOn(isSoundEnabled());
    gsRef.current.soundEnabled = isSoundEnabled();
    // load settings
    const s = loadSettings();
    setGameSettings(s);
    // apply animations/tooltips classes
    if (!s.animationsEnabled) document.body.classList.add('rr-no-animations');
    if (!s.tooltipsEnabled) document.body.classList.add('rr-no-tooltips');
    // apply audio settings: engine + volumes
    setMusicVolume(s.musicVolume);
    setSfxVolume(s.sfxVolume);
    // Verifica se existe auto-save (só no client — evita hydration mismatch)
    setHasAutoSave(!!readSlot(AUTO_SLOT));
  }, []);

  // ===== Start BGM after first user interaction (browsers block AudioContext) =====
  // Registra click/keydown/touchstart. No primeiro gesto do usuário, dispara a música
  // apropriada à tela atual (normalmente 'title' no início).
  // Task 13: chama unlockMobileAudio() PRIMEIRO (sync, sem await) para desbloquear
  // o AudioContext em iOS/Safari — a chamada sem await preserva o gesture handler.
  useEffect(() => {
    let started = false;
    const startBgm = () => {
      if (started) return;
      started = true;
      // Task 13: desbloqueia AudioContext no gesto do usuário (mobile-friendly).
      // Chamada síncrona fire-and-forget — Tone.start() e ctx.resume() rodam em paralelo.
      unlockMobileAudio();
      const currentScreen = gsRef.current.screen;
      // Só dispara se o som estiver habilitado e ainda não houver trilha tocando
      if (!isSoundEnabled()) return;
      if (Music.currentTrack()) return;
      if (currentScreen === 'title') {
        Music.play('title');
      } else if (currentScreen === 'ranch') {
        const isNight = gsRef.current.day % 8 < 2 || gsRef.current.day % 8 > 6;
        Music.play(ranchTrackFor(gsRef.current.day, gsRef.current.weather, isNight));
      } else if (currentScreen === 'battle') {
        const b = gsRef.current.battle;
        if (b && b.isElementalBoss) Music.play('elemental_boss');
        else if (b && b.isBoss) Music.play('boss');
        else if (b && b.streak >= 3) Music.play('tunnel');
        else Music.play('battle');
      }
      // remove os listeners após o primeiro disparo
      window.removeEventListener('click', startBgm);
      window.removeEventListener('keydown', startBgm);
      window.removeEventListener('touchstart', startBgm);
    };
    window.addEventListener('click', startBgm);
    window.addEventListener('keydown', startBgm);
    window.addEventListener('touchstart', startBgm, { passive: true });
    return () => {
      window.removeEventListener('click', startBgm);
      window.removeEventListener('keydown', startBgm);
      window.removeEventListener('touchstart', startBgm);
    };
  }, []);

  // ===== Task 14: Page visibility listener =====
  // Pausa música + heartbeat loop quando a aba fica oculta (economiza CPU/bateria)
  // e retoma quando a aba volta a ser visível. Importante para mobile — jogos em
  // background continuavam tocando música mesmo com a tela apagada.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        // Aba oculta: pausa música e heartbeat (não para SFX que são one-shot).
        if (Music.isPlaying()) Music.pause();
        stopHeartbeatLoop();
      } else {
        // Aba visível novamente: retoma música se o som estiver habilitado.
        if (isSoundEnabled() && !Music.currentTrack()) {
          const currentScreen = gsRef.current.screen;
          if (currentScreen === 'title') Music.play('title');
          else if (currentScreen === 'ranch') {
            const isNight = gsRef.current.day % 8 < 2 || gsRef.current.day % 8 > 6;
            Music.play(ranchTrackFor(gsRef.current.day, gsRef.current.weather, isNight));
          } else if (currentScreen === 'battle') {
            const b = gsRef.current.battle;
            if (b && b.isElementalBoss) Music.play('elemental_boss');
            else if (b && b.isBoss) Music.play('boss');
            else if (b && b.streak >= 3) Music.play('tunnel');
            else Music.play('battle');
          }
        } else if (isSoundEnabled() && Music.currentTrack()) {
          // Já tinha track definida mas estava pausada — retoma.
          Music.resume();
        }
        // Retoma o heartbeat/vignette reavaliando a vida (v0.45 — fix PVP beep na
        // revanche): delega ao updateVignettes, que só liga o beep com vida
        // baixa (HP < 30% do máximo). Antes chamava startHeartbeatLoop às cegas
        // ao focar a aba — o beep ligava até em batalha com HP cheio.
        if (isSoundEnabled() && gsRef.current.monster) {
          updateVignettes();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // ===== Settings change handler =====
  const handleSettingChange = useCallback((key: string, value: boolean | number | string) => {
    let updated: GameSettings;
    if (key === 'musicVolume') {
      const v = Math.max(0, Math.min(1, value as number));
      updated = setSetting('musicVolume', v);
      setMusicVolume(v);
    } else if (key === 'sfxVolume') {
      const v = Math.max(0, Math.min(1, value as number));
      updated = setSetting('sfxVolume', v);
      setSfxVolume(v);
      // feedback: toca um clique para o usuário ouvir o novo volume de SFX
      if (isSoundEnabled() && v > 0) SFX.click();
    } else {
      // toggles booleanos
      updated = updateSetting(key as keyof GameSettings, value as boolean);
      if (key === 'soundEnabled') {
        setSoundOn(value as boolean);
        gsRef.current.soundEnabled = value as boolean;
        if (value) {
          SFX.click();
          // Retoma a música conforme a tela atual
          const currentScreen = gsRef.current.screen;
          if (currentScreen === 'title') Music.play('title');
          else if (currentScreen === 'ranch') {
            const isNight = gsRef.current.day % 8 < 2 || gsRef.current.day % 8 > 6;
            Music.play(ranchTrackFor(gsRef.current.day, gsRef.current.weather, isNight));
          } else if (currentScreen === 'battle') {
            const b = gsRef.current.battle;
            if (b && b.isElementalBoss) Music.play('elemental_boss');
            else if (b && b.isBoss) Music.play('boss');
            else if (b && b.streak >= 3) Music.play('tunnel');
            else Music.play('battle');
          }
        } else {
          // Silencia tudo quando muta: SFX + música
          Music.stop();
          stopHeartbeatLoop();
        }
      }
    }
    setGameSettings(updated);
    if (key === 'animationsEnabled') {
      if (value) document.body.classList.remove('rr-no-animations');
      else document.body.classList.add('rr-no-animations');
    }
    if (key === 'tooltipsEnabled') {
      if (value) document.body.classList.remove('rr-no-tooltips');
      else document.body.classList.add('rr-no-tooltips');
    }
    rerender();
  }, [rerender]);

  // ===== Sound toggle =====
  const toggleSoundState = useCallback(() => {
    const next = toggleSound();
    setSoundOn(next);
    gsRef.current.soundEnabled = next;
    if (next) {
      // Task 13: desbloqueia AudioContext no gesto do usuário (mobile-friendly).
      // Sync (sem await) — preserva o gesture handler em iOS/Safari.
      unlockMobileAudio();
      // Retoma música conforme a tela atual
      const currentScreen = gsRef.current.screen;
      if (currentScreen === 'title') Music.play('title');
      else if (currentScreen === 'ranch') {
        const isNight = gsRef.current.day % 8 < 2 || gsRef.current.day % 8 > 6;
        Music.play(ranchTrackFor(gsRef.current.day, gsRef.current.weather, isNight));
      } else if (currentScreen === 'battle') {
        const b = gsRef.current.battle;
        if (b && b.isElementalBoss) Music.play('elemental_boss');
        else if (b && b.isBoss) Music.play('boss');
        else if (b && b.streak >= 3) Music.play('tunnel');
        else Music.play('battle');
      }
    } else {
      // Mute: silencia SFX + música
      Music.stop();
      stopHeartbeatLoop();
    }
    rerender();
  }, [rerender]);

  // ===== Achievement checker: roda após mutações de estado =====
  const checkAndUnlockAchievements = useCallback(() => {
    const gs = gsRef.current;
    if ((gs.tutorialStep ?? -1) > 0) { achievementPopupQueueRef.current = []; return; }
    const m = gs.monster;
    // Task 2A: calcula o conjunto de elementos já invocados/fundidos a partir
    // das chaves da galeria. Formato das chaves:
    //   - "<element>_<form>" (ex.: "ignis_0", "aqua_2") — 1 elemento
    //   - "fx_<e1>_<e2>"     (ex.: "fx_aqua_lux")       — 2 elementos (fusão exclusiva)
    const summonedElements = new Set<string>();
    for (const key of gs.gallery) {
      if (key.startsWith('fx_')) {
        const parts = key.split('_'); // ['fx', e1, e2]
        if (parts.length === 3) {
          summonedElements.add(parts[1]);
          summonedElements.add(parts[2]);
        }
      } else if (key.startsWith('boss_')) {
        // Chaves de boss: boss_<element> (ex.: boss_ignis). Conta para o elemento.
        const parts = key.split('_');
        if (parts.length === 2) summonedElements.add(parts[1]);
      } else {
        const parts = key.split('_');
        if (parts.length >= 1 && parts[0]) summonedElements.add(parts[0]);
      }
    }
    const ctx: AchievementContext = {
      unlocked: gs.achievements,
      streak: gs.battleStreak,
      monsterLevel: m ? m.level : 0,
      monsterMaxLevel: m ? m.maxLevel : 0,
      gallerySize: gs.gallery.size,
      gold: gs.gold,
      day: gs.day,
      totalWins: gs.totalWins,
      totalSummons: gs.totalSummons,
      totalFusions: gs.totalFusions,
      monsterRarity: m?.rarity,
      hasFusedExclusive: gs.hasFusedExclusive,
      hasFusedLegendary: gs.hasFusedLegendary,
      hasDied: gs.hasDied,
      hasPetted: gs.hasPetted,
      hasCryoed: gs.hasCryoed,
      // Idade do monstro ativo em dias ATIVOS (sem contar CRYO) — para milestones age_30/50/100.
      monsterAgeDays: m ? monsterAge(m, gs.day) : 0,
      // ===== Task 2A — novos campos =====
      alphaKills: gs.alphaKills ?? 0,
      freezerSize: gs.freezer?.length ?? 0,
      summonedElements,
      // ===== Novas conquistas 0609 =====
      monsterAttack: m?.attack,
      monsterDefense: m?.defense,
      monsterSpeed: m?.speed,
      monsterMagic: m?.magic,
      monsterMaxAttack: m?.maxAttack,
      monsterMaxDefense: m?.maxDefense,
      monsterMaxSpeed: m?.maxSpeed,
      monsterMaxMagic: m?.maxMagic,
      monsterMaxHp: m?.maxHp,
      monsterIsShiny: m?.shiny === true,
      monsterGeneration: m?.generation,
      battleStreak: gs.battleStreak,
      // v0.46: recorde PvP POR MONSTRO — conquista de amistosos lê o monstro ativo
      pvpWins: m?.pvpWins ?? 0,
      // ===== v0.16.9: Novos campos para conquistas de inventário =====
      equipmentCount: (() => {
        if (!gs.inventory?.equipments) return 0;
        return gs.inventory.equipments.filter(e => {
          const def = getItemDef(e.itemId);
          return def && def.category === 'equipment';
        }).length;
      })(),
      catalystCount: (() => {
        if (!gs.inventory?.equipments) return 0;
        return gs.inventory.equipments.filter(e => {
          const def = getItemDef(e.itemId);
          return def && def.category === 'fusion_catalyst';
        }).length;
      })(),
      totalItemCount: (() => {
        if (!gs.inventory) return 0;
        const stackable = Object.values(gs.inventory.stackable || {}).reduce((a: number, b) => a + (b as number), 0);
        return stackable + (gs.inventory.equipments?.length || 0);
      })(),
    };
    const result = checkAchievements(ctx);
    if (result.newlyUnlocked.length > 0) {
      // enfileira e mostra um por vez
      achievementPopupQueueRef.current.push(...result.newlyUnlocked);
      if (!achievementPopup) {
        const next = achievementPopupQueueRef.current.shift();
        if (next) {
          setAchievementPopup(next);
          SFX.achievement();
        }
      }
      rerender();
    }
  }, [achievementPopup, rerender]);

  // ===== Fecha popup de conquista e mostra próximo da fila =====
  const closeAchievementPopup = useCallback(() => {
    setAchievementPopup(null);
    setTimeout(() => {
      const next = achievementPopupQueueRef.current.shift();
      if (next) {
        setAchievementPopup(next);
        SFX.achievement();
      }
    }, 300);
  }, []);

  // ===== Abre modal de Conquistas E limpa notificação popup (0809 fix) =====
  // Quando o usuário abre a janela de conquistas, a notificação flutuante
  // (achievementPopup) e a fila devem ser limpas — não faz sentido continuar
  // chamando atenção após o usuário já estar vendo as conquistas.
  // Também marca as conquistas como "vistas" (badge some do botão).
  const openAchievementsModal = useCallback(() => {
    setAchievementsOpen(true);
    setAchievementPopup(null);
    achievementPopupQueueRef.current = [];
    // NOTA: seenAchievements NÃO é atualizado aqui — o glowing deve permanecer
    // visível enquanto o usuário navega no modal. Só marca como visto ao FECHAR.
    gsRef.current.lastSeenAchievementsCount = gsRef.current.achievements.size;
    rerender();
  }, [rerender]);

  // ===== Wrapper que respeita o parâmetro boolean (abre com true, fecha com false) =====
  // Necessário porque RanchScreen chama setAchievementsOpen(false) ao sair para o menu.
  // Deve ser declarado DEPOIS de openAchievementsModal para evitar TDZ error.
  const setAchievementsOpenWrapper = useCallback((open: boolean) => {
    if (open) {
      openAchievementsModal();
    } else {
      setAchievementsOpen(false);
    }
  }, [openAchievementsModal]);

  // ===== unlockAchievement: dispara conquista por evento (não por estado) =====
  // Usado por momentos de gameplay (morte por velhice, overkill, defesa salvadora, etc.)
  // que não se encaixam no checkAchievements baseado em ctx. Idempotente: se já
  // desbloqueada, é no-op. Enfileira popup + toca som, como checkAndUnlockAchievements.
  const unlockAchievement = useCallback((id: string) => {
    const gs = gsRef.current;
    if ((gs.tutorialStep ?? -1) > 0) { achievementPopupQueueRef.current = []; setAchievementPopup(null); return; }
    if (gs.achievements.has(id)) return;
    const meta = ACHIEVEMENTS.find((a) => a.id === id);
    if (!meta) return; // id inválido — silently skip
    gs.achievements.add(id);
    achievementPopupQueueRef.current.push(meta);
    if (!achievementPopup) {
      const next = achievementPopupQueueRef.current.shift();
      if (next) {
        setAchievementPopup(next);
        SFX.achievement();
      }
    }
    rerender();
  }, [achievementPopup, rerender]);

  // ===== Quest functions moved after addToast declaration =====

  // ===== Damage number spawner (battle) =====
  // Damage numbers are rendered exclusively via the DOM-based `dmgNumbers` state
  // (RED for damage — `.rr-dmg-float.rr-dmg-player`/`.rr-dmg-enemy`).
  // Previously a second pixel-art `damageNumber` was also spawned through
  // `pixelEffects.spawn('damageNumber', ...)` — that produced a duplicate
  // floating number (white for enemy damage) stacked on top of the DOM one.
  // The duplicate has been removed; only the RED DOM number remains.
  // Heal still triggers a separate pixel-art sparkle effect (different visual).
  const spawnDmgNumber = useCallback((val: number, type: 'player' | 'enemy' | 'miss' | 'heal' | 'crit', side: 'player' | 'enemy') => {
    const canvas = battleCanvasRef.current;
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    const x = side === 'player' ? r.left + r.width * 0.28 : r.left + r.width * 0.72;
    const y = r.top + r.height * 0.4 + (Math.random() - 0.5) * 40;
    const id = ++dmgIdRef.current;
    setDmgNumbers((prev) => [...prev, { id, x, y, val, type }]);
    setTimeout(() => setDmgNumbers((prev) => prev.filter((d) => d.id !== id)), 1200);
    // Heal dispara um efeito pixel art de sparkles verde (visual distinto do
    // número flutuante DOM). Dano NÃO dispara pixelEffects — apenas o número
    // DOM vermelho (evita duplicação branca+vermelha reportada no bug).
    if (type === 'heal') {
      pixelEffects.spawn('heal', { x, y: y + 20, seed: id, scale: 0.8, palette: ['#1a5c1a', '#2ecc71', '#aaffaa'] });
    }
  }, []);

  // ===== Particle spawner (feeding/training/pet) =====
  const spawnParticles = useCallback((icon: string, color: string, count: number, x?: number, y?: number) => {
    let cx = x, cy = y;
    if (cx == null || cy == null) {
      const c = ranchCanvasRef.current;
      if (c) {
        const r = c.getBoundingClientRect();
        cx = r.left + r.width / 2;
        cy = r.top + r.height * 0.5;
      } else {
        cx = window.innerWidth / 2;
        cy = window.innerHeight / 2;
      }
    }
    for (let i = 0; i < count; i++) {
      const id = ++particleIdRef.current;
      const px = (Math.random() - 0.5) * 100;
      const ox = (Math.random() - 0.5) * 40;
      const oy = (Math.random() - 0.5) * 30;
      setTimeout(() => {
        setParticles((prev) => [...prev, { id, x: cx! + ox, y: cy! + oy, icon, color, px }]);
        setTimeout(() => setParticles((prev) => prev.filter((p) => p.id !== id)), 1500);
      }, i * 80);
    }
  }, []);

  // ===== v0.44.5: popup comemorativo de LENDÁRIO =====
  // Reaproveita a MESMA fila/visual do popup de conquistas (o "modal comemorativo"
  // do Cromático), mas NÃO é conquista: nunca entra em gs.achievements — dispara
  // TODA vez que um monstro Lendário desperta (invocação ou fusão).
  const LEGENDARY_CELEBRATION: Achievement = {
    id: '_legendary_celebration',
    name: 'Uma Lenda Desperta!',
    description: 'Um monstro Lendario surgiu diante de voce.',
    icon: 'fa-crown',
    color: '#ffd700',
  };
  const celebrateLegendary = useCallback(() => {
    achievementPopupQueueRef.current.push(LEGENDARY_CELEBRATION);
    if (!achievementPopup) {
      const next = achievementPopupQueueRef.current.shift();
      if (next) {
        setAchievementPopup(next);
        SFX.achievement();
      }
    }
    spawnParticles('fa-crown', '#ffd700', 10);
  }, [achievementPopup, spawnParticles]);

  // ===== Battle shake trigger =====
  // v0.37: Agora também dispara pixelEffects (screenShake) se habilitado.
  const strikeRef = useRef<Strike | null>(null);
  const triggerShake = useCallback((side: 'player' | 'enemy') => {
    strikeRef.current = { victim: side, at: performance.now() };
    setBattleShake(side);
    setTimeout(() => setBattleShake(null), 350);
    // v0.37: Dispara tremor de tela pixel art
    const canvas = battleCanvasRef.current;
    if (canvas) {
      const r = canvas.getBoundingClientRect();
      pixelEffects.spawn('screenShake', {
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        intensity: side === 'player' ? 10 : 6,
        seed: Date.now() & 0xffff,
      });
    }
  }, []);

  // ===== Vignettes + Animation loops (declarados antes de showScreen para evitar TDZ) =====
  const updateVignettes = useCallback(() => {
    const m = gsRef.current.monster;
    const b = gsRef.current.battle;
    const screen = gsRef.current.screen;
    document.body.classList.remove('rr-vignette-red', 'rr-vignette-dark');
    // Vinhetas/heartbeat só ativos nas telas de rancho e batalha.
    // Na tela de título (menu principal) ou outras telas, sempre desliga.
    if (!m || (screen !== 'ranch' && screen !== 'battle')) {
      stopHeartbeatLoop();
      return;
    }
    const currentHp = (b && screen === 'battle') ? b.player.hp : m.hp;
    const isLow = currentHp < m.maxHp * 0.3;
    if (isLow) {
      document.body.classList.add('rr-vignette-red');
      startHeartbeatLoop();
    } else {
      stopHeartbeatLoop();
    }
    if (m.energy < 15 || m.happiness < 15) document.body.classList.add('rr-vignette-dark');
  }, []);

  const startRanchAnim = useCallback(() => {
    const canvas = ranchCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // ===== Detecção de flash de raio (clima de chuva) =====
    // O flash visual é desenhado em drawRanchEnv com base no tempo (lightningPhase).
    // Aqui detectamos quando um NOVO ciclo de raio começa (phase volta perto de 0)
    // e agendamos o som de trovão ~1s depois (luz viaja mais rápido que som).
    // Relâmpago: cycle ~17.14s (12 / 0.7). Flash dura ~0.30s no início do ciclo.
    let lastLightningCycle = -1;
    const loop = () => {
      const gs = gsRef.current;
      if (gs.screen !== 'ranch') {
        animFramesRef.current.ranch = null;
        return;
      }
      const t = performance.now() / 1000;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      drawRanchEnv(ctx, w, h, t, gs.day, gs.weather, getSeason(gs.day).id, ranchSeedRef.current, Array.isArray(gs.rainbowBlessedStats) && gs.rainbowBlessedStats.length > 0);
      // ===== Trovão: detecta novo flash de raio e agenda som 1s depois =====
      if (gs.weather === 'rain') {
        const lightningPhase = (t * 0.7) % 12; // mesmo cálculo do drawRanchEnv
        const currentCycle = Math.floor((t * 0.7) / 12); // índice do ciclo atual
        // Flash começa quando phase volta para ~0 (início de novo ciclo)
        if (lightningPhase < 0.1 && currentCycle !== lastLightningCycle) {
          lastLightningCycle = currentCycle;
          // Agenda trovão 1 segundo após o flash (atraso realista)
          SFX.thunder(1.0);
        }
      } else {
        // Reset quando não está chovendo (próxima chuva dispara trovão imediatamente)
        lastLightningCycle = -1;
      }
      if (gs.monster) {
        const isHappy = performance.now() < gs.happyHopUntil;
        drawMonster(ctx, gs.monster, w / 2, h * 0.55 + 20, ranchScale(gs.monster, gs.day), t, { happy: isHappy });
      }
      // ===== Semente de Ouro: desenha no canto inferior ESQUERDO do canvas =====
      // v0.40: Movida da direita para a esquerda + 50% maior.
      if (gs.goldSeedPlantDay >= 0) {
        const seedAge = gs.day - gs.goldSeedPlantDay;
        const growProgress = Math.min(1, seedAge / 5); // 0 a 1
        // v0.40: Posição movida para a esquerda (antes: w - 35; agora: 35)
        const sx = 35;
        const sy = h - 60;
        // v0.40: Escala 50% maior
        const SEED_SCALE = 1.5;
        ctx.save();
        ctx.scale(SEED_SCALE, SEED_SCALE);
        // Ajusta sx/sy pelo scale (compensa para manter a posição visual)
        const sxs = sx / SEED_SCALE;
        const sys = sy / SEED_SCALE;
        // Brilho dourado ao redor
        const glow = ctx.createRadialGradient(sxs, sys, 2, sxs, sys, 25 + growProgress * 10);
        glow.addColorStop(0, `rgba(240,192,64,${0.3 + growProgress * 0.3})`);
        glow.addColorStop(1, 'rgba(240,192,64,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(sxs - 40, sys - 40, 80, 80);
        // Caule verde (cresce com o progresso)
        ctx.strokeStyle = '#2ecc71';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sxs, sys);
        ctx.lineTo(sxs, sys - 15 * growProgress - 5);
        ctx.stroke();
        // Folhas
        if (growProgress > 0.2) {
          ctx.fillStyle = '#27ae60';
          ctx.beginPath();
          ctx.ellipse(sxs - 6, sys - 10 * growProgress, 5, 3, -0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(sxs + 6, sys - 12 * growProgress, 5, 3, 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        // Semente (início) → botão → flor dourada (pronta)
        if (growProgress < 0.2) {
          // Semente pequena
          ctx.fillStyle = '#8B4513';
          ctx.beginPath();
          ctx.arc(sxs, sys - 2, 4, 0, Math.PI * 2);
          ctx.fill();
        } else if (growProgress < 1) {
          // Botão dourado crescendo
          const budSize = 3 + growProgress * 5;
          ctx.fillStyle = '#f0c040';
          ctx.beginPath();
          ctx.arc(sxs, sys - 15 * growProgress - 5, budSize, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Flor dourada completa (pronta para colher!) — pulsante
          const pulse = 1 + Math.sin(t * 3) * 0.1;
          const flowerSize = 10 * pulse;
          // Pétalas
          ctx.fillStyle = '#f0c040';
          for (let p = 0; p < 6; p++) {
            const angle = (p / 6) * Math.PI * 2;
            const px = sxs + Math.cos(angle) * flowerSize * 0.8;
            const py = sys - 20 + Math.sin(angle) * flowerSize * 0.8;
            ctx.beginPath();
            ctx.ellipse(px, py, 5, 3, angle, 0, Math.PI * 2);
            ctx.fill();
          }
          // Centro
          ctx.fillStyle = '#d4a017';
          ctx.beginPath();
          ctx.arc(sxs, sys - 20, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      animFramesRef.current.ranch = requestAnimationFrame(loop);
    };
    animFramesRef.current.ranch = requestAnimationFrame(loop);
  }, []);

  const startBattleAnim = useCallback(() => {
    const canvas = battleCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const loop = () => {
      const gs = gsRef.current;
      if (gs.screen !== 'battle') {
        animFramesRef.current.battle = null;
        return;
      }
      const b = gs.battle;
      if (!b) {
        animFramesRef.current.battle = null;
        return;
      }
      const t = performance.now() / 1000;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      // Wild visit: usa o background do rancho (com sol na posição do dia) em vez do battle env
      // v0.39: Coliseu usa arena dedicada (arena redonda + arquibancada + céu com clima)
      // v0.40: PvP também usa a arena do coliseu (afinal é lá que inicia o MP)
      if (b.isWildVisit) {
        drawRanchEnv(ctx, w, h, t, gsRef.current.day, gsRef.current.weather, getSeason(gsRef.current.day).id, ranchSeedRef.current, Array.isArray(gsRef.current.rainbowBlessedStats) && gsRef.current.rainbowBlessedStats.length > 0);
      } else if (b.isColiseum || b.isPvP) {
        drawColiseumArena(ctx, w, h, t, gsRef.current.day, gsRef.current.weather);
      } else {
        drawBattleScenery(ctx, w, h, b.scenery ?? gET(b.enemy), t);
      }
      const enemyDraw: Monster = {
        name: b.enemy.name,
        element: b.enemy.element,
        bodyElement: b.enemy.bodyElement,
        colorElement: b.enemy.colorElement,
        fusionData: b.enemy.fusionData,
        form: b.enemy.form,
        level: b.enemy.level,
        maxHp: b.enemy.maxHp,
        hp: b.enemy.hp,
        attack: b.enemy.attack,
        defense: b.enemy.defense,
        speed: b.enemy.speed,
        magic: b.enemy.magic,
        defending: b.enemy.defending,
        exp: 0,
        expNext: 0,
        hunger: 0,
        happiness: 0,
        energy: 0,
        maxLevel: 1,
        birthDay: 0,
        lastPetDay: 0,
        seed: 0,
      };
      // Bosses são desenhados maiores para dar ênfase (scale 0.95 vs 0.65 normal)
      const enemyScale = battleEnemyScale(b.enemy);
      const playerScale = battlePlayerScale(b.player.monster, gs.day);
      const now = performance.now();
      const enemyX = BATTLE_SPOT.enemyX + strikeOffset(strikeRef.current, 'enemy', now);
      const playerX = BATTLE_SPOT.playerX + strikeOffset(strikeRef.current, 'player', now);
      drawContactShadow(ctx, enemyX, battleFootY(enemyScale), enemyScale);
      if (b.player.monster) drawContactShadow(ctx, playerX, battleFootY(playerScale), playerScale);
      drawMonster(ctx, enemyDraw, enemyX, BATTLE_SPOT.y, enemyScale, t);
      if (b.player.monster) drawMonster(ctx, b.player.monster, playerX, BATTLE_SPOT.y, playerScale, t);
      // Task: atualizar posições dos monstros para o sistema de efeitos
      battleEffectPositions.current.playerX = playerX;
      battleEffectPositions.current.playerY = BATTLE_SPOT.y;
      battleEffectPositions.current.enemyX = enemyX;
      battleEffectPositions.current.enemyY = BATTLE_SPOT.y;
      // Task: desenhar efeitos de combate (partículas, flashes, etc.)
      drawEffectsRef.current(ctx, t);
      animFramesRef.current.battle = requestAnimationFrame(loop);
    };
    animFramesRef.current.battle = requestAnimationFrame(loop);
  }, []);

  const startRevealAnim = useCallback(() => {
    const canvas = revealCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const loop = () => {
      const gs = gsRef.current;
      if (gs.screen !== 'reveal') {
        animFramesRef.current.reveal = null;
        return;
      }
      const t = performance.now() / 1000;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      if (gs.monster) {
        drawBattleScenery(ctx, w, h, gET(gs.monster), t);
        drawContactShadow(ctx, w / 2, h / 2 + 62, SCALE.SUMMON);
        drawMonster(ctx, gs.monster, w / 2, h / 2 + 20, SCALE.SUMMON, t);
      }
      animFramesRef.current.reveal = requestAnimationFrame(loop);
    };
    animFramesRef.current.reveal = requestAnimationFrame(loop);
  }, []);

  const startFreezerAnim = useCallback(() => {
    const loop = () => {
      const gs = gsRef.current;
      if (gs.screen !== 'fusion') {
        animFramesRef.current.fusion = null;
        return;
      }
      const t = performance.now() / 1000;
      // active monster
      if (gs.monster && freezerActiveCanvasRef.current) {
        const c = freezerActiveCanvasRef.current;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, c.width, c.height);
          drawMonster(ctx, gs.monster, 40, 45, 0.45, t);
        }
      }
      // slots — clear all 6, then draw only occupied
      for (let i = 0; i < 6; i++) {
        const c = freezerCanvasRefs.current[i];
        if (c) {
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, c.width, c.height);
            if (i < gs.freezer.length && gs.freezer[i]) {
              drawMonster(ctx, gs.freezer[i], 32, 36, 0.35, t);
            }
          }
        }
      }
      animFramesRef.current.fusion = requestAnimationFrame(loop);
    };
    animFramesRef.current.fusion = requestAnimationFrame(loop);
  }, []);

  // ===== Task 3: World Map animation loop =====
  // Desenha o mapa-mundi (ilha + biomas + rotas + caminhos tracejados).
  // Loop rAF simples — cancelado em showScreen quando outra tela é ativada.
  const startMapAnim = useCallback(() => {
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const loop = () => {
      const gs = gsRef.current;
      if (gs.screen !== 'map') {
        animFramesRef.current.map = null;
        return;
      }
      const t = performance.now() / 1000;
      const w = canvas.width;
      const h = canvas.height;
      // Task: desenhar o oceano SEMPRE (preenche todo o canvas, mesmo com pan/zoom).
      // Isso evita "void" quando o pan move o conteúdo para fora da viewport.
      // O oceano é desenhado SEM transformação, depois o resto do mapa COM transformação.
      const oceanGrad = ctx.createLinearGradient(0, 0, 0, h);
      oceanGrad.addColorStop(0, '#1a3a5c');
      oceanGrad.addColorStop(0.5, '#2a5a8c');
      oceanGrad.addColorStop(1, '#1a3a5c');
      ctx.fillStyle = oceanGrad;
      ctx.fillRect(0, 0, w, h);
      // Ondas do oceano (também sem transformação)
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.strokeStyle = '#7ec8e3';
      ctx.lineWidth = 1.5;
      for (let y = 0; y < h; y += 24) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 8) {
          const yy = y + Math.sin((x * 0.04) + t * 1.2 + y * 0.1) * 2;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      ctx.restore();
      // Agora aplicar zoom + pan para o resto do conteúdo (ilha, biomas, etc.)
      const zoom = mapZoomRef.current;
      const panDisplay = mapPanRef.current;
      ctx.save();
      if (zoom !== 1 || panDisplay.x !== 0 || panDisplay.y !== 0) {
        const rect = canvas.getBoundingClientRect();
        const displayToCanvas = rect.width > 0 ? canvas.width / rect.width : 1;
        const panX = panDisplay.x * displayToCanvas;
        const panY = panDisplay.y * displayToCanvas;
        ctx.translate(w / 2 + panX, h / 2 + panY);
        ctx.scale(zoom, zoom);
        ctx.translate(-w / 2, -h / 2);
      }
      // Task: seed ESTÁVEL — mesma lógica que getAvailableMapRoutes. Se monster existe
      // e tem seed numérico, usa ele; senão usa gs.day. Evita oscilação de posições.
      const ranchSeed = (gs.monster && typeof gs.monster.seed === 'number') ? gs.monster.seed : (gs.day || 1);
      drawWorldMap(ctx, w, h, t, gs, getSeason(gs.day), ranchSeed);
      ctx.restore();
      animFramesRef.current.map = requestAnimationFrame(loop);
    };
    animFramesRef.current.map = requestAnimationFrame(loop);
  }, []);

  // ===== Task 3: City animation loop =====
  // Desenha a cena de cidade (rua, loja, guilda, monstro, NPC, decoração sazonal).
  const startCityAnim = useCallback(() => {
    const canvas = cityCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const loop = () => {
      const gs = gsRef.current;
      if (gs.screen !== 'city') {
        animFramesRef.current.city = null;
        return;
      }
      const t = performance.now() / 1000;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      drawCity(ctx, w, h, t, gs, getSeason(gs.day));
      animFramesRef.current.city = requestAnimationFrame(loop);
    };
    animFramesRef.current.city = requestAnimationFrame(loop);
  }, []);

  // ===== Atualiza a música do rancho conforme dia/noite/clima/estação =====
  const refreshRanchMusic = useCallback(() => {
    if (gsRef.current.screen !== 'ranch') return;
    const isNight = gsRef.current.day % 8 < 2 || gsRef.current.day % 8 > 6;
    // Clima de chuva (Task 11) tem prioridade sobre dia/noite; estação
    // (Task 0809-20) seleciona o conjunto de melodias apropriado.
    const desired = ranchTrackFor(gsRef.current.day, gsRef.current.weather, isNight);
    if (Music.currentTrack() !== desired) {
      Music.play(desired);
    }
  }, []);

  // ===== Show screen =====
  const showScreen = useCallback(
    (id: string) => {
      // cancela animações ativas
      const frames = animFramesRef.current;
      if (frames.ranch) { cancelAnimationFrame(frames.ranch); frames.ranch = null; }
      if (frames.battle) { cancelAnimationFrame(frames.battle); frames.battle = null; }
      if (frames.reveal) { cancelAnimationFrame(frames.reveal); frames.reveal = null; }
      if (frames.fusion) { cancelAnimationFrame(frames.fusion); frames.fusion = null; }
      if (frames.map) { cancelAnimationFrame(frames.map); frames.map = null; }
      if (frames.city) { cancelAnimationFrame(frames.city); frames.city = null; }
      gsRef.current.screen = id;
      if (id !== 'fusion') gsRef.current.freezerSel = [];
      // inicializa quests diárias, semanais e mensais ao entrar no rancho
      if (id === 'ranch') {
        gsRef.current.dailyQuests = maybeResetQuests(gsRef.current.dailyQuests, gsRef.current.day);
        gsRef.current.weeklyQuests = maybeResetWeeklyQuests(gsRef.current.weeklyQuests, gsRef.current.day);
        gsRef.current.monthlyQuests = maybeResetMonthlyQuests(gsRef.current.monthlyQuests, gsRef.current.day);
      }
      // v0.41: verifica expiração da masmorra ao entrar no rancho/mapa (o dia
      // avança ao voltar de batalha para o rancho). Se expirou (30 dias), remove.
      if ((id === 'ranch' || id === 'map') && gsRef.current.dungeon) {
        const expired = checkDungeonExpiry(gsRef.current.dungeon, gsRef.current.day);
        if (!expired) {
          gsRef.current.dungeon = undefined;
          addToast('A masmorra expirou e desapareceu do mapa.', 'info');
          autoSave();
        }
      }
      // ===== Música de fundo (BGM) =====
      // A música só para/troca quando outra trilha precisa tocar.
      // Telas intermediárias (summon, reveal, fusion) mantêm a música atual tocando.
      // Task 3: Mapa e Cidade reutilizam a música do rancho (calma/exploração).
      // v0.44.4: o COLISEU também usa a trilha calma — antes a música de BATALHA
      //   continuava tocando lá após o fim de um duelo/torneio (ninguém a parava).
      const gsMusic = gsRef.current;
      if (id === 'ranch' || id === 'map' || id === 'city' || id === 'coliseum') {
        const isNight = gsMusic.day % 8 < 2 || gsMusic.day % 8 > 6;
        // Clima de chuva (Task 11) tem prioridade sobre dia/noite; estação
        // (Task 0809-20) seleciona o conjunto de melodias apropriado.
        Music.play(ranchTrackFor(gsMusic.day, gsMusic.weather, isNight));
      } else if (id === 'battle') {
        const b = gsMusic.battle;
        if (b && b.isElementalBoss) {
          Music.play('elemental_boss');
        } else if (b && b.isBoss) {
          Music.play('boss');
        } else if (b && b.streak >= 3) {
          Music.play('tunnel');
        } else {
          Music.play('battle');
        }
      } else if (id === 'title') {
        Music.play('title');
      }
      rerender();
      // dispara animação apropriada no próximo frame
      requestAnimationFrame(() => {
        if (id === 'ranch') startRanchAnim();
        if (id === 'battle') startBattleAnim();
        if (id === 'reveal') startRevealAnim();
        if (id === 'fusion') startFreezerAnim();
        if (id === 'map') startMapAnim();
        if (id === 'city') startCityAnim();
      });
      // vignettes
      updateVignettes();
    },
    [rerender, updateVignettes, startRanchAnim, startBattleAnim, startRevealAnim, startFreezerAnim, startMapAnim, startCityAnim],
  );

  // ===== Tutorial interativo logic =====
  const triggerWildVisit = useCallback(() => {
    const gs = gsRef.current; const m = gs.monster; if (!m) return;
    const wildEvent = RANCH_EVENTS.find(e => e.type === 'wild_visit'); if (!wildEvent) return;
    const effects = applyEventEffect(wildEvent, m.maxHp, m.expNext, m.exp);
    setEventState({ event: wildEvent, effects }); SFX.click();
  }, []);

  const advanceTutorialStep = useCallback(() => {
    const step = gsRef.current.tutorialStep;
    setTutorialNPC(null); setTutorialSpotlight(null);
    const nextStep = step + 1;
    if (nextStep > TUTORIAL_STEPS.length) {
      // Tutorial concluído — tutorialStep = -1 (não-tutorial).
      // v0.16.1: chama checkAndUnlockAchievements() para liberar conquistas que
      // foram acumuladas durante o tutorial (primeira invocação, etc.).
      // Antes, o jogador precisava fazer uma ação no rancho para disparar a checagem.
      gsRef.current.tutorialStep = -1;
      // Defer para o próximo tick para garantir que o estado foi commitado
      setTimeout(() => checkAndUnlockAchievements(), 0);
    }
    else {
      gsRef.current.tutorialStep = nextStep;
      // Quando avança para step 8 (Invocar), zera estatísticas ANTES da invocação
      // para que a primeira invocação real seja contabilizada corretamente.
      if (nextStep === 8) {
        gsRef.current.wins = 0;
        gsRef.current.totalWins = 0;
        gsRef.current.totalSummons = 0;
        gsRef.current.summonWeek = -1;
        gsRef.current.summonUses = 0;
        gsRef.current.totalFusions = 0;
        gsRef.current.maxStreak = 0;
        gsRef.current.battleStreak = 0;
        gsRef.current.battleHistory = [];
        gsRef.current.treatCount = 0;
        gsRef.current.alphaKills = 0;
        achievementPopupQueueRef.current = [];
        setAchievementPopup(null);
      }
      const nextData = TUTORIAL_STEPS[nextStep - 1];
      if (nextData.npc) setTutorialNPC(nextData.npc);
      if (nextData.spotlightSelectors) {
        const ctx: TutorialCtx = { miniPanel };
        const selectors = nextData.spotlightSelectors(gsRef.current, ctx);
        const instruction = typeof nextData.instruction === 'function' ? nextData.instruction(gsRef.current, ctx) : nextData.instruction || '';
        setTutorialSpotlight({ selectors, instruction });
      }
    }
    rerender();
  }, [rerender, miniPanel, checkAndUnlockAchievements]);

  const onTutorialNPCNext = useCallback(() => {
    const step = gsRef.current.tutorialStep;
    const stepData = TUTORIAL_STEPS[step - 1];
    setTutorialNPC(null);
    if (step === 1) { showScreen('ranch'); }
    else if (step === 6) {
      // FIX: Se a batalha já está em progresso (fase 0 — NPC introdutório da batalha),
      // não chamar triggerWildVisit() novamente — isso re-abriria o EventModal wild_visit
      // por cima da batalha em andamento. Apenas fecha o dialog e deixa o battleTutorialPhase
      // effect avançar para a phase 1 (destaque em "Atacar").
      if (gsRef.current.battle) return;
      triggerWildVisit(); return;
    }
    else if (step === 7) {
      const m = gsRef.current.monster;
      if (m) setDeathModal({ name: m.name, cause: 'oldage', age: monsterAge(m, gsRef.current.day), level: m.level, galleryKey: `${m.element}_${m.form}` });
      return;
    }
    if (stepData.spotlightSelectors) {
      const ctx: TutorialCtx = { miniPanel };
      const selectors = stepData.spotlightSelectors(gsRef.current, ctx);
      const instruction = typeof stepData.instruction === 'function' ? stepData.instruction(gsRef.current, ctx) : stepData.instruction || '';
      setTutorialSpotlight({ selectors, instruction }); return;
    }
    if (!stepData.check) advanceTutorialStep();
  }, [showScreen, advanceTutorialStep, miniPanel, triggerWildVisit]);

  const skipTutorial = useCallback(() => {
    gsRef.current.tutorialStep = -1;
    setTutorialNPC(null); setTutorialSpotlight(null);
    toast('Tutorial pulado.', 'info'); rerender();
  }, [toast, rerender]);

  const startNewGameWithTutorial = useCallback((skip: boolean) => {
    const oldSound = gsRef.current.soundEnabled;
    gsRef.current = INITIAL_GS();
    gsRef.current.soundEnabled = oldSound;
    try { localStorage.removeItem(getSlotKey(AUTO_SLOT)); } catch {}
    if (skip) { gsRef.current.tutorialStep = -1; showScreen('summon'); }
    else {
      gsRef.current.tutorialStep = 1; gsRef.current.gold = 200;
      const tutorialMonster = migrateMonster({
        name: 'Ancião', element: 'ignis', bodyElement: null, colorElement: null, fusionData: null,
        form: 1, level: 5, exp: 0, expNext: 150, hp: 75, maxHp: 150,
        attack: 45, defense: 35, speed: 28, magic: 40,
        hunger: 30, happiness: 80, energy: 80, maxLevel: 15,
        birthDay: 1, activeDays: 28, lastPetDay: 0, seed: 12345,
        favoriteFoodIdx: 0, favHappyBonus: 5, rarity: 'common',
        generation: 1, shiny: false, skills: ['ig_basic'],
      }, 2);
      gsRef.current.freezer = [tutorialMonster];
      setTutorialNPC(TUTORIAL_STEPS[0].npc || null);
      showScreen('ranch');
    }
    SFX.click(); rerender();
  }, [showScreen, rerender]);

  // ===== Tutorial check effect =====
  useEffect(() => {
    const step = gsRef.current.tutorialStep;
    if (step <= 0 || step > TUTORIAL_STEPS.length) return;
    if (tutorialNPC) return;
    const stepData = TUTORIAL_STEPS[step - 1];
    if (stepData.check && stepData.check(gsRef.current)) advanceTutorialStep();
  });

  // ===== Battle tutorial phase =====
  // Phase 0 = NPC dialog + enemy status highlight (antes do primeiro turno)
  // Phase 1 = Atacar, Phase 2 = Magia, Phase 3 = Defender, Phase 4 = livre
  const [battleIntroShown, setBattleIntroShown] = useState(false);
  useEffect(() => {
    const gs = gsRef.current;
    if (gs.tutorialStep !== 6 || !gs.battle || gs.battle.done) {
      if (battleTutorialPhase !== 0) setBattleTutorialPhase(0);
      setBattleIntroShown(false);
      return;
    }
    // Phase 0: intro NPC + enemy status (antes do primeiro turno do player)
    if (!battleIntroShown && gs.battle.turn === 'player' && (gs.battle.turnNumber || 0) === 0) {
      setBattleTutorialPhase(0);
      setTutorialNPC('Veja só, que sorte, nosso monstro é FORTE contra o inimigo. Estude mais detalhes sobre os elementos na “Tabela de Elementos” depois. Agora vamos lutar!');
      setBattleIntroShown(true);
      return;
    }
    // Se o NPC dialog da intro ainda está visível, não avança
    if (tutorialNPC) return;
    if (gs.battle.turn !== 'player') return;
    const b = gs.battle; const turnNum = b.turnNumber || 0;
    let phase = 4;
    if (turnNum <= 0) phase = 1;
    else if (b.enemyCharging) phase = 3;
    else if (turnNum === 1) phase = 2;
    if (phase !== battleTutorialPhase) setBattleTutorialPhase(phase);
  });

  // ===== Float stat =====
  // floatStat: exibe um número flutuante (+X) sobre o elemento alvo.
  // variant 'crit': vermelho, 50% mais duradouro (1425ms vs 950ms), fonte maior (22px vs 15px).
  // variant 'rainbow': roxo, duração normal.
  // variant 'normal' (default): verde/azul conforme caller, duração normal.
  const floatStat = useCallback((targetId: string, val: number, color: string, variant: 'normal' | 'crit' | 'rainbow' = 'normal') => {
    const el = document.getElementById(targetId);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const id = ++floatIdRef.current;
    setFloatStats((prev) => [...prev, { id, x: r.left + r.width / 2 - 16, y: r.top - 6, val, color, variant }]);
    // Crítico dura 50% mais: 1425ms vs 950ms padrão.
    const duration = variant === 'crit' ? 1425 : 950;
    setTimeout(() => setFloatStats((prev) => prev.filter((f) => f.id !== id)), duration);
  }, []);

  // ===== Toast helper =====
  const addToast = toast;

  // ===== Quest progress helper =====
  // Flush da fila de popups de desafio concluído (estável, sem deps)
  const flushQuestPopupQueue = useCallback(() => {
    setQuestCompletePopup((cur) => {
      if (cur) return cur;
      // Não mostra popup de quest completa durante a batalha — apenas o badge no botão Desafios.
      // O usuário verá o popup ao sair da batalha (quando flushQuestPopupQueue for chamado novamente).
      if (gsRef.current.screen === 'battle') return null;
      const next = questCompleteQueueRef.current.shift();
      if (next) {
        SFX.achievement();
        return next;
      }
      return null;
    });
  }, []);

  const trackQuest = useCallback((type: QuestType, amount: number = 1) => {
    const gs = gsRef.current;
    const newlyCompleted: { quest: Quest; kind: 'daily' | 'weekly' | 'monthly' }[] = [];
    if (gs.dailyQuests) {
      gs.dailyQuests = maybeResetQuests(gs.dailyQuests, gs.day);
      const before = gs.dailyQuests.quests.map((q) => isQuestComplete(q));
      updateQuestProgress(gs.dailyQuests, type, amount);
      gs.dailyQuests.quests.forEach((q, i) => {
        if (!before[i] && isQuestComplete(q)) newlyCompleted.push({ quest: q, kind: 'daily' });
      });
    }
    if (gs.weeklyQuests) {
      gs.weeklyQuests = maybeResetWeeklyQuests(gs.weeklyQuests, gs.day);
      const before = gs.weeklyQuests.quests.map((q) => isQuestComplete(q));
      updateWeeklyQuestProgress(gs.weeklyQuests, type, amount);
      gs.weeklyQuests.quests.forEach((q, i) => {
        if (!before[i] && isQuestComplete(q)) newlyCompleted.push({ quest: q, kind: 'weekly' });
      });
    }
    if (gs.monthlyQuests) {
      gs.monthlyQuests = maybeResetMonthlyQuests(gs.monthlyQuests, gs.day);
      const before = gs.monthlyQuests.quests.map((q) => isQuestComplete(q));
      updateMonthlyQuestProgress(gs.monthlyQuests, type, amount);
      gs.monthlyQuests.quests.forEach((q, i) => {
        if (!before[i] && isQuestComplete(q)) newlyCompleted.push({ quest: q, kind: 'monthly' });
      });
    }
    if (newlyCompleted.length > 0) {
      questCompleteQueueRef.current.push(...newlyCompleted);
      flushQuestPopupQueue();
    }
  }, [flushQuestPopupQueue]);

  // ===== Claim quest (daily or weekly) =====
  const handleClaimQuest = useCallback(
    (questId: string) => {
      safe(() => {
        const gs = gsRef.current;
        // tenta daily primeiro
        let reward = gs.dailyQuests ? claimQuest(gs.dailyQuests, questId) : null;
        // se não achou, tenta weekly
        if (!reward && gs.weeklyQuests) {
          reward = claimWeeklyQuest(gs.weeklyQuests, questId);
        }
        // se não achou, tenta monthly
        if (!reward && gs.monthlyQuests) {
          reward = claimMonthlyQuest(gs.monthlyQuests, questId);
        }
        if (reward) {
          gs.gold += reward.gold;
          // v0.16.6: recompensa de item (se a quest tem rewardItemId)
          if (reward.itemId) {
            const def = getItemDef(reward.itemId);
            if (def) {
              if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
              if (def.category === 'equipment' || def.category === 'fusion_catalyst') {
                const uid = generateItemUid();
                gs.inventory.equipments.push({ uid, itemId: reward.itemId });
              } else {
                gs.inventory.stackable[reward.itemId] = (gs.inventory.stackable[reward.itemId] || 0) + 1;
              }
            }
          }
          // v0.17.9: recompensa de receita (se a quest tem rewardRecipeId e não foi aprendida ainda)
          if (reward.recipeId) {
            if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
            if (!gs.inventory.learnedRecipes.includes(reward.recipeId)) {
              gs.inventory.learnedRecipes.push(reward.recipeId);
            }
          }
          if (gs.monster) {
            gs.monster.exp += reward.exp;
            const itemMsg = reward.itemId ? `, +1 ${getItemDef(reward.itemId)?.name || 'item'}` : '';
            const recipeMsg = reward.recipeId ? `, Receita: ${getItemDef(reward.recipeId)?.name || reward.recipeId}` : '';
            addToast(`Recompensa resgatada! +${formatGold(reward.gold)} ouro, +${reward.exp} EXP${itemMsg}${recipeMsg}`, 'gold');
            SFX.achievement();
            if (gs.monster.exp >= gs.monster.expNext) {
              setTimeout(() => {
                const res = checkLevelUp(gs.monster!, gs.day);
                if (res.triggered && res.result) {
                  triggerLevelUp(res.result);
                  if (res.result.isCrit) SFX.critical();
                }
              }, 300);
            }
          } else {
            addToast(`Recompensa resgatada! +${formatGold(reward.gold)} ouro`, 'gold');
            SFX.achievement();
          }
          rerender();
          checkAndUnlockAchievements();
        }
      }, 'Erro ao resgatar quest');
    },
    [addToast, rerender, checkAndUnlockAchievements],
  );

  // ===== Dismiss quest complete popup (e mostra próximo da fila, se houver) =====
  const dismissQuestCompletePopup = useCallback((claimNow: boolean) => {
    if (claimNow && questCompletePopup) {
      handleClaimQuest(questCompletePopup.quest.id);
    }
    const next = questCompleteQueueRef.current.shift();
    if (next) {
      SFX.achievement();
      setQuestCompletePopup(next);
    } else {
      setQuestCompletePopup(null);
    }
  }, [handleClaimQuest, questCompletePopup]);

  // ===== Count completed (unclaimed) quests for badge =====
  const completedQuestsCount = useCallback((): number => {
    const gs = gsRef.current;
    let count = 0;
    if (gs.dailyQuests) {
      count += gs.dailyQuests.quests.filter((q) => q.progress >= q.target && !q.claimed).length;
      if (gs.dailyQuests.previousQuests) count += gs.dailyQuests.previousQuests.filter((q) => q.progress >= q.target && !q.claimed).length;
    }
    if (gs.weeklyQuests) {
      count += gs.weeklyQuests.quests.filter((q) => q.progress >= q.target && !q.claimed).length;
      if (gs.weeklyQuests.previousQuests) count += gs.weeklyQuests.previousQuests.filter((q) => q.progress >= q.target && !q.claimed).length;
    }
    if (gs.monthlyQuests) {
      count += gs.monthlyQuests.quests.filter((q) => q.progress >= q.target && !q.claimed).length;
      if (gs.monthlyQuests.previousQuests) count += gs.monthlyQuests.previousQuests.filter((q) => q.progress >= q.target && !q.claimed).length;
    }
    return count;
  }, []);

  // ===== Shop: buy item =====
  const buyItem = useCallback(
    (itemId: string, overrideCost?: number) => {
      safe(() => {
        const gs = gsRef.current;
        const item = getShopItem(itemId);
        if (!item) return;
        // Itens permanentes requerem monstro ativo
        if (item.type === 'permanent' && !gs.monster) {
          addToast('Nenhum monstro ativo para usar este item!', 'danger');
          SFX.error();
          return;
        }
        const m = gs.monster; // non-null para permanentes (guard acima)
        // v0.17.3: Removido o bloqueio de comprar Poção de Cura com vida cheia.
        // A poção vai para o inventário (não é uso imediato), então o jogador pode
        // comprar e guardar para usar depois. Apenas itens de USO IMEDIATO (potion_hp_max)
        // ainda são bloqueados se a vida estiver cheia.
        if (item.id === 'potion_hp_max' && m && m.hp >= m.maxHp) {
          addToast('Vida ja esta cheia!', 'danger');
          SFX.error();
          return;
        }
        // Anti-abuso: tônicos 3/semana, elixires 5 por tipo por monstro (sem limite semanal)
        // Itens com tempBuff são tônicos; outros permanentes (exceto gold_seed) são elixires.
        if (item.type === 'permanent' && item.id !== 'gold_seed') {
          const isTonic = !!item.effect.tempBuff;
          const currentWeek = getWeekNumber(gs.day);
          if (isTonic) {
            // Tônicos: 3 por semana
            if (gs.tonicWeek !== currentWeek) {
              gs.tonicWeek = currentWeek;
              gs.tonicUses = 0;
            }
            if (gs.tonicUses >= MAX_TONICS_PER_WEEK) {
              addToast(`Limite de ${MAX_TONICS_PER_WEEK} tonicos por semana atingido!`, 'danger');
              SFX.error();
              return;
            }
            gs.tonicUses++;
          } else {
            // Elixires: 5 por tipo por monstro — contador DENTRO do monstro (FIX 0809-63)
            // Persiste ao congelar/descongelar — não pode resetar trocando de monstro.
            const mon = m!; // non-null: guard acima garante gs.monster para permanentes
            if (!mon.elixirPerMonster) mon.elixirPerMonster = {};
            const perTypeCount = mon.elixirPerMonster[item.id] || 0;
            if (perTypeCount >= 5) {
              addToast(`Limite de 5 ${item.name} por monstro atingido!`, 'danger');
              SFX.error();
              return;
            }
            mon.elixirPerMonster[item.id] = perTypeCount + 1;
          }
        }
        // Anti-abuso: Poção de Energia limitada a 1 uso por semana
        if (item.id === 'potion_energy') {
          const currentWeek = getWeekNumber(gs.day);
          if (gs.lastEnergyPotionWeek === currentWeek) {
            addToast('Poção de Energia ja usada esta semana!', 'danger');
            SFX.error();
            return;
          }
          gs.lastEnergyPotionWeek = currentWeek;
        }
        // Anti-abuso: Banquete Real (feast) limitado a 1 uso por semana
        if (item.id === 'feast') {
          const currentWeek = getWeekNumber(gs.day);
          if (gs.lastFeastWeek === currentWeek) {
            addToast('Banquete Real ja usado esta semana!', 'danger');
            SFX.error();
            return;
          }
          gs.lastFeastWeek = currentWeek;
        }
        // Semente de Ouro: planta (não dá ouro imediato). Só pode ter 1 ativa por vez.
        if (item.id === 'gold_seed') {
          if (gs.goldSeedPlantDay >= 0) {
            addToast('Voce ja tem uma semente crescendo! Aguarde a colheita.', 'danger');
            SFX.error();
            return;
          }
          gs.goldSeedPlantDay = gs.day;
          gs.goldSeedKills = 0;
          // ===== Task 15: tracking do desafio 'plant_gold_seed' (Semeador) =====
          // Conta 1 a cada plantio de Semente de Ouro. Diferente de 'spend_gold'
          // (que conta o ouro gasto), 'plant_gold_seed' conta a ação específica.
          trackQuest('plant_gold_seed', 1);
        }
        // Cristal de EXP: 5 usos por semana (reseta quando a semana muda).
        // Custo dinâmico: +15 ouro a cada uso semanal (1º=50, 2º=65, 3º=80, 4º=95, 5º=110).
        let expCrystalCostMod = 0;
        if (item.id === 'exp_crystal') {
          const currentWeek = getWeekNumber(gs.day);
          if (gs.expCrystalWeek !== currentWeek) {
            gs.expCrystalWeek = currentWeek;
            gs.expCrystalUses = 0;
          }
          if (gs.expCrystalUses >= 5) {
            addToast('Limite de 5 Cristais de EXP por semana atingido!', 'danger');
            SFX.error();
            return;
          }
          // Custo = base + (usos já feitos) × 15
          expCrystalCostMod = gs.expCrystalUses * 15;
          gs.expCrystalUses++;
        }
        // Custo final: dinâmico para Elixir Maior (proporcional ao HP) e Cristal de EXP (escala semanal).
        // getDynamicCost retorna item.cost para itens sem custo variável.
        // v0.20.0: overrideCost aplica desconto sazonal (promoções de evento) quando fornecido.
        const finalCost = overrideCost != null ? overrideCost : getDynamicCost(item, gs.monster, expCrystalCostMod);
        if (gs.gold < finalCost) {
          addToast(`Ouro insuficiente! (Custo: ${formatGold(finalCost)})`, 'danger');
          SFX.error();
          return;
        }
        gs.gold -= finalCost;
        trackQuest('spend_gold', finalCost);
        // ===== Task 1A: tracking do desafio 'shop_buys' =====
        // Conta 1 a cada item comprado com sucesso (após o gold ser debitado).
        trackQuest('shop_buys', 1);
        if (item.effect.gold) {
          gs.gold += item.effect.gold;
          addToast(`+${formatGold(item.effect.gold)} ouro recebido!`, 'gold');
          SFX.achievement();
        }
        // v0.16.0: Poção de Cura (simples) vai para o inventário em vez de cura direta.
        // O jogador pode usar depois do inventário quando quiser.
        if (item.id === 'potion_hp') {
          if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
          gs.inventory.stackable['potion_hp_small'] = (gs.inventory.stackable['potion_hp_small'] || 0) + 1;
          addToast(`${item.name} adicionada ao inventario!`, 'success');
          SFX.feed();
          spawnParticles(item.icon, item.color, 5);
          rerender();
          return;
        }
        if (gs.monster && (item.effect.hp || item.effect.energy || item.effect.happiness || item.effect.hunger || item.effect.exp || (item.effect.statBonus && item.effect.statBonus.bonus > 0) || item.id === 'elixir_maxhp')) {
          const result = applyItemEffect(gs.monster, item);
          // respeita o cap de HP curável (envelhecimento)
          clampHpToCurable(gs.monster, gs.day);
          let msg = `${item.name} usado!`;
          if (result.hp && result.hp > 0) msg += ` +${result.hp} HP`;
          if (result.energy) msg += ` +${result.energy} energia`;
          if (result.happiness) msg += ` +${result.happiness} felicidade`;
          addToast(msg, 'success');
          // Verifica level up por EXP de cristal
          if (gs.monster.exp >= gs.monster.expNext) {
            setTimeout(() => {
              const res = checkLevelUp(gs.monster!, gs.day);
              if (res.triggered && res.result) {
                setLevelUpData(res.result);
                SFX.levelUp();
                if (res.result.isCrit) SFX.critical();
              }
            }, 300);
          }
        }
        // === Tônicos: aplicam buffs temporários (camada pós-cap, bypassa stat caps) ===
        // Sem cap de buff temporário — o limite é o número de tônicos (12 por monstro).
        if (gs.monster && item.effect.tempBuff) {
          const tb = item.effect.tempBuff;
          const added = addTempBuff(gs.monster, tb.stat, tb.amount, gs.day);
          addToast(`Buff temporario de ${tb.stat.toUpperCase()} +${added}! (expira em 7 dias)`, 'success');
          // ===== UI-ACHIEVEMENTS-BATCH: tônicos sobre stat já no CAP =====
          // Detecta se o stat base já estava no cap — o buff temporário bypassa o cap
          // e efetivamente "soma ao CAP" (cenário coberto por esta conquista).
          const capKey = `max${tb.stat.charAt(0).toUpperCase()}${tb.stat.slice(1)}` as keyof typeof gs.monster;
          const baseStatVal = (gs.monster as any)[tb.stat] as number;
          const capVal = (gs.monster as any)[capKey] as number | undefined;
          if (capVal != null && baseStatVal >= capVal) {
            unlockAchievement('temp_buff_past_cap');
          }
        }
        SFX.feed();
        spawnParticles(item.icon, item.color, 5);
        // ===== Playtest log: registra compra de item =====
        PlaytestLog.logDayAction({
          kind: 'buy',
          detail: `${item.name} por ${finalCost}g${item.effect.hp ? ` (+${item.effect.hp} HP)` : ''}${item.effect.energy ? ` (+${item.effect.energy} EN)` : ''}`,
        });
        rerender();
        checkAndUnlockAchievements();
      }, 'Erro ao comprar item');
    },
    [addToast, rerender, spawnParticles, checkAndUnlockAchievements, trackQuest, unlockAchievement],
  );

  // ===== v0.20.0: Compra de itens de evento sazonal =====
  // Itens exclusivos de festivais (Flores, Noite Eterna, Abóboras, Estrela Guia).
  // Limite diário por item (maxPerDay, default 2). Reseta quando o dia muda.
  const buyEventItem = useCallback(
    (eventItem: EventItem) => {
      safe(() => {
        const gs = gsRef.current;
        const item = getEventItem(eventItem.id);
        if (!item) {
          addToast('Item de evento indisponivel!', 'danger');
          SFX.error();
          return;
        }
        // Itens de evento requerem monstro ativo (afetam stats/HP/etc)
        if (!gs.monster) {
          addToast('Nenhum monstro ativo para usar este item!', 'danger');
          SFX.error();
          return;
        }
        // Reset diário do contador
        if (gs.eventItemUseDay !== gs.day) {
          gs.eventItemUseDay = gs.day;
          gs.eventItemUsesToday = {};
        }
        const maxPerDay = item.maxPerDay ?? 2;
        const usedToday = gs.eventItemUsesToday[item.id] ?? 0;
        if (usedToday >= maxPerDay) {
          addToast(`Limite diário de ${maxPerDay} ${item.name} atingido!`, 'danger');
          SFX.error();
          return;
        }
        if (gs.gold < item.cost) {
          addToast(`Ouro insuficiente! (Custo: ${formatGold(item.cost)})`, 'danger');
          SFX.error();
          return;
        }
        // Aplica custo + efeito (mesmo fluxo do buyItem para consumíveis)
        gs.gold -= item.cost;
        trackQuest('spend_gold', item.cost);
        trackQuest('shop_buys', 1);
        gs.eventItemUsesToday[item.id] = usedToday + 1;
        const m = gs.monster;
        const eff = item.effect;
        if (eff.hp) { m.hp = Math.min(m.maxHp, m.hp + eff.hp); }
        if (eff.energy) { m.energy = Math.min(maxEnergy(m), m.energy + eff.energy); }
        if (eff.happiness) { m.happiness = Math.min(100, m.happiness + eff.happiness); }
        if (eff.hunger) { m.hunger = Math.min(100, m.hunger + eff.hunger); }
        if (eff.statBonus) {
          const statKey = eff.statBonus.stat;
          const capKey = `max${statKey.charAt(0).toUpperCase()}${statKey.slice(1)}` as keyof typeof m;
          const capVal = (m as any)[capKey] as number | undefined;
          const cur = (m as any)[statKey] as number;
          (m as any)[statKey] = capVal != null ? Math.min(capVal, cur + eff.statBonus.bonus) : cur + eff.statBonus.bonus;
        }
        if (eff.exp) {
          m.exp += eff.exp;
          if (m.exp >= m.expNext) {
            setTimeout(() => {
              const res = checkLevelUp(m, gs.day);
              if (res.triggered && res.result) {
                setLevelUpData(res.result);
                SFX.levelUp();
              }
            }, 300);
          }
        }
        clampHpToCurable(m, gs.day);
        let msg = `${item.name} usado!`;
        if (eff.hp) msg += ` +${eff.hp} HP`;
        if (eff.energy) msg += ` +${eff.energy} energia`;
        if (eff.happiness) msg += ` +${eff.happiness} felicidade`;
        if (eff.hunger) msg += ` +${eff.hunger} fome`;
        if (eff.statBonus) msg += ` +${eff.statBonus.bonus} ${eff.statBonus.stat.toUpperCase()}`;
        addToast(msg, 'success');
        SFX.feed();
        spawnParticles(item.icon, item.color, 5);
        PlaytestLog.logDayAction({
          kind: 'buy',
          detail: `${item.name} (evento) por ${item.cost}g`,
        });
        rerender();
        checkAndUnlockAchievements();
      }, 'Erro ao comprar item de evento');
    },
    [addToast, rerender, spawnParticles, checkAndUnlockAchievements, trackQuest],
  );

  // ===== v0.16.0: Funções de Inventário =====
  // Helpers para manipular o inventário (stackable + equipments).
  // Equipamentos são instâncias únicas com uid — podem ser equipados em monstros.

  // addItem: adiciona N unidades de um item empilhável ao inventário.
  const addItem = useCallback((itemId: string, qty: number = 1) => {
    const gs = gsRef.current;
    if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
    gs.inventory.stackable[itemId] = (gs.inventory.stackable[itemId] || 0) + qty;
  }, []);

  // addEquipment: adiciona uma instância única de equipamento (amuleto/catalyst) ao inventário.
  const addEquipment = useCallback((itemId: string): string => {
    const gs = gsRef.current;
    if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
    const uid = generateItemUid();
    gs.inventory.equipments.push({ uid, itemId });
    return uid;
  }, []);

  // removeStackable: remove N unidades de um item empilhável (clamped a 0).
  const removeStackable = useCallback((itemId: string, qty: number = 1) => {
    const gs = gsRef.current;
    if (!gs.inventory) return;
    const cur = gs.inventory.stackable[itemId] || 0;
    gs.inventory.stackable[itemId] = Math.max(0, cur - qty);
    if (gs.inventory.stackable[itemId] === 0) delete gs.inventory.stackable[itemId];
  }, []);

  // removeEquipment: remove uma instância de equipamento do inventário (por uid).
  const removeEquipment = useCallback((uid: string) => {
    const gs = gsRef.current;
    if (!gs.inventory) return;
    gs.inventory.equipments = gs.inventory.equipments.filter((e) => e.uid !== uid);
  }, []);

  // Música adaptativa: o estado do monstro escolhe a variação do tema do rancho.
  const moodMon = gsRef.current.monster;
  const musicMood = !moodMon ? 'normal'
    : moodMon.hp < moodMon.maxHp * 0.3 ? 'hurt'
    : moodMon.energy < 25 ? 'tired'
    : moodMon.hunger < 30 ? 'hungry'
    : 'normal';
  useEffect(() => { Music.setMood(musicMood); }, [musicMood]);
  // Combate: vida, energia, sequência e elite (a faixa já distingue o chefe).
  const fight = gsRef.current.battle;
  syncGod(gsRef.current.monster, fight);
  const fightHurt = !!fight && !fight.done && fight.player.hp < fight.player.maxHp * 0.3;
  const fightTired = !!fight && !fight.done && fight.player.energy < 25;
  const fightStreak = !fight ? 0 : fight.streak >= 5 ? 2 : fight.streak >= 3 ? 1 : 0;
  const fightElite = !!fight && !fight.isBoss && fight.enemy?.form === 2;
  // Chefe perdendo vida: a música sobe um degrau em 66% e outro em 33%.
  const foeLife = fight && !fight.done && (fight.isBoss || fight.isElementalBoss) && fight.enemy ? fight.enemy.hp / fight.enemy.maxHp : 1;
  const fightPhase = foeLife <= 0.33 ? 2 : foeLife <= 0.66 ? 1 : 0;
  const fightOver = !!fight && !!fight.done;
  useEffect(() => {
    if (fightOver) return; // luta encerrada: segue como estava até trocar de música
    Music.setCombat({ hurt: fightHurt, tired: fightTired, streak: fightStreak, elite: fightElite, phase: fightPhase });
  }, [fightHurt, fightTired, fightStreak, fightElite, fightPhase, fightOver]);

  // EXP ganha na masmorra vira nível ao sair dela (por qualquer caminho).
  const activeScreen = gsRef.current.screen;
  useEffect(() => {
    if (activeScreen === 'dungeon' || activeScreen === 'battle' || activeScreen === 'title') return;
    const t = setTimeout(() => {
      const gs = gsRef.current;
      const mon = gs.monster;
      if (!mon || mon.exp < mon.expNext) return;
      const res = checkLevelUp(mon, gs.day);
      if (res.triggered && res.result) {
        triggerLevelUp(res.result);
        if (res.result.isCrit) SFX.critical();
        rerender();
      }
    }, 600);
    return () => clearTimeout(t);
  }, [activeScreen, triggerLevelUp, rerender]);

  // useInventoryItem: usa um consumível no rancho (cura HP, energia, etc.).
  // Aplica o efeito ao monstro ativo. Similar ao buyItem mas sem custo de ouro.
  const useInventoryItem = useCallback((itemId: string) => {
    safe(() => {
      const gs = gsRef.current;
      const def = getItemDef(itemId);
      if (!def || !def.effect) { addToast('Item nao utilizavel.', 'danger'); SFX.error(); return; }
      if (!gs.monster) { addToast('Nenhum monstro ativo!', 'danger'); SFX.error(); return; }
      const m = gs.monster;
      const eff = def.effect;
      // v0.16.2: Não permite usar poção de cura se vida já está cheia
      if ((eff.kind === 'heal_hp' || eff.kind === 'heal_hp_pct') && m.hp >= m.maxHp) {
        addToast('Vida ja esta cheia!', 'danger');
        SFX.error();
        return;
      }
      let msg = `${def.name} usado!`;
      switch (eff.kind) {
        case 'heal_hp':
          if (eff.amount) {
            const before = m.hp;
            m.hp = Math.min(m.maxHp, m.hp + eff.amount);
            clampHpToCurable(m, gs.day);
            msg += ` +${m.hp - before} HP`;
          }
          break;
        case 'heal_hp_pct':
          if (eff.amount) {
            const heal = Math.floor(m.maxHp * (eff.amount / 100));
            const before = m.hp;
            m.hp = Math.min(m.maxHp, m.hp + heal);
            clampHpToCurable(m, gs.day);
            msg += ` +${m.hp - before} HP`;
          }
          break;
        case 'heal_energy':
          if (eff.amount) {
            const before = m.energy;
            m.energy = Math.min(maxEnergy(m), m.energy + eff.amount);
            msg += ` +${m.energy - before} energia`;
          }
          break;
        case 'temp_stat': {
          if (!eff.stat || !eff.amount) return;
          const week = getWeekNumber(gs.day);
          if (gs.tonicWeek !== week) { gs.tonicWeek = week; gs.tonicUses = 0; }
          if (gs.tonicUses >= MAX_TONICS_PER_WEEK) {
            addToast(`Limite de ${MAX_TONICS_PER_WEEK} tonicos por semana atingido!`, 'danger');
            SFX.error();
            return;
          }
          const added = addTempBuff(m, eff.stat, eff.amount, gs.day);
          if (added <= 0) { addToast('Buff temporario deste atributo ja esta no maximo!', 'danger'); SFX.error(); return; }
          gs.tonicUses++;
          msg += ` +${added} ${{ attack: 'ATK', defense: 'DEF', speed: 'SPD', magic: 'MAG' }[eff.stat]} por 7 dias`;
          break;
        }
        case 'boost_max_energy':
          applyOverload(m, gs.day);
          msg += ` energia máxima ${maxEnergy(m)} por 7 dias`;
          break;
        case 'heal_happiness':
          if (eff.amount) { m.happiness = Math.min(100, m.happiness + eff.amount); msg += ` +${eff.amount} felicidade`; }
          break;
        case 'heal_hunger':
          if (eff.amount) { m.hunger = Math.min(100, m.hunger + eff.amount); msg += ` +${eff.amount} fome`; }
          break;
        case 'cure_all_debuffs': {
          const mp = m as any;
          mp.burnStacks = 0; mp.stunned = false; mp.petrified = false; mp.blinded = false;
          mp.defReduced = false; mp.atkReduced = false; mp.slowed = false; mp.skipNextTurn = false;
          if (mp.origAttack != null) { mp.attack = mp.origAttack; mp.origAttack = null; }
          if (mp.origDefense != null) { mp.defense = mp.origDefense; mp.origDefense = null; }
          if (mp.origSpeed != null) { mp.speed = mp.origSpeed; mp.origSpeed = null; }
          msg += ' debuffs curados';
          break;
        }
        case 'grant_exp':
          if (eff.amount) {
            m.exp += eff.amount;
            msg += ` +${eff.amount} EXP`;
            if (m.exp >= m.expNext) {
              setTimeout(() => {
                const res = checkLevelUp(gs.monster!, gs.day);
                if (res.triggered && res.result) { triggerLevelUp(res.result); }
              }, 300);
            }
          }
          break;
        // v0.16.6: Pergaminhos de buff inicial (scroll_berserk / scroll_shield)
        // Estes itens são usados no rancho e aplicam um buff pendente que é ativado
        // no início da próxima batalha (em startBattle).
        case 'buff_atk':
          (m as any)._pendingBattleBuff = { type: 'berserk', amount: eff.amount };
          msg += ` buff inicial: Furia na proxima batalha!`;
          break;
        case 'buff_shield':
          (m as any)._pendingBattleBuff = { type: 'shield', amount: eff.amount };
          msg += ` buff inicial: Escudo na proxima batalha!`;
          break;
        default:
          // buff_atk, buff_def, etc. são apenas para batalha — não aplicável no rancho
          addToast('Este item so pode ser usado em batalha.', 'danger');
          SFX.error();
          return;
      }
      removeStackable(itemId, 1);
      addToast(msg, 'success');
      SFX.feed();
      rerender();
    }, 'Erro ao usar item do inventario');
  }, [addToast, rerender, safe, removeStackable]);

  // equipAmulet: equipa um amuleto no monstro ativo. Se já houver um amuleto OU catalyst
  // equipado, devolve ao inventário (slot único — mutuamente exclusivos).
  const equipAmulet = useCallback((uid: string, stay?: boolean) => {
    safe(() => {
      const gs = gsRef.current;
      if (!gs.monster) { addToast('Nenhum monstro ativo!', 'danger'); SFX.error(); return; }
      const eq = gs.inventory?.equipments.find((e) => e.uid === uid);
      if (!eq) return;
      const def = getItemDef(eq.itemId);
      if (!def || def.category !== 'equipment') { addToast('Item nao equipavel.', 'danger'); return; }
      const m = gs.monster as any;
      // v0.16.2: Se já tem um amuleto equipado, devolve ao inventário e reverte bônus de HP max
      if (gs.monster.equippedItemId) {
        const oldUid = gs.monster.equippedItemId;
        const oldItemId = m.equippedItemDefId as string | undefined;
        const oldDef = oldItemId ? getItemDef(oldItemId) : null;
        if (oldDef?.statBonus?.hpBonus) {
          gs.monster.maxHp = Math.max(1, gs.monster.maxHp - oldDef.statBonus.hpBonus);
          gs.monster.hp = Math.min(gs.monster.hp, gs.monster.maxHp);
        }
        if (gs.inventory && oldItemId) {
          gs.inventory.equipments.push({ uid: oldUid, itemId: oldItemId });
        }
        gs.monster.equippedItemId = null;
        m.equippedItemDefId = undefined;
      }
      // v0.16.2: Se já tem um CATALYST equipado, devolve ao inventário (slot único)
      if (gs.monster.fusionItemId) {
        const oldCatUid = gs.monster.fusionItemId;
        const oldCatItemId = m.fusionItemDefId as string | undefined;
        if (gs.inventory && oldCatItemId) {
          gs.inventory.equipments.push({ uid: oldCatUid, itemId: oldCatItemId });
        }
        gs.monster.fusionItemId = null;
        m.fusionItemDefId = undefined;
      }
      // Equipa o novo amuleto
      gs.monster.equippedItemId = uid;
      m.equippedItemDefId = eq.itemId;
      // Remove do inventário (equipado não conta no inventário)
      if (gs.inventory) {
        gs.inventory.equipments = gs.inventory.equipments.filter((e) => e.uid !== uid);
      }
      // Aplica bônus de HP max se houver
      if (def.statBonus?.hpBonus) {
        gs.monster.maxHp += def.statBonus.hpBonus;
        gs.monster.hp += def.statBonus.hpBonus;
      }
      addToast(`${def.name} equipado em ${gs.monster.name}!`, 'success');
      SFX.click();
      unlockAchievement('first_equip'); // v0.16.9: conquista "O mundo da moda"
      setInventoryOpen(false); // fecha o inventário
      if (!stay) setEquipmentOpen(true); // reabre o modal de equipamento
      rerender();
    }, 'Erro ao equipar item');
  }, [addToast, rerender, safe, unlockAchievement]);

  // unequipAmulet: desequipa o amuleto do monstro ativo, devolvendo ao inventário.
  const unequipAmulet = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      if (!gs.monster || !gs.monster.equippedItemId) return;
      const uid = gs.monster.equippedItemId;
      // Encontra o def para remover o bônus de HP max
      // O equipamento não está no inventário (foi movido para o monstro), então procuramos em ALL_ITEMS
      // pelo itemId. Mas não temos o itemId diretamente — precisamos reverter o bônus.
      // SOLUÇÃO: guardamos o itemId no monster.equippedItemId na verdade guardamos o uid.
      // Precisamos achar qual equipamento foi. Como removemos do inventário, não temos mais a ref.
      // FIX: vamos guardar o itemId junto. Mas para não mudar o tipo, vamos procurar nos ALL_ITEMS
      // qual amuleto tem o bônus correspondente... isso é frágil.
      // MELHOR SOLUÇÃO: manter o equipamento no array de equipments mas marcá-lo como "em uso".
      // Ou: guardar um mapa separado. Para simplicidade, vou reverter procurando em todos os equipment items.
      // Na verdade, a forma mais limpa é: ao equipar, NÃO remover do array. Apenas setar equippedItemId.
      // E ao vender/destruir, verificar se não está equipado.
      // Vou mudar a abordagem: o equipamento fica no inventário, e equippedItemId é só uma flag.
      // Mas isso muda a lógica de "contagem" no inventário...
      // DECISÃO: manter simples — ao desequipar, adicionamos de volta ao inventário.
      // Para saber o itemId, precisamos que o monster guarde o itemId, não o uid.
      // Mas o tipo Monster tem equippedItemId: string | null que guarda o uid.
      // Para evitar mudar o tipo, vou guardar um mapa runtime: equippedItemMap[uid] = itemId.
      // Na verdade, o mais simples: guardar o itemId no monster também.
      // Mas isso muda o tipo... Vou usar um campo novo runtime (não persistido): _equippedItemDefId.
      const m = gs.monster as any;
      const itemId = m.equippedItemDefId as string | undefined;
      const def = itemId ? getItemDef(itemId) : null;
      if (def?.statBonus?.hpBonus) {
        gs.monster.maxHp = Math.max(1, gs.monster.maxHp - def.statBonus.hpBonus);
        gs.monster.hp = Math.min(gs.monster.hp, gs.monster.maxHp);
      }
      // Devolve ao inventário
      if (gs.inventory && itemId) {
        gs.inventory.equipments.push({ uid, itemId });
      }
      gs.monster.equippedItemId = null;
      m.equippedItemDefId = undefined;
      if (def) addToast(`${def.name} desequipado.`, 'info');
      SFX.click();
      rerender();
    }, 'Erro ao desequipar item');
  }, [addToast, rerender, safe]);

  // sellStackableItem: vende N unidades de um item empilhável.
  const sellStackableItem = useCallback((itemId: string, qty: number) => {
    safe(() => {
      const gs = gsRef.current;
      const def = getItemDef(itemId);
      if (!def || !def.sellable) { addToast('Item nao vendivel.', 'danger'); return; }
      const have = gs.inventory?.stackable[itemId] || 0;
      const sellQty = Math.min(qty, have);
      if (sellQty <= 0) return;
      const total = def.sellPrice * sellQty;
      removeStackable(itemId, sellQty);
      gs.gold += total;
      addToast(`Vendeu ${sellQty}x ${def.name} por ${formatGold(total)} ouro.`, 'gold');
      SFX.achievement();
      rerender();
    }, 'Erro ao vender item');
  }, [addToast, rerender, safe, removeStackable]);

  // sellEquipment: vende uma instância de equipamento.
  const sellEquipment = useCallback((uid: string) => {
    safe(() => {
      const gs = gsRef.current;
      const eq = gs.inventory?.equipments.find((e) => e.uid === uid);
      if (!eq) return;
      const def = getItemDef(eq.itemId);
      if (!def || !def.sellable) { addToast('Item nao vendivel.', 'danger'); return; }
      removeEquipment(uid);
      gs.gold += def.sellPrice;
      addToast(`Vendeu ${def.name} por ${formatGold(def.sellPrice)} ouro.`, 'gold');
      SFX.achievement();
      rerender();
    }, 'Erro ao vender equipamento');
  }, [addToast, rerender, safe, removeEquipment]);

  // destroyStackableItem: destrói N unidades de um item (sem ouro).
  const destroyStackableItem = useCallback((itemId: string, qty: number) => {
    safe(() => {
      const gs = gsRef.current;
      const def = getItemDef(itemId);
      if (!def || !def.destroyable) { addToast('Item nao destrutivel.', 'danger'); return; }
      const have = gs.inventory?.stackable[itemId] || 0;
      const destQty = Math.min(qty, have);
      if (destQty <= 0) return;
      removeStackable(itemId, destQty);
      addToast(`Destruiu ${destQty}x ${def.name}.`, 'info');
      SFX.click();
      rerender();
    }, 'Erro ao destruir item');
  }, [addToast, rerender, safe, removeStackable]);

  // destroyEquipment: destrói uma instância de equipamento (sem ouro).
  const destroyEquipment = useCallback((uid: string) => {
    safe(() => {
      const gs = gsRef.current;
      const eq = gs.inventory?.equipments.find((e) => e.uid === uid);
      if (!eq) return;
      const def = getItemDef(eq.itemId);
      if (!def || !def.destroyable) { addToast('Item nao destrutivel.', 'danger'); return; }
      removeEquipment(uid);
      addToast(`Destruiu ${def.name}.`, 'info');
      SFX.click();
      rerender();
    }, 'Erro ao destruir equipamento');
  }, [addToast, rerender, safe, removeEquipment]);

  // craftItem: fabrica N unidades de um item usando materiais + ouro.
  const craftItem = useCallback((recipeId: string, quantity: number) => {
    safe(() => {
      const gs = gsRef.current;
      const recipe = CRAFTING_RECIPES.find((r) => r.id === recipeId);
      if (!recipe) return;
      const resultDef = getItemDef(recipe.resultItemId);
      if (!resultDef) return;
      // Verifica materiais
      for (const [matId, needed] of Object.entries(recipe.materials)) {
        const have = gs.inventory?.stackable[matId] || 0;
        if (have < needed * quantity) { addToast('Materiais insuficientes!', 'danger'); SFX.error(); return; }
      }
      // Verifica ouro
      const totalGold = recipe.goldCost * quantity;
      if (gs.gold < totalGold) { addToast('Ouro insuficiente!', 'danger'); SFX.error(); return; }
      // Consome materiais + ouro
      for (const [matId, needed] of Object.entries(recipe.materials)) {
        removeStackable(matId, needed * quantity);
      }
      gs.gold -= totalGold;
      // Adiciona resultado
      if (resultDef.category === 'equipment' || resultDef.category === 'fusion_catalyst') {
        for (let i = 0; i < quantity * recipe.resultQuantity; i++) {
          addEquipment(recipe.resultItemId);
        }
      } else {
        addItem(recipe.resultItemId, recipe.resultQuantity * quantity);
      }
      addToast(`Fabricou ${quantity * recipe.resultQuantity}x ${resultDef.name}!`, 'success');
      SFX.achievement();
      unlockAchievement('first_craft'); // v0.16.9: conquista "Mão na Massa"
      checkAndUnlockAchievements(); // v0.16.9: re-check para equip_10, items_500, etc.
      rerender();
    }, 'Erro ao fabricar item');
  }, [addToast, rerender, safe, removeStackable, addItem, addEquipment, unlockAchievement, checkAndUnlockAchievements]);

  // equipFusionCatalyst: vincula um catalyst ao monstro ativo. Se já tiver um catalyst
  // OU amuleto equipado, devolve ao inventário (slot único — mutuamente exclusivos).
  const equipFusionCatalyst = useCallback((uid: string, stay?: boolean) => {
    safe(() => {
      const gs = gsRef.current;
      if (!gs.monster) { addToast('Nenhum monstro ativo!', 'danger'); SFX.error(); return; }
      const eq = gs.inventory?.equipments.find((e) => e.uid === uid);
      if (!eq) return;
      const def = getItemDef(eq.itemId);
      if (!def || def.category !== 'fusion_catalyst') { addToast('Item nao e um catalisador.', 'danger'); return; }
      if (!def.fusionCompatibleElements || !def.fusionCompatibleElements.includes(gs.monster.element)) {
        addToast('Catalisador incompativel com este monstro!', 'danger'); SFX.error(); return;
      }
      const m = gs.monster as any;
      // v0.16.2: Se já tem um catalyst equipado, devolve ao inventário
      if (gs.monster.fusionItemId) {
        const oldUid = gs.monster.fusionItemId;
        const oldItemId = m.fusionItemDefId as string | undefined;
        if (gs.inventory && oldItemId) {
          gs.inventory.equipments.push({ uid: oldUid, itemId: oldItemId });
        }
        gs.monster.fusionItemId = null;
        m.fusionItemDefId = undefined;
      }
      // v0.16.2: Se já tem um AMULETO equipado, devolve ao inventário e reverte bônus de HP max (slot único)
      if (gs.monster.equippedItemId) {
        const oldAmuUid = gs.monster.equippedItemId;
        const oldAmuItemId = m.equippedItemDefId as string | undefined;
        const oldAmuDef = oldAmuItemId ? getItemDef(oldAmuItemId) : null;
        if (oldAmuDef?.statBonus?.hpBonus) {
          gs.monster.maxHp = Math.max(1, gs.monster.maxHp - oldAmuDef.statBonus.hpBonus);
          gs.monster.hp = Math.min(gs.monster.hp, gs.monster.maxHp);
        }
        if (gs.inventory && oldAmuItemId) {
          gs.inventory.equipments.push({ uid: oldAmuUid, itemId: oldAmuItemId });
        }
        gs.monster.equippedItemId = null;
        m.equippedItemDefId = undefined;
      }
      // Vincula o novo catalyst
      gs.monster.fusionItemId = uid;
      m.fusionItemDefId = eq.itemId;
      // Remove do inventário
      if (gs.inventory) {
        gs.inventory.equipments = gs.inventory.equipments.filter((e) => e.uid !== uid);
      }
      addToast(`${def.name} vinculado a ${gs.monster.name}!`, 'success');
      SFX.click();
      setInventoryOpen(false); // fecha o inventário
      if (!stay) setEquipmentOpen(true); // reabre o modal de equipamento
      rerender();
    }, 'Erro ao vincular catalisador');
  }, [addToast, rerender, safe]);

  // unequipFusionCatalyst: desvincula o catalyst do monstro ativo.
  const unequipFusionCatalyst = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      if (!gs.monster || !gs.monster.fusionItemId) return;
      const uid = gs.monster.fusionItemId;
      const itemId = (gs.monster as any).fusionItemDefId as string | undefined;
      if (gs.inventory && itemId) {
        gs.inventory.equipments.push({ uid, itemId });
      }
      gs.monster.fusionItemId = null;
      (gs.monster as any).fusionItemDefId = undefined;
      addToast('Catalisador desvinculado.', 'info');
      SFX.click();
      rerender();
    }, 'Erro ao desvincular catalisador');
  }, [addToast, rerender, safe]);

  // learnRecipe: aprende uma receita de crafting (para uso futuro por quests/eventos).
  const learnRecipe = useCallback((recipeId: string) => {
    const gs = gsRef.current;
    if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
    if (!gs.inventory.learnedRecipes.includes(recipeId)) {
      gs.inventory.learnedRecipes.push(recipeId);
    }
  }, []);

  // ===== Confirm modal helper =====
  const showConfirm = useCallback(
    (title: string, message: string, onConfirm: () => void, opts?: { confirmLabel?: string; cancelLabel?: string; danger?: boolean }) => {
      setConfirmState({
        title,
        message,
        confirmLabel: opts?.confirmLabel || 'Confirmar',
        cancelLabel: opts?.cancelLabel || 'Cancelar',
        onConfirm,
        danger: opts?.danger ?? true,
      });
    },
    [],
  );

  // ===== Rune system (extracted to useRuneSystem hook) =====
  // Refatorado: toda a lógica de runas/invocação (initRuneCanvas, getRunePoint,
  // onRunePointerDown/Move/Up, clearRune, summonMonster, confirmMonster,
  // discardMonster, redrawMonster, goSummonFromRanch) foi extraída para o hook
  // `useRuneSystem` em ./hooks/useRuneSystem.ts. O hook recebe todas as deps via
  // params e retorna as mesmas funções que antes eram definidas inline aqui.
  // ===== Save / Load (3 slots) =====
  // Refatorado: toda a lógica de save/load (saveGame, loadGame, doSave, autoSave,
  // exportSave, importSave, applySave, doLoad, confirmLoadWarning) foi extraída
  // para o hook `useSaveSystem` em ./hooks/useSaveSystem.ts. O hook recebe todas
  // as deps via params (setters, refs, helpers) e retorna as mesmas funções que
  // antes eram definidas inline aqui.
  const {
    saveGame,
    loadGame,
    doSave,
    autoSave,
    exportSave,
    importSave,
    applySave,
    doLoad,
    confirmLoadWarning,
  } = useSaveSystem({
    gsRef,
    safe,
    addToast,
    setErrorMsg,
    setSaveModalMode,
    setHasAutoSave,
    setLoadWarning,
    setLegacyDeathWarning,
    setOnlineSaveInfo,
    showScreen,
    checkAndUnlockAchievements,
    loadWarning,
    userRef,
  });

  const {
    initRuneCanvas,
    getRunePoint,
    onRunePointerDown,
    onRunePointerMove,
    onRunePointerUp,
    clearRune,
    summonMonster,
    confirmMonster,
    discardMonster,
    redrawMonster,
    goSummonFromRanch,
  } = useRuneSystem({
    gsRef,
    safe,
    addToast,
    rerender,
    showScreen,
    trackQuest,
    checkAndUnlockAchievements,
    unlockAchievement,
    runeCanvasRef,
    runeStrokesRef,
    runeCurrentRef,
    runeDrawingRef,
    setSummoning,
    setSummonFast,
    celebrateLegendary,
    autoSave,
  });

  useEffect(() => {
    initRuneCanvas();
  }, [initRuneCanvas]);

  // ===== Week start message (moved up — needed by useMonsterActions) =====
  const showWeekStartMessage = useCallback((week: number) => {
    setWeekStartMessage(week);
    SFX.achievement();
  }, []);

  // ===== Monster actions (extracted to useMonsterActions hook) =====
  // Refatorado: toda a lógica de ações de monstro (recordMonthlyStatDay,
  // applyDailyEffects, feedMonster, trainMonster, restMonster, harvestGoldSeed,
  // releaseMonster, cryoStore, petMonster, treatMonster, playMonster) foi extraída
  // para o hook `useMonsterActions` em ./hooks/useMonsterActions.ts. O hook recebe
  // todas as deps via params e retorna as mesmas funções que antes eram definidas
  // inline aqui.
  const {
    recordMonthlyStatDay,
    applyDailyEffects,
    feedMonster,
    trainMonster,
    restMonster,
    harvestGoldSeed,
    releaseMonster,
    cryoStore,
    petMonster,
    treatMonster,
    playMonster,
  } = useMonsterActions({
    gsRef,
    safe,
    addToast,
    rerender,
    autoSave,
    flushQuestPopupQueue,
    checkAndUnlockAchievements,
    unlockAchievement,
    trackQuest,
    spawnParticles,
    floatStat,
    updateVignettes,
    refreshRanchMusic,
    showConfirm,
    showWeekStartMessage,
    setMiniPanel,
    setLevelUpData,
    setGoldSeedModal,
    setEventState,
    setCombatResultModal,
    setAgingWarning,
    setApexWarning,
    setDeathModal,
    setSadRefusalModal,
    setMalnutritionWarning,
    questCompleteQueueRef,
    agingWarnedRef,
    apexWarnedRef,
    ranchCanvasRef,
    heartIdRef,
    setHearts,
    gameSettings,
  });

  // ===== Debug Console API =====
  // Expõe funções no window.rr para testes via DevTools console.
  // Útil para QA, balanceamento, testes de fluxo.
  useEffect(() => {
    (window as any).RR = (window as any).rr = {
      // ===== Estado (leitura) =====
      gs: gsRef,
      get gold() { return gsRef.current.gold; },
      get day() { return gsRef.current.day; },
      get monster() { return gsRef.current.monster; },
      get pity() { return gsRef.current.summonsSinceLegendary; },
      get alphaKills() { return gsRef.current.alphaKills; },
      get cosmicCooldown() {
        const progress = gsRef.current.cosmicProgress ?? 5;
        const charges = gsRef.current.cosmicCharges ?? 1;
        if (charges >= 1) return 0; // carregada
        return 5 - progress; // dias restantes
      },
      get state() {
        const g = gsRef.current;
        return {
          day: g.day, gold: g.gold, wins: g.wins,
          totalSummons: g.totalSummons, totalFusions: g.totalFusions,
          maxStreak: g.maxStreak, alphaKills: g.alphaKills,
          pity: g.summonsSinceLegendary + '/50',
          cosmicCooldown: (g.cosmicCharges ?? 1) >= 1 ? 'Carregada' : 'Carregando...',
          weather: g.weather === 'rain' ? `rain (${g.weatherDaysLeft}d)` : 'clear',
          monster: g.monster ? {
            name: g.monster.name, element: g.monster.element,
            level: g.monster.level, hp: g.monster.hp + '/' + g.monster.maxHp,
            attack: g.monster.attack, defense: g.monster.defense,
            speed: g.monster.speed, magic: g.monster.magic,
            age: g.monster.activeDays ?? (g.day - g.monster.birthDay),
            hunger: g.monster.hunger, happiness: g.monster.happiness,
            energy: g.monster.energy,
            rarity: g.monster.rarity, maxLevel: g.monster.maxLevel,
            favoriteFood: g.monster.favoriteFoodIdx,
            shiny: g.monster.shiny === true,
            maxAttack: g.monster.maxAttack, maxDefense: g.monster.maxDefense,
            maxSpeed: g.monster.maxSpeed, maxMagic: g.monster.maxMagic,
          } : null,
        };
      },
      // ===== Lista 0609: rr.pass('IDDQD') — desbloqueia o console =====
      // Antes de chamar pass('IDDQD'), todas as funções que MODIFICAM estado
      // retornam 'Console locked.' sem executar. LEITURA e help continuam disponíveis.
      pass(code: string) {
        if (code === 'IDDQD') {
          consoleUnlocked = true;
          return 'Console desbloqueado! Todos os comandos disponiveis.';
        }
        return 'Codigo incorreto.';
      },
      setGold(n: number) { if (!consoleUnlocked) return 'Console locked.'; gsRef.current.gold = Math.max(0, n); rerender(); autoSave(); return `Gold: ${n}`; },
      addGold(n: number) { if (!consoleUnlocked) return 'Console locked.'; gsRef.current.gold += n; rerender(); autoSave(); return `Gold: ${gsRef.current.gold}`; },
      setDay(n: number) { if (!consoleUnlocked) return 'Console locked.'; gsRef.current.day = Math.max(1, n); rerender(); autoSave(); return `Day: ${gsRef.current.day}`; },
      advanceDay(n = 1) {
        if (!consoleUnlocked) return 'Console locked.';
        const g = gsRef.current;
        if (!g.monster) return 'No monster';
        for (let i = 0; i < n; i++) {
          // ===== Playtest log: flush das ações do dia anterior antes de avançar =====
          PlaytestLog.flushDayActions(g);
          g.day++; applyDailyEffects(g, g.monster);
          // ===== Playtest log: registra o novo dia (snapshot pós-applyDailyEffects) =====
          PlaytestLog.logDay(g, []);
        }
        rerender(); autoSave();
        return `Day: ${g.day}, Monster age: ${g.monster.activeDays}`;
      },
      setPity(n: number) { if (!consoleUnlocked) return 'Console locked.'; gsRef.current.summonsSinceLegendary = Math.max(0, Math.min(50, n)); rerender(); return `Pity: ${gsRef.current.summonsSinceLegendary}/50`; },
      maxPity() { if (!consoleUnlocked) return 'Console locked.'; gsRef.current.summonsSinceLegendary = 50; rerender(); return 'Pity max! Proxima invocacao = 20% lendario'; },
      resetPity() { if (!consoleUnlocked) return 'Console locked.'; gsRef.current.summonsSinceLegendary = 0; rerender(); return 'Pity resetado'; },
      addAlphaKills(n = 5) { if (!consoleUnlocked) return 'Console locked.'; gsRef.current.alphaKills += n; rerender(); autoSave(); return `Alpha kills: ${gsRef.current.alphaKills}`; },
      resetCosmic() { if (!consoleUnlocked) return 'Console locked.'; gsRef.current.cosmicProgress = 5; gsRef.current.cosmicCharges = 1; rerender(); autoSave(); return 'Energia Cosmica carregada!'; },
      // ===== Clima de chuva (Task 11): rr.rain() ativa/desativa chuva no rancho =====
      // Uso: rr.rain()       -> ativa chuva por 3 dias (default)
      //      rr.rain(2)      -> ativa chuva por 2 dias
      //      rr.rain(0)      -> desativa chuva (céu limpo)
      rain(days = 3) {
        if (!consoleUnlocked) return 'Console locked.';
        const g = gsRef.current;
        if (days <= 0) {
          g.weather = null; g.weatherDaysLeft = 0;
          g.rainbowBlessedStats = []; g.rainbowWeek = -1; // reset arco-íris ao desativar chuva
          refreshRanchMusic();
          rerender(); autoSave();
          return 'Chuva desativada. Ceu limpo.';
        }
        g.weather = 'rain'; g.weatherDaysLeft = Math.max(1, Math.floor(days));
        g.rainbowBlessedStats = []; g.rainbowWeek = -1; // nova chuva = arco-íris não rolado (use rr.rainbow)
        refreshRanchMusic();
        rerender(); autoSave();
        return `Chuva ativada! ${g.weatherDaysLeft} dia(s) restante(s). Arco-íris: NAO rolado (use rr.rainbow() para forcar).`;
      },
      // ===== rr.rainbow: força o arco-íris (Rework 0809-31) =====
      // Rework: agora o arco-íris seleciona 1-4 stats abençoados que persistem enquanto
      // durar a chuva. O bônus é VISÍVEL no menu de treino (range +5~6, cor roxa, tag 🌈).
      // Mecânica real: 10% de chance ao iniciar chuva. Este comando ignora a chance.
      // Uso: rr.rainbow()           -> arco-íris com 1-4 stats aleatórios (padrão natural)
      //      rr.rainbow('all')       -> abençoa TODOS os 4 stats (para teste visual completo)
      //      rr.rainbow('attack')    -> abençoa apenas ataque (stat específico)
      //      rr.rainbow('clear')     -> remove o arco-íris atual
      rainbow(statOrMode?: 'all' | 'clear' | 'attack' | 'defense' | 'speed' | 'magic') {
        if (!consoleUnlocked) return 'Console locked.';
        const gs = gsRef.current;
        const m = gs.monster;
        if (!m) return 'Sem monstro ativo. Invoque um monstro primeiro.';
        // clear: remove o arco-íris
        if (statOrMode === 'clear') {
          gs.rainbowBlessedStats = [];
          gs.rainbowWeek = -1;
          rerender(); autoSave();
          return 'Arco-íris removido.';
        }
        // Garante chuva ativa (pré-requisito da mecânica)
        if (gs.weather !== 'rain') {
          gs.weather = 'rain';
          gs.weatherDaysLeft = Math.max(1, gs.weatherDaysLeft || 3);
          refreshRanchMusic();
        }
        // Seleciona stats abençoados
        const allStats = ['attack', 'defense', 'speed', 'magic'];
        let blessed: string[];
        if (statOrMode === 'all') {
          blessed = [...allStats];
        } else if (statOrMode && allStats.includes(statOrMode)) {
          blessed = [statOrMode];
        } else {
          // Padrão natural: 1-4 stats aleatórios (mesma lógica do applyDailyEffects)
          const count = 1 + Math.floor(Math.random() * 4);
          const shuffled = [...allStats].sort(() => Math.random() - 0.5);
          blessed = shuffled.slice(0, count);
        }
        gs.rainbowBlessedStats = blessed;
        gs.rainbowWeek = getWeekNumber(gs.day);
        SFX.achievement();
        addToast(`🌈 Arco-íris forçado! Stats abençoados: ${blessed.map(s => s.toUpperCase()).join(', ')}. +2 base ao treinar UM destes stats (1x por chuva — o arco-íris se desfaz ao usá-lo).`, 'gold');
        spawnParticles('fa-rainbow', '#b388ff', 12);
        rerender(); autoSave();
        return `🌈 Arco-íris ativo! ${blessed.length} stat(s) abençoado(s): ${blessed.join(', ')}. Chuva: ${gs.weatherDaysLeft} dia(s). Treine UM para consumir o bonus (+2 base).`;
      },
      setStat(stat: 'attack' | 'defense' | 'speed' | 'magic' | 'hp' | 'maxHp' | 'level' | 'hunger' | 'happiness' | 'energy', value: number) {
        if (!consoleUnlocked) return 'Console locked.';
        const m = gsRef.current.monster;
        if (!m) return 'No monster';
        if (stat === 'hp') m.hp = Math.max(0, Math.min(m.maxHp, value));
        else if (stat === 'level') m.level = Math.max(1, Math.min(m.maxLevel, value));
        else (m as any)[stat] = Math.max(0, value);
        rerender(); autoSave();
        return `${stat}: ${(m as any)[stat]}`;
      },
      maxStats() {
        if (!consoleUnlocked) return 'Console locked.';
        const m = gsRef.current.monster;
        if (!m) return 'No monster';
        m.attack = m.maxAttack || 99; m.defense = m.maxDefense || 99;
        m.speed = m.maxSpeed || 99; m.magic = m.maxMagic || 99;
        m.hp = m.maxHp; m.energy = 100; m.hunger = 100; m.happiness = 100;
        m.level = m.maxLevel;
        rerender(); autoSave();
        return 'Monstro maximizado!';
      },
      // rr.god() liga/desliga; rr.god(true/false) força. Não altera força nem pontuação.
      god(value?: boolean) {
        if (!consoleUnlocked) return 'Console locked.';
        const next = value ?? !isGod();
        setGod(next, gsRef.current.monster, gsRef.current.battle);
        addToast(next ? '🛡️ God mode ligado' : 'God mode desligado', 'gold');
        rerender(); autoSave();
        return next ? 'GOD MODE ligado: vida, energia, fome e felicidade cheias.' : 'God mode desligado.';
      },
      godMode(value?: boolean) { return (this as any).god(value); },
      setAge(days: number) {
        if (!consoleUnlocked) return 'Console locked.';
        const m = gsRef.current.monster;
        if (!m) return 'No monster';
        m.activeDays = Math.max(0, days);
        rerender(); autoSave();
        return `Idade: ${m.activeDays} dias`;
      },
      // ===== rr.shiny: ativa/desativa a flag de cromático do monstro ativo =====
      // Uso: rr.shiny()        -> ativa cromático (se já estiver, mantém)
      //      rr.shiny(true)    -> força ativar
      //      rr.shiny(false)   -> força desativar
      //      rr.shiny('toggle') -> inverte o estado atual (default)
      shiny(force?: boolean | 'toggle') {
        if (!consoleUnlocked) return 'Console locked.';
        const m = gsRef.current.monster;
        if (!m) return 'No monster';
        const current = m.shiny === true;
        let next: boolean;
        if (force === 'toggle' || force == null) next = !current;
        else next = !!force;
        m.shiny = next;
        rerender(); autoSave();
        return next
          ? `${m.name} agora e CROMATICO! Cores invertidas e faiscas ativadas.`
          : `${m.name} nao e mais cromatico.`;
      },
      heal() {
        if (!consoleUnlocked) return 'Console locked.';
        const m = gsRef.current.monster;
        if (!m) return 'No monster';
        m.hp = m.maxHp;
        // v0.41.9: também atualiza o HP do estado de batalha se estiver em combate
        const b = gsRef.current.battle;
        if (b) { b.player.hp = m.maxHp; b.player.maxHp = m.maxHp; }
        rerender(); autoSave();
        return `${m.name} HP restaurado!`;
      },
      fullheal() {
        if (!consoleUnlocked) return 'Console locked.';
        const m = gsRef.current.monster;
        if (!m) return 'No monster';
        m.hp = m.maxHp; m.energy = 100; m.hunger = 100; m.happiness = 100;
        // v0.41.9: também atualiza o estado de batalha se estiver em combate
        const b = gsRef.current.battle;
        if (b) { b.player.hp = m.maxHp; b.player.maxHp = m.maxHp; b.player.energy = 100; }
        rerender(); autoSave();
        return `${m.name} totalmente curado!`;
      },
      // ===== Lista 0609: rr.addExp(n) — adiciona EXP ao monstro ativo =====
      // Se a EXP acumulada passar o threshold, dispara checkLevelUp em 300ms
      // (mesmo padrão usado em buyItem/crystal-reward para level-up visual).
      addExp(n: number) {
        if (!consoleUnlocked) return 'Console locked.';
        const m = gsRef.current.monster;
        if (!m) return 'No monster';
        m.exp += Math.max(0, Math.floor(n));
        rerender();
        autoSave();
        if (m.exp >= m.expNext) {
          setTimeout(() => {
            const res = checkLevelUp(m, gsRef.current.day);
            if (res.triggered && res.result) {
              triggerLevelUp(res.result);
              if (res.result.isCrit) SFX.critical();
              rerender();
            }
          }, 300);
        }
        return `+${n} EXP (total: ${m.exp}/${m.expNext})`;
      },
      save() { if (!consoleUnlocked) return 'Console locked.'; autoSave(); return 'Jogo salvo!'; },
      reload() { if (!consoleUnlocked) return 'Console locked.'; window.location.reload(); },
      clearSaves() {
        if (!consoleUnlocked) return 'Console locked.';
        if (!confirm('Apagar TODOS os saves locais?')) return 'Cancelado';
        for (let i = 0; i < 5; i++) try { localStorage.removeItem('runa_rancher_slot_' + i); } catch {}
        try { localStorage.removeItem('runa_rancher_slot_98'); localStorage.removeItem('runa_rancher_slot_99'); } catch {}
        return 'Saves apagados. Recarregue.';
      },
      // ===== rr.gallery: desbloqueia TODAS as formas na galeria (temporário) =====
      // Não salva — ao recarregar a página, volta ao estado real da galeria.
      // Útil para visualizar/review todos os sprites sem precisar invocar cada um.
      gallery() {
        if (!consoleUnlocked) return 'Console locked.';
        const g = gsRef.current;
        const allKeys = getAllFormKeys().map(f => f.key);
        const before = g.gallery.size;
        allKeys.forEach(k => g.gallery.add(k));
        rerender();
        return `Galeria desbloqueada! ${allKeys.length} formas visíveis (era ${before}). NÃO SALVO — recarregue para reverter.`;
      },
      // ===== rr.galreset: oculta formas não vistas (formCounts = 0) =====
      // Remove da galeria todas as formas que nunca foram invocadas/fundidas.
      galreset() {
        if (!consoleUnlocked) return 'Console locked.';
        const g = gsRef.current;
        const fc = g.formCounts || {};
        const before = g.gallery.size;
        const toRemove: string[] = [];
        g.gallery.forEach((key: string) => {
          if (!fc[key] || fc[key] === 0) toRemove.push(key);
        });
        toRemove.forEach(k => g.gallery.delete(k));
        rerender();
        return `Galeria limpa! ${toRemove.length} formas não vistas removidas (era ${before}, agora ${g.gallery.size}). NÃO SALVO — recarregue para reverter.`;
      },
      // ===== PLAYTEST LOG: rr.testmode() + rr.testlog() =====
      // Sistema de captura de dados para análise de balanceamento.
      // NÃO liga god mode — teste com jogo real para dados válidos.
      // Captura: dias, ações do dia, combates, turnos (dano/HP/energia/debuffs/cooldowns),
      // críticos, eficácia elemental, skills usadas vs nunca usadas.
      testmode() {
        const r = PlaytestLog.toggle();
        addToast(r.message, r.active ? 'gold' : 'info');
        return r.message;
      },
      testlog(arg?: 'clear' | 'status') {
        if (arg === 'clear') return PlaytestLog.clearLog();
        if (arg === 'status') return PlaytestLog.status();
        const log = PlaytestLog.getFormattedLog();
        console.log(log);
        return 'Log exibido no console (' + log.length + ' chars). Copie com window.getSelection() ou use rr.testlog("status") para resumo.';
      },
      // ===== v0.35.2: rr.tournament() — força um torneio hoje (debug) =====
      // Uso: rr.tournament()               -> força Torneio Regional hoje + inscreve
      //      rr.tournament('grand')        -> força Grande Torneio hoje + inscreve
      //      rr.tournament('ascension')    -> força Torneio de Ascensão (16) + inscreve
      //      rr.tournament('champion')     -> força Torneio dos Campeões + inscreve
      //      rr.tournament('clear')        -> remove torneio ativo e inscrições
      // Requer desbloqueio do console (rr.pass com senha de desenvolvedor) primeiro.
      tournament(type?: 'regional' | 'grand' | 'ascension' | 'champion' | 'clear') {
        if (!consoleUnlocked) return 'Console locked. Comandos de modificacao requerem desbloqueio do desenvolvedor.';
        const gs = gsRef.current;
        if (type === 'clear') {
          const col = getColiseum(gs);
          col.activeTournament = null;
          col.registrations = {};
          autoSave();
          rerender();
          return 'Torneios limpos. Use rr.tournament() para criar um novo.';
        }
        const tType = type || 'regional';
        const def = TOURNAMENT_DEFS[tType];
        // Cria um torneio "hoje" manipulando o calendário:
        // Forçamos o eventDay = gs.day (hoje) criando uma inscrição fake.
        const eventDay = gs.day;
        const key = getTournamentKey(tType, eventDay);
        const col = getColiseum(gs);
        // Inscreve o jogador (se tem monstro)
        if (!gs.monster) return 'Nenhum monstro ativo! Invoque um monstro primeiro.';
        col.registrations[key] = {
          registered: true,
          registeredDay: gs.day,
          monsterName: gs.monster.name,
          monsterTier: 'bronze',
          monsterStatPoints: 50,
        };
        autoSave();
        rerender();
        // Navega ao coliseu
        showScreen('coliseum');
        return `${def.name} forçado para HOJE (dia ${eventDay})! Você está inscrito. Vá ao Portão para entrar na arena.`;
      },
      // ===== v0.40.10: rr.export() — baixa os 3 CSVs de análise (itens, conquistas, magias) =====
      // Disponível SEM senha (é só export de dados estáticos, não modifica estado).
      // Baixa 3 arquivos: runa_itens_equipamentos.csv, runa_conquistas.csv, runa_magias.csv
      export() {
        exportItemsCsv();
        exportAchievementsCsv();
        exportSpellsCsv();
        return 'Exportando 3 CSVs: runa_itens_equipamentos.csv + runa_conquistas.csv + runa_magias.csv';
      },
      // ===== v0.41: rr.dungeon() — força descoberta de masmorra (debug) =====
      // Gera uma masmorra no mapa para teste. Requer desbloqueio do console.
      dungeon(type?: 'caverna' | 'derrelito' | 'masmorra') {
        if (!consoleUnlocked) return 'Console locked. Comandos de modificacao requerem desbloqueio do desenvolvedor.';
        const gs = gsRef.current;
        if (!gs.monster) return 'Nenhum monstro ativo!';
        const seed = (gs.monster.seed ?? gs.day) ^ (gs.day * 31);
        gs.dungeon = generateDungeon(seed, gs.monster.level, gs.day, type);
        autoSave();
        rerender();
        return `${getDungeonTypeDef(gs.dungeon.type).name} gerada! Nível ${gs.dungeon.level}, ${gs.dungeon.rooms.length} salas. Vá ao mapa para explorar.`;
      },
      // ===== v0.44.5: rr.fusionkit — kit de teste de fusão =====
      // Cria 2 monstros Lv5 puros no CRYO + ouro. Opcionalmente vincula o
      // catalisador do par ao primeiro pai (fora do inventário — como equipar).
      // Uso: rr.fusionkit() | rr.fusionkit('ignis','umbra') | rr.fusionkit('lux','ventus', false)
      //      rr.fusionkit('ignis','umbra', false, true) — true no 4º arg = Amuleto da Sorte no pai A
      fusionkit(elemA?: string, elemB?: string, withCatalyst?: boolean, withLuckyAmulet?: boolean) {
        if (!consoleUnlocked) return 'Console locked. Comandos de modificacao requerem desbloqueio do desenvolvedor.';
        const gs = gsRef.current;
        const mk = (el: ElementKey, tag: string) => {
          const m = makeMonsterFromRune({
            element: el, form: 0, bp: 60,
            stats: { maxHp: 120, attack: 22, defense: 16, speed: 16, magic: 22 },
          } as RuneAnalysis, gs.day);
          // determinístico para o kit: comum, forma base, Lv5 (mínimo p/ fundir)
          m.rarity = 'common';
          m.form = 0;
          m.variant = 'a';
          m.level = 5;
          m.exp = 0;
          m.name = 'Kit ' + tag;
          return m;
        };
        const eA = (elemA || 'ignis') as ElementKey;
        const eB = (elemB || 'umbra') as ElementKey;
        const a = mk(eA, EL[eA]?.name || 'A');
        const b = mk(eB, EL[eB]?.name || 'B');
        if (withCatalyst !== false) {
          const key = [gBE(a), gBE(b)].sort().join('_');
          const def = FUSION_CATALYST_ITEMS.find((i) => i.fusionResult === key);
          if (def) {
            a.fusionItemId = generateItemUid();
            a.fusionItemDefId = def.id;
          }
        }
        if (withLuckyAmulet) {
          a.equippedItemId = generateItemUid();
          a.equippedItemDefId = 'amulet_lucky';
        }
        gs.freezer = [a, b];
        gs.freezerSel = [];
        gs.gold += 500;
        autoSave();
        rerender();
        return `Kit de fusao no CRYO: ${a.name} Lv5${a.fusionItemDefId ? ' + catalisador' : ''}${a.equippedItemDefId ? ' + amuleto da sorte' : ''} + ${b.name} Lv5. Ouro +500. Va ao CRYO, selecione os 2 e funda.`;
      },
      help() {
        console.log(`
🎮 RunaRancher Debug Console (window.rr)

LEITURA (sempre disponivel):
  rr.state, rr.gold, rr.day, rr.monster, rr.pity, rr.alphaKills, rr.cosmicCooldown

SENHA (desbloqueia modificacao):
  rr.pass('<senha>')  -> desbloqueia TODOS os comandos de modificacao
  (senha restrita ao desenvolvedor — não disponível para jogadores)

MODIFICACAO (requer desbloqueio via rr.pass primeiro):
  rr.setGold(99999), rr.addGold(1000), rr.setDay(50), rr.advanceDay(10)
  rr.setPity(49), rr.maxPity(), rr.addAlphaKills(5), rr.resetCosmic()
  rr.rain()         -> ativa chuva por 3 dias
  rr.rain(2)        -> ativa chuva por 2 dias
  rr.rain(0)        -> desativa chuva (céu limpo)
  rr.rainbow()      -> força arco-íris (1-4 stats abençoados, +2 base ao treinar)
  rr.rainbow('all') -> abençoa TODOS os 4 stats (teste visual completo)
  rr.rainbow('attack') -> abençoa apenas ataque
  rr.rainbow('clear')  -> remove o arco-íris atual

MONSTRO:
  rr.setStat('attack', 99), rr.setStat('hp', 999), rr.setStat('level', 30)
  rr.maxStats(), rr.setAge(50)
  rr.god()           -> liga/desliga imortal (vida, energia, fome, felicidade cheias)
  rr.shiny()         -> ativa/desativa cromático no monstro ativo (toggle)
  rr.shiny(true)     -> força cromático ON
  rr.shiny(false)    -> força cromático OFF
  rr.addExp(500)     -> adiciona 500 EXP (dispara level-up se passar do threshold)

GALERIA:
  rr.gallery()       -> desbloqueia TODAS as formas (temporário, não salva)
  rr.galreset()      -> oculta formas não vistas (formCounts = 0)

UTIL:
  rr.heal(), rr.fullheal(), rr.save(), rr.reload(), rr.clearSaves()

COLISEU (debug):
  rr.tournament()            -> forca Torneio Regional hoje + inscreve
  rr.tournament('grand')     -> forca Grande Torneio hoje + inscreve
  rr.tournament('ascension') -> forca Torneio de Ascensao (16) + inscreve
  rr.tournament('clear')     -> remove torneio ativo e inscricoes

MASMORRAS (debug):
  rr.dungeon()           -> gera masmorra aleatoria no mapa (nivel do jogador ±2)
  rr.dungeon('caverna')  -> forca tipo caverna
  rr.dungeon('derrelito')-> forca tipo derrelito
  rr.dungeon('masmorra') -> forca tipo masmorra

FUSAO (debug — v0.44.5):
  rr.fusionkit()                       -> ignis Lv5 + umbra Lv5 no CRYO + catalisador do par no pai A (+500 ouro)
  rr.fusionkit('lux','ventus')         -> par Aurora (sorte) com catalisador (nao existe p/ esse par — kit sem item)
  rr.fusionkit('ignis','umbra', false) -> kit SEM catalisador (teste da progressão/chance)
  rr.fusionkit('lux','ventus', false, true) -> pai A com Amuleto da Sorte (teste do +10%)

PLAYTEST LOG (para análise de balanceamento — NÃO liga god mode):
  rr.testmode()         -> liga/desliga captura (toggle). Jogue normalmente.
  rr.testlog()          -> exibe log acumulado no console (copie e cole p/ análise)
  rr.testlog('status')  -> resumo numérico (dias, combates, vitórias, turnos médios)
  rr.testlog('clear')   -> limpa o log (começar um teste novo)

EXPORT CSV (sempre disponivel — não modifica estado):
  rr.export()           -> baixa 3 CSVs p/ análise em planilha:
                           runa_itens_equipamentos.csv (itens/equipamentos)
                           runa_conquistas.csv (conquistas)
                           runa_magias.csv (magias/skills)
        `);
        return 'Ajuda exibida no console!';
      },
    };
    console.log('%c🎮 RunaRancher Debug Console ativo! Digite rr.help(). Comandos de modificacao requerem desbloqueio (senha restrita ao desenvolvedor).', 'color:#2ecc71;font-weight:bold');
  }, [rerender, autoSave, applyDailyEffects, refreshRanchMusic, checkLevelUp, setLevelUpData]);

  // ===== Open mini panel =====
  const openMiniPanel = useCallback(
    (type: 'feeding' | 'training') => {
      safe(() => {
        const gs = gsRef.current;
        const m = gs.monster;
        if (!m) return;
        // Recusa por tristeza — checagem para alimentar/treinar
        if (type === 'feeding' && m.hunger >= 95) {
          addToast(m.name + ' esta cheio!', 'danger');
          return;
        }
        if (type === 'training' && m.energy < 20) {
          addToast('Energia insuficiente!', 'danger');
          return;
        }
        // calcula posição
        const rightCol = document.querySelector('.rr-ranch-actions-panel');
        const anchor = document.getElementById('ranch-element');
        const btnRef = document.getElementById('btn-open-' + type);
        if (anchor && btnRef && rightCol) {
          const aRect = anchor.getBoundingClientRect();
          const rRect = rightCol.getBoundingClientRect();
          const topPos = aRect.bottom + 6;
          const panelW = Math.max(Math.min(rRect.width, 480), 240);
          const leftPos = Math.max(8, rRect.right - panelW);
          const maxH = Math.max(Math.min(window.innerHeight - topPos - 16, 600), 220);
          setMiniPanelPos({ top: topPos, left: leftPos, width: panelW, maxHeight: maxH });
        }
        setMiniPanel(type);
      }, 'Erro ao abrir painel');
    },
    [addToast],
  );

  const closeMiniPanel = useCallback(() => {
    setMiniPanel(null);
    setMiniPanelPos(null);
  }, []);

  // ===== Fusion (extracted to useFusion hook) =====
  // Refatorado: toda a lógica de fusão (toggleFreezerSlot, thawMonster,
  // executeFusion, closeFusionReveal) foi extraída para o hook `useFusion`
  // em ./hooks/useFusion.ts. O hook recebe todas as deps via params e retorna
  // as mesmas funções que antes eram definidas inline aqui.
  const {
    toggleFreezerSlot,
    thawMonster,
    executeFusion,
    closeFusionReveal,
  } = useFusion({
    gsRef,
    safe,
    addToast,
    rerender,
    showScreen,
    spawnParticles,
    updateVignettes,
    trackQuest,
    unlockAchievement,
    checkAndUnlockAchievements,
    setFusing,
    setFusionReveal,
    celebrateLegendary,
    autoSave,
  });

  // ===== Battle state (must be declared before useBattle consumes setters) =====
  const [rewindAnim, setRewindAnim] = useState(false);
  const [cosmicResult, setCosmicResult] = useState<CosmicResultData | null>(null);
  // LIST-0609-BATCH3: modal "Rota Conquistada!" exibido ao derrotar o boss elemental.
  // Setado por useBattle.onBattleWin quando b.isElementalBoss é true. Fechado pelo
  // botão do modal (limpa a state e volta ao rancho via endBattle).
  const [routeConquered, setRouteConquered] = useState<{ routeId: string; routeName: string; reward: number; fragmentoElement?: string } | null>(null);
  // 0809-78b: modal "Fragmento Elemental" exibido ao dropar um fragmento do boss T2 RAID.
  // Setado por useBattle.onBattleWin quando o fragmento dropou (5% + 2% per kill, max 15%).
  // Fechado pelo botão Sim/Não do modal — Sim aprende a Ultimate Instável no monstro.
  const [fragmentoModal, setFragmentoModal] = useState<import('./hooks/useBattle').FragmentoModalData | null>(null);
  // v0.15.0.23: NPC dialog exibido quando o monstro morre em combate durante o tutorial (step 6).
  // O NPC comenta que o inimigo era forte e encaminha para a etapa de invocação.
  // Setado por useBattle.endBattle quando b.playerDied && tutorialStep === 6.
  const [tutorialCombatDeathNPC, setTutorialCombatDeathNPC] = useState<string | null>(null);
  // v0.35.2: Modal de resultado do torneio do coliseu. Abre após vitória/derrota
  // em batalha do coliseu (endBattle) para mostrar bracket, resultado e opção de
  // assistir o resto do torneio (se eliminado).
  const [tournamentResultOpen, setTournamentResultOpen] = useState(false);
  // v0.41: Modal de descoberta de masmorra — aparece em streak de combate (5%).
  // Mostra a estrutura encontrada e oferece explorar ou ignorar.
  const [dungeonDiscovery, setDungeonDiscovery] = useState<{ type: DungeonType } | null>(null);
  // v0.35.3: Placar de TV independente — mostra o torneio ao vivo, separado do
  // ColiseumModal. Pode ser aberto/fechado a qualquer momento.
  const [tournamentLiveOpen, setTournamentLiveOpen] = useState(false);
  // v0.35.3: Lembrete de torneio — modal que aparece automaticamente quando é
  // o dia do torneio e o jogador está inscrito (para não esquecer).
  const [tournamentReminderOpen, setTournamentReminderOpen] = useState(false);
  // v0.35.4: Modal de calendário do coliseu (independente do ColiseumModal).
  // Abre ao clicar no mural/painel de madeira ou no botão "Calendário".
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  // v0.40: Sessão PvP ativa — quando definida, a BattleScreen renderiza com isPvP=true.
  // O usePvpBattle faz polling do estado da batalha a cada 5s.
  const [pvpSessionCode, setPvpSessionCode] = useState<string | null>(null);
  const [pvpIsHost, setPvpIsHost] = useState<boolean>(true); // true = criador (A), false = entrante (B)
  // v0.42: Hook PvP UNIFICADO no nível raiz — fonte única de verdade da sessão.
  //   Antes cada FriendlyPanel criava a própria instância (perdia a sessão ao fechar
  //   o modal / no refresh) e a aposta era aplicada num painel que DESMONTA quando
  //   a batalha começa — ou seja, nunca era aplicada. Agora: uma instância, retomada
  //   pós-refresh (/api/pvp/active), e a aposta é resolvida aqui, sempre.
  const pvp = usePvpBattle();
  // v0.42: aba inicial do ColiseumModal (retomada de sessão waiting abre em Amistoso)
  const [coliseumInitialTab, setColiseumInitialTab] = useState<'calendar' | 'registration' | 'results' | 'friendly' | null>(null);
  // Evita iniciar a batalha PvP duas vezes para a mesma sessão (inclusive pós-refresh)
  const pvpBattleStartedRef = useRef<string | null>(null);
  // v0.42: evita toast/modal duplicado quando o mount efeito roda 2x (dev remount)
  const pvpWaitingAckRef = useRef<string | null>(null);

  // ===== v0.42: Retomada PvP — reconecta à sessão ao vivo ao carregar o jogo =====
  //   waiting → avisa e abre o coliseu na aba Amistoso (compartilhar código / cancelar)
  //   active  → o efeito abaixo derruba direto na batalha (mesmo com o modal fechado)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const resumed = await pvp.resumeSession();
      if (cancelled || !resumed) return;
      if (resumed.status === 'waiting' && pvpWaitingAckRef.current !== resumed.code) {
        pvpWaitingAckRef.current = resumed.code;
        addToast(`Duelo pendente: sessão ${resumed.code} aguardando oponente.`, 'gold');
        setColiseumInitialTab('friendly');
        setColiseumModalOpen(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // v0.42: Sessão ao vivo → cai direto na batalha. Funciona com o modal aberto OU
  //   fechado (a sessão existe no nível raiz — não se perde mais ao fechar o modal
  //   nem ao recarregar a página).
  // v0.44.7 (fix deadlock): este efeito NÃO marca mais o pvpBattleStartedRef —
  //   quem marca e chama startPvpBattle é o efeito [pvpSessionCode] abaixo.
  //   Na v0.44.4 este efeito setava o guard ANTES do commit de pvpSessionCode,
  //   o efeito de baixo via o guard já satisfeito e startPvpBattle NUNCA rodava
  //   → o combate não iniciava (host e entrante), a interface do amistoso sumia
  //   (painel retorna null quando status='active') e só restava o timeout.
  useEffect(() => {
    const s = pvp.session;
    if (s && s.status === 'active' && s.state && pvpBattleStartedRef.current !== s.code) {
      setColiseumModalOpen(false);
      setColiseumGateOpen(false);
      setPvpIsHost(s.isHost);
      setPvpSessionCode(s.code);
    }
  }, [pvp.session]);

  // ===== v0.42→v0.46: Recorde de amistoso POR MONSTRO — FONTE ÚNICA DE VERDADE =====
  //   Aplica exatamente 1 vez por sessão (guard em ref + localStorage sobrevive a refresh).
  //   v0.46: fim da aposta — nenhuma transferência de ouro; só vitória/derrota
  //   contabilizada no MONSTRO ATIVO (quem lutou carrega o próprio recorde).
  const pvpResultAppliedRef = useRef<string | null>(null);
  useEffect(() => {
    const s = pvp.session;
    if (!s || s.status !== 'finished' || !s.winner) return;
    if (pvpResultAppliedRef.current === s.code) return;
    // Guard anti-duplicidade entre refreshes (a ref se perde ao recarregar)
    let alreadyApplied = false;
    try {
      const appliedKey = `rr_pvp_result_${s.code}`;
      alreadyApplied = localStorage.getItem(appliedKey) === '1';
      if (!alreadyApplied) localStorage.setItem(appliedKey, '1');
    } catch { /* ignore */ }
    pvpResultAppliedRef.current = s.code;
    if (alreadyApplied) return;

    const gs = gsRef.current;
    const m = gs.monster;
    if (!m) return; // sem monstro ativo — nada a contabilizar (não deveria ocorrer)
    const mySide = s.isHost ? 'A' : 'B';
    const won = s.winner === mySide;
    if (won) {
      m.pvpWins = (m.pvpWins || 0) + 1;
      addToast(s.endReason === 'flee' ? 'O oponente fugiu! Vitória por WO.' : `Você venceu o duelo! (${m.pvpWins}ª vitória de ${m.name})`, 'gold');
      SFX.victory();
    } else {
      m.pvpLosses = (m.pvpLosses || 0) + 1;
      addToast(s.endReason === 'flee' ? 'Você fugiu do duelo. Derrota por WO.' : 'Você perdeu o duelo.', 'danger');
      SFX.error();
    }
    autoSave();
    rerender();
  }, [pvp.session]);

  // ===== Battle =====
  // Refatorado: toda a lógica de combate (startBattle, continueBattle, battleAction,
  // enemyTurn, onBattleWin, rewindBattle, endBattle, closeLevelUp, etc.) foi extraída
  // para o hook `useBattle` em ./hooks/useBattle.ts. O hook recebe todas as deps via
  // params e retorna as mesmas funções que antes eram definidas inline aqui.
  const {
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
    playPvpEvents,
    useBattleItem,
    cosmicEnergyAvailable,
    rewindBattle,
    endBattle,
    closeLevelUp,
    startPendingBattle,
  } = useBattle({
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
    spawnEffect,  // Task: sistema de efeitos de combate modular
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
    setTournamentResultModal: setTournamentResultOpen,
    setDungeonDiscovery: setDungeonDiscovery,
  });

  // ===== v0.40: PvP — inicia batalha quando o código de sessão é definido =====
  useEffect(() => {
    // v0.44.7: este efeito é o ÚNICO dono do guard pvpBattleStartedRef — seta o
    //   guard E chama startPvpBattle (uma vez por sessão). Sem o guard,
    //   startPvpBattle re-criava o gs.battle placeholder no meio da batalha
    //   (estado "oscilava"); com o guard setado no OUTRO efeito, nunca rodava.
    if (pvpSessionCode && pvpBattleStartedRef.current !== pvpSessionCode) {
      pvpBattleStartedRef.current = pvpSessionCode;
      // v0.45 (fix PVP): passa o lado do jogador (host = 'A') — o placeholder
      //   da batalha grava pvpMySide para mapear alvos de eventos e resultado.
      startPvpBattle(pvpSessionCode, pvpIsHost);
    }
  }, [pvpSessionCode, pvpIsHost, startPvpBattle]);

  const closeJournal = useCallback(() => {
    gsRef.current.chaptersRead = openChapters(gsRef.current);
    setJournalOpen(false);
    autoSave();
  }, [autoSave]);

  const exitToTitle = () => {
    setShopOpen(false);
    setQuestsOpen(false);
    setAchievementsOpen(false);
    setTutorialOpen(false);
    setSettingsOpen(false);
    setElementTableOpen(false);
    setDetailedStatsOpen(false);
    setGalleryOpen(false);
    setJournalOpen(false);
    setSaveModalMode(null);
    setMiniPanel(null);
    setMiniPanelPos(null);
    stopHeartbeatLoop();
    document.body.classList.remove('rr-vignette-red', 'rr-vignette-dark');
    showScreen('title');
  };

  // ===== Keyboard shortcuts (declarado depois das funções que usa) =====
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const gs = gsRef.current;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape') {
        if (levelUpData) return;
        if (questsOpen) { setQuestsOpen(false); return; }
        if (achievementsOpen) { setAchievementsOpen(false); return; }
        if (tutorialOpen) { setTutorialOpen(false); return; }
        if (journalOpen) { closeJournal(); return; }
        if (galleryOpen) { setGalleryOpen(false); return; }
        if (saveModalMode) { setSaveModalMode(null); return; }
        if (miniPanel) { closeMiniPanel(); return; }
        return;
      }
      if (e.key === 'Enter') {
        if (gs.screen === 'reveal') { confirmMonster(); return; }
        if (gs.screen === 'summon' && runeStrokesRef.current.length > 0) { summonMonster(); return; }
      }
      if (gs.screen === 'battle' && gs.battle && !gs.battle.done && gs.battle.turn === 'player') {
        // Tutorial: bloqueia hotkeys exceto as da fase atual
        if (gs.tutorialStep === 6 && battleTutorialPhase > 0 && battleTutorialPhase < 4) {
          if (e.key === '1' && battleTutorialPhase === 1) { battleAction('attack'); return; }
          if (e.key === '2' && battleTutorialPhase === 2) {
            const skillIds = gs.monster?.skills || [];
            if (skillIds.length === 0) { battleAction('magic'); }
            else { window.dispatchEvent(new CustomEvent('rr-open-skill-panel')); }
            return;
          }
          if (e.key === '3' && battleTutorialPhase === 3) { battleAction('defend'); return; }
          if (battleTutorialPhase === 4) {
            if (e.key === '1') { battleAction('attack'); return; }
            if (e.key === '2') { const sk = gs.monster?.skills || []; if (sk.length === 0) battleAction('magic'); else window.dispatchEvent(new CustomEvent('rr-open-skill-panel')); return; }
            if (e.key === '3') { battleAction('defend'); return; }
          }
          return;
        }
        if (e.key === '1') { battleAction('attack'); return; }
        if (e.key === '2') {
          const skillIds = gs.monster?.skills || [];
          if (skillIds.length === 0) { battleAction('magic'); }
          else { window.dispatchEvent(new CustomEvent('rr-open-skill-panel')); }
          return;
        }
        if (e.key === '3') { battleAction('defend'); return; }
        if (e.key === '4' && gs.tutorialStep <= 0) { battleAction('flee'); return; }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [
    levelUpData, questsOpen, achievementsOpen, tutorialOpen, galleryOpen, journalOpen, closeJournal, saveModalMode, miniPanel,
    confirmMonster, summonMonster, battleAction, closeMiniPanel,
  ]);

  // ===== Summon particles =====
  useEffect(() => {
    if (!summoning) return;
    const canvas = summonParticlesRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const speedMin = summonFast ? 4 : 1.5;
    const speedRange = summonFast ? 6 : 2.5;
    const distMin = summonFast ? 80 : 200;
    const distRange = summonFast ? 150 : 300;
    const particles: { x: number; y: number; tx: number; ty: number; speed: number; size: number; alpha: number; hue: number; trail: { x: number; y: number; a: number }[] }[] = [];
    for (let i = 0; i < 60; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = distMin + Math.random() * distRange;
      particles.push({
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist,
        tx: cx,
        ty: cy,
        speed: speedMin + Math.random() * speedRange,
        size: 2 + Math.random() * 4,
        alpha: 0.4 + Math.random() * 0.6,
        hue: 35 + Math.random() * 20,
        trail: [],
      });
    }
    let raf: number;
    const animate = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let allDone = true;
      for (const p of particles) {
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 5) {
          allDone = false;
          p.x += (dx / dist) * p.speed;
          p.y += (dy / dist) * p.speed;
          p.trail.push({ x: p.x, y: p.y, a: p.alpha });
          if (p.trail.length > 8) p.trail.shift();
        } else {
          p.alpha -= 0.03;
          if (p.alpha < 0) p.alpha = 0;
        }
        for (let j = 0; j < p.trail.length; j++) {
          const tr = p.trail[j];
          const ta = (j / p.trail.length) * tr.a * 0.3;
          ctx.beginPath();
          ctx.arc(tr.x, tr.y, p.size * (j / p.trail.length) * 0.6, 0, Math.PI * 2);
          ctx.fillStyle = `hsla(${p.hue},80%,60%,${ta})`;
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${p.hue},85%,65%,${p.alpha})`;
        ctx.shadowColor = `hsla(${p.hue},90%,60%,${p.alpha * 0.8})`;
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
      }
      const progress = 1 - (particles[0] ? Math.sqrt(Math.pow(particles[0].tx - particles[0].x, 2) + Math.pow(particles[0].ty - particles[0].y, 2)) / 400 : 0);
      const pClamped = Math.max(0, Math.min(1, progress));
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 60 + pClamped * 80);
      glow.addColorStop(0, `rgba(255,220,100,${pClamped * 0.4})`);
      glow.addColorStop(0.5, `rgba(212,160,23,${pClamped * 0.15})`);
      glow.addColorStop(1, 'rgba(212,160,23,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (!allDone) raf = requestAnimationFrame(animate);
    };
    animate();
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [summoning, summonFast]);

  // ===== Fusion reveal animation =====
  useEffect(() => {
    if (!fusionReveal) return;
    let raf: number;
    const loop = () => {
      const canvas = fusionRevealCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const t = performance.now() / 1000;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (fusionReveal) drawMonster(ctx, fusionReveal, 100, 110, SCALE.FUSION, t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [fusionReveal]);

  // ===== Click on ranch canvas (pet) =====
  const onRanchCanvasClick = useCallback(() => {
    petMonster();
  }, [petMonster]);

  // ===== Render =====
  const gs = gsRef.current;
  const screen = gs.screen;
  const m = gs.monster;
  const b = gs.battle;

  // ===== v0.35.3: Lembrete de torneio — aparece automaticamente no dia do evento =====
  // Verifica se há um torneio hoje em que o jogador está inscrito. Se sim e ainda
  // não foi notificado hoje, abre o modal de lembrete (para não esquecer).
  // v0.42: Se o jogador está entrando no Coliseu (screen === 'coliseum') e há torneio
  //   hoje sem activeTournament, abre DIRETO o Portão (gate modal) — substituindo a
  //   interface normal do coliseu pela janela do campeonato, como uma "sala de espera"
  //   da arena. Em outras telas (ranch/city/map) mantém o lembrete tradicional.
  useEffect(() => {
    const g = gsRef.current;
    if (!g.coliseum) return;
    if (!['ranch', 'city', 'map', 'coliseum'].includes(g.screen)) return;
    if (g.coliseum.activeTournament) return;
    if (g.coliseum.tournamentNotifiedDay === g.day) return;
    const today = getActiveTournamentForToday(g);
    if (!today) return;
    g.coliseum.tournamentNotifiedDay = g.day;
    if (g.screen === 'coliseum') {
      // Entrou no coliseu num dia de torneio — abre o Portão direto (championship window).
      setColiseumGateOpen(true);
    } else {
      // Em outra tela — mostra lembrete para o jogador ir ao coliseu.
      setTournamentReminderOpen(true);
    }
  }, [screen, gs.day]);

  // ===== Derivados de UI =====
  if (m && expireOverload(m, gs.day)) setTimeout(() => addToast('O efeito do Biofruto de Sobrecarga acabou.', 'info'), 0);
  const isLevelMaxed = m ? m.level >= m.maxLevel : false;

  return (
    <div className="rr-root">
      <ToastContainer toasts={toasts} />

      {/* Overlays */}
      {summoning && (
        <div className={`rr-overlay rr-summon-overlay active ${summonFast ? 'fast' : ''}`}>
          <canvas ref={summonParticlesRef}></canvas>
          <div className="rr-summon-ring"></div>
          <div className="rr-summon-ring" style={{ animationDelay: '0.6s' }}></div>
          <div className="rr-summon-ring" style={{ animationDelay: '1.2s' }}></div>
          <i className="fas fa-hat-wizard rr-summon-icon"></i>
          <p className="rr-summon-text">Invocando...</p>
        </div>
      )}

      {fusing && (
        <div className="rr-overlay rr-fuse-overlay active">
          <i className="fas fa-atom text-8xl" style={{ color: '#fff', animation: 'rr-spin 1s linear infinite' }}></i>
        </div>
      )}

      {/* Float stats — crítico é maior (22px) e vermelho; arco-íris roxo; normal 15px */}
      {floatStats.map((f) => (
        <div
          key={f.id}
          className={`rr-float-stat ${f.variant === 'crit' ? 'rr-float-stat-crit' : ''}`}
          style={{ left: f.x, top: f.y, color: f.color, fontSize: f.variant === 'crit' ? 22 : 15 }}
        >
          {f.val > 0 ? '+' : ''}
          {f.val}
        </div>
      ))}

      {/* Hearts */}
      {hearts.map((h) => (
        <i key={h.id} className="fas fa-heart rr-heart" style={{ left: h.x, top: h.y, ['--hx' as any]: `${h.hx}px` }}></i>
      ))}

      {/* Error popup */}
      {errorMsg && <ErrorPopup message={errorMsg} onClose={() => setErrorMsg(null)} />}

      {/* Level up modal */}
      {levelUpData && <LevelUpModal data={levelUpData} onClose={closeLevelUp} />}

      {/* Aging warning modal (meia-vida) */}
      {agingWarning && <AgingWarningModal monsterName={agingWarning} onClose={() => setAgingWarning(null)} />}

      {/* Apex warning modal (maturidade 30-50%) */}
      {apexWarning && <ApexWarningModal monsterName={apexWarning} onClose={() => setApexWarning(null)} />}

      {/* Sad refusal modal (monstro triste recusa ação) */}
      {sadRefusalModal && (
        <SadRefusalModal
          name={sadRefusalModal.name}
          action={sadRefusalModal.action}
          onClose={() => setSadRefusalModal(null)}
        />
      )}

      {/* Malnutrition warning modal (HP≤1 + fome=0 — aviso antes de morrer de inanição) */}
      {malnutritionWarning && (
        <MalnutritionWarningModal
          name={malnutritionWarning.name}
          onClose={() => setMalnutritionWarning(null)}
        />
      )}

      {/* Monster death modal (combate, velhice ou inanição) */}
      {deathModal && (
        <MonsterDeathModal
          monsterName={deathModal.name}
          cause={deathModal.cause}
          age={deathModal.age}
          level={deathModal.level}
          maxStreak={deathModal.maxStreak}
          totalWins={deathModal.totalWins}
          hideCloseButton={gsRef.current.tutorialStep === 6 || gsRef.current.tutorialStep === 7}
          onRewind={deathModal.cause === 'battle' && gsRef.current.tutorialStep !== 6 ? () => {
            setDeathModal(null);
            rewindBattle();
          } : undefined}
          cosmicAvailable={deathModal.cause === 'battle' && gsRef.current.tutorialStep !== 6 ? cosmicEnergyAvailable() : false}
          cosmicCooldownDays={deathModal.cause === 'battle' && gsRef.current.tutorialStep !== 6 ? Math.max(0, 5 - (gsRef.current.cosmicProgress ?? 5)) : 0}
          onSummon={() => {
            setDeathModal(null);
            setTutorialCombatDeathNPC(null);
            if (gsRef.current.tutorialStep === 6 || gsRef.current.tutorialStep === 7) {
              gsRef.current.monster = null;
              gsRef.current.tutorialStep = 7;
              advanceTutorialStep();
            }
            Music.play('title');
            showScreen('summon');
          }}
          onClose={() => {
            setDeathModal(null);
            setTutorialCombatDeathNPC(null);
            if (gsRef.current.tutorialStep === 6 || gsRef.current.tutorialStep === 7) {
              gsRef.current.monster = null;
              gsRef.current.tutorialStep = 7;
              advanceTutorialStep();
            }
            showScreen('ranch');
          }}
        />
      )}

      {/* Legacy death warning modal (ao carregar save com monstro legado velho) */}
      {legacyDeathWarning && (
        <LegacyDeathWarningModal
          monsterName={legacyDeathWarning.name}
          age={legacyDeathWarning.age}
          level={legacyDeathWarning.level}
          onClose={() => {
            setLegacyDeathWarning(null);
            showScreen('ranch');
          }}
        />
      )}

      {/* Efeitos de lendário e cromático na revelação (invocação e fusão) */}
      {screen === 'reveal' && gs.monster && (
        <RevealFx key={`inv-${gs.totalSummons}`} legendary={gs.monster.rarity === 'legendary'} shiny={gs.monster.shiny === true} />
      )}
      {fusionReveal && (
        <RevealFx key={`fus-${gs.totalFusions}`} legendary={fusionReveal.rarity === 'legendary'} shiny={fusionReveal.shiny === true} />
      )}

      {/* Fusion reveal modal */}
      {fusionReveal && (
        <div className="rr-overlay rr-overlay-backdrop active">
          <div className="rr-card text-center anim-slide" style={{ maxWidth: 400, width: '90%' }}>
            <p className="rr-font-cinzel text-xs mb-2" style={{ color: 'var(--rr-m)' }}>
              A fusao revelou uma nova criatura!
            </p>
            <canvas ref={fusionRevealCanvasRef} width={200} height={200} style={{ display: 'block', margin: '0 auto', borderRadius: 12, background: 'rgba(0,0,0,.2)' }}></canvas>
            {/* Rarity badge */}
            {fusionReveal.rarity && (
              <div className="mt-2 mb-1">
                <span className={`rr-rarity-badge rr-rarity-${fusionReveal.rarity}`}>
                  <i className={`fas ${RARITIES[fusionReveal.rarity].icon}`}></i>{RARITIES[fusionReveal.rarity].name}
                </span>
              </div>
            )}
            <p className="rr-font-cinzel text-xl font-bold mt-2" style={{ color: gE(fusionReveal).color }}>
              {fusionReveal.name}
            </p>
            <p className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>
              {gE(fusionReveal).name} — {gFN(fusionReveal)} (Nv.1)
            </p>
            {/* Generation badge (G2+ = fused; G3+ sofreu diluição de stats) */}
            <p className="text-xs mt-1" style={{ color: (fusionReveal.generation || 1) >= 3 ? '#e67e22' : 'var(--rr-br)' }}>
              <i className="fas fa-dna mr-1"></i>Geração {(fusionReveal.generation || 1)}
              {(fusionReveal.generation || 1) >= 3 && ' — diluição de stats aplicada'}
            </p>
            <div className="flex justify-center gap-1 mt-2 flex-wrap">
              {(['maxHp', 'attack', 'defense', 'speed', 'magic'] as const).map((k) => (
                <span key={k} className="text-xs px-2 py-0.5 rounded" style={{ background: 'rgba(0,0,0,.4)', color: gE(fusionReveal).color, fontWeight: 800 }}>
                  {STAT_LABELS[k]}:{(fusionReveal as any)[k]}
                </span>
              ))}
            </div>
            {/* Nome input — v0.44.5 fix mobile: input com min-w-0 (flex item
                tinha min-width:auto intrínseco e empurrava o botão de nome
                aleatório PARA FORA do card em telas estreitas) */}
            <label className="rr-font-cinzel text-xs block mt-3 mb-1" style={{ color: 'var(--rr-m)' }}>
              Nomeie sua criatura
            </label>
            <div className="flex gap-2 mb-3 flex-wrap">
              <input
                id="fusion-name-input"
                type="text"
                maxLength={16}
                defaultValue={fusionReveal.name}
                className="flex-1 min-w-0 px-3 py-2 rounded-lg text-center rr-font-cinzel font-bold text-lg"
                style={{ background: '#0a0805', border: '2px solid var(--rr-br)', color: 'var(--rr-al)', outline: 'none' }}
              />
              <button
                className="rr-btn rr-btn-sm shrink-0"
                title="Nome aleatorio"
                onClick={() => {
                  const generated = generateRandomName(gBE(fusionReveal));
                  const input = document.getElementById('fusion-name-input') as HTMLInputElement | null;
                  if (input) input.value = generated;
                }}
              >
                <i className="fas fa-dice"></i>
              </button>
            </div>
            <div className="flex flex-col gap-2">
              <button className="rr-btn rr-btn-fuse" onClick={() => {
                const input = document.getElementById('fusion-name-input') as HTMLInputElement | null;
                if (input && input.value.trim()) {
                  fusionReveal.name = input.value.trim();
                }
                autoSave();
                closeFusionReveal();
              }}>
                <i className="fas fa-home mr-2"></i>Levar ao Rancho
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Load warning modal */}
      {loadWarning && (
        <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 110 }}>
          <div className="rr-card text-center anim-slide" style={{ maxWidth: 400 }}>
            <div className="flex items-center justify-center gap-2 mb-3">
              <i className="fas fa-triangle-exclamation text-xl" style={{ color: '#e67e22' }}></i>
              <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
                Aviso de Compatibilidade
              </h3>
            </div>
            <p className="text-xs mb-2" style={{ color: 'var(--rr-m)' }}>
              Versao do save: <strong>{loadWarning.from}</strong> → Atual: <strong>{loadWarning.to}</strong>.
            </p>
            <ul className="text-left text-xs mb-3" style={{ color: 'var(--rr-t)', listStyle: 'disc', paddingLeft: 20, lineHeight: 1.8 }}>
              {loadWarning.issues.map((iss, i) => (
                <li key={i}>{iss}</li>
              ))}
            </ul>
            <div className="flex gap-2 justify-center">
              <button className="rr-btn rr-btn-sm" onClick={() => setLoadWarning(null)}>
                <i className="fas fa-xmark mr-1"></i>Cancelar
              </button>
              <button className="rr-btn rr-btn-sm rr-btn-fuse" onClick={confirmLoadWarning}>
                <i className="fas fa-check mr-1"></i>Carregar Assim Mesmo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save/Load modal */}
      {saveModalMode && (
        <SaveSlotModal
          mode={saveModalMode}
          onClose={() => setSaveModalMode(null)}
          onSelect={(slot) => (saveModalMode === 'save' ? doSave(slot) : doLoad(slot))}
          onExport={exportSave}
          onImport={importSave}
          onlineUser={user?.username}
          onlineSaveInfo={onlineSaveInfo}
          onLoadOnline={async () => {
            // Carrega o save da nuvem (mesma lógica do "Continuar Online").
            try {
              const res = await authFetch('/api/save/sync', { cache: 'no-store' });
              if (!res.ok) {
                addToast('Falha ao baixar save online.', 'danger');
                return;
              }
              const data = await res.json();
              if (data.save && data.save.data) {
                const saveData = JSON.parse(data.save.data);
                writeSlot(ONLINE_AUTO_SLOT, saveData);
                applySave(saveData);
                setOnlineSaveInfo({
                  updatedAt: data.save.updatedAt || null,
                  monsterName: saveData?.monster?.name || null,
                });
                addToast('Save online carregado!', 'gold');
                SFX.achievement();
              } else {
                addToast('Nenhum save online encontrado.', 'danger');
              }
            } catch {
              addToast('Erro ao conectar com o servidor.', 'danger');
            }
            setSaveModalMode(null);
          }}
          onSaveOnline={() => {
            // Salva manualmente na nuvem
            const gs = gsRef.current;
            // CORREÇÃO 0809-29: serialização centralizada via serializeSaveData.
            // ANTES, este bloco (onSaveOnline) omitia ~12 campos (goldSeedPlantDay, weather,
            // elixirPerMonster, completedElementalRoutes, seenAchievements, etc.) — ao salvar
            // online manualmente, esses dados eram PERDIDOS da nuvem. Agora usa o mesmo helper
            // que doSave/autoSave/exportSave, garantindo paridade total.
            const data = serializeSaveData(gs, 'Online');
            // Não fecha o modal imediatamente — espera o POST completar para que
            // onlineSaveInfo seja atualizado antes de reabrir.
            authFetch('/api/save/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ data, version: SAVE_VERSION }),
            }).then(async (res) => {
              if (!res.ok) {
                addToast('Erro ao salvar online (não autenticado?).', 'danger');
                SFX.error();
                return;
              }
              addToast('Save online sincronizado!', 'gold');
              SFX.achievement();
              // Atualiza as informações exibidas no botão (data/hora do último save + nome do monstro)
              try {
                const json = await res.json();
                if (json.updatedAt) {
                  setOnlineSaveInfo({
                    updatedAt: json.updatedAt,
                    monsterName: gs.monster?.name || null,
                  });
                }
              } catch { /* noop */ }
              // Fecha o modal APÓS atualizar o state
              setSaveModalMode(null);
            }).catch(() => {
              addToast('Erro ao salvar online.', 'danger');
              SFX.error();
            });
          }}
        />
      )}

      {/* Gallery modal */}
      {galleryOpen && <GalleryModal gallery={gs.gallery} formCounts={gs.formCounts} onClose={() => setGalleryOpen(false)} />}

      {/* Achievements modal */}
      {achievementsOpen && (
        <AchievementsModal
          unlocked={gs.achievements}
          lastSeenAchievementsCount={gs.lastSeenAchievementsCount || 0}
          seenAchievements={gs.seenAchievements || new Set()}
          globalStats={{
            totalSummons: gs.totalSummons,
            totalFusions: gs.totalFusions,
            totalWins: gs.totalWins,
            maxStreak: gs.maxStreak,
            day: gs.day,
            gold: gs.gold,
            gallerySize: gs.gallery.size,
          }}
          onClose={() => {
            // Marca conquistas como vistas ao FECHAR o modal (glowing some após ver)
            gsRef.current.achievements.forEach((id) => gsRef.current.seenAchievements.add(id));
            setAchievementsOpen(false);
            rerender();
          }}
        />
      )}

      {/* Tutorial modal */}
      {tutorialOpen && <TutorialModal onClose={() => setTutorialOpen(false)} />}

      {/* ===== Tutorial interativo — NPC dialog + spotlight overlay (SEM darkness) ===== */}
      {tutorialNPC && (
        <NPCDialog text={tutorialNPC} onNext={onTutorialNPCNext}
          buttonText={
            gsRef.current.tutorialStep === 6 && gsRef.current.battle ? 'Vamos lá!' :
            (TUTORIAL_STEPS[gsRef.current.tutorialStep - 1]?.advanceButton || 'Continuar')
          } />
      )}
      {/* v0.15.0.23: NPC dialog para morte em combate durante o tutorial (step 6).
          Aparece sobre o death modal (z-index 210 vs 130). Dismissível sem afetar o
          fluxo — após dismiss, o death modal permanece e o jogador clica "Invocar". */}
      {tutorialCombatDeathNPC && (
        <NPCDialog text={tutorialCombatDeathNPC} onNext={() => setTutorialCombatDeathNPC(null)} buttonText="Entendi!" />
      )}
      {tutorialSpotlight && !tutorialNPC && gsRef.current.tutorialStep > 0 && (() => {
        const stepData = TUTORIAL_STEPS[gsRef.current.tutorialStep - 1];
        const ctx: TutorialCtx = { miniPanel };
        const selectors = stepData.spotlightSelectors ? stepData.spotlightSelectors(gsRef.current, ctx) : tutorialSpotlight.selectors;
        const instruction = typeof stepData.instruction === 'function' ? stepData.instruction(gsRef.current, ctx) : tutorialSpotlight.instruction;
        const groupAll = typeof stepData.groupAll === 'function' ? stepData.groupAll(gsRef.current, ctx) : stepData.groupAll;
        return <TutorialOverlay targetSelectors={selectors} instruction={instruction} onNext={skipTutorial} skip groupAll={groupAll} />;
      })()}

      {/* ===== Battle tutorial overlay ===== */}
      {/* Phase 0: destaque nos status do inimigo (tag "Forte") — visível DURANTE a fala do NPC,
          não antes, não depois. hideTooltip=true pois o NPCDialog já fornece o contexto. */}
      {gsRef.current.tutorialStep === 6 && gsRef.current.battle && !gsRef.current.battle.done &&
       battleTutorialPhase === 0 && tutorialNPC && (
        <TutorialOverlay
          targetSelectors={['[data-tutorial="battle-enemy-status"]']}
          instruction=""
          onNext={skipTutorial}
          hideTooltip
        />
      )}
      {/* Phases 1-3: destaque nos botões de ação (COM restrição de clique) */}
      {gsRef.current.tutorialStep === 6 && gsRef.current.battle && !gsRef.current.battle.done &&
       gsRef.current.battle.turn === 'player' && battleTutorialPhase > 0 && battleTutorialPhase < 4 && (() => {
        const ps: Record<number, string[]> = { 1: ['[data-tutorial="battle-attack"]'], 2: skillPanelOpen ? ['[data-tutorial="battle-skill"]'] : ['[data-tutorial="battle-magic"]'], 3: ['[data-tutorial="battle-defend"]'] };
        const pi: Record<number, string> = { 1: 'Turno 1: clique em "Atacar"', 2: skillPanelOpen ? 'Clique na skill "Chama"' : 'Turno 2: clique em "Magia"', 3: 'O Inimigo está carregando um ataque! Clique em "Defender"' };
        return <TutorialOverlay targetSelectors={ps[battleTutorialPhase]} instruction={pi[battleTutorialPhase]} onNext={skipTutorial} skip />;
      })()}

      {/* Login Modal (Save Online) */}
      {loginModalOpen && <LoginModal onClose={() => setLoginModalOpen(false)} />}

      {/* Energia Cósmica — modal de resultado (após reviver monstro) */}
      {cosmicResult && (
        <div className="rr-overlay rr-overlay-backdrop active" onClick={() => setCosmicResult(null)} style={{ zIndex: 140 }}>
          <div
            className="rr-card text-center anim-slide"
            style={{
              maxWidth: 380, width: '90%',
              borderColor: '#9b59b6', boxShadow: '0 0 30px rgba(155,89,182,.5), 0 0 60px rgba(155,89,182,.3)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 48, marginBottom: 8 }}>
              <i className="fas fa-hourglass-half" style={{ color: '#b388ff', filter: 'drop-shadow(0 0 12px rgba(179,136,255,.6))' }}></i>
            </div>
            <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: '#b388ff' }}>
              Salvo pelas Estrelas
            </h3>
            <p className="text-sm mb-2" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
              <b style={{ color: '#b388ff' }}>{cosmicResult.name}</b> foi salvo pela Energia Cósmica!
            </p>
            <p className="text-xs mb-3" style={{ color: 'var(--rr-m)' }}>
              O monstro retornou com <b style={{ color: '#e74c3c' }}>1 HP</b>. Use Tratar ou descanse para recuperá-lo antes de lutar novamente.
            </p>
            <p className="text-xs mb-4" style={{ color: 'var(--rr-br)' }}>
              <i className="fas fa-hourglass-half mr-1"></i>
              {cosmicResult.hasCharge ? 'Energia Cósmica: Carregada' : 'Energia Cósmica: Carregando...'}
            </p>
            <button
              className="rr-btn"
              style={{ borderColor: '#9b59b6', color: '#b388ff' }}
              onClick={() => setCosmicResult(null)}
            >
              <i className="fas fa-check mr-2"></i>Continuar
            </button>
          </div>
        </div>
      )}

      {/* LIST-0609-BATCH3: Modal "Rota Conquistada!" — exibido ao derrotar o boss elemental
          de uma rota elemental. Recompensa fixa de 300 ouro (não informada durante a seleção). */}
      {routeConquered && (
        <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 145 }}>
          <div
            className="rr-card text-center anim-slide"
            style={{
              maxWidth: 420, width: '90%',
              borderColor: '#ffd700',
              boxShadow: '0 0 40px rgba(255,215,0,.55), 0 0 80px rgba(255,215,0,.25)',
              animation: 'rr-luSlideIn .5s cubic-bezier(.17,.67,.35,1.2) both',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                width: 80, height: 80, margin: '0 auto 12px', borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 36, color: '#ffd700',
                background: 'rgba(0,0,0,.4)',
                border: '2px solid #ffd700',
                boxShadow: '0 0 24px rgba(255,215,0,.55)',
                animation: 'rr-questPop 1.2s ease-in-out infinite',
              }}
            >
              <i className="fas fa-trophy"></i>
            </div>
            <p className="rr-font-cinzel text-xs font-bold mb-1" style={{ color: '#ffd700', letterSpacing: 2 }}>
              ROTA CONQUISTADA!
            </p>
            <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: 'var(--rr-al)' }}>
              {routeConquered.routeName}
            </h3>
            <p className="text-xs mb-3" style={{ color: 'var(--rr-m)', lineHeight: 1.6 }}>
              Você derrotou o Boss Elemental e completou a rota! A rota fica
              indisponível até a próxima semana.
            </p>
            <div
              className="flex items-center justify-center gap-2 my-3"
              style={{
                background: 'rgba(0,0,0,.4)',
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid rgba(255,215,0,.3)',
              }}
            >
              <i className="fas fa-coins" style={{ color: '#f0c040', fontSize: 22 }}></i>
              <span className="rr-font-cinzel text-xl font-black" style={{ color: '#f0c040' }}>
                +{formatGold(routeConquered.reward)}
              </span>
              <span className="text-xs" style={{ color: 'var(--rr-m)' }}>ouro</span>
            </div>
            {/* FIX 0809-91: mensagem do Fragmento Elemental no modal de Rota Conquistada */}
            {routeConquered.fragmentoElement && (
              <div
                className="my-3"
                style={{
                  background: 'rgba(155,89,182,.15)',
                  border: '2px solid #9b59b6',
                  borderRadius: 8,
                  padding: '8px 12px',
                  animation: 'rr-luSlideIn .5s ease both',
                  animationDelay: '0.3s',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'center' }}>
                  <i className="fas fa-gem" style={{ color: '#9b59b6', fontSize: 18 }}></i>
                  <span className="rr-font-cinzel text-sm font-bold" style={{ color: '#c99cf5' }}>
                    Você encontrou um fragmento elemental!
                  </span>
                </div>
                <p className="text-xs mt-1" style={{ color: 'var(--rr-m)', textAlign: 'center' }}>
                  Fragmento de {routeConquered.fragmentoElement.toUpperCase()} — decisão de uso a seguir.
                </p>
              </div>
            )}
            <button
              className="rr-btn"
              style={{ borderColor: '#ffd700', color: '#ffd700' }}
              onClick={() => {
                setRouteConquered(null);
                // Volta ao rancho — a sequência da rota foi concluída.
                endBattle();
              }}
            >
              <i className="fas fa-house mr-2"></i>Voltar ao Rancho
            </button>
          </div>
        </div>
      )}

      {/* Modal de resultado de eventos de combate (baú, armadilha, etc) */}
      {combatResultModal && (
        <div className="rr-overlay rr-overlay-backdrop active" onClick={() => setCombatResultModal(null)} style={{ zIndex: 127 }}>
          <div className="rr-card text-center anim-slide" style={{ maxWidth: 400, width: '90%', borderColor: combatResultModal.color + '99', boxShadow: `0 0 30px ${combatResultModal.color}55` }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 38, marginBottom: 6 }}><i className={`fas ${combatResultModal.icon}`} style={{ color: combatResultModal.color }}></i></div>
            <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: combatResultModal.color }}>{combatResultModal.title}</h3>
            <p className="text-xs mb-4" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>{combatResultModal.message}</p>
            <button className="rr-btn" onClick={() => setCombatResultModal(null)} style={{ borderColor: combatResultModal.color, color: combatResultModal.color }}>
              <i className="fas fa-check mr-2"></i>Continuar
            </button>
          </div>
        </div>
      )}

      {/* ===== 0809-78b: Fragmento Elemental modal (Phase 3+5) =====
          Exibido quando um boss T2 RAID é derrotado e o fragmento dropou.
          O jogador escolhe Sim (aprender a Ultimate Instável) ou Não (descartar).
          Se o monstro já tem uma Ultimate, mostra aviso de substituição. */}
      {fragmentoModal && (() => {
        const gs = gsRef.current;
        const m = gs.monster;
        if (!m) { setFragmentoModal(null); return null; }
        const handleSim = () => {
          // Aprende (ou substitui) a Ultimate Instável do elemento do fragmento.
          // m.unstableSkill é sobrescrito — apenas 1 Ultimate por monstro.
          const unstableId = `unstable_${fragmentoModal.element}`;
          m.unstableSkill = unstableId;
          autoSave();
          addToast(`✦ ${m.name} aprendeu ${fragmentoModal.skillName}!`, 'gold');
          SFX.achievement();
          setFragmentoModal(null);
          rerender();
        };
        const handleNao = () => {
          // Descarta o fragmento — não aprende nada. Fragmento é perdido (não há banco).
          addToast('Fragmento descartado.', 'info');
          setFragmentoModal(null);
        };
        return (
          <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 130 }}>
            <div
              className="rr-card text-center anim-slide"
              style={{
                maxWidth: 460, width: '92%',
                borderColor: '#9b59b6',
                boxShadow: '0 0 40px rgba(155,89,182,.6), 0 0 80px rgba(155,89,182,.25)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  width: 80, height: 80, margin: '0 auto 12px', borderRadius: '50%',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 36, color: '#9b59b6',
                  background: 'rgba(0,0,0,.4)',
                  border: '2px solid #9b59b6',
                  boxShadow: '0 0 24px rgba(155,89,182,.6)',
                  animation: 'rr-unstable-pulse 1.6s ease-in-out infinite',
                }}
              >
                <i className="fas fa-gem"></i>
              </div>
              <p className="rr-font-cinzel text-xs font-bold mb-1" style={{ color: '#9b59b6', letterSpacing: 2 }}>
                FRAGMENTO ELEMENTAL
              </p>
              <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: 'var(--rr-al)' }}>
                ✦ {fragmentoModal.element.toUpperCase()}
              </h3>
              <p className="text-xs mb-3" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
                ⚔ Você obteve um <strong style={{ color: '#c99cf5' }}>Fragmento Elemental de {fragmentoModal.element.toUpperCase()}</strong>!
                <br />
                Aprender a habilidade <strong style={{ color: '#c99cf5' }}>{fragmentoModal.skillName}</strong>?
              </p>
              <div
                className="mb-3"
                style={{
                  background: 'rgba(155,89,182,0.10)',
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: '1px solid rgba(155,89,182,.3)',
                  fontSize: 11,
                  color: 'var(--rr-m)',
                  lineHeight: 1.5,
                }}
              >
                {fragmentoModal.skillDescription}
              </div>
              {fragmentoModal.alreadyHasUnstable && (
                <p className="text-xs mb-3" style={{ color: '#e74c3c', lineHeight: 1.5 }}>
                  ⚠ <strong>Atenção:</strong> {m.name} já possui a Ultimate <strong>{fragmentoModal.currentUnstableName}</strong>!
                  Aprender uma nova vai <strong>SUBSTITUIR</strong> a atual permanentemente.
                </p>
              )}
              {/* FIX 0809-92: se o monstro NÃO tem Ultimate Instável, aprende automaticamente
                  (não dá opção de descartar — foi pra isso que ele veio à raid).
                  Só mostra Sim/Não se já tem uma (decisão de substituir). */}
              {fragmentoModal.alreadyHasUnstable ? (
                <div className="flex gap-2 justify-center">
                  <button
                    className="rr-btn"
                    style={{ borderColor: '#9b59b6', color: '#c99cf5' }}
                    onClick={handleNao}
                  >
                    <i className="fas fa-times mr-2"></i>Não (descartar)
                  </button>
                  <button
                    className="rr-btn"
                    style={{
                      borderColor: '#9b59b6',
                      background: 'linear-gradient(135deg, #9b59b6, #6c3483)',
                      color: '#fff',
                    }}
                    onClick={handleSim}
                  >
                    <i className="fas fa-gem mr-2"></i>Sim, substituir!
                  </button>
                </div>
              ) : (
                <div className="flex justify-center">
                  <button
                    className="rr-btn"
                    style={{
                      borderColor: '#9b59b6',
                      background: 'linear-gradient(135deg, #9b59b6, #6c3483)',
                      color: '#fff',
                      animation: 'rr-luSlideIn .4s ease both',
                    }}
                    onClick={handleSim}
                  >
                    <i className="fas fa-gem mr-2"></i>Aprender habilidade!
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* User Profile Modal (abre ao clicar no username na tela inicial) */}
      {userProfileOpen && (
        <UserProfileModal
          createdAt={user?.createdAt}
          gameDay={gsRef.current.day}
          onOpenAchievements={openAchievementsModal}
          onClose={() => setUserProfileOpen(false)}
        />
      )}

      {/* Quests modal */}
      {questsOpen && (gs.dailyQuests || gs.weeklyQuests || gs.monthlyQuests) && (
        <QuestsModal
          quests={gs.dailyQuests?.quests}
          previousQuests={gs.dailyQuests?.previousQuests}
          weeklyQuests={gs.weeklyQuests?.quests}
          previousWeeklyQuests={gs.weeklyQuests?.previousQuests}
          monthlyQuests={gs.monthlyQuests?.quests}
          previousMonthlyQuests={gs.monthlyQuests?.previousQuests}
          day={gs.dailyQuests?.day}
          week={gs.weeklyQuests?.week}
          month={gs.monthlyQuests?.month}
          currentDay={gs.day}
          onClaim={handleClaimQuest}
          onClose={() => setQuestsOpen(false)}
        />
      )}

      {/* Quest complete popup */}
      {questCompletePopup && (
        <QuestCompletePopup
          quest={questCompletePopup.quest}
          kind={questCompletePopup.kind}
          onClaim={() => dismissQuestCompletePopup(true)}
          onLater={() => dismissQuestCompletePopup(false)}
        />
      )}

      {/* Shop modal */}
      {shopOpen && (
        <ShopModal
          gold={gs.gold}
          onBuy={buyItem}
          onClose={() => setShopOpen(false)}
          hasMonster={!!gs.monster}
          elixirUses={gs.elixirUses}
          elixirWeek={gs.elixirWeek}
          elixirPerMonster={gs.monster?.elixirPerMonster || {}}
          tonicUses={gs.tonicUses}
          tonicWeek={gs.tonicWeek}
          lastEnergyPotionWeek={gs.lastEnergyPotionWeek}
          lastFeastWeek={gs.lastFeastWeek ?? -1}
          currentWeek={getWeekNumber(gs.day)}
          currentDay={gs.day}
          lastGoldSeedWeek={gs.lastGoldSeedWeek}
          goldSeedActive={gs.goldSeedPlantDay >= 0}
          expCrystalUses={gs.expCrystalUses}
          monster={gs.monster}
          eventItemUsesToday={gs.eventItemUseDay === gs.day ? gs.eventItemUsesToday : {}}
          onBuyEventItem={buyEventItem}
        />
      )}

      {/* v0.16.0: Modal de Inventário — itens, equipamentos, crafting */}
      {inventoryOpen && (
        <InventoryModal
          inventory={gs.inventory || { stackable: {}, equipments: [], learnedRecipes: [] }}
          gold={gs.gold}
          monster={gs.monster}
          onUseItem={useInventoryItem}
          onEquipItem={equipAmulet}
          onUnequipItem={unequipAmulet}
          onEquipFusionCatalyst={equipFusionCatalyst}
          onUnequipFusionCatalyst={unequipFusionCatalyst}
          onSellItem={sellStackableItem}
          onSellEquipment={sellEquipment}
          onDestroyItem={destroyStackableItem}
          onDestroyEquipment={destroyEquipment}
          onCraft={craftItem}
          onLearnRecipe={learnRecipe}
          initialTab={inventoryInitialTab ?? undefined}
          guildTokens={gs.guild?.tokens || 0}
          onClose={() => { setInventoryOpen(false); setInventoryInitialTab(null); }}
          // v0.39: Se aberto durante um torneio, usa z-index maior para sobrepor o TournamentLiveModal
          zIndex={(tournamentResultOpen || tournamentLiveOpen) ? 155 : 125}
        />
      )}

      {/* v0.16.1: Modal de Equipamento — amuleto + catalyst do monstro ativo */}
      {equipmentOpen && (
        <EquipmentModal
          monster={gs.monster}
          inventory={gs.inventory || { stackable: {}, equipments: [], learnedRecipes: [] }}
          onUnequipAmulet={unequipAmulet}
          onUnequipCatalyst={unequipFusionCatalyst}
          onOpenInventory={(tab) => {
            // v0.44.7: abre o inventário já filtrado — catalisador equipado →
            //   aba de catalisadores; senão → aba de equipamentos (amuletos).
            setInventoryInitialTab(tab === 'fusion_catalyst' ? 'fusion_catalyst' : 'equipment');
            setEquipmentOpen(false);
            setInventoryOpen(true);
          }}
          onClose={() => setEquipmentOpen(false)}
        />
      )}

      {/* v0.34: Modal da Guilda — rank, missões, balcão de equipamentos, receitas, tokens */}
      {guildOpen && (
        <GuildModal
          gsRef={gsRef}
          monster={gs.monster}
          inventory={gs.inventory || { stackable: {}, equipments: [], learnedRecipes: [] }}
          onMutate={() => { autoSave(); rerender(); }}
          onStartPreyBattle={() => { startPreyBattle(); }}
          addToast={addToast}
          onClose={() => setGuildOpen(false)}
        />
      )}

      {/* v0.35: Modal do Coliseu — calendário, inscrições, torneio, amistoso */}
      {coliseumModalOpen && (
        <ColiseumModal
          gsRef={gsRef}
          monster={gs.monster}
          onMutate={() => { autoSave(); rerender(); }}
          onStartTournamentBattle={() => { startTournamentBattle(); }}
          onForfeit={() => { /* nada extra — resolvePlayerMatch já atualiza */ }}
          addToast={addToast}
          onClose={() => { setColiseumModalOpen(false); setColiseumInitialTab(null); }}
          onStartPvpBattle={(code, isHost) => { setColiseumModalOpen(false); setPvpIsHost(isHost); setPvpSessionCode(code); }}
          pvp={pvp}
          initialTab={coliseumInitialTab ?? undefined}
        />
      )}
      {/* v0.35: Modal do Portão do Coliseu — ante-sala de combate */}
      {coliseumGateOpen && (
        <ColiseumModal
          gsRef={gsRef}
          monster={gs.monster}
          onMutate={() => { autoSave(); rerender(); }}
          onStartTournamentBattle={() => { setColiseumGateOpen(false); startTournamentBattle(); }}
          onForfeit={() => { setColiseumGateOpen(false); }}
          addToast={addToast}
          onClose={() => setColiseumGateOpen(false)}
          onStartPvpBattle={(code, isHost) => { setColiseumGateOpen(false); setPvpIsHost(isHost); setPvpSessionCode(code); }}
          pvp={pvp}
        />
      )}
      {/* v0.44.4: Torneio do dia em modo ESPECTADOR (não-inscrito acompanha a chave) */}
      {spectateTournamentOpen && (
        <SpectateTournamentModal
          gsRef={gsRef}
          onClose={() => setSpectateTournamentOpen(false)}
        />
      )}
      {/* v0.35.4: Placar do Torneio — abre após vitória/derrota no coliseu.
          Substitui o TournamentResultModal (agora tudo é o placar unificado). */}
      {tournamentResultOpen && (
        <TournamentLiveModal
          gsRef={gsRef}
          onMutate={() => { autoSave(); rerender(); }}
          onStartNextBattle={() => { setTournamentResultOpen(false); startTournamentBattle(); }}
          onOpenInventory={() => { setInventoryOpen(true); }}
          onGoRanch={() => { setTournamentResultOpen(false); showScreen('ranch'); }}
          onClose={() => { setTournamentResultOpen(false); }}
          addToast={addToast}
        />
      )}
      {/* v0.35.3: Placar de TV independente — torneio ao vivo (janela flutuante) */}
      {tournamentLiveOpen && (
        <TournamentLiveModal
          gsRef={gsRef}
          onMutate={() => { autoSave(); rerender(); }}
          onStartNextBattle={() => { setTournamentLiveOpen(false); startTournamentBattle(); }}
          onOpenInventory={() => { setInventoryOpen(true); }}
          onGoRanch={() => { setTournamentLiveOpen(false); showScreen('ranch'); }}
          onClose={() => { setTournamentLiveOpen(false); }}
          addToast={addToast}
        />
      )}
      {/* v0.35.4: Modal de Calendário do Coliseu — independente, abre pelo mural/botão */}
      {calendarModalOpen && (
        <CalendarModal
          gsRef={gsRef}
          onMutate={() => { autoSave(); rerender(); }}
          monster={gs.monster}
          onClose={() => setCalendarModalOpen(false)}
          addToast={addToast}
        />
      )}
      {/* v0.35.3: Lembrete de torneio — modal automático no dia do evento */}
      {tournamentReminderOpen && (() => {
        const today = getActiveTournamentForToday(gsRef.current);
        if (!today) { setTournamentReminderOpen(false); return null; }
        const def = today.def;
        return (
          <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 160 }}>
            <div
              className="rr-card anim-slide"
              style={{
                maxWidth: 420, width: '90%',
                background: 'linear-gradient(180deg, rgba(45, 30, 15, 0.97), rgba(30, 20, 10, 0.99))',
                borderColor: def.color, borderWidth: 2,
                boxShadow: `0 0 20px ${def.color}50`,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div
                style={{
                  padding: '16px 20px 12px',
                  textAlign: 'center',
                  borderBottom: `2px solid ${def.color}`,
                  background: `linear-gradient(180deg, ${def.color}20, transparent)`,
                }}
              >
                <i className={`fas ${def.icon} text-3xl`} style={{ color: def.color, marginBottom: 8 }}></i>
                <h3 className="rr-font-cinzel text-base font-bold" style={{ color: '#fff' }}>
                  {def.emoji} {def.name}
                </h3>
                <p style={{ color: '#ff6b35', fontSize: 13, fontWeight: 700, marginTop: 4 }}>
                  É HOJE!
                </p>
              </div>
              {/* Body */}
              <div style={{ padding: '14px 20px' }}>
                <p style={{ color: 'var(--rr-al)', fontSize: 12, textAlign: 'center', lineHeight: 1.5, margin: 0 }}>
                  Você está inscrito e o torneio acontece hoje!
                  <br />
                  Dirija-se ao <strong style={{ color: def.color }}>Coliseu</strong> para participar.
                </p>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12, fontSize: 11, color: 'var(--rr-m)' }}>
                  <span><i className="fas fa-users mr-1"></i>{def.participants} participantes</span>
                  <span><i className="fas fa-trophy mr-1" style={{ color: '#daa520' }}></i>1º: {getTournamentRewards(today.type, 1).gold}g</span>
                </div>
              </div>
              {/* Footer */}
              <div style={{ padding: '0 20px 16px', display: 'flex', gap: 8 }}>
                <button
                  className="rr-btn flex-1"
                  onClick={() => { SFX.click(); setTournamentReminderOpen(false); showScreen('coliseum'); }}
                  style={{ background: `linear-gradient(135deg, ${def.color}, ${def.color}88)`, borderColor: def.color, padding: '8px 12px' }}
                >
                  <i className="fas fa-door-open mr-1"></i>Ir ao Coliseu
                </button>
                <button
                  className="rr-btn rr-btn-sm"
                  onClick={() => { SFX.click(); setTournamentReminderOpen(false); }}
                  style={{ padding: '8px 14px' }}
                >
                  Depois
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Confirm modal (for destructive actions) */}
      {confirmState && (
        <ConfirmModal
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          cancelLabel={confirmState.cancelLabel}
          danger={confirmState.danger}
          onConfirm={confirmState.onConfirm}
          onClose={() => setConfirmState(null)}
        />
      )}

      {/* Gold Seed modal (progresso da semente) */}
      {goldSeedModal && gs.goldSeedPlantDay >= 0 && (() => {
        const seedAge = gs.day - gs.goldSeedPlantDay;
        const daysLeft = Math.max(0, 5 - seedAge);
        const isReady = seedAge >= 5;
        const growProgress = Math.min(1, seedAge / 5);
        const killsProgress = Math.min(1, gs.goldSeedKills / 20);
        return (
          <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 120 }} onClick={() => setGoldSeedModal(false)}>
            <div className="rr-card anim-slide text-center" style={{ maxWidth: 380, width: '90%' }} onClick={(e) => e.stopPropagation()}>
              <div style={{ width: 60, height: 60, margin: '0 auto 10px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, color: '#f0c040', background: 'rgba(0,0,0,.4)', border: '2px solid #f0c040', boxShadow: '0 0 20px rgba(240,192,64,.4)' }}>
                <i className={`fas ${isReady ? 'fa-spa' : 'fa-seedling'}`}></i>
              </div>
              <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: '#f0c040' }}>
                {isReady ? 'Semente Pronta!' : 'Sua semente esta crescendo'}
              </h3>
              {!isReady ? (
                <>
                  <p className="text-xs mb-3" style={{ color: 'var(--rr-t)' }}>
                    Dias restantes para colheita: <b style={{ color: '#f0c040' }}>{daysLeft}</b>
                  </p>
                  {/* Barra de progresso de dias (dourada) */}
                  <div className="mb-2" style={{ width: '100%', maxWidth: 260, margin: '0 auto' }}>
                    <div style={{ height: 10, background: '#0a0805', borderRadius: 5, overflow: 'hidden', border: '1px solid var(--rr-br)' }}>
                      <div style={{ height: '100%', width: `${growProgress * 100}%`, background: 'linear-gradient(90deg, #d4a017, #f0c040)', borderRadius: 5, transition: 'width .3s' }}></div>
                    </div>
                  </div>
                  {/* Segunda barra dourada (kills — sem informação de texto) */}
                  <div className="mb-3" style={{ width: '100%', maxWidth: 260, margin: '0 auto' }}>
                    <div style={{ height: 6, background: '#0a0805', borderRadius: 3, overflow: 'hidden', border: '1px solid var(--rr-br)' }}>
                      <div style={{ height: '100%', width: `${killsProgress * 100}%`, background: 'linear-gradient(90deg, #b8860b, #f0c040)', borderRadius: 3, transition: 'width .3s' }}></div>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-xs mb-3" style={{ color: '#2ecc71' }}>
                  A flor dourada floresceu! Colha para receber sua recompensa.
                </p>
              )}
              <div className="flex gap-2 justify-center">
                <button className="rr-btn" onClick={() => setGoldSeedModal(false)}>
                  <i className="fas fa-arrow-left mr-2"></i>{isReady ? 'Depois' : 'Fechar'}
                </button>
                {isReady && (
                  <button className="rr-btn rr-btn-fuse" onClick={() => harvestGoldSeed()}>
                    <i className="fas fa-hand-holding mr-2"></i>Colher
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Event modal (eventos aleatórios ao descansar) */}
      {eventState && (
        <EventModal
          event={eventState.event}
          effects={eventState.effects}
          disableIgnore={gsRef.current.tutorialStep === 6 && eventState.event.type === 'wild_visit'}
          onContinue={() => {
            // Wild visit: "Deixar Passar" — perde 10% do ouro
            if (eventState.event.type === 'wild_visit') {
              const gs = gsRef.current;
              const goldLoss = Math.floor(gs.gold * 0.10);
              gs.gold = Math.max(0, gs.gold - goldLoss);
              addToast(`${goldLoss} ouros perdos para a criatura selvagem!`, 'danger');
            }
            setEventState(null);
            rerender();
          }}
          onCombat={eventState.event.hasCombatOption ? () => {
            // Wild visit: "Combater" — inicia batalha com inimigo 1 nível acima, sem streak, fundo do rancho
            const gs = gsRef.current;
            const m = gs.monster;
            if (!m) { setEventState(null); return; }
            const enemy = generateEnemy(m.level + 1, 0);
            if (gs.tutorialStep === 6) { enemy.element = 'terra'; }
            gs.battle = {
              player: { monster: m, hp: m.hp, maxHp: m.maxHp, happiness: m.happiness, energy: m.energy },
              enemy,
              turn: 'player',
              log: [{ msg: `Um ${enemy.name} selvagem (Nv.${enemy.level}) apareceu no rancho!` }],
              done: false,
              won: false,
              animTime: 0,
              streak: 0,
              playerDied: false,
              isBoss: false,
              routeMaxLevel: undefined,
              routeName: 'Visita Selvagem', // FIX 0809-74: loga nome da "rota" para o playtest
              isWildVisit: true, // sem streak, fundo do rancho
              // LIST-0609-BATCH2: resetar estados de charge ao iniciar batalha de visitante
              isCharging: false,
              chargingSkill: null,
              enemyCharging: false,
              skillCooldowns: {},
              playerBuffs: {},
            };
            SFX.battleStart();
            setEventState(null);
            showScreen('battle');
            Music.play('battle');
            // FIX 0809-74: wild visit não chamava startPendingBattle, então não logava o combate.
            // Agora chamamos logCombatStart + registerAvailableSkills manualmente.
            PlaytestLog.logCombatStart(gs, gs.battle);
            if (PlaytestLog.isActive() && m) {
              for (const s of Object.values(SKILLS)) {
                if (m.level >= (s.levelReq ?? 0)) {
                  PlaytestLog.registerAvailableSkill(s.name);
                }
              }
            }
            rerender();
          } : undefined}
        />
      )}

      {/* Route selection modal */}
      {routeSelectOpen && (
        <div className="rr-overlay rr-overlay-backdrop active" onClick={() => setRouteSelectOpen(false)}>
          <div className="rr-card anim-slide" style={{ maxWidth: 520, width: '95%', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="flex justify-between items-center mb-3">
              <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
                <i className="fas fa-route mr-2"></i>Escolha sua Rota
              </h3>
              <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={() => setRouteSelectOpen(false)}>
                <i className="fas fa-xmark"></i>
              </button>
            </div>

            {/* Gold + Energy display */}
            <div className="flex gap-2 mb-3">
              <div className="rr-route-resource" style={{ flex: 1 }}>
                <i className="fas fa-coins" style={{ color: '#f0c040' }}></i>
                <span style={{ color: 'var(--rr-al)', fontWeight: 'bold' }}>{formatGold(gs.gold)}</span>
                <span style={{ fontSize: 10, opacity: 0.7 }}>ouros</span>
              </div>
              <div className="rr-route-resource" style={{ flex: 1 }}>
                <i className="fas fa-bolt" style={{ color: '#5dade2' }}></i>
                <span style={{ color: '#5dade2', fontWeight: 'bold' }}>{m ? m.energy : 0}</span>
                <span style={{ fontSize: 10, opacity: 0.7 }}>energia</span>
              </div>
            </div>

            {/* Section 1: Normal routes */}
            <div className="rr-route-section">
              <div className="rr-route-section-header" style={{ cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleRouteSection('normal')}>
                <i className="fas fa-shield-halved"></i>
                <span>ROTAS NORMAIS</span>
                <i className={`fas fa-chevron-${collapsedRouteSections.has('normal') ? 'down' : 'up'} ml-auto`} style={{ fontSize: 12, opacity: 0.7 }}></i>
              </div>
              {!collapsedRouteSections.has('normal') && (
              <div className="flex flex-col gap-2">
                {getAvailableNormalRoutes(getWeekNumber(gs.day)).map((route) => {
                  const requiredLevel = route.minLevel || 0;
                  const monsterLevel = m?.level || 1;
                  const levelsUntilUnlock = requiredLevel - monsterLevel;
                  // Oculta rotas que exigem mais de 2 níveis acima do monstro atual
                  if (m && levelsUntilUnlock > 2) return null;
                  const levelOK = !m || m.level >= requiredLevel;
                  const levelLocked = !levelOK && m != null;
                  const canAfford = gs.gold >= route.cost;
                  const canEnter = (canAfford || route.cost === 0) && levelOK;
                  // Motivo de bloqueio: apenas ouro insuficiente — o nível já é exibido como badge.
                  const lockedReason = levelOK && !canAfford
                    ? `Custa ${formatGold(route.cost)} ouros (voce tem ${formatGold(gs.gold)})`
                    : null;
                  return (
                    <div
                      key={route.id}
                      className={`rr-route-card ${canEnter ? '' : 'rr-route-locked'}`}
                      role="button"
                      tabIndex={canEnter ? 0 : -1}
                      style={{
                        cursor: canEnter ? 'pointer' : 'default',
                        opacity: canEnter ? 1 : 0.6,
                        pointerEvents: levelLocked ? 'none' : 'auto',
                      }}
                      onClick={() => { if (canEnter) { setRouteSelectOpen(false); startBattle(route.id); } }}
                    >
                      <div className="flex items-center gap-2 w-full">
                        <i className={`fas ${route.icon}`} style={{ color: route.cost > 0 ? '#e74c3c' : 'var(--rr-al)', fontSize: 18 }}></i>
                        <span className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }}>{route.name}</span>
                        {levelLocked && (
                          <span style={{ fontSize: 10, color: '#fff', background: '#e74c3c', borderRadius: 3, padding: '1px 5px', fontWeight: 700, border: '1px solid rgba(231,76,60,.6)' }}>
                            <i className="fas fa-lock mr-0.5"></i>Requer Nv. {requiredLevel}
                          </span>
                        )}
                        {/* Faixa de nível (sempre visível) */}
                        {requiredLevel > 0 && (
                          <span className="text-xs" style={{ marginLeft: 'auto', color: levelOK ? 'var(--rr-m)' : '#e74c3c' }}>
                            <i className="fas fa-star mr-0.5"></i>Nv.{requiredLevel}
                          </span>
                        )}
                      </div>
                      {/* Detalhes sempre visíveis (sem chevron — pouca informação oculta) */}
                      <p className="text-xs" style={{ color: 'var(--rr-m)', textAlign: 'left', marginTop: 4 }}>{route.description}</p>
                      <div className="flex gap-3 text-xs flex-wrap">
                        <span style={{ color: '#e74c3c' }}><i className="fas fa-skull mr-0.5"></i>Dif: x{route.difficultyMult}</span>
                        <span style={{ color: '#2ecc71' }}><i className="fas fa-trophy mr-0.5"></i>Rec: x{route.rewardMult}</span>
                        {route.cost > 0 && (
                          <span style={{ color: '#f0c040' }}>
                            <i className="fas fa-coins mr-0.5"></i>{formatGold(route.cost)}
                          </span>
                        )}
                      </div>
                      {lockedReason && (
                        <p className="text-xs" style={{ color: '#e74c3c', marginTop: 2 }}>
                          <i className="fas fa-lock mr-1"></i>{lockedReason}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              )}
            </div>

            {/* ===== v0.44.8: Quadro da masmorra ativa na listagem de rotas =====
                Seção própria entre as rotas normais e as elementais (a masmorra é
                uma descoberta com prazo — merece destaque acima das seções
                semanais, sem empurrar as rotas normais, fluxo principal, para
                baixo). Renderiza SOMENTE quando existe uma masmorra descoberta e
                não expirada: checkDungeonExpiry é a mesma guarda do resto do
                arquivo (showScreen('ranch'/'map') já remove a expirada ao entrar
                no mapa, donde este modal abre). Reusa o padrão rr-route-card
                para manter o mesmo formato das rotas. Clique entra pelo MESMO
                fluxo do hotspot do mapa: SFX.click() + showScreen('dungeon'). */}
            {(() => {
              // v0.44.8: gs.dungeon existe em runtime (dungeonLogic/save), mas o tipo GS
              // inferido de INITIAL_GS() não o declara — cast local (mesma classe de
              // acesso que showScreen/geração de masmorra já fazem neste arquivo).
              const dg = checkDungeonExpiry((gs as any).dungeon, gs.day);
              if (!dg) return null;
              const dgDef = getDungeonTypeDef(dg.type);
              const dgDaysLeft = dg.expiresDay - gs.day;
              const dgExplored = dg.rooms.filter((r) => r.revealed && (r.explored || r.seen)).length;
              // Espelho local de isBossDefeated (dungeonLogic) — derivado inline
              // aqui para não ampliar o escopo deste bloco de edição.
              const dgBossDown = dg.rooms.find((r) => r.id === dg.bossRoomId)?.cleared === true;
              const enterDungeon = () => { SFX.click(); setRouteSelectOpen(false); showScreen('dungeon'); };
              return (
                <div className="rr-route-section mt-3">
                  <div
                    className="rr-route-section-header"
                    style={{
                      cursor: 'pointer', userSelect: 'none',
                      background: `linear-gradient(90deg, ${dgDef.color}44, ${dgDef.color}08)`,
                      borderColor: dgDef.color,
                      borderLeftColor: dgDef.color,
                    }}
                    onClick={() => toggleRouteSection('dungeon')}
                  >
                    <i className={`fas ${dgDef.icon}`} style={{ color: '#daa520' }}></i>
                    <span style={{ color: '#daa520' }}>MASMORRA DESCOBERTA</span>
                    <span style={{ marginLeft: 'auto', fontSize: 10, opacity: 0.85, color: dgDaysLeft <= 3 ? '#e74c3c' : 'var(--rr-m)', marginRight: 8 }}>
                      {dgDaysLeft <= 0 ? 'Colapsa hoje!' : `Colapsa em ${dgDaysLeft}d`}
                    </span>
                    <i className={`fas fa-chevron-${collapsedRouteSections.has('dungeon') ? 'down' : 'up'}`} style={{ fontSize: 12, opacity: 0.7 }}></i>
                  </div>
                  {!collapsedRouteSections.has('dungeon') && (
                  <>
                    <p className="text-xs mb-2" style={{ color: 'var(--rr-m)', fontStyle: 'italic' }}>
                      Uma masmorra foi descoberta após sua sequência de vitórias. Explore-a antes que colapse!
                    </p>
                    <div className="flex flex-col gap-2">
                      {/* v0.44.8: mesmo elemento/estilo dos cards de rota (div role=button),
                          com a identidade da masmorra (cor do tipo + FA icon). */}
                      <div
                        role="button"
                        tabIndex={0}
                        aria-label={`Entrar na masmorra: ${dgDef.name}`}
                        title={`Entrar na ${dgDef.name}`}
                        className="rr-route-card"
                        style={{
                          borderColor: dgDef.color,
                          borderLeft: `4px solid ${dgDef.color}`,
                          background: 'linear-gradient(135deg, rgba(22,16,32,0.55), #0f0b07)',
                        }}
                        onClick={enterDungeon}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            enterDungeon();
                          }
                        }}
                      >
                        {/* Linha 1: icon do tipo + nome + nível (?? até o 1º combate revelar) */}
                        <div className="flex items-center gap-2 w-full">
                          <i className={`fas ${dgDef.icon}`} style={{ color: dgDef.color, fontSize: 18 }}></i>
                          <span className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }}>{dgDef.name}</span>
                          <span className="text-xs" style={{ marginLeft: 'auto', color: '#daa520' }}>
                            <i className="fas fa-star mr-0.5"></i>{dg.levelRevealed ? `Nv.${dg.level}` : 'Nv.??'}
                          </span>
                        </div>
                        {/* Linha 2: descrição curta do tipo (DUNGEON_TYPES, dungeonLogic) */}
                        <p className="text-xs" style={{ color: 'var(--rr-m)', textAlign: 'left', marginTop: 4 }}>{dgDef.desc}</p>
                        {/* Linha 3: metadados — validade, salas exploradas, relíquia da guilda, boss */}
                        <div className="flex gap-3 text-xs flex-wrap">
                          <span style={{ color: dgDaysLeft <= 3 ? '#e74c3c' : '#daa520' }}>
                            <i className="fas fa-hourglass-half mr-0.5"></i>{dgDaysLeft <= 0 ? 'Colapsa hoje!' : `Colapsa em ${dgDaysLeft}d`}
                          </span>
                          <span style={{ color: 'var(--rr-m)' }}>
                            <i className="fas fa-door-open mr-0.5"></i>{dgExplored} salas descobertas
                          </span>
                          {dgBossDown && (
                            <span style={{ color: '#2ecc71' }}><i className="fas fa-skull-crossbones mr-0.5"></i>Boss derrotado</span>
                          )}
                        </div>
                        {/* Rodapé: dica de entrada (mesma do quadro da masmorra no mapa) */}
                        <p className="text-xs" style={{ color: 'var(--rr-m)', fontStyle: 'italic', marginTop: 2 }}>
                          <i className="fas fa-location-arrow mr-1"></i>Masmorra ativa — clique para entrar.
                        </p>
                      </div>
                    </div>
                  </>
                  )}
                </div>
              );
            })()}

            {/* Section 2: Elemental routes (weekly) — só aparece quando o monstro ativo
                está perto do nível mínimo (5-2=3). Abaixo disso, oculta a seção inteira
                para não poluir o modal com rotas ainda inalcançáveis. */}
            {(m ? m.level : 0) >= 3 && (
            <div className="rr-route-section mt-3">
              <div className="rr-route-section-header" style={{ cursor: 'pointer', userSelect: 'none', background: 'linear-gradient(90deg, rgba(168,85,247,0.18), rgba(168,85,247,0.03))', borderColor: '#a855f7', borderLeftColor: '#a855f7' }} onClick={() => toggleRouteSection('elemental')}>
                <i className="fas fa-fire-flame-curved" style={{ color: '#a855f7' }}></i>
                <span style={{ color: '#c99cf5' }}>ROTAS ELEMENTAIS</span>
                <span style={{ marginLeft: 'auto', fontSize: 10, opacity: 0.85, color: 'var(--rr-m)', marginRight: 8 }}>
                  Semana {getWeekNumber(gs.day) + 1}
                </span>
                <i className={`fas fa-chevron-${collapsedRouteSections.has('elemental') ? 'down' : 'up'}`} style={{ fontSize: 12, opacity: 0.7 }}></i>
              </div>
              {!collapsedRouteSections.has('elemental') && (
              <>
              <p className="text-xs mb-2" style={{ color: 'var(--rr-m)', fontStyle: 'italic' }}>
                3 rotas elementais disponíveis esta semana. Mudam a cada nova semana! Enfrente 5 inimigos + 1 BOSS elemental para conquistar a rota.
              </p>
              <div className="flex flex-col gap-2">
                {getAvailableElementalRoutes(getWeekNumber(gs.day)).map((route) => {
                  const requiredLevel = route.minLevel || 3;
                  const monsterLevel = m?.level || 1;
                  const levelsUntilUnlock = requiredLevel - monsterLevel;
                  // Oculta rotas que exigem mais de 2 níveis acima do monstro atual
                  if (m && levelsUntilUnlock > 2) return null;
                  const levelOK = !m || m.level >= requiredLevel;
                  const levelLocked = !levelOK && m != null;
                  const canAfford = gs.gold >= route.cost;
                  // LIST-0609-BATCH3: rotas elementais já conquistadas nesta semana
                  // ficam indisponíveis — exibem tag "CONCLUÍDA" dourada.
                  const isCompleted = Array.isArray(gs.completedElementalRoutes) && gs.completedElementalRoutes.includes(route.id);
                  const canEnter = canAfford && levelOK && !isCompleted;
                  // Motivo de bloqueio: ouro insuficiente OU rota já conquistada.
                  const lockedReason = isCompleted
                    ? 'Rota já conquistada esta semana — aguarde a próxima semana.'
                    : levelOK && !canAfford
                      ? `Custa ${formatGold(route.cost)} ouros (voce tem ${formatGold(gs.gold)})`
                      : null;
                  return (
                    <div
                      key={route.id}
                      className={`rr-route-card rr-route-elemental ${canEnter ? '' : 'rr-route-locked'}`}
                      role="button"
                      tabIndex={canEnter ? 0 : -1}
                      style={{
                        cursor: canEnter ? 'pointer' : 'default',
                        opacity: canEnter ? 1 : 0.7,
                        pointerEvents: levelLocked ? 'none' : 'auto',
                        ...(isCompleted ? {
                          borderColor: '#ffd700',
                          background: 'rgba(255,215,0,.06)',
                        } : {}),
                      }}
                      onClick={() => { if (canEnter) { setRouteSelectOpen(false); startBattle(route.id); } }}
                    >
                      <div className="flex items-center gap-2 w-full">
                        <i className={`fas ${route.icon}`} style={{ color: '#a855f7', fontSize: 18 }}></i>
                        <span className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }}>{route.name}</span>
                        {levelLocked && (
                          <span style={{ fontSize: 10, color: '#fff', background: '#e74c3c', borderRadius: 3, padding: '1px 5px', fontWeight: 700, border: '1px solid rgba(231,76,60,.6)' }}>
                            <i className="fas fa-lock mr-0.5"></i>Requer Nv. {requiredLevel}
                          </span>
                        )}
                        {/* LIST-0609-BATCH3: tag "CONCLUÍDA" dourada para rotas já conquistadas */}
                        {isCompleted && (
                          <span
                            style={{
                              fontSize: 10,
                              color: '#3a2c00',
                              background: '#ffd700',
                              borderRadius: 3,
                              padding: '1px 6px',
                              fontWeight: 800,
                              border: '1px solid #ffd700',
                              letterSpacing: 1,
                              boxShadow: '0 0 8px rgba(255,215,0,.4)',
                            }}
                            title="Rota já conquistada esta semana"
                          >
                            <i className="fas fa-check mr-0.5"></i>CONCLUÍDA
                          </span>
                        )}
                        {/* Faixa de nível (sempre visível) */}
                        <span className="text-xs" style={{ marginLeft: 'auto', color: levelOK ? 'var(--rr-m)' : '#e74c3c' }}>
                          <i className="fas fa-star mr-0.5"></i>Nv.{requiredLevel}
                        </span>
                      </div>
                      {/* Detalhes sempre visíveis (sem chevron — pouca informação oculta) */}
                      <p className="text-xs" style={{ color: 'var(--rr-m)', textAlign: 'left', marginTop: 4 }}>{route.description}</p>
                      <div className="flex gap-3 text-xs flex-wrap">
                        <span style={{ color: '#e74c3c' }}><i className="fas fa-skull mr-0.5"></i>Dif: x{route.difficultyMult}</span>
                        <span style={{ color: '#2ecc71' }}><i className="fas fa-trophy mr-0.5"></i>Rec: x{route.rewardMult}</span>
                        <span style={{ color: '#a855f7' }}>
                          <i className="fas fa-dragon mr-0.5"></i>Boss elemental: 6ª batalha
                        </span>
                        <span style={{ color: '#f0c040' }}>
                          <i className="fas fa-coins mr-0.5"></i>{formatGold(route.cost)}
                        </span>
                      </div>
                      {lockedReason && (
                        <p className="text-xs" style={{ color: isCompleted ? '#ffd700' : '#e74c3c', marginTop: 2 }}>
                          <i className={`fas ${isCompleted ? 'fa-circle-check' : 'fa-lock'} mr-1`}></i>{lockedReason}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              </>
              )}
            </div>
            )}

            {/* Section 3: Rotas Lendárias (Reino Esquecido) — desbloqueio por alfas derrotados (Task 8) */}
            {(gs.alphaKills || 0) >= FORGOTTEN_REALM_ALPHA_REQUIREMENT && (
              <div className="rr-route-section mt-3">
                <div
                  className="rr-route-section-header"
                  style={{
                    cursor: 'pointer', userSelect: 'none',
                    background: 'linear-gradient(90deg, rgba(255,215,0,0.20), rgba(255,215,0,0.03))',
                    borderColor: '#ffd700',
                    borderLeftColor: '#ffd700',
                  }}
                  onClick={() => toggleRouteSection('legendary')}
                >
                  <i className="fas fa-dungeon" style={{ color: '#ffd700' }}></i>
                  <span style={{ color: '#ffe566' }}>ROTAS LENDÁRIAS</span>
                  <span style={{ marginLeft: 'auto', fontSize: 10, opacity: 0.85, color: 'var(--rr-m)' }}>
                    {gs.alphaKills} alfas derrotados
                  </span>
                  <i className={`fas fa-chevron-${collapsedRouteSections.has('legendary') ? 'down' : 'up'}`} style={{ fontSize: 12, opacity: 0.7 }}></i>
                </div>
                {!collapsedRouteSections.has('legendary') && (
                <>
                <p className="text-xs mb-2" style={{ color: 'var(--rr-m)', fontStyle: 'italic' }}>
                  Rotas ancestrais liberadas após derrotar 5 alfas. Recompensas massivas, risco máximo.
                </p>
                <div className="flex flex-col gap-2">
                  {getLegendaryRoutes().map((route) => {
                    const requiredLevel = route.minLevel || 30;
                    const levelOK = !m || m.level >= requiredLevel;
                    const levelLocked = !levelOK && m != null;
                    const canAfford = gs.gold >= route.cost;
                    const canEnter = canAfford && levelOK;
                    // Motivo de bloqueio: apenas ouro insuficiente — o nível já é exibido como badge.
                    const lockedReason = levelOK && !canAfford
                      ? `Custa ${formatGold(route.cost)} ouros (voce tem ${formatGold(gs.gold)})`
                      : null;
                    return (
                      <div
                        key={route.id}
                        className={`rr-route-card rr-route-legendary ${canEnter ? '' : 'rr-route-locked'}`}
                        role="button"
                        tabIndex={canEnter ? 0 : -1}
                        style={{
                          cursor: canEnter ? 'pointer' : 'default',
                          opacity: canEnter ? 1 : 0.6,
                          pointerEvents: levelLocked ? 'none' : 'auto',
                        }}
                        onClick={() => { if (canEnter) { setRouteSelectOpen(false); startBattle(route.id); } }}
                      >
                        <div className="flex items-center gap-2 w-full">
                          <i className={`fas ${route.icon}`} style={{ color: '#ffd700', fontSize: 18 }}></i>
                          <span className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }}>{route.name}</span>
                          {levelLocked && (
                            <span style={{ fontSize: 10, color: '#fff', background: '#e74c3c', borderRadius: 3, padding: '1px 5px', fontWeight: 700, border: '1px solid rgba(231,76,60,.6)' }}>
                              <i className="fas fa-lock mr-0.5"></i>Requer Nv. {requiredLevel}
                            </span>
                          )}
                          {/* Faixa de nível (sempre visível) */}
                          <span className="text-xs" style={{ marginLeft: 'auto', color: levelOK ? 'var(--rr-m)' : '#e74c3c' }}>
                            <i className="fas fa-star mr-0.5"></i>Nv.{requiredLevel}
                          </span>
                        </div>
                        {/* Detalhes sempre visíveis (sem chevron — pouca informação oculta) */}
                        <p className="text-xs" style={{ color: 'var(--rr-m)', textAlign: 'left', marginTop: 4 }}>{route.description}</p>
                        <div className="flex gap-3 text-xs flex-wrap">
                          <span style={{ color: '#e74c3c' }}><i className="fas fa-skull mr-0.5"></i>Dif: x{route.difficultyMult}</span>
                          <span style={{ color: '#2ecc71' }}><i className="fas fa-trophy mr-0.5"></i>Rec: x{route.rewardMult}</span>
                          {route.cost > 0 && (
                            <span style={{ color: '#f0c040' }}>
                              <i className="fas fa-coins mr-0.5"></i>{formatGold(route.cost)}
                            </span>
                          )}
                          {route.bossChance != null && (
                            <span style={{ color: '#ffd700' }}>
                              <i className="fas fa-dragon mr-0.5"></i>Boss: {Math.round(route.bossChance * 100)}%
                            </span>
                          )}
                        </div>
                        {lockedReason && (
                          <p className="text-xs" style={{ color: '#e74c3c', marginTop: 2 }}>
                            <i className="fas fa-lock mr-1"></i>{lockedReason}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
                </>
                )}
              </div>
            )}

            {/* ===== 0809-78b: RAID Tier 2 (Phase 5) =====
                Seção exibida apenas se o jogador tiver desbloqueado um RAID (raidProgress não vazio).
                Cada RAID mostra:
                - Progresso: "Inimigos derrotados: X/10"
                - Tempo restante: "Expira na semana X"
                - Custo: 300g (desabilita se ouro insuficiente ou monstro não curado)
                - Botão "Entrar" que chama startRaidBattle(routeId) */}
            {(() => {
              const raidProgress = gs.raidProgress || {};
              const raidRoutesAvail = getRaidRoutes().filter((r) => {
                const rp = raidProgress[r.id];
                if (!rp) return false;
                // FIX 0809-90: auto-remove RAID após 3 dias de expiração (17 dias total)
                const daysSinceOpen = gs.day - rp.openedDay;
                if (daysSinceOpen > 17) return false; // auto-remove da lista
                return true;
              });
              if (raidRoutesAvail.length === 0) return null;
              const currentWeek = getWeekNumber(gs.day);
              return (
                <div className="rr-route-section mt-3">
                  <div
                    className="rr-route-section-header"
                    style={{
                      cursor: 'pointer', userSelect: 'none',
                      background: 'linear-gradient(90deg, rgba(155,89,182,0.22), rgba(155,89,182,0.03))',
                      borderColor: '#9b59b6',
                      borderLeftColor: '#9b59b6',
                    }}
                    onClick={() => toggleRouteSection('raid')}
                  >
                    <i className="fas fa-dungeon" style={{ color: '#9b59b6' }}></i>
                    <span style={{ color: '#c99cf5' }}>RAID TIER 2</span>
                    <span style={{ marginLeft: 'auto', fontSize: 10, opacity: 0.85, color: 'var(--rr-m)', marginRight: 8 }}>
                      {raidRoutesAvail.length} RAID(s) ativa(s)
                    </span>
                    <i className={`fas fa-chevron-${collapsedRouteSections.has('raid') ? 'down' : 'up'}`} style={{ fontSize: 12, opacity: 0.7 }}></i>
                  </div>
                  {!collapsedRouteSections.has('raid') && (
                  <>
                    <p className="text-xs mb-2" style={{ color: 'var(--rr-m)', fontStyle: 'italic' }}>
                      Enfrente uma sequência de inimigos poderosos, e vença o chefe, podendo receber um poderoso artefato.
                    </p>
                    <div className="flex flex-col gap-2">
                      {raidRoutesAvail.map((route) => {
                        const progress = raidProgress[route.id];
                        const requiredLevel = route.minLevel || 15;
                        const levelOK = !m || m.level >= requiredLevel;
                        const levelLocked = !levelOK && m != null;
                        const canAfford = gs.gold >= route.cost;
                        const maxDays = 14;
                        const daysSinceOpen = gs.day - progress.openedDay;
                        const daysLeft = maxDays - daysSinceOpen;
                        const daysExpired = daysSinceOpen > maxDays;
                        const isCompleted = Array.isArray(gs.completedElementalRoutes) && gs.completedElementalRoutes.includes(route.id);
                        const canEnter = canAfford && levelOK && !isCompleted && !daysExpired;
                        const lockedReason = isCompleted
                          ? 'RAID já concluída esta semana.'
                          : daysExpired
                            ? `RAID expirou há ${daysSinceOpen - maxDays} dia(s).`
                            : !canAfford
                              ? `Custa ${formatGold(route.cost)} ouros (você tem ${formatGold(gs.gold)})`
                              : null;
                        return (
                          <div
                            key={route.id}
                            className={`rr-route-card rr-route-legendary ${canEnter ? '' : 'rr-route-locked'}`}
                            role="button"
                            tabIndex={canEnter ? 0 : -1}
                            style={{
                              cursor: canEnter ? 'pointer' : 'default',
                              opacity: canEnter ? 1 : 0.6,
                              pointerEvents: 'auto',
                              borderColor: daysExpired ? '#e74c3c' : (isCompleted ? '#ffd700' : '#9b59b6'),
                              background: daysExpired
                                ? 'linear-gradient(135deg, rgba(231,76,60,0.10), rgba(60,20,20,0.15))'
                                : 'linear-gradient(135deg, rgba(155,89,182,0.12), rgba(60,20,80,0.20))',
                              ...(isCompleted && !daysExpired ? {
                                borderColor: '#ffd700',
                                background: 'rgba(255,215,0,.06)',
                              } : {}),
                              position: 'relative',
                            }}
                            onClick={() => { if (canEnter) { setRouteSelectOpen(false); startRaidBattle(route.id); } }}
                          >
                            <div className="flex items-center gap-2 w-full">
                              <i className={`fas ${route.icon}`} style={{ color: daysExpired ? '#e74c3c' : '#9b59b6', fontSize: 18 }}></i>
                              <span className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }}>{route.name}</span>
                              {isCompleted && !daysExpired && (
                                <span style={{
                                  fontSize: 10, color: '#3a2c00', background: '#ffd700',
                                  borderRadius: 3, padding: '1px 6px', fontWeight: 800, border: '1px solid #ffd700',
                                  letterSpacing: 1, boxShadow: '0 0 8px rgba(255,215,0,.4)',
                                }}>
                                  <i className="fas fa-check mr-0.5"></i>CONCLUÍDA
                                </span>
                              )}
                              {daysExpired && (
                                <span style={{
                                  fontSize: 10, color: '#fff', background: '#e74c3c',
                                  borderRadius: 3, padding: '1px 6px', fontWeight: 800,
                                }}>
                                  <i className="fas fa-clock mr-0.5"></i>EXPIRADA
                                </span>
                              )}
                              <span className="text-xs" style={{ marginLeft: 'auto', color: daysExpired ? '#e74c3c' : '#c99cf5' }}>
                                <i className="fas fa-skull mr-0.5"></i>{progress.defeatedEnemies}/10
                              </span>
                            </div>
                            <p className="text-xs" style={{ color: 'var(--rr-m)', textAlign: 'left', marginTop: 4 }}>{route.description}</p>
                            <div className="flex gap-3 text-xs flex-wrap">
                              <span style={{ color: '#e74c3c' }}><i className="fas fa-skull mr-0.5"></i>Dif: x{route.difficultyMult}</span>
                              <span style={{ color: '#2ecc71' }}><i className="fas fa-trophy mr-0.5"></i>Rec: x{route.rewardMult}</span>
                              <span style={{ color: '#f0c040' }}><i className="fas fa-coins mr-0.5"></i>{formatGold(route.cost)}</span>
                              {!daysExpired ? (
                                <span style={{ color: daysLeft <= 3 ? '#e74c3c' : '#c99cf5' }}><i className="fas fa-hourglass-half mr-0.5"></i>Expira em {daysLeft} dia(s)</span>
                              ) : (
                                <span style={{ color: '#e74c3c' }}><i className="fas fa-hourglass-end mr-0.5"></i>Expirada há {daysSinceOpen - maxDays} dia(s)</span>
                              )}
                              <span style={{ color: '#9b59b6' }}><i className="fas fa-dragon mr-0.5"></i>Boss: 10ª batalha</span>
                            </div>
                            {lockedReason && (
                              <p className="text-xs" style={{ color: daysExpired ? '#e74c3c' : (isCompleted ? '#ffd700' : '#e74c3c'), marginTop: 2 }}>
                                <i className={`fas ${daysExpired ? 'fa-clock' : (isCompleted ? 'fa-circle-check' : 'fa-lock')} mr-1`}></i>{lockedReason}
                              </p>
                            )}
                            {/* FIX 0809-90: botão X para remover RAID expirada manualmente */}
                            {daysExpired && (
                              <button
                                className="rr-btn rr-btn-sm"
                                style={{
                                  position: 'absolute',
                                  bottom: 6,
                                  right: 6,
                                  padding: '2px 8px',
                                  fontSize: 10,
                                  borderColor: '#e74c3c',
                                  color: '#e74c3c',
                                  background: 'rgba(231,76,60,0.1)',
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  // Remove o RAID expirado do raidProgress
                                  const newRaidProgress = { ...(gsRef.current.raidProgress || {}) };
                                  delete newRaidProgress[route.id];
                                  gsRef.current.raidProgress = newRaidProgress;
                                  addToast(`RAID ${route.name} removida.`, 'info');
                                  rerender();
                                }}
                              >
                                <i className="fas fa-xmark mr-0.5"></i>Remover
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                  )}
                </div>
              );
            })()}

            <p className="text-xs mt-3 text-center" style={{ color: 'var(--rr-m)' }}>
              <i className="fas fa-info-circle mr-1"></i>Bosses de runa tem 2% de chance de aparecer em qualquer rota!
            </p>
          </div>
        </div>
      )}

      {/* Battle warning (vida baixa ou ALFA/BOSS antes de iniciar streak) */}
      {battleWarning && (() => {
        const gs = gsRef.current;
        const b = gs.battle;
        const m = b?.player.monster;
        if (!b || !m) { setBattleWarning(null); return null; }
        const isPowerful = battleWarning.type === 'powerful';
        const color = isPowerful ? '#e74c3c' : '#f39c12';
        const icon = isPowerful ? 'fa-skull-crossbones' : 'fa-heart-crack';
        const title = isPowerful ? 'Monstro Poderoso!' : 'Vida Baixa!';
        const msg = isPowerful
          ? `Um ${battleWarning.enemyName} (Nv.${battleWarning.enemyLevel}) foi avistado! Este inimigo e perigoso!`
          : `${m.name} esta com a vida baixa (${Math.round(battleWarning.hpPct * 100)}%) e combater o proximo inimigo podera ser arriscado!`;
        return (
          <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 120 }}>
            <div className="rr-card anim-slide text-center" style={{ maxWidth: 400, width: '90%' }}>
              <div style={{ width: 70, height: 70, margin: '0 auto 10px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, color, background: 'rgba(0,0,0,.4)', border: `2px solid ${color}`, boxShadow: `0 0 20px ${color}40` }}>
                <i className={`fas ${icon}`}></i>
              </div>
              <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color }}>
                {title}
              </h3>
              <p className="text-xs mb-2" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
                {msg}
              </p>
              {/* Barra de HP abaixo do texto */}
              <div className="mb-3" style={{ width: '100%', maxWidth: 280, margin: '0 auto' }}>
                <div style={{ height: 14, background: '#0a0805', borderRadius: 7, overflow: 'hidden', border: '1px solid var(--rr-br)' }}>
                  <div style={{
                    height: '100%',
                    width: `${Math.max(0, Math.min(100, battleWarning.hpPct * 100))}%`,
                    background: battleWarning.hpPct < 0.30 ? 'linear-gradient(90deg, #c0392b, #e74c3c)' : 'linear-gradient(90deg, #27ae60, #2ecc71)',
                    borderRadius: 7,
                    transition: 'width .3s',
                  }}></div>
                </div>
                <p className="text-[10px] mt-1" style={{ color: 'var(--rr-m)' }}>
                  HP: {m.hp}/{m.maxHp}
                </p>
              </div>
              <div className="flex gap-2 justify-center">
                <button className="rr-btn" onClick={() => {
                  // FUGIR: retorna ao rancho
                  setBattleWarning(null);
                  endBattle();
                }}>
                  <i className="fas fa-person-running mr-2"></i>Fugir
                </button>
                <button className="rr-btn rr-btn-danger" onClick={() => {
                  // LUTAR: inicia a batalha
                  const pendingEnemy = (b as any)._pendingEnemy;
                  const pendingIsBoss = (b as any)._pendingIsBoss || false;
                  // LIST-0609-BATCH3: pendingIsElementalBoss marca o boss elemental da rota
                  // (6ª batalha) — toca música elemental_boss e dispara modal ao vencer.
                  const pendingIsElementalBoss = (b as any)._pendingIsElementalBoss || false;
                  if (pendingEnemy) {
                    startPendingBattle(gs, b, m, pendingEnemy as Enemy, pendingIsBoss, pendingIsElementalBoss);
                    if (pendingIsElementalBoss) {
                      addToast(`⚠ BOSS ELEMENTAL: ${pendingEnemy.name} apareceu!`, 'gold');
                    } else if (pendingIsBoss) {
                      addToast(`⚠ BOSS: ${pendingEnemy.name} apareceu!`, 'gold');
                    }
                  }
                  setBattleWarning(null);
                }}>
                  <i className="fas fa-sword mr-2"></i>Lutar
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Battle event (entre combates) */}
      {battleEventState && (
        <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 115 }}>
          <div className="rr-card anim-slide text-center" style={{ maxWidth: 400, width: '90%' }}>
            <div style={{ width: 70, height: 70, margin: '0 auto 10px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, color: battleEventState.color, background: 'rgba(0,0,0,.4)', border: `2px solid ${battleEventState.color}`, boxShadow: `0 0 20px ${battleEventState.color}40` }}>
              <i className={`fas ${battleEventState.icon}`}></i>
            </div>
            <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: battleEventState.color }}>
              {battleEventState.title}
            </h3>
            <p className="text-xs mb-3" style={{ color: 'var(--rr-m)', lineHeight: 1.5, fontStyle: 'italic' }}>
              "{battleEventState.flavor}"
            </p>
            <div className="flex gap-2">
              {/* Task 2B: evento de armadilha (eff.trap === true) não permite
                  "Ignorar" — jogador é forçado a aceitar (75% dano / 25% escapar). */}
              {!(battleEventState.acceptEffect as any)?.trap && (
                <button className="rr-btn rr-btn-sm" onClick={() => handleBattleEventChoice(false)}>
                  <i className="fas fa-xmark mr-1"></i>Ignorar
                </button>
              )}
              <button className={`rr-btn rr-btn-sm rr-btn-fuse ${!(battleEventState.acceptEffect as any)?.trap ? 'flex-1' : 'w-full'}`} onClick={() => handleBattleEventChoice(true)}>
                <i className={`fas ${battleEventState.acceptIcon} mr-1`}></i>{battleEventState.acceptLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Week start message */}
      {weekStartMessage !== null && (
        <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 115 }}>
          <div className="rr-card anim-slide text-center" style={{ maxWidth: 400, width: '90%' }}>
            <div style={{ fontSize: 48, color: '#a855f7', marginBottom: 8 }}>
              <i className="fas fa-calendar-week"></i>
            </div>
            <h3 className="rr-font-cinzel text-xl font-bold mb-2" style={{ color: '#a855f7' }}>
              Nova Semana {weekStartMessage + 1}!
            </h3>
            <p className="text-xs mb-3" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
              Uma nova semana comeca! Novas quests semanais foram geradas. Boa sorte, Rancher!
            </p>
            <button className="rr-btn rr-btn-fuse w-full" onClick={() => {
              const gs = gsRef.current;
              if (!gs.weekStartDismissed) gs.weekStartDismissed = {};
              gs.weekStartDismissed[weekStartMessage] = true;
              setWeekStartMessage(null);
            }}>
              <i className="fas fa-check mr-2"></i>Comecar Semana
            </button>
          </div>
        </div>
      )}

      {/* Settings modal */}
      {settingsOpen && (
        <SettingsModal
          settings={gameSettings}
          onChange={handleSettingChange}
          onClose={() => setSettingsOpen(false)}
          onSave={gs.screen === 'ranch' ? () => { setSettingsOpen(false); saveGame(); } : undefined}
          onLoad={gs.screen === 'ranch' ? () => { setSettingsOpen(false); loadGame(); } : undefined}
          onExit={gs.screen !== 'title' ? exitToTitle : undefined}
        />
      )}

      {/* Element table modal */}
      {journalOpen && <StoryJournal gs={gs} onClose={closeJournal} />}
      {elementTableOpen && <ElementTableModal onClose={() => setElementTableOpen(false)} />}
      {/* LIST-0609-BATCH3: Modal de Magias (skills do monstro) — abre pelo botão MAGIAS no rancho */}
      {skillsModalOpen && m && (
        <SkillsModal monster={m} onClose={() => setSkillsModalOpen(false)} />
      )}

      {/* Detailed stats modal */}
      {detailedStatsOpen && (
        <DetailedStatsModal
          stats={{
            totalSummons: gs.totalSummons,
            totalFusions: gs.totalFusions,
            totalWins: gs.totalWins,
            maxStreak: gs.maxStreak,
            day: gs.day,
            gold: gs.gold,
            gallerySize: gs.gallery.size,
            achievementsCount: gs.achievements.size,
            freezerSize: gs.freezer.length,
          }}
          battleHistory={gs.battleHistory}
          monsterSeed={gs.monster?.seed}
          monsterName={gs.monster?.name}
          onClose={() => setDetailedStatsOpen(false)}
        />
      )}

      {/* Achievement unlock popup */}
      {achievementPopup && <AchievementPopup achievement={achievementPopup} onClose={closeAchievementPopup} />}

      {/* Damage numbers (battle) */}
      {dmgNumbers.map((d) => (
        <div
          key={d.id}
          className={`rr-dmg-float rr-dmg-${d.type}`}
          style={{ left: d.x, top: d.y }}
        >
          {/* Task: dano = prefix '-', cura = prefix '+', miss = sem prefix */}
          {d.type === 'heal' ? '+' : d.type === 'miss' ? '' : '-'}
          {Math.abs(d.val)}
        </div>
      ))}

      {/* Particles (feeding/training/cryo) */}
      {particles.map((p) => (
        <i
          key={p.id}
          className={`fas ${p.icon} rr-particle`}
          style={{ left: p.x, top: p.y, color: p.color, ['--px' as any]: `${p.px}px` }}
        ></i>
      ))}

      {/* ===== Screens ===== */}

      {/* TITLE */}
      <TitleScreen
        screen={screen}
        soundOn={soundOn}
        toggleSoundState={toggleSoundState}
        hasAutoSave={hasAutoSave}
        user={user}
        onlineContinueLoading={onlineContinueLoading}
        gsRef={gsRef}
        showScreen={showScreen}
        rerender={rerender}
        loadGame={loadGame}
        applySave={applySave}
        addToast={addToast}
        setTutorialOpen={setTutorialOpen}
        startNewGameWithTutorial={startNewGameWithTutorial}
        setOnlineContinueLoading={setOnlineContinueLoading}
        setOnlineSaveInfo={setOnlineSaveInfo}
        setLoginModalOpen={setLoginModalOpen}
        setUserProfileOpen={setUserProfileOpen}
      />

      {/* SUMMON */}
      <SummonScreen
        screen={screen}
        gsRef={gsRef}
        runeCanvasRef={runeCanvasRef}
        runeStrokesRef={runeStrokesRef}
        onRunePointerDown={onRunePointerDown}
        onRunePointerMove={onRunePointerMove}
        onRunePointerUp={onRunePointerUp}
        clearRune={clearRune}
        summonMonster={summonMonster}
        showScreen={showScreen}
      />

      {/* REVEAL */}
      <div id="screen-reveal" className={`rr-screen ${screen === 'reveal' ? 'active' : ''}`} style={{ justifyContent: 'center' }}>
        <p className="rr-font-cinzel text-xs mb-2 anim-slide" style={{ color: 'var(--rr-m)', animationDelay: '0.1s' }}>
          A runa brilha com energia...
        </p>
        <canvas ref={revealCanvasRef} className="rr-env-canvas anim-slide" width={240} height={240} style={{ animationDelay: '0.3s', maxWidth: 240 }}></canvas>
        <div id="reveal-info" className="rr-card mt-3 text-center anim-slide" style={{ animationDelay: '0.5s', minWidth: 280 }}>
          <p id="reveal-element" className="rr-font-cinzel text-xl font-bold mb-1"></p>
          <div id="reveal-rarity" className="mb-2"></div>
          <p id="reveal-form" className="text-xs mb-2" style={{ color: 'var(--rr-m)' }}></p>
          <div className="flex justify-center gap-1 mb-2" id="reveal-stats-mini"></div>
          <label className="rr-font-cinzel text-xs block mb-1" style={{ color: 'var(--rr-m)' }}>
            Nomeie sua criatura
          </label>
          <div className="flex gap-2 mb-3 flex-wrap">
            <input
              id="monster-name-input"
              type="text"
              maxLength={16}
              placeholder="Nome..."
              className="flex-1 min-w-0 px-3 py-2 rounded-lg text-center rr-font-cinzel font-bold text-lg"
              style={{ background: '#0a0805', border: '2px solid var(--rr-br)', color: 'var(--rr-al)', outline: 'none' }}
            />
            <button
              className="rr-btn rr-btn-sm shrink-0"
              title="Nome aleatorio"
              onClick={() => {
                const m = gsRef.current.monster;
                const generated = m ? generateRandomName(gBE(m)) : 'Sem Nome';
                const input = document.getElementById('monster-name-input') as HTMLInputElement | null;
                if (input) input.value = generated;
              }}
            >
              <i className="fas fa-dice"></i>
            </button>
          </div>
          <div className="flex flex-col gap-2">
            <button className="rr-btn" onClick={confirmMonster}>
              <i className="fas fa-home mr-2"></i>Levar ao Rancho
            </button>
            <div className="flex gap-2">
              <button className="rr-btn rr-btn-danger rr-btn-sm flex-1" onClick={discardMonster} disabled={!canDropMonster(gs)}>
                <i className="fas fa-xmark mr-1"></i>Descartar
              </button>
              <button className="rr-btn rr-btn-redraw rr-btn-sm flex-1" onClick={redrawMonster} disabled={summonsLeft(gs) <= 0}>
                <i className="fas fa-rotate-left mr-1"></i>Redesenhar
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* RANCH */}
      <RanchScreen
        screen={screen}
        gsRef={gsRef}
        ranchCanvasRef={ranchCanvasRef}
        ranchCanvasW={RANCH_CANVAS_W}
        ranchCanvasH={RANCH_CANVAS_H}
        onRanchCanvasClick={onRanchCanvasClick}
        harvestGoldSeed={harvestGoldSeed}
        soundOn={soundOn}
        toggleSoundState={toggleSoundState}
        setAchievementsOpen={setAchievementsOpenWrapper}
        setDetailedStatsOpen={setDetailedStatsOpen}
        setTutorialOpen={setTutorialOpen}
        setSettingsOpen={setSettingsOpen}
        setShopOpen={setShopOpen}
        setInventoryOpen={setInventoryOpen}
        setQuestsOpen={setQuestsOpen}
        setElementTableOpen={setElementTableOpen}
        setSkillsModalOpen={setSkillsModalOpen}
        onShowEquipment={() => setEquipmentOpen(true)}
        setGalleryOpen={setGalleryOpen}
        setSaveModalMode={setSaveModalMode}
        setRouteSelectOpen={setRouteSelectOpen}
        showScreen={showScreen}
        isLevelMaxed={isLevelMaxed}
        statsExpanded={statsExpanded}
        setStatsExpanded={setStatsExpanded}
        dateDisplayMode={dateDisplayMode}
        setDateDisplayMode={setDateDisplayMode}
        currentSeason={getSeason(gsRef.current.day)}
        miniPanel={miniPanel}
        miniPanelPos={miniPanelPos}
        setMiniPanel={setMiniPanel}
        setMiniPanelPos={setMiniPanelPos}
        openMiniPanel={openMiniPanel}
        closeMiniPanel={closeMiniPanel}
        restMonster={restMonster}
        treatMonster={treatMonster}
        playMonster={playMonster}
        releaseMonster={releaseMonster}
        feedMonster={feedMonster}
        trainMonster={trainMonster}
        goSummonFromRanch={goSummonFromRanch}
        completedQuestsCount={completedQuestsCount}
        addToast={addToast}
        openJournal={() => { setJournalOpen(true); SFX.click(); }}
      />

      {/* FUSION */}
      <FusionScreen
        screen={screen}
        gsRef={gsRef}
        freezerCanvasRefs={freezerCanvasRefs}
        freezerActiveCanvasRef={freezerActiveCanvasRef}
        cryoStore={cryoStore}
        toggleFreezerSlot={toggleFreezerSlot}
        thawMonster={thawMonster}
        executeFusion={executeFusion}
        showScreen={showScreen}
      />

      {/* BATTLE */}
      <BattleScreen
        screen={screen}
        gsRef={gsRef}
        soundOn={soundOn}
        toggleSoundState={toggleSoundState}
        addToast={addToast}
        setSettingsOpen={setSettingsOpen}
        setShopOpen={setShopOpen}
        setQuestsOpen={setQuestsOpen}
        setAchievementsOpen={setAchievementsOpenWrapper}
        setTutorialOpen={setTutorialOpen}
        setElementTableOpen={setElementTableOpen}
        setDetailedStatsOpen={setDetailedStatsOpen}
        setGalleryOpen={setGalleryOpen}
        setSaveModalMode={setSaveModalMode}
        setMiniPanel={setMiniPanel}
        setMiniPanelPos={setMiniPanelPos}
        battleShake={battleShake}
        battleCanvasRef={battleCanvasRef}
        battleLog={<BattleLog battle={b} />}
        battleAction={battleAction}
        onUseBattleItem={useBattleItem}
        inventory={gs.inventory || { stackable: {}, equipments: [], learnedRecipes: [] }}
        dateDisplayMode={dateDisplayMode}
        setDateDisplayMode={setDateDisplayMode}
        currentSeason={getSeason(gsRef.current.day)}
        endBattle={endBattle}
        continueBattle={continueBattle}
        showScreen={showScreen}
        hasBattleEvent={!!battleEventState || !!dungeonDiscovery}
      />

      {/* ===== Task 3: WORLD MAP ===== */}
      <MapScreen
        openSettings={() => setSettingsOpen(true)}
        screen={screen}
        gsRef={gsRef}
        mapCanvasRef={mapCanvasRef}
        mapCanvasW={MAP_CANVAS_W}
        mapCanvasH={MAP_CANVAS_H}
        showScreen={showScreen}
        setRouteSelectOpen={setRouteSelectOpen}
        setSelectedRouteId={setSelectedRouteId}
        setMapRouteModalOpen={setMapRouteModalOpen}
        addToast={addToast}
        currentSeason={getSeason(gsRef.current.day)}
        zoomRef={mapZoomRef}
        panRef={mapPanRef}
      />

      {/* ===== Task 3: CITY ===== */}
      <CityScreen
        openSettings={() => setSettingsOpen(true)}
        screen={screen}
        gsRef={gsRef}
        cityCanvasRef={cityCanvasRef}
        cityCanvasW={CITY_CANVAS_W}
        cityCanvasH={CITY_CANVAS_H}
        showScreen={showScreen}
        setShopOpen={setShopOpen}
        setGuildOpen={setGuildOpen}
        addToast={addToast}
        currentSeason={getSeason(gsRef.current.day)}
      />

      {/* ===== v0.35: COLISEU ===== */}
      <ColiseumScreen
        openSettings={() => setSettingsOpen(true)}
        screen={screen}
        gsRef={gsRef}
        coliseumCanvasRef={coliseumCanvasRef}
        coliseumCanvasW={COLISEUM_CANVAS_W}
        coliseumCanvasH={COLISEUM_CANVAS_H}
        showScreen={showScreen}
        setColiseumModal={setColiseumModalOpen}
        setColiseumGateModal={setColiseumGateOpen}
        setTournamentLiveModal={setTournamentLiveOpen}
        setSpectateTournamentModal={setSpectateTournamentOpen}
        setCalendarModal={setCalendarModalOpen}
        addToast={addToast}
        currentSeason={getSeason(gsRef.current.day)}
      />

      {/* ===== v0.41: Tela da Masmorra (labirinto BSP) ===== */}
      <DungeonScreen
        screen={screen}
        gsRef={gsRef}
        showScreen={showScreen}
        addToast={addToast}
        startDungeonBattle={startDungeonBattle}
        onMutate={rerender}
        onEquipItem={(uid) => equipAmulet(uid, true)}
        onUnequipItem={unequipAmulet}
        onEquipFusionCatalyst={(uid) => equipFusionCatalyst(uid, true)}
        onUnequipFusionCatalyst={unequipFusionCatalyst}
      />

      {/* ===== v0.41: Modal de descoberta de masmorra (streak de combate) ===== */}
      {dungeonDiscovery && (() => {
        const ddef = getDungeonTypeDef(dungeonDiscovery.type);
        // v0.41.1: "Anotar" apenas gera a masmorra e a registra no mapa (gs.dungeon),
        // sem abandonar o streak atual — o jogador continua o combate e pode
        // explorar a masmorra depois, a partir do mapa-mundi.
        const handleAnotar = () => {
          const gs = gsRef.current;
          const m = gs.monster;
          if (!m) { addToast('Nenhum monstro ativo para anotar!', 'danger'); setDungeonDiscovery(null); return; }
          const seed = (m.seed ?? gs.day) ^ (gs.day * 31);
          gs.dungeon = generateDungeon(seed, m.level, gs.day, dungeonDiscovery.type);
          setDungeonDiscovery(null);
          autoSave();
          addToast('Masmorra anotada no mapa! Explore-a depois.', 'gold');
          // NÃO chama showScreen('map') nem limpa gs.battle/gs.battleStreak —
          // o combate continua normalmente.
        };
        const handleIgnore = () => {
          setDungeonDiscovery(null);
          // Continua o streak de combate (procede para próxima batalha).
          setTimeout(() => continueBattle(), 100);
        };
        return (
          <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div className="rr-card" style={{ maxWidth: 420, width: '90%', padding: 20, borderColor: ddef.color, borderWidth: 2, textAlign: 'center', background: 'linear-gradient(180deg, rgba(45,30,20,0.98), rgba(20,14,10,0.99))' }}>
              <div style={{ fontSize: 40, marginBottom: 8 }}>{ddef.emoji}</div>
              <h3 style={{ color: ddef.color, fontSize: 18, fontWeight: 700, marginBottom: 8 }}>{ddef.name}</h3>
              <p style={{ color: 'var(--rr-m)', fontSize: 13, marginBottom: 16 }}>{ddef.desc}</p>
              <p style={{ color: '#fff', fontSize: 13, marginBottom: 16 }}>
                Você encontrou rastros de uma estrutura antiga. Anotar a localização no mapa?
              </p>
              <div className="flex gap-2">
                <button className="rr-btn flex-1" onClick={handleIgnore} style={{ borderColor: 'var(--rr-br)' }}>
                  <i className="fas fa-xmark mr-1"></i>Ignorar
                </button>
                <button className="rr-btn flex-1" onClick={handleAnotar}
                  style={{ background: `linear-gradient(135deg, ${ddef.color}, ${ddef.color}aa)`, borderColor: ddef.color }}>
                  <i className="fas fa-map-pin mr-1"></i>Anotar
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===== Task 3: Route detail modal (from map) ===== */}
      {mapRouteModalOpen && selectedRouteId && (() => {
        const route = BATTLE_ROUTES.find((r) => r.id === selectedRouteId);
        if (!route) return null;
        const isRaid = route.type === 'raid';
        const monsterLevel = m?.level || 1;
        const requiredLevel = route.minLevel || 0;
        const levelOK = !m || monsterLevel >= requiredLevel;
        const levelLocked = !levelOK && m != null;
        const canAfford = gs.gold >= route.cost;
        const canEnter = levelOK && canAfford && !!m && m.hp > 0 && m.energy >= BATTLE_START_ENERGY;
        const el = route.element ? EL[route.element] : null;
        const lockedReason = !m ? 'Nenhum monstro ativo.' :
          m.hp <= 0 ? 'Monstro derrotado — trate-o primeiro.' :
          m.energy < BATTLE_START_ENERGY ? `Energia insuficiente (precisa ${BATTLE_START_ENERGY}).` :
          !levelOK ? `Requer Nv. ${requiredLevel} (seu: ${monsterLevel}).` :
          !canAfford ? `Custa ${formatGold(route.cost)} ouros (voce tem ${formatGold(gs.gold)})` : null;
        const handleStart = () => {
          setMapRouteModalOpen(false);
          setSelectedRouteId(null);
          if (isRaid) startRaidBattle(route.id);
          else startBattle(route.id);
        };
        // Cor temática do card
        const cardAccent = isRaid ? '#b388ff' : route.type === 'elemental' ? '#a855f7' : route.type === 'extreme' ? '#e74c3c' : route.type === 'hard' ? '#e67e22' : 'var(--rr-a)';
        return (
          <div className="rr-overlay rr-overlay-backdrop active" onClick={() => { setMapRouteModalOpen(false); setSelectedRouteId(null); }}>
            <div className="rr-card anim-slide" style={{ maxWidth: 480, width: '95%' }} onClick={(e) => e.stopPropagation()}>
              {/* Header */}
              <div className="flex justify-between items-center mb-3">
                <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
                  <i className="fas fa-route mr-2"></i>Rota Selecionada
                </h3>
                <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={() => { setMapRouteModalOpen(false); setSelectedRouteId(null); }}>
                  <i className="fas fa-xmark"></i>
                </button>
              </div>

              {/* Gold + Energy display */}
              <div className="flex gap-2 mb-3">
                <div className="rr-route-resource" style={{ flex: 1 }}>
                  <i className="fas fa-coins" style={{ color: '#f0c040' }}></i>
                  <span style={{ color: 'var(--rr-al)', fontWeight: 'bold' }}>{formatGold(gs.gold)}</span>
                  <span style={{ fontSize: 10, opacity: 0.7 }}>ouros</span>
                </div>
                <div className="rr-route-resource" style={{ flex: 1 }}>
                  <i className="fas fa-bolt" style={{ color: '#5dade2' }}></i>
                  <span style={{ color: '#5dade2', fontWeight: 'bold' }}>{m ? m.energy : 0}</span>
                  <span style={{ fontSize: 10, opacity: 0.7 }}>energia</span>
                </div>
              </div>

              {/* Route card — estilo antigo rico (apenas a rota selecionada) */}
              <div
                className={`rr-route-card ${canEnter ? '' : 'rr-route-locked'}`}
                role="button"
                tabIndex={canEnter ? 0 : -1}
                style={{
                  cursor: canEnter ? 'pointer' : 'default',
                  opacity: canEnter ? 1 : 0.6,
                  borderLeftColor: cardAccent,
                  pointerEvents: levelLocked ? 'none' : 'auto',
                }}
                onClick={() => { if (canEnter) handleStart(); }}
              >
                <div className="flex items-center gap-2 w-full">
                  <i className={`fas ${route.icon}`} style={{ color: el ? el.color : cardAccent, fontSize: 22 }}></i>
                  <span className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }}>{route.name}</span>
                  {levelLocked && (
                    <span style={{ fontSize: 10, color: '#fff', background: '#e74c3c', borderRadius: 3, padding: '1px 5px', fontWeight: 700, border: '1px solid rgba(231,76,60,.6)' }}>
                      <i className="fas fa-lock mr-0.5"></i>Requer Nv. {requiredLevel}
                    </span>
                  )}
                  {requiredLevel > 0 && (
                    <span className="text-xs" style={{ marginLeft: 'auto', color: levelOK ? 'var(--rr-m)' : '#e74c3c' }}>
                      <i className="fas fa-star mr-0.5"></i>Nv.{requiredLevel}
                    </span>
                  )}
                </div>
                <p className="text-xs" style={{ color: 'var(--rr-m)', textAlign: 'left', marginTop: 4 }}>{route.description}</p>
                <div className="flex gap-3 text-xs flex-wrap" style={{ marginTop: 6 }}>
                  <span style={{ color: '#e74c3c' }}><i className="fas fa-skull mr-0.5"></i>Dif: x{route.difficultyMult}</span>
                  <span style={{ color: '#2ecc71' }}><i className="fas fa-trophy mr-0.5"></i>Rec: x{route.rewardMult}</span>
                  {route.cost > 0 && (
                    <span style={{ color: '#f0c040' }}>
                      <i className="fas fa-coins mr-0.5"></i>{formatGold(route.cost)}
                    </span>
                  )}
                  {el && (
                    <span style={{ color: el.color }}>
                      <i className={`fas ${el.icon} mr-0.5`}></i>{el.name}
                    </span>
                  )}
                  {isRaid && (
                    <span style={{ color: '#b388ff' }}>
                      <i className="fas fa-dungeon mr-0.5"></i>RAID
                    </span>
                  )}
                </div>
                {/* Task: info do bioma que afeta esta rota (apenas viés de elemento, sem stats/recompensa) */}
                {(() => {
                  const biome = getBiomeForRoute(route.id);
                  if (!biome) return null;
                  return (
                    <div style={{
                      marginTop: 6, padding: '5px 8px', borderRadius: 6,
                      background: `${biome.color}22`, border: `1px solid ${biome.color}55`,
                      fontSize: 10, color: 'var(--rr-m)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap',
                    }}>
                      <span style={{ color: biome.color, fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {biome.emoji} {biome.name}
                      </span>
                      <span style={{ opacity: 0.6 }}>•</span>
                      <span style={{ whiteSpace: 'nowrap' }}>
                        <i className="fas fa-mountain-sun mr-0.5" style={{ opacity: 0.7 }}></i>
                        {!route.forcedElement
                          ? `viés: ${biome.elements.map(e => EL[e]?.name).filter(Boolean).join(' / ')}`
                          : 'elemento forçado'}
                      </span>
                    </div>
                  );
                })()}
                {lockedReason && (
                  <p className="text-xs" style={{ color: '#e74c3c', marginTop: 4 }}>
                    <i className="fas fa-lock mr-1"></i>{lockedReason}
                  </p>
                )}
              </div>

              <div className="flex gap-2 mt-3">
                <button className="rr-btn flex-1" onClick={() => { setMapRouteModalOpen(false); setSelectedRouteId(null); }}>
                  <i className="fas fa-xmark mr-1"></i>Fechar
                </button>
                <button
                  className="rr-btn rr-btn-danger flex-1"
                  onClick={handleStart}
                  disabled={!canEnter}
                  title={canEnter ? 'Iniciar batalha' : 'Requisitos não atendidos'}
                >
                  <i className="fas fa-bolt mr-1"></i>Iniciar Batalha
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Footer fixo */}
      <footer
        style={{
          marginTop: 'auto',
          padding: '10px 12px',
          textAlign: 'center',
          fontSize: 11,
          color: 'var(--rr-br)',
          fontFamily: 'Cinzel, serif',
          borderTop: '1px solid var(--rr-br)',
          background: 'var(--rr-b)',
        }}
      >
        Runa Rancher {GAME_VERSION} — Desenhe, invoque, funda e lute
      </footer>
      {/* ===== Animação de rewind (Energia Cósmica) ===== */}
      {rewindAnim && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999, pointerEvents: 'none',
          background: 'radial-gradient(circle, rgba(155,89,182,.3), rgba(0,0,0,.6))',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          animation: 'rr-rewind-flash 1.2s ease-in-out',
        }}>
          <i className="fas fa-hourglass-half fa-spin" style={{ fontSize: 48, color: '#b388ff', filter: 'drop-shadow(0 0 20px rgba(179,136,255,.8))' }}></i>
        </div>
      )}

      {/* ===== v0.37: Camada de efeitos pixel art (fogos, dano flutuante, etc.) ===== */}
      <PixelEffectLayer enabled={gameSettings.pixelEffectsEnabled} screen={screen} />

      {/* ===== v0.40: Sincronização de batalha PvP (polling a cada 2.5s) ===== */}
      {pvpSessionCode && (
        <PvpBattleSync
          gsRef={gsRef}
          sessionCode={pvpSessionCode}
          isHost={pvpIsHost}
          onMutate={() => {
            // v0.45 (fix PVP beep/blink na revanche): reavalia heartbeat/vignette
            //   a cada poll — é idempotente e barato. Quando o sync corrige o HP
            //   para cheio, o beep/blink PARAM; quando o HP cai abaixo de 30% de
            //   verdade durante a luta, o aviso inicia corretamente.
            autoSave();
            rerender();
            updateVignettes();
          }}
          onEvents={({ events, mySide }) => playPvpEvents(events, mySide)}
          onBattleEnd={() => {
            // v0.44.4 (Bloco A): fim da batalha = endBattle COMPLETO — antes só
            //   fazia setPvpSessionCode(null) + showScreen('coliseum'), deixando
            //   gs.battle sujo (done/isPvP da sessão ANTIGA), o heartbeat/vignette
            //   ligados e a MÚSICA DE COMBATE tocando para sempre no coliseu.
            //   O endBattle isPvP limpa o gs.battle, para o heartbeat, remove as
            //   vignettes e volta ao coliseu (que agora toca a trilha calma).
            setPvpSessionCode(null);
            endBattle();
          }}
        />
      )}
    </div>
  );
}
