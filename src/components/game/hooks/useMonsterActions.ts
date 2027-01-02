/* eslint-disable react-hooks/preserve-manual-memoization */
'use client';

// Hook useMonsterActions — extrai toda a lógica de ações de monstro do RunaRancher.tsx.
// Recebe todas as dependências do parent via `params` (setters de estado, helpers
// de save/quests/achievements, SFX, refs, etc.) — não declara estado próprio nem
// importa setters do parent.
//
// Mantém o padrão vanilla do jogo: lê/muta gsRef.current diretamente e chama
// `rerender()` para disparar re-renders.
//
// Os corpos das funções foram copiados EXATAMENTE do RunaRancher.tsx (mesma
// indentação, mesmos comentários, mesmos quirks) para garantir que o
// comportamento não mude. Os deps arrays de cada useCallback também são preservados.

import { isGod } from '../god';
import { canDropMonster } from '../summonLimit';
import { maxEnergy } from '../loot';
import { useCallback } from 'react';
import type { Monster, ToastType } from '../types';
import type { GS } from '../ui';
import type { LevelUpResult } from '../gameLogic';
import type { Quest, QuestType } from '../quests';
import type { RanchEvent, EventEffectResult } from '../events';
import type { GameSettings } from '../settings';
import type { DeathModalData } from './useBattle';

import { FOODS, TRAINS, TRAIN_TIERS, activeTrainTier, formatGold, SUPPLEMENT_ENERGY } from '../data';
import { makeFormKey } from '../monsterDraw';
import {
  monsterAge,
  monsterMaxAge,
  monsterHalfLife,
  monsterApexStart,
  isInApex,
  getCurableHpMax,
  clampHpToCurable,
  applyStatCap,
  checkLevelUp,
  rollSadRefusal,
  expireTempBuffs,
  addToGallery,
} from '../gameLogic';
import { RARITIES } from '../rarity';
import {
  getWeekNumber,
  isQuestComplete,
  setMonthlyQuestProgress,
} from '../quests';
import {
  rollRandomEvent,
  applyEventEffect,
  pickHiddenTrainingStat,
  EVENT_CHANCE,
} from '../events';
import { SFX, stopHeartbeatLoop } from '../sound';
import { Music } from '../music';
import * as PlaytestLog from '../playtestLog';

// ===== Tipos das dependências (espelham tipos usados em RunaRancher.tsx) =====

export interface UseMonsterActionsParams {
  gsRef: React.MutableRefObject<GS>;
  safe: <T,>(fn: () => T, errMsg?: string) => T | undefined;
  addToast: (message: string, type?: ToastType) => void;
  rerender: () => void;
  autoSave: () => void;
  flushQuestPopupQueue: () => void;
  checkAndUnlockAchievements: () => void;
  unlockAchievement: (id: string) => void;
  trackQuest: (type: QuestType, amount?: number) => void;
  spawnParticles: (icon: string, color: string, count: number, x?: number, y?: number) => void;
  floatStat: (targetId: string, val: number, color: string, variant?: 'normal' | 'crit' | 'rainbow') => void;
  updateVignettes: () => void;
  refreshRanchMusic: () => void;
  showConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    opts?: { confirmLabel?: string; cancelLabel?: string; danger?: boolean },
  ) => void;
  showWeekStartMessage: (week: number) => void;
  setMiniPanel: (m: 'feeding' | 'training' | null) => void;
  setLevelUpData: (d: LevelUpResult | null) => void;
  setGoldSeedModal: (v: boolean) => void;
  setEventState: (s: { event: RanchEvent; effects: EventEffectResult } | null) => void;
  setAgingWarning: (v: string | null) => void;
  setApexWarning: (v: string | null) => void;
  setDeathModal: (d: DeathModalData | null) => void;
  // ===== Sad refusal + malnutrition modals (Tasks 9 & 10) =====
  // setSadRefusalModal: exibe modal central explicando que o monstro se recusou
  //   a executar a ação porque está triste. Substitui o toast genérico.
  // setMalnutritionWarning: exibe modal de aviso quando HP≤1 + fome=0 (desnutrição).
  //   No dia seguinte com fome=0 ainda, o monstro morre de inanição.
  setSadRefusalModal: (v: { name: string; action: string } | null) => void;
  setMalnutritionWarning: (v: { name: string } | null) => void;
  questCompleteQueueRef: React.MutableRefObject<{ quest: Quest; kind: 'daily' | 'weekly' | 'monthly' }[]>;
  agingWarnedRef: React.MutableRefObject<Set<string>>;
  apexWarnedRef: React.MutableRefObject<Set<string>>;
  ranchCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  heartIdRef: React.MutableRefObject<number>;
  setHearts: React.Dispatch<React.SetStateAction<{ id: number; x: number; y: number; hx: number }[]>>;
  gameSettings: GameSettings;
  setCombatResultModal?: React.Dispatch<React.SetStateAction<{ title: string; message: string; icon: string; color: string } | null>>;
}

export function useMonsterActions(params: UseMonsterActionsParams) {
  const {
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
  } = params;

  // ===== Daily effects helper (fome=0 perde vida, etc) =====
  // Também rastreia os dias em que felicidade/fome estavam acima de 90 (para desafios mensais)
  const recordMonthlyStatDay = useCallback((gs: GS, m: Monster) => {
    if (!gs.monthlyQuests) return;
    let changed = false;
    if (m.happiness >= 90) {
      gs.happinessDaysAbove80++;
      const before = gs.monthlyQuests.quests.map((q) => isQuestComplete(q));
      setMonthlyQuestProgress(gs.monthlyQuests, 'happiness_days', gs.happinessDaysAbove80);
      gs.monthlyQuests.quests.forEach((q, i) => {
        if (!before[i] && isQuestComplete(q)) {
          questCompleteQueueRef.current.push({ quest: q, kind: 'monthly' });
          changed = true;
        }
      });
    }
    if (m.hunger >= 90) {
      gs.hungerDaysAbove80++;
      const before = gs.monthlyQuests.quests.map((q) => isQuestComplete(q));
      setMonthlyQuestProgress(gs.monthlyQuests, 'hunger_days', gs.hungerDaysAbove80);
      gs.monthlyQuests.quests.forEach((q, i) => {
        if (!before[i] && isQuestComplete(q)) {
          questCompleteQueueRef.current.push({ quest: q, kind: 'monthly' });
          changed = true;
        }
      });
    }
    if (changed) flushQuestPopupQueue();
  }, [flushQuestPopupQueue]);

  const applyDailyEffects = useCallback((gs: GS, m: Monster, isResting = false): boolean => {
    // ===== Inicializar activeDays para saves legados (primeira vez) =====
    // Monstros legados não têm activeDays — inicializa com a idade atual (birthDay-based)
    // antes de incrementar, para não "rejuvenescer" monstros antigos.
    if (m.activeDays == null) {
      m.activeDays = Math.max(0, gs.day - m.birthDay);
    }
    // ===== Aposentadoria por idade máxima =====
    // Checada ANTES de incrementar o dia ativo — se aposentou, não credita o dia.
    if (!isGod() && monsterAge(m, gs.day) >= monsterMaxAge(m.maxLevel)) {
      const retiredName = m.name;
      const retiredLevel = m.level;
      const retiredAge = monsterAge(m, gs.day);
      const retiredKey = makeFormKey(m);
      addToGallery(m, gs.gallery);
      gs.monster = null;
      gs.battle = null;
      gs.battleStreak = 0;
      // Para heartbeat + limpa vinheta (sem monstro ativo)
      stopHeartbeatLoop();
      document.body.classList.remove('rr-vignette-red', 'rr-vignette-dark');
      // Modal central de morte (substitui setErrorMsg/ErrorPopup)
      setDeathModal({ name: retiredName, cause: 'oldage', age: retiredAge, level: retiredLevel, galleryKey: retiredKey });
      Music.play('death');
      // ===== UI-ACHIEVEMENTS-BATCH: morreu de velhice =====
      unlockAchievement('died_oldage');
      return true; // monstro aposentado — chamadores devem abortar
    }
    // ===== Incrementa o contador de dias ATIVOS =====
    // Só acontece quando o monstro está ativo (não no CRYO). Monstros congelados
    // não passam por applyDailyEffects, então activeDays não incrementa — não envelhecem.
    m.activeDays = (m.activeDays || 0) + 1;
    // ===== Reset do contador de alimentações com stat (limite 2/dia) =====
    // A cada novo dia, o contador zera (especialmente para detectar o 1º alimento do dia).
    // statFeedDay marca qual dia o contador se refere — se mudou, reseta.
    if ((m.statFeedDay ?? 0) !== gs.day) {
      m.statFeedDay = gs.day;
      m.statFeedsToday = 0;
    }
    // ===== Energia Cósmica: +1 progresso por dia (máx 5). Aos 5 dias, ganha 1 carga.
    gs.cosmicProgress = Math.min(5, (gs.cosmicProgress ?? 0) + 1);
    if (gs.cosmicProgress >= 5 && (gs.cosmicCharges ?? 0) < 1) {
      gs.cosmicCharges = 1; // ganha 1 carga ao completar 5 dias
    }
    // ===== LIST-0609-BATCH3: Reset semanal das rotas elementais conquistadas =====
    // gs.day já foi incrementado para o novo dia. Se a semana mudou (newWeek >
    // prevWeek), limpa a lista de rotas elementais conquistadas — elas são
    // reroladas a cada nova semana (3 rotas aleatórias por semana via
    // getAvailableElementalRoutes), então qualquer vitória da semana anterior
    // não conta mais.
    {
      const prevWeek = getWeekNumber(gs.day - 1);
      const newWeek = getWeekNumber(gs.day);
      if (newWeek > prevWeek) {
        gs.completedElementalRoutes = [];
      }
    }
    // ===== Clima de chuva (Task 11) + Arco-íris (Rework 0809-31) =====
    // Se está chovendo, decrementa dias restantes. Ao chegar a 0, limpa o clima.
    // Se céu limpo: 18% de chance de começar chuva (1-3 dias).
    // Ao iniciar chuva: 10% de chance de aparecer arco-íris → 1-4 stats abençoados.
    let weatherChanged = false;
    if (gs.weather === 'rain') {
      gs.weatherDaysLeft = Math.max(0, (gs.weatherDaysLeft ?? 0) - 1);
      if (gs.weatherDaysLeft <= 0) {
        gs.weather = null;
        gs.weatherDaysLeft = 0;
        // Arco-íris desaparece quando a chuva termina.
        gs.rainbowBlessedStats = [];
        gs.rainbowWeek = -1;
        weatherChanged = true;
        addToast('A chuva passou. O rancho volta ao normal.', 'info');
      }
    } else if (!gs.weather && Math.random() < 0.18) {
      // 18% de chance de começar chuva, durando 1-3 dias
      gs.weather = 'rain';
      gs.weatherDaysLeft = 1 + Math.floor(Math.random() * 3); // 1, 2 ou 3
      // ===== Arco-íris: 10% de chance ao iniciar chuva =====
      // Se aparecer, seleciona 1-4 stats aleatórios para abençoar (+2 base ao treinar).
      // O arco-íris persiste enquanto durar a chuva (visual no rancho + bônus ativos).
      if (Math.random() < 0.10) {
        const allStats = ['attack', 'defense', 'speed', 'magic'];
        // Número de stats abençoados: 1 a 4 (aleatório)
        const count = 1 + Math.floor(Math.random() * 4);
        // Embaralha e pega os primeiros `count`
        const shuffled = [...allStats].sort(() => Math.random() - 0.5);
        gs.rainbowBlessedStats = shuffled.slice(0, count);
        gs.rainbowWeek = getWeekNumber(gs.day);
        weatherChanged = true;
        addToast(`Começou a chover no rancho! (${gs.weatherDaysLeft} dia${gs.weatherDaysLeft > 1 ? 's' : ''})`, 'info');
        addToast(`🌈 Arco-íris! Escolha qual stat treinar com +2 base (${gs.rainbowBlessedStats.map(s => s.toUpperCase()).join(', ')}). Apenas 1 treino por chuva — o arco-íris se desfaz ao usá-lo.`, 'gold');
      } else {
        gs.rainbowBlessedStats = [];
        gs.rainbowWeek = -1;
        weatherChanged = true;
        addToast(`Começou a chover no rancho! (${gs.weatherDaysLeft} dia${gs.weatherDaysLeft > 1 ? 's' : ''})`, 'info');
      }
    }
    // ===== Expiração de buffs temporários (tônicos duram 1 semana) =====
    if (expireTempBuffs(m, gs.day)) {
      addToast(`Os buffs temporários de ${m.name} expiraram (passou 1 semana).`, 'info');
    }
    // Rastreia dias com felicidade/fome ≥ 80 ANTES de aplicar os efeitos do novo dia
    recordMonthlyStatDay(gs, m);
    if (m.hunger <= 0) {
      const hpLoss = Math.floor(m.maxHp * 0.1);
      m.hp = Math.max(0, m.hp - hpLoss);
      addToast(`${m.name} está faminto! Perdeu ${hpLoss} HP por falta de comida.`, 'danger');
      SFX.error();
      // ===== Task 10: Malnutrition + starvation =====
      // Se o HP cair a ≤1 com fome=0, mostra modal de AVISO de desnutrição (1x).
      // No dia seguinte, se a fome continuar em 0, o monstro MORRE de inanição.
      if (m.hp <= 1) {
        if (m._malnutritionWarned) {
          // Já foi avisado no dia anterior — morte por inanição.
          const starvedName = m.name;
          const starvedLevel = m.level;
          const starvedAge = monsterAge(m, gs.day);
          const starvedKey = makeFormKey(m);
          addToGallery(m, gs.gallery);
          gs.monster = null;
          gs.battle = null;
          gs.battleStreak = 0;
          stopHeartbeatLoop();
          document.body.classList.remove('rr-vignette-red', 'rr-vignette-dark');
          setDeathModal({ name: starvedName, cause: 'starvation', age: starvedAge, level: starvedLevel, galleryKey: starvedKey });
          Music.play('death');
          unlockAchievement('starvation_death');
          return true; // monstro morreu — chamadores devem abortar
        }
        // Primeira vez: marca e mostra modal de aviso de desnutrição.
        m._malnutritionWarned = true;
        setMalnutritionWarning({ name: m.name });
        SFX.error();
      }
    } else {
      // Tem comida suficiente — reset do flag de aviso de desnutrição.
      m._malnutritionWarned = false;
    }
    m.hunger = Math.max(0, m.hunger - 10);
    m.happiness = Math.max(0, m.happiness - 3);
    m.energy = Math.min(maxEnergy(m), m.energy + 15);
    // descansar recupera felicidade extra
    if (isResting) {
      m.happiness = Math.min(100, m.happiness + 8);
    }
    // ===== HP curável (envelhecimento) =====
    // Após o dia avançar, o cap curável pode ter diminuído — clampa o HP atual
    clampHpToCurable(m, gs.day);
    // ===== Aviso de meia-vida (dispara 1x por monstro) =====
    const halfLife = monsterHalfLife(m.maxLevel);
    const ageNow = monsterAge(m, gs.day);
    const ageBefore = Math.max(0, ageNow - 1);
    const warnKey = `${m.birthDay}-${m.maxLevel}-${m.seed}`;
    if (ageBefore < halfLife && ageNow >= halfLife && !agingWarnedRef.current.has(warnKey)) {
      agingWarnedRef.current.add(warnKey);
      setAgingWarning(m.name);
      SFX.error();
    }
    // ===== Aviso de ápice (maturidade 30-50% da vida) — dispara 1x por monstro =====
    const apexStart = monsterApexStart(m.maxLevel);
    if (ageBefore < apexStart && ageNow >= apexStart && !apexWarnedRef.current.has(warnKey)) {
      apexWarnedRef.current.add(warnKey);
      setApexWarning(m.name);
      SFX.achievement();
    }
    return false;
  }, [addToast, recordMonthlyStatDay, unlockAchievement, setDeathModal, setMalnutritionWarning]);

  // ===== Helper: rolar evento aleatório do rancho =====
  // Eventos podem ocorrer em QUALQUER momento que o dia passa (descansar, treinar,
  // tratar, brincar, batalhar) — não apenas ao descansar. Esta função encapsula
  // a lógica compartilhada: 20% de chance, respeita settings (randomEventsEnabled,
  // badEventsEnabled), aplica efeitos e mostra o modal.
  // Retorna true se um evento foi disparado (caller pode pular lógica pós-evento).
  const tryRandomEvent = useCallback((gs: GS, m: Monster): boolean => {
    if ((gs.tutorialStep ?? -1) > 0) return false;
    if (!gameSettings.randomEventsEnabled) return false;
    if (Math.random() >= EVENT_CHANCE) return false;
    let event = rollRandomEvent();
    if (!gameSettings.badEventsEnabled) {
      let attempts = 0;
      while (!event.good && attempts < 3) {
        event = rollRandomEvent();
        attempts++;
      }
      if (!event.good) event = rollRandomEvent();
    }
    const effects = applyEventEffect(event, m.maxHp, m.expNext, m.exp);
    // Wild visit: não aplica efeitos aqui — o modal oferece escolha de combate
    if (event.type !== 'wild_visit') {
      gs.gold = Math.max(0, gs.gold + effects.goldDelta);
      m.hp = Math.max(0, Math.min(getCurableHpMax(m, gs.day), m.hp + (effects.hpDelta > 100 ? m.maxHp - m.hp : effects.hpDelta)));
      m.energy = Math.max(0, Math.min(maxEnergy(m), m.energy + effects.energyDelta));
      m.happiness = Math.max(0, Math.min(100, m.happiness + effects.happinessDelta));
      m.hunger = Math.max(0, Math.min(100, m.hunger + effects.hungerDelta));
      m.exp += Math.max(0, effects.expDelta);
      // Hidden training: aplica +3 em stat aleatório
      if (event.type === 'hidden_training') {
        const stat = pickHiddenTrainingStat(m);
        (m as any)[stat] += 3;
        applyStatCap(m, stat as 'attack' | 'defense' | 'speed' | 'magic');
        const sid: Record<string, string> = { attack: 'rs-atk', defense: 'rs-def', speed: 'rs-spd', magic: 'rs-mag' };
        floatStat(sid[stat], 3, '#2ecc71');
      }
    }
    if (event.good) SFX.achievement();
    else SFX.error();
    setEventState({ event, effects });
    return true;
  }, [gameSettings, floatStat, setEventState]);

  // ===== Feeding =====
  const feedMonster = useCallback(
    (idx: number) => {
      safe(() => {
        const f = FOODS[idx];
        const gs = gsRef.current;
        const m = gs.monster;
        if (!m) return;
        // ===== Anti-abuso: limite de 2 alimentações POR DIA (TODAS as comidas) =====
        // Antes, apenas comidas com stat (Carne/Peixe/Erva/Cogumelo) contavam no limite
        // de 2/dia. Agora TODAS as comidas (Ração/Maçã/Bolo/Suplemento inclusos) contam —
        // impede farm de felicidade/HP via spam de comidas baratas sem stat.
        // Reseta o contador se mudou o dia
        if ((m.statFeedDay ?? 0) !== gs.day) {
          m.statFeedDay = gs.day;
          m.statFeedsToday = 0;
        }
        if ((m.statFeedsToday ?? 0) >= 2) {
          addToast(`${m.name} já comeu 2 vezes hoje!`, 'danger');
          SFX.error();
          return;
        }
        if (gs.gold < f.cost) {
          addToast('Ouro insuficiente!', 'danger');
          SFX.error();
          return;
        }
        if (m.hunger >= 95) {
          addToast(m.name + ' está cheio!', 'danger');
          SFX.error();
          return;
        }
        // ===== Comida favorita INDIVIDUAL do monstro (até 2 favoritas) =====
        const isFavorite = m.favoriteFoodIdx === idx || m.favoriteFoodIdx2 === idx;
        // ===== Recusa por tristeza — NUNCA recusa comida favorita =====
        // Monstros tristes podem recusar ações, MAS sempre aceitam a comida favorita
        // (mesmo em felicidade baixa). Evita loops de morte por inanição quando o
        // jogador só tem a favorita disponível.
        if (!isFavorite && rollSadRefusal(m)) {
          setSadRefusalModal({ name: m.name, action: 'comer' });
          SFX.error();
          return;
        }
        // Incrementa o contador de feeds do dia (todas as comidas)
        m.statFeedsToday = (m.statFeedsToday ?? 0) + 1;
        gs.gold -= f.cost;
        m.hunger = Math.min(100, m.hunger + f.hunger);
        const curableMax = getCurableHpMax(m, gs.day);
        if (f.hp) {
          const healed = Math.min(f.hp, curableMax - m.hp);
          m.hp = Math.min(curableMax, m.hp + f.hp);
          if (healed > 0) floatStat('ranch-hp', healed, '#2ecc71');
        }
        // FIX 0809-55: Erva cura 5% do HP máximo (era 5 HP flat — irrelevante em endgame)
        if (f.hpPct) {
          const healAmt = Math.floor(m.maxHp * f.hpPct);
          const healed = Math.min(healAmt, curableMax - m.hp);
          m.hp = Math.min(curableMax, m.hp + healAmt);
          if (healed > 0) floatStat('ranch-hp', healed, '#2ecc71');
        }
        // ===== Felicidade só no 1º alimento do dia =====
        // Evita que o monstro fique sempre feliz por comer muitas vezes.
        // Felicidade base da comida + bônus de favorita só aplicam se for a 1ª vez hoje.
        const isFirstFeedToday = (m.lastFeedDay || 0) !== gs.day;
        if (isFirstFeedToday && f.happy) m.happiness = Math.min(100, m.happiness + f.happy);
        // ===== Comida favorita: 2x o stat base da comida (APENAS no 1º alimento do dia) =====
        // Antes, o bônus 2x era aplicado em TODA alimentação com favorita, permitindo
        // farm infinito de stats. Agora, o dobro só vale para a 1ª alimentação do dia.
        // Alimentações subsequentes no mesmo dia usam o stat base normal (1x).
        const statGain = f.stat ? (isFavorite && isFirstFeedToday ? f.sv * 2 : f.sv) : 0;
        if (f.stat && statGain > 0) {
          (m as any)[f.stat] += statGain;
          // aplica stat cap (comida não excede o teto)
          if (f.stat === 'attack' || f.stat === 'defense' || f.stat === 'speed' || f.stat === 'magic') {
            applyStatCap(m, f.stat as 'attack' | 'defense' | 'speed' | 'magic');
          }
          const sid: Record<string, string> = { attack: 'rs-atk', defense: 'rs-def', speed: 'rs-spd', magic: 'rs-mag' };
          // Cor da floatStat: favorita usa o verde da estrela (#2ecc71), normal usa verde padrão
          floatStat(sid[f.stat], statGain, isFavorite ? '#2ecc71' : '#5ba83a');
        }
        // Bônus de favorita: +5 HP extra e +5 felicidade extra (apenas se for a favorita do monstro).
        if (isFavorite) {
          const favHpBonus = 5;
          const healed2 = Math.min(favHpBonus, curableMax - m.hp);
          m.hp = Math.min(curableMax, m.hp + favHpBonus);
          if (healed2 > 0) floatStat('ranch-hp', healed2, '#2ecc71');
          // Felicidade extra por ser favorita — SÓ no 1º alimento do dia.
          // Bônus variável por monstro (3 a 8, determinístico por seed). Fallback 5 para legacy.
          if (isFirstFeedToday) {
            m.happiness = Math.min(100, m.happiness + (m.favHappyBonus || 5));
          }
        }
        // Marca que comeu hoje (para não dar felicidade de novo no mesmo dia)
        m.lastFeedDay = gs.day;
        // ===== Task 10: reset do aviso de desnutrição quando come =====
        // Qualquer comida (mesmo sem stat) reinicia o contador de aviso — o monstro
        // está sendo alimentado e não corre mais risco de morrer de inanição no próximo dia.
        m._malnutritionWarned = false;
        // ===== Suplemento: restaura +10 energia (item especial sem stat) =====
        if (f.name === 'Suplemento') {
          const before = m.energy;
          m.energy = Math.min(maxEnergy(m), m.energy + SUPPLEMENT_ENERGY);
          const gained = m.energy - before;
          if (gained > 0) floatStat('ranch-energy', gained, '#5dade2');
        }
        SFX.feed();
        spawnParticles(f.icon, '#2ecc71', 4);
        trackQuest('feed', 1);
        trackQuest('spend_gold', f.cost);
        if ((gs.tutorialStep ?? -1) > 0 && (m.statFeedsToday ?? 0) >= 2) { setMiniPanel(null); }
        rerender();
        updateVignettes();
        checkAndUnlockAchievements();
      }, 'Erro ao alimentar');
    },
    [addToast, floatStat, rerender, updateVignettes, spawnParticles, checkAndUnlockAchievements, trackQuest, setSadRefusalModal, setMiniPanel],
  );

  // ===== Training =====
  const trainMonster = useCallback(
    (idx: number) => {
      safe(() => {
        const tier = TRAIN_TIERS[activeTrainTier(gsRef.current)];
        const tr = { ...TRAINS[idx], gain: tier.gain, enCost: tier.enCost };
        const gs = gsRef.current;
        const m = gs.monster;
        if (!m) return;
        // ===== Clima de chuva: treinar custa +50% energia (30 em vez de 20) =====
        // O esforço físico na chuva é maior. Aplicado ao custo, não ao ganho.
        const isRaining = gs.weather === 'rain';
        const rainEnergySurcharge = isRaining ? Math.floor(tr.enCost * 0.5) : 0; // +50%
        const effectiveEnCost = tr.enCost + rainEnergySurcharge;
        // Custo dinâmico: base + (stat atual / 10) * 15 — fica mais caro conforme o stat cresce.
        // Isso evita que treino de stats altos seja trivialmente barato.
        const currentStatVal = (m as any)[tr.stat] as number;
        const dynamicCost = Math.round((tr.cost + Math.floor(currentStatVal / 10) * 15) * tier.goldMult);
        if (gs.gold < dynamicCost) {
          addToast(`Sem ouro! (${formatGold(dynamicCost)})`, 'danger');
          SFX.error();
          return;
        }
        if (m.energy < effectiveEnCost) {
          addToast(isRaining ? `Sem energia! (chuva: ${effectiveEnCost})` : 'Sem energia!', 'danger');
          SFX.error();
          return;
        }
        if (rollSadRefusal(m)) {
          setSadRefusalModal({ name: m.name, action: 'treinar' });
          SFX.error();
          // monstros infiéis contam o dia como passado
          gs.day++;
          autoSave();
          if (applyDailyEffects(gs, m)) {
            // monstro se aposentou por idade
            rerender();
            updateVignettes();
            setMiniPanel(null);
            return;
          }
          rerender();
          updateVignettes();
          return;
        }
        // ===== Treinar custa 10 felicidade (+5 extra se chuva — ninguém gosta de sair na chuva) =====
        // Monstros cansados de treinar ficam menos felizes. Em chuva, ficam um pouco
        // mais infelizes (molhados, desconfortáveis). Sem toast — feedback visual apenas.
        const happinessCost = isRaining ? 15 : 10; // 10 normal, 15 em chuva (+5)
        m.happiness = Math.max(0, m.happiness - happinessCost);
        gs.gold -= dynamicCost;
        // ===== Captura o estado do arco-íris ANTES do dia passar =====
        // BUG FIX 0809-42: applyDailyEffects (chamado abaixo após gs.day++) pode terminar a
        // chuva e limpar gs.rainbowBlessedStats. Se isso acontecer, o cálculo do bônus de
        // arco-íris (logo abaixo) via isRaining/blessed ficaria false e o +2 não seria aplicado
        // — o jogador veria +3 em vez de +5. Capturamos ANTES para garantir que, se o arco-íris
        // estava ativo no momento do clique, o bônus é aplicado mesmo que a chuva termine.
        const rainbowWasActive = isRaining
          && Array.isArray(gs.rainbowBlessedStats)
          && gs.rainbowBlessedStats.includes(tr.stat);
        // ===== Custo de energia: tr.enCost (+50% se chuva) — aplicado APÓS applyDailyEffects =====
        // para garantir custo líquido correto (applyDailyEffects restaura +15).
        const energyAfterTrainCost = Math.max(0, m.energy - effectiveEnCost);
        // treinar conta como dia passado
        gs.day++;
        autoSave();
        if (applyDailyEffects(gs, m)) {
          // monstro se aposentou por idade
          rerender();
          updateVignettes();
          setMiniPanel(null);
          return;
        }
        // Suprime a restauração de energia do treino — custo líquido = effectiveEnCost.
        m.energy = energyAfterTrainCost;
        // ===== Bônus de treinamento no ápice (idade 30%-50%) =====
        const apex = isInApex(m, gs.day);
        const apexMult = apex ? 2 : 1;
        // ===== UI-ACHIEVEMENTS-BATCH: treinar stat já no CAP =====
        const capKey = `max${tr.stat.charAt(0).toUpperCase()}${tr.stat.slice(1)}` as keyof typeof m;
        const statCapVal = (m as any)[capKey] as number | undefined;
        if (statCapVal != null && currentStatVal >= statCapVal) {
          unlockAchievement('train_at_cap');
        }
        // ===== Stat gain: 3~4 (aleatório) + ARCO-ÍRIS (chuva, +2 base se stat abençoado) → ápice (×2) → crítico (+50%) =====
        // Rework 0809-31: o arco-íris é pre-rolado ao iniciar a chuva (10% chance) e seleciona
        // 1-4 stats abençoados (OPÇÕES de qual stat treinar com o bônus). Treinar QUALQUER stat
        // abençoado aplica +2 base e CONSUME o arco-íris inteiro (1x por chuva). Os demais
        // stats abençoados perdem o bônus — só um treino por ciclo de chuva é abençoado.
        // BUG FIX 0809-42: usa rainbowWasActive (capturado ANTES do applyDailyEffects) em vez
        // de checar gs.rainbowBlessedStats aqui, pois applyDailyEffects pode ter limpo o array.
        let baseGain = tr.gain + Math.floor(Math.random() * 2); // 3 ou 4 (50/50)
        const rainbowTriggered = rainbowWasActive;
        if (rainbowTriggered) {
          baseGain += 2; // +2 stat base (antes de multiplicadores) — rework: era +1
          // CONSUME o arco-íris: 1x por chuva. Os demais stats abençoados perdem o bônus.
          // (Se applyDailyEffects já limpou porque a chuva terminou, isso é idempotente.)
          gs.rainbowBlessedStats = [];
        }
        const isCrit = Math.random() < 0.10; // 10% crítico
        const critMult = isCrit ? 1.5 : 1;
        const gain = Math.round(baseGain * apexMult * critMult);
        (m as any)[tr.stat] += gain;
        // aplica stat cap (não deixa passar do teto definido na criação)
        if (tr.stat === 'attack' || tr.stat === 'defense' || tr.stat === 'speed' || tr.stat === 'magic') {
          applyStatCap(m, tr.stat as 'attack' | 'defense' | 'speed' | 'magic');
        }
        const sid: Record<string, string> = { attack: 'rs-atk', defense: 'rs-def', speed: 'rs-spd', magic: 'rs-mag' };
        // floatStat: arco-íris usa cor roxa (#b388ff), crítico vermelho+maior+duradouro, normal verde.
        const floatColor = rainbowTriggered ? '#b388ff' : (isCrit ? '#e74c3c' : '#2ecc71');
        const floatVariant = isCrit ? 'crit' : (rainbowTriggered ? 'rainbow' : 'normal');
        floatStat(sid[tr.stat], gain, floatColor, floatVariant);
        const expGain = (8 + Math.floor(Math.random() * 5)) * apexMult;
        m.exp += expGain;
        // ===== Feedback (sem toast de ápice — jogador descobre pelo ganho maior) =====
        if (rainbowTriggered) {
          SFX.achievement();
          addToast(`🌈 Arco-íris! ${m.name} ganhou +2 stat base da chuva! (+${gain} ${tr.stat.toUpperCase()}) O arco-íris se desfez.`, 'gold');
        } else if (isCrit) {
          SFX.critical();
          addToast(`CRÍTICO! ${m.name} ganhou +${gain} ${tr.stat.toUpperCase()}!`, 'gold');
        }
        SFX.train();
        spawnParticles(tr.icon, '#f0c040', 5);
        trackQuest('train', 1);
        trackQuest('spend_gold', dynamicCost);
        setMiniPanel(null);
        // ===== Playtest log: registra ação de treino =====
        PlaytestLog.logDayAction({
          kind: 'train',
          detail: `+${gain} ${tr.stat.toUpperCase()}${rainbowTriggered ? ' (ARCO-ÍRIS +2)' : ''}${isCrit ? ' (CRÍTICO)' : ''} por ${dynamicCost}g (en: ${effectiveEnCost})`,
        });
        rerender();
        // ===== Atualiza música se o clima mudou (chuva começou/terminou) =====
        refreshRanchMusic();
        if (m.exp >= m.expNext) {
          setTimeout(() => {
            const res = checkLevelUp(m, gs.day);
            if (res.triggered && res.result) {
              setLevelUpData(res.result);
              SFX.levelUp();
              if (res.result.isCrit) SFX.critical();
              rerender();
            } else if ((res.result as any)?.maxedOut) {
              addToast(`${m.name} atingiu o nível máximo (${m.maxLevel})!`, 'gold');
              SFX.achievement();
            }
          }, 300);
        }
        // ===== Evento aleatório (pode ocorrer em qualquer dia que passa) =====
        tryRandomEvent(gs, m);
        checkAndUnlockAchievements();
      }, 'Erro ao treinar');
    },
    [addToast, floatStat, rerender, spawnParticles, checkAndUnlockAchievements, trackQuest, autoSave, applyDailyEffects, updateVignettes, unlockAchievement, refreshRanchMusic, tryRandomEvent, setSadRefusalModal],
  );

  // ===== Rest =====
  const restMonster = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      if (!m) return;
      const prevWeek = getWeekNumber(gs.day);
      // ===== Clima de chuva: descansar recupera +10 energia extra (total +30) =====
      // A chuva é relaxante — o monstro descansa melhor. Aplicado após applyDailyEffects.
      const isRaining = gs.weather === 'rain';
      const rainEnergyBonus = isRaining ? 10 : 0;
      gs.day++;
      autoSave();
      // aplica efeitos diários (fome, felicidade, energia, fome=0 dano)
      if (applyDailyEffects(gs, m)) {
        // monstro se aposentou por idade
        rerender();
        updateVignettes();
        return;
      }
      // descanso restaura mais energia e HP (+10 extra se chuva)
      m.energy = Math.min(maxEnergy(m), m.energy + 20 + rainEnergyBonus);
      if (m.hunger > 0) m.hp = Math.min(getCurableHpMax(m, gs.day), m.hp + Math.floor(m.maxHp * 0.10));
      SFX.defend();
      // checa mudança de semana
      const newWeek = getWeekNumber(gs.day);
      if (newWeek > prevWeek && !gs.weekStartDismissed?.[newWeek]) {
        showWeekStartMessage(newWeek);
      }
      // ===== Evento aleatório (20% de chance) — respeita configurações =====
      // Eventos podem ocorrer em qualquer momento que o dia passa (não só descansar).
      const eventTriggered = tryRandomEvent(gs, m);
      if (eventTriggered) {
        // verifica level up por EXP de inspiração
        if (m.exp >= m.expNext) {
          setTimeout(() => {
            const res = checkLevelUp(m, gs.day);
            if (res.triggered && res.result) {
              setLevelUpData(res.result);
              SFX.levelUp();
              if (res.result.isCrit) SFX.critical();
            }
          }, 500);
        }
      }
      rerender();
      updateVignettes();
      checkAndUnlockAchievements();
      // ===== Atualiza música se o clima mudou (chuva começou/terminou) =====
      refreshRanchMusic();
    }, 'Erro ao descansar');
  }, [addToast, rerender, updateVignettes, checkAndUnlockAchievements, autoSave, applyDailyEffects, showWeekStartMessage, refreshRanchMusic, tryRandomEvent]);

  // ===== Semente de Ouro: colher recompensa =====
  const harvestGoldSeed = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      if (gs.goldSeedPlantDay < 0) return;
      const age = gs.day - gs.goldSeedPlantDay;
      if (age < 5) { setGoldSeedModal(true); return; } // ainda não pronta
      // Calcula recompensa baseada em kills
      const kills = Math.min(20, gs.goldSeedKills);
      let reward = 150; // base
      if (kills >= 20) reward = 400;
      else if (kills >= 15) reward = 325;
      else if (kills >= 10) reward = 250;
      else if (kills >= 5) reward = 175;
      gs.gold += reward;
      addToast(`Semente colhida! +${formatGold(reward)} ouros!`, 'gold');
      SFX.achievement();
      // ===== Task 1A: tracking do desafio 'gold_seed_max' =====
      // Conta 1 sempre que a recompensa máxima (400g = 20 kills) for alcançada.
      if (reward >= 400) {
        trackQuest('gold_seed_max', 1);
        // ===== Task 2A: conquista oculta "gold_seed_max" =====
        unlockAchievement('gold_seed_max');
      }
      // Reseta semente
      gs.goldSeedPlantDay = -1;
      gs.goldSeedKills = 0;
      setGoldSeedModal(false);
      rerender();
    }, 'Erro ao colher semente');
  }, [addToast, rerender, trackQuest, unlockAchievement]);

  // ===== Release =====
  const releaseMonster = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      if (!gs.monster) return;
      if (!canDropMonster(gs)) {
        addToast('Sem invocações e sem monstros no CRYO: não dá para libertar o último.', 'danger');
        SFX.error();
        return;
      }
      const name = gs.monster.name;
      const rarity = gs.monster.rarity || 'common';
      const rarityLabel = RARITIES[rarity].name;
      showConfirm(
        'Libertar Monstro',
        `Tem certeza que deseja libertar ${name} (${rarityLabel})? Esta ação NÃO pode ser desfeita. O monstro será perdido permanentemente.`,
        () => {
          gs.monster = null;
          addToast(name + ' foi libertado.', 'gold');
          SFX.flee();
          if (gs.screen === 'ranch') Music.play('title'); // rancho vazio: música da abertura
          rerender();
          updateVignettes();
        },
        { confirmLabel: 'Libertar', cancelLabel: 'Cancelar', danger: true },
      );
    }, 'Erro ao libertar');
  }, [addToast, rerender, updateVignettes, showConfirm]);

  // ===== Cryo Store =====
  const cryoStore = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      if (!m) return;
      if (gs.freezer.length >= 6) {
        addToast('CRYO cheio! (máx 6)', 'danger');
        SFX.error();
        return;
      }
      // ===== FIX: garante que activeDays está inicializado ANTES de congelar =====
      // Monstros legados podem ter activeDays=null (sem contador). Se não inicializar
      // antes de congelar, ao descongelar o applyDailyEffects inicializa com
      // gs.day - birthDay (que INCLUI o tempo no CRYO = idade errada/acelerada).
      // Aqui inicializamos com a idade atual correta (monsterAge) se faltar.
      if (m.activeDays == null) {
        m.activeDays = monsterAge(m, gs.day);
      }
      // Marca o dia em que foi congelado — idade/HP congelam até descongelar.
      m.frozenDay = gs.day;
      gs.freezer.push(JSON.parse(JSON.stringify(m)));
      const name = m.name;
      gs.monster = null;
      gs.hasCryoed = true;
      // BUG FIX 0809-62: reseta contadores SEMANAIS ao congelar — o próximo monstro ativo
      // começa com contadores semanais zerados (não herda do monstro congelado).
      // FIX 0809-63: elixirPerMonster NÃO é zerado — agora vive dentro do monstro
      // e persiste ao congelar/descongelar (anti-abuso de reset por troca).
      gs.tonicUses = 0;
      gs.tonicWeek = -1;
      gs.lastEnergyPotionWeek = -1;
      gs.lastFeastWeek = -1;
      gs.expCrystalUses = 0;
      gs.expCrystalWeek = -1;
      addToast(name + ' congelado no CRYO!', 'gold');
      SFX.cryo();
      spawnParticles('fa-snowflake', '#48d1cc', 6);
      trackQuest('cryo', 1);
      rerender();
      updateVignettes();
      checkAndUnlockAchievements();
      autoSave();
    }, 'Erro ao congelar');
  }, [addToast, rerender, updateVignettes, spawnParticles, checkAndUnlockAchievements, trackQuest, autoSave]);

  // ===== Pet monster (carinho) =====
  const petMonster = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      if (!m) return;
      // carinho uma vez por dia
      if (m.lastPetDay >= gs.day) {
        addToast(`${m.name} já recebeu carinho hoje.`, 'info');
        return;
      }
      m.lastPetDay = gs.day;
      m.happiness = Math.min(100, m.happiness + 10);
      gs.hasPetted = true;
      // animação de pulinhos
      gs.happyHopUntil = performance.now() + 1800;
      // corações
      const canvas = ranchCanvasRef.current;
      if (canvas) {
        const r = canvas.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height * 0.5;
        for (let i = 0; i < 5; i++) {
          const id = ++heartIdRef.current;
          const hx = (Math.random() - 0.5) * 80;
          setTimeout(() => {
            setHearts((prev) => [...prev, { id, x: cx + hx, y: cy, hx: hx * 0.5 }]);
            setTimeout(() => setHearts((prev) => prev.filter((h) => h.id !== id)), 1500);
          }, i * 120);
        }
      }
      addToast(`Você deu carinho a ${m.name}. +10 felicidade!`, 'success');
      SFX.pet();
      trackQuest('pet', 1);
      rerender();
      checkAndUnlockAchievements();
    }, 'Erro ao fazer carinho');
  }, [addToast, rerender, checkAndUnlockAchievements, trackQuest]);

  // ===== Treat monster (tratar — medicamento) =====
  // +40 HP (até o cap curável), passa o dia, -15 fome, -5 energia, sem custo de ouro, sem felicidade
  const treatMonster = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      if (!m) return;
      const curableMax = getCurableHpMax(m, gs.day);
      if (m.hp >= curableMax) {
        addToast(`${m.name} está com HP curável cheio!`, 'info');
        return;
      }
      if (m.hunger < 15) {
        addToast(`${m.name} está com muita fome para ser tratado!`, 'danger');
        return;
      }
      if (m.energy < 10) {
        addToast(`${m.name} está sem energia para ser tratado!`, 'danger');
        return;
      }
      // aplica cura e custos (limita ao cap curável)
      // Cura = 40% do HP máximo (não flat 40) — conforme balanceamento revisado
      const healAmt = Math.floor(m.maxHp * 0.40);
      const healed = Math.min(healAmt, curableMax - m.hp);
      m.hp = Math.min(curableMax, m.hp + healAmt);
      if (healed > 0) floatStat('ranch-hp', healed, '#2ecc71');
      m.hunger = Math.max(0, m.hunger - 15);
      // ===== Task 1C: energia de Tratar reduzida de 10 para 5 =====
      m.energy = Math.max(0, m.energy - 5);
      // passa o dia
      const prevWeek = getWeekNumber(gs.day);
      recordMonthlyStatDay(gs, m);
      gs.day++;
      autoSave();
      if (applyDailyEffects(gs, m)) {
        // monstro se aposentou por idade
        rerender();
        updateVignettes();
        return;
      }
      const newWeek = getWeekNumber(gs.day);
      if (newWeek > prevWeek && !gs.weekStartDismissed?.[newWeek]) {
        showWeekStartMessage(newWeek);
      }
      SFX.feed();
      spawnParticles('fa-plus', '#2ecc71', 5);
      trackQuest('treat', 1);
      // ===== UI-ACHIEVEMENTS-BATCH: contar Tratar para conquista treat_100 =====
      gs.treatCount = (gs.treatCount || 0) + 1;
      if (gs.treatCount >= 100) {
        unlockAchievement('treat_100');
      }
      // ===== Evento aleatório (pode ocorrer em qualquer dia que passa) =====
      tryRandomEvent(gs, m);
      rerender();
      updateVignettes();
      checkAndUnlockAchievements();
      refreshRanchMusic();
    }, 'Erro ao tratar monstro');
  }, [addToast, floatStat, rerender, updateVignettes, spawnParticles, checkAndUnlockAchievements, trackQuest, recordMonthlyStatDay, applyDailyEffects, autoSave, showWeekStartMessage, refreshRanchMusic, unlockAchievement, tryRandomEvent]);

  // ===== Play monster (brincar) =====
  // +25 felicidade, passa o dia, -15 fome, -15 energia, sem custo de ouro
  const playMonster = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      const m = gs.monster;
      if (!m) return;
      if (m.hunger < 15) {
        addToast(`${m.name} está com muita fome para brincar!`, 'danger');
        return;
      }
      if (m.energy < 15) {
        addToast(`${m.name} está sem energia para brincar!`, 'danger');
        return;
      }
      // aplica ganho e custos — Brincar dá +25 felicidade (vs +10 do carinho que é grátis)
      m.happiness = Math.min(100, m.happiness + 25);
      m.hunger = Math.max(0, m.hunger - 15);
      m.energy = Math.max(0, m.energy - 15);
      // animação de pulinhos
      gs.happyHopUntil = performance.now() + 1800;
      // corações
      const canvas = ranchCanvasRef.current;
      if (canvas) {
        const r = canvas.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height * 0.5;
        for (let i = 0; i < 6; i++) {
          const id = ++heartIdRef.current;
          const hx = (Math.random() - 0.5) * 100;
          setTimeout(() => {
            setHearts((prev) => [...prev, { id, x: cx + hx, y: cy, hx: hx * 0.5 }]);
            setTimeout(() => setHearts((prev) => prev.filter((h) => h.id !== id)), 1500);
          }, i * 100);
        }
      }
      // passa o dia
      const prevWeek = getWeekNumber(gs.day);
      recordMonthlyStatDay(gs, m);
      gs.day++;
      autoSave();
      if (applyDailyEffects(gs, m)) {
        // monstro se aposentou por idade
        rerender();
        updateVignettes();
        return;
      }
      const newWeek = getWeekNumber(gs.day);
      if (newWeek > prevWeek && !gs.weekStartDismissed?.[newWeek]) {
        showWeekStartMessage(newWeek);
      }
      SFX.pet();
      trackQuest('play', 1);
      // ===== Evento aleatório (pode ocorrer em qualquer dia que passa) =====
      tryRandomEvent(gs, m);
      rerender();
      updateVignettes();
      checkAndUnlockAchievements();
      refreshRanchMusic();
    }, 'Erro ao brincar com monstro');
  }, [addToast, rerender, updateVignettes, checkAndUnlockAchievements, trackQuest, recordMonthlyStatDay, applyDailyEffects, autoSave, showWeekStartMessage, refreshRanchMusic, tryRandomEvent]);

  return {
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
  };
}
