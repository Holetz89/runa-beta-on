'use client';
/* eslint-disable react-hooks/refs -- Arquitetura do jogo: estado mutável em useRef + forceUpdate()
   no parent (RunaRancher.tsx); leitura de refs durante o render é intencional
   (battleCanvasRef é lido por startBattleAnim, m/b derivados de gsRef.current). */

import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import type { BattleState, InventoryState } from '../types';
import type { GS } from '../ui';
import { EL, formatGold } from '../data';
import { gBE } from '../monsterDraw';
import { getCurableHpRatio } from '../gameLogic';
import { RARITIES } from '../rarity';
import { getElementRelation } from '../elementTypes';
import { getWeekNumber } from '../quests';
import { getYear, getDayInYear } from '../calendar';
import { SFX, stopHeartbeatLoop } from '../sound';
import { SKILLS } from '../skills';
import RuneCast from '../runas/RuneCast';
import type { CastResult } from '../runas/runeGlyphs';
import { getItemDef, RARITY_COLORS, ALL_ITEMS } from '../itemsData';

export interface BattleScreenProps {
  screen: string;
  gsRef: React.MutableRefObject<GS>;
  soundOn: boolean;
  toggleSoundState: () => void;
  addToast: (msg: string, type?: 'info' | 'success' | 'danger' | 'gold') => void;
  setSettingsOpen: (open: boolean) => void;
  setShopOpen: (open: boolean) => void;
  setQuestsOpen: (open: boolean) => void;
  setAchievementsOpen: (open: boolean) => void;
  setTutorialOpen: (open: boolean) => void;
  setElementTableOpen: (open: boolean) => void;
  setDetailedStatsOpen: (open: boolean) => void;
  setGalleryOpen: (open: boolean) => void;
  setSaveModalMode: (mode: 'save' | 'load' | null) => void;
  setMiniPanel: (panel: 'feeding' | 'training' | null) => void;
  setMiniPanelPos: (pos: { top: number; left: number; width: number; maxHeight: number } | null) => void;
  battleShake: 'player' | 'enemy' | null;
  battleCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  /** BattleLog é um sub-componente definido em RunaRancher.tsx (separate concern).
   *  Recebemos o elemento já renderizado (ex.: <BattleLog battle={b} />) para manter
   *  a coesão do component no parent e simplificar a extração. */
  battleLog: ReactNode;
  battleAction: (action: 'attack' | 'magic' | 'defend' | 'flee' | 'skill' | 'charge', skillId?: string, runeMult?: number) => void;
  // v0.16.0 Fase 2: Itens de batalha do inventário
  onUseBattleItem: (itemId: string) => void;
  inventory: InventoryState;
  dateDisplayMode: 'cumulative' | 'year';
  setDateDisplayMode: React.Dispatch<React.SetStateAction<'cumulative' | 'year'>>;
  currentSeason: { id: string; name: string; icon: string; color: string; emoji: string };
  endBattle: () => void;
  continueBattle: () => void;
  showScreen: (id: string) => void;
  // v0.41.11: usado para pausar auto-skip quando há modal de evento aberto
  hasBattleEvent: boolean;
}

const DRAW_RUNES_KEY = 'rr_desenhar_runas';

export default function BattleScreen({
  screen,
  gsRef,
  soundOn,
  toggleSoundState,
  addToast,
  setSettingsOpen,
  setShopOpen,
  setQuestsOpen,
  setAchievementsOpen,
  setTutorialOpen,
  setElementTableOpen,
  setDetailedStatsOpen,
  setGalleryOpen,
  setSaveModalMode,
  setMiniPanel,
  setMiniPanelPos,
  battleShake,
  battleCanvasRef,
  battleLog,
  battleAction,
  onUseBattleItem,
  inventory,
  dateDisplayMode,
  setDateDisplayMode,
  currentSeason,
  endBattle,
  continueBattle,
  showScreen,
  hasBattleEvent,
}: BattleScreenProps) {
  const gs = gsRef.current;
  const m = gs.monster;
  const b: BattleState | null = gs.battle;
  // Task 2C: estado local do mini-panel de skills (abre ao clicar "Magia").
  const [skillPanelOpen, setSkillPanelOpen] = useState(false);
  // v0.16.0 Fase 2: estado local do mini-panel de itens de batalha.
  const [itemPanelOpen, setItemPanelOpen] = useState(false);
  // v0.17.4: Autobattle — posição FIXA (sticky bottom) para não subir/descer
  const [autoPanelOpen, setAutoPanelOpen] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoSkip, setAutoSkip] = useState(false);
  // Task: sincronizar autoSkip com gs._autoSkipActive para closeLevelUp poder retomar o streak.
  gsRef.current._autoSkipActive = autoSkip;
  const [autoFlagA, setAutoFlagA] = useState(true);
  const [autoFlagD, setAutoFlagD] = useState(true);
  const [autoFlagM, setAutoFlagM] = useState(true);
  // Desenho da runa nas magias de ataque (fora do tutorial e do PvP).
  const [casting, setCasting] = useState<{ skillId?: string } | null>(null);
  const [drawRunes, setDrawRunes] = useState(() => typeof window === 'undefined' || localStorage.getItem(DRAW_RUNES_KEY) !== 'off');
  const toggleDrawRunes = () => {
    localStorage.setItem(DRAW_RUNES_KEY, drawRunes ? 'off' : 'on');
    setDrawRunes(!drawRunes);
  };
  const castSpell = (skillId?: string) => {
    setSkillPanelOpen(false);
    const skill = skillId ? SKILLS[skillId] : undefined;
    const dealsDamage = !skill || (!!skill.effect.damage && (skill.chargeTurns !== 1 || !!b?.isCharging));
    if (drawRunes && dealsDamage && gs.tutorialStep <= 0 && !b?.isPvP) {
      setAutoRunning(false);
      setAutoSkip(false);
      setCasting({ skillId });
      return;
    }
    battleAction(skillId ? 'skill' : 'magic', skillId);
  };
  const onRuneCast = useCallback((result: CastResult) => {
    setCasting(null);
    battleAction(casting?.skillId ? 'skill' : 'magic', casting?.skillId, result.mult);
  }, [battleAction, casting]);
  const cancelCast = useCallback(() => setCasting(null), []);
  // Task: createPortal requer document (client-only). Rastreia mount para evitar SSR crash.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  // Fecha o painel ao trocar de tela ou terminar a batalha.
  // Task: ao sair da batalha, PAUSA o auto (para execução) mas MANTÉM o painel visível
  // (autoPanelOpen permanece true) para o jogador retomar ao voltar.
  useEffect(() => {
    if (screen !== 'battle') {
      setSkillPanelOpen(false);
      setItemPanelOpen(false);
      setCasting(null);
      setAutoRunning(false);  // pausa execução
      setAutoSkip(false);     // pausa skip também
      // NÃO fechar autoPanelOpen — painel fica visível (paused)
    }
  }, [screen]);
  useEffect(() => {
    if (b?.done) { setSkillPanelOpen(false); setItemPanelOpen(false); }
  }, [b?.done]);
  // Task 2C: abre o painel quando o parent dispara o evento 'rr-open-skill-panel'
  // (atalho de teclado '2'). Decisão de design: estado local do painel mantém-se no
  // BattleScreen, mas o parent pode solicitar abertura via evento — desacoplado.
  useEffect(() => {
    const h = () => {
      setSkillPanelOpen((prev) => {
        if (!prev) SFX.click();
        return !prev;
      });
    };
    window.addEventListener('rr-open-skill-panel', h);
    return () => window.removeEventListener('rr-open-skill-panel', h);
  }, []);
  // Fecha o painel via Escape (esc) — complementa o handler global do parent.
  useEffect(() => {
    if (!skillPanelOpen) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSkillPanelOpen(false);
        SFX.click();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [skillPanelOpen]);

  // ===== v0.17.4: Autobattle logic (polling com 250ms) =====
  // Task: pausa execução quando não está na tela de batalha (screen !== 'battle').
  // O painel continua visível (via portal), mas o polling não roda fora da batalha.
  useEffect(() => {
    if (!autoRunning || screen !== 'battle') return;
    let cancelled = false;
    const gs = gsRef.current;
    const checkAndAct = () => {
      if (cancelled || !autoRunning || gsRef.current.screen !== 'battle') return;
      const b = gs.battle;
      if (!b || b.done) {
        setTimeout(checkAndAct, 250);
        return;
      }
      if (b.turn !== 'player') {
        setTimeout(checkAndAct, 250);
        return;
      }
      if (b.player.hp < b.player.maxHp * 0.30 || b.player.energy <= 0) {
        setAutoRunning(false); setAutoSkip(false);
        if (addToast) addToast('Auto desativado: vida baixa ou sem energia!', 'danger');
        return;
      }
      if (autoSkip && (b.isBoss || b.enemy.level > (m?.level || 0) + 2)) {
        setAutoRunning(false); setAutoSkip(false);
        if (addToast) addToast('Auto pausado: inimigo forte!', 'danger');
        return;
      }
      const skillIds = m?.skills || [];
      const availableSkills = skillIds.filter((sid) => {
        const cd = (b.skillCooldowns || {})[sid] || 0;
        const sk = SKILLS[sid];
        return cd <= 0 && sk && b.player.energy >= sk.energyCost;
      });
      let action: 'attack' | 'magic' | 'defend' | 'skill' | null = null;
      let skillId: string | undefined;
      if (b.enemyCharging && autoFlagD) action = 'defend';
      else if (autoFlagM && availableSkills.length > 0) {
        skillId = availableSkills[availableSkills.length - 1]; action = 'skill';
      } else if (autoFlagA) action = 'attack';
      else if (autoFlagD) action = 'defend';
      else { setAutoRunning(false); return; }
      if (action) {
        setTimeout(() => {
          if (cancelled || !autoRunning) return;
          const b2 = gs.battle;
          if (!b2 || b2.done || b2.turn !== 'player') { setTimeout(checkAndAct, 250); return; }
          battleAction(action as any, skillId);
          setTimeout(checkAndAct, 250);
        }, 250);
      }
    };
    checkAndAct();
    return () => { cancelled = true; };
  }, [autoRunning, screen, autoFlagA, autoFlagD, autoFlagM, autoSkip, m, battleAction, addToast]);

  // ===== v0.17.4: Auto-skip (polling 250ms) =====
  // Task: pausa skip quando não está na tela de batalha.
  useEffect(() => {
    if (!autoSkip || screen !== 'battle') return;
    let cancelled = false;
    const gs = gsRef.current;
    const checkAndSkip = () => {
      if (cancelled || !autoSkip || gsRef.current.screen !== 'battle') return;
      const b = gs.battle;
      if (!b || !b.done) { setTimeout(checkAndSkip, 250); return; }
      if (b.won && !b.playerDied) {
        // v0.41.6: batalhas de masmorra NÃO têm "continuar lutando" (monstro único, não streak)
        const hasStreakContinue = !b.isWildVisit && !b.isBoss && !b.isColiseum && !(b as any).isDungeon && !b.isPvP;
        // v0.41.11: NÃO auto-avança se há modal de evento ou descoberta aberto —
        //   espera o jogador aceitar/rejeitar antes de continuar.
        if (hasBattleEvent) { setTimeout(checkAndSkip, 500); return; }
        if (hasStreakContinue) {
          setTimeout(() => { if (!cancelled && autoSkip) continueBattle(); }, 250);
        } else { setAutoSkip(false); setAutoRunning(false); }
      } else if (b.playerDied) { setAutoSkip(false); setAutoRunning(false); }
    };
    checkAndSkip();
    return () => { cancelled = true; };
  }, [autoSkip, screen, continueBattle, hasBattleEvent]);

  return (
    <div id="screen-battle" className={`rr-screen ${screen === 'battle' ? 'active' : ''}`} style={{ paddingTop: 10 }}>
      <div className="w-full">
        {/* === Top bar parcial (dia, ouro, nivel, mutar, settings, sair) — mesma posição do rancho === */}
        <div className="rr-battle-topbar w-full flex justify-between items-center mb-1 px-1 flex-wrap gap-2">
          <div className="rr-battle-topbar-info flex items-center gap-2 flex-wrap">
            <span
              className="rr-time-of-day-compact"
              style={{ cursor: 'pointer', userSelect: 'none' }}
              onClick={() => { setDateDisplayMode((m) => m === 'cumulative' ? 'year' : 'cumulative'); SFX.click(); }}
              title={dateDisplayMode === 'cumulative'
                ? `Dia ${gs.day} — ${currentSeason.emoji} ${currentSeason.name} — Clique para formato Ano/Dia`
                : `Ano ${getYear(gs.day)}, Dia ${getDayInYear(gs.day)} — ${currentSeason.emoji} ${currentSeason.name} — Clique para dia corrido`}
            >
              {gs.weather === 'rain' ? (
                <i className="fas fa-cloud-rain" style={{ color: '#5dade2' }}></i>
              ) : (
                <i className={`fas ${gs.day % 8 < 2 || gs.day % 8 > 6 ? 'fa-moon' : 'fa-sun'}`} style={{ color: 'var(--rr-a)' }}></i>
              )}
              {dateDisplayMode === 'cumulative' ? (
                <span className="rr-tod-compact-day">D{gs.day}</span>
              ) : (
                <span className="rr-tod-compact-day"><span style={{ color: '#e67e22' }}>A{getYear(gs.day)}</span> D{getDayInYear(gs.day)}</span>
              )}
              <span className="rr-tod-compact-sep">·</span>
              <span className="rr-tod-compact-week">S{getWeekNumber(gs.day) + 1}</span>
              <span className="rr-tod-compact-sep">·</span>
              <span className="rr-tod-compact-week" style={{ color: currentSeason.color }} title={currentSeason.name}>
                {currentSeason.emoji} {currentSeason.id === 'verao' ? 'VER' : currentSeason.id === 'outono' ? 'OUT' : currentSeason.id === 'inverno' ? 'INV' : 'PRI'}
              </span>
            </span>
            <span className="rr-gold-display rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }} title="Ouro">
              <i className="fas fa-coins mr-1" style={{ color: 'var(--rr-a)' }}></i>
              {formatGold(gs.gold)}
            </span>
            <span className="rr-level-display rr-font-cinzel text-xs flex items-center gap-2" style={{ color: 'var(--rr-m)' }} title="Nivel do monstro">
              <span>
                Nv.{m ? m.level : '-'}{m ? `/${m.maxLevel}` : ''}
                {m && m.level >= m.maxLevel ? <span className="rr-max-level-badge">MAX</span> : null}
              </span>
            </span>
          </div>
          <div className="rr-battle-topbar-btns flex items-center gap-2 flex-wrap">
            <button
              className={`rr-top-btn ${soundOn ? '' : 'muted'}`}
              onClick={toggleSoundState}
              title={soundOn ? 'Som ligado' : 'Som desligado'}
              aria-label="Toggle sound"
            >
              <i className={`fas ${soundOn ? 'fa-volume-high' : 'fa-volume-xmark'}`}></i>
            </button>
            <button
              className="rr-top-btn rr-top-btn-settings"
              onClick={() => { setSettingsOpen(true); SFX.click(); }}
              title="Configuracoes"
              aria-label="Configuracoes"
            >
              <i className="fas fa-gear"></i>
            </button>
          </div>
        </div>
        <div className="flex justify-between items-center mb-1 px-1">
          {/* Player stats: HP + Felicidade + Energia */}
          <div className="text-center flex-1">
            {/* v0.40.6: Nome do rancheiro (acima do monstro) em PvP */}
            {b?.isPvP && b.pvpLocalName && (
              <p className="text-xs font-bold" style={{ color: '#5dade2', marginBottom: 2 }}>
                <i className="fas fa-user mr-1"></i>{b.pvpLocalName}
              </p>
            )}
            <p id="battle-p-name" className="rr-font-cinzel text-xs font-bold" style={{ color: 'var(--rr-al)' }}>
              {b ? `${b.player.monster.name} (Nv.${b.player.monster.level})` : ''}
            </p>
            {b && (
              <div className="flex justify-center gap-1 mt-0.5">
                <span className="rr-battle-element-badge" style={{ background: 'rgba(0,0,0,.4)', color: EL[gBE(b.player.monster)].color, border: `1px solid ${EL[gBE(b.player.monster)].color}` }}>
                  <i className={`fas ${EL[gBE(b.player.monster)].icon}`}></i>{EL[gBE(b.player.monster)].name}
                </span>
                {b.player.monster.rarity && (
                  <span className={`rr-rarity-badge rr-rarity-${b.player.monster.rarity}`} style={{ marginLeft: 0, padding: '1px 5px', fontSize: 9 }}>
                    <i className={`fas ${RARITIES[b.player.monster.rarity].icon}`}></i>
                  </span>
                )}
                {/* LIST-0609-BATCH2: indicador de "carregando" (charged attack ativo) */}
                {b.isCharging && (
                  <span
                    className="rr-battle-element-badge"
                    style={{ background: 'rgba(93,173,226,.18)', color: '#5dade2', border: '1px solid #5dade2', padding: '1px 5px', fontSize: 9 }}
                    title="Carregando habilidade — próximo turno causa +50% de dano"
                  >
                    <i className="fas fa-bolt"></i>CARREGANDO
                  </span>
                )}
              </div>
            )}
            {/* HP bar — o escudo ativo (se houver) sobrepõe/envolve esta barra como overlay azul translucente */}
            <div className="rr-stat-bar w-36 mx-auto mt-1" style={{ position: 'relative', overflow: 'hidden' }}>
              <div id="battle-p-hp" className="rr-stat-fill" style={{ background: 'linear-gradient(90deg,#27ae60,#2ecc71)', width: b ? `${Math.max(0, (b.player.hp / b.player.maxHp) * 100)}%` : '100%' }}></div>
              {b && b.player.monster && (() => {
                const ratio = getCurableHpRatio(b.player.monster, gs.day);
                const grayPct = Math.max(0, Math.min(100, (1 - ratio) * 100));
                if (grayPct < 0.5) return null;
                return (
                  <div
                    className="rr-hp-gray-section"
                    style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: `${grayPct}%` }}
                    title="HP não curável (envelhecimento)"
                    aria-hidden="true"
                  ></div>
                );
              })()}
              {/* ===== Shield overlay — envolve a barra de vida (sobreposição azul) =====
                  Translúcido para o verde do HP aparecer por baixo, com borda azul
                  simulando um escudo envolvendo a vida. Label central com valor + turnos. */}
              {b && (b as any).playerBuffs?.shield && (b as any).playerBuffs.shield > 0 && (() => {
                const shieldVal = (b as any).playerBuffs.shield;
                const turns = (b as any).playerBuffs?.shieldTurns;
                return (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'linear-gradient(90deg, rgba(93,173,226,.40) 0%, rgba(133,193,233,.30) 50%, rgba(93,173,226,.40) 100%)',
                      border: '2px solid rgba(93,173,226,.85)',
                      borderRadius: 3,
                      boxShadow: '0 0 8px rgba(93,173,226,.7), inset 0 0 4px rgba(133,193,233,.5)',
                      pointerEvents: 'none',
                      zIndex: 5,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      animation: 'rr-shield-pulse 2s ease-in-out infinite',
                    }}
                    title={`Escudo ativo: ${Math.floor(shieldVal)} de dano absorvido${turns ? ` (${turns} turno${turns > 1 ? 's' : ''} restante${turns > 1 ? 's' : ''})` : ''}`}
                  >
                    <span
                      style={{
                        fontSize: 8,
                        fontWeight: 800,
                        color: '#fff',
                        textShadow: '0 0 4px rgba(0,0,0,.9), 0 0 2px rgba(93,173,226,1)',
                        lineHeight: 1,
                        letterSpacing: 0.3,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 2,
                      }}
                    >
                      <i className="fas fa-shield-halved" style={{ fontSize: 7 }} />
                      {Math.floor(shieldVal)}{turns ? ` · ${turns}t` : ''}
                    </span>
                  </div>
                );
              })()}
            </div>
            <p id="battle-p-hp-text" className="text-xs mt-0.5" style={{ color: 'var(--rr-m)' }}>
              {b ? `${Math.max(0, Math.floor(b.player.hp))}/${b.player.maxHp}` : ''}
            </p>
            <div className="flex justify-center gap-2 mt-1 text-xs">
              <span style={{ color: '#ff6b6b' }}><i className="fas fa-heart mr-1"></i>{b ? Math.floor(b.player.happiness) : 0}</span>
              <span style={{ color: '#5dade2' }}><i className="fas fa-bolt mr-1"></i>{b ? Math.floor(b.player.energy) : 0}</span>
            </div>
            {/* ===== Debuff icons do JOGADOR (todos) ===== */}
            {b && (() => {
              const p = b.player.monster as any;
              const debuffs: { icon: string; bg: string; color: string; title: string }[] = [];
              if (p.burnStacks > 0) debuffs.push({ icon: 'fa-fire', bg: '#ff4500', color: '#fff', title: `Queimando (${p.burnStacks} stacks)` });
              if (p.stunned) debuffs.push({ icon: 'fa-bolt', bg: '#8899aa', color: '#fff', title: 'Atordoado (ATK -50%)' });
              if (p.petrified) debuffs.push({ icon: 'fa-mountain', bg: '#8b6914', color: '#fff', title: 'Petrificado' });
              if (p.blinded) debuffs.push({ icon: 'fa-eye-slash', bg: '#daa520', color: '#000', title: 'Cego (40% miss)' });
              if (p.defReduced) debuffs.push({ icon: 'fa-shield-halved', bg: '#008b8b', color: '#fff', title: 'DEF reduzida' });
              if (p.atkReduced) debuffs.push({ icon: 'fa-arrow-down', bg: '#8b0000', color: '#fff', title: 'ATK reduzida' });
              if (p.slowed) debuffs.push({ icon: 'fa-gauge-low', bg: '#4a4a6a', color: '#fff', title: 'Lento' });
              if (p.skipNextTurn) debuffs.push({ icon: 'fa-hourglass-half', bg: '#8899aa', color: '#fff', title: 'Pula turno' });
              if (debuffs.length === 0) return null;
              return (
                <div className="flex justify-center gap-0.5 mt-1 flex-wrap">
                  {debuffs.map((d, i) => (
                    <span key={i} className="rr-debuff-icon" style={{ background: d.bg, color: d.color }} title={d.title}>
                      <i className={`fas ${d.icon}`}></i>
                    </span>
                  ))}
                </div>
              );
            })()}
          </div>
          <span className="rr-font-cinzel text-lg font-black mx-3" style={{ color: 'var(--rr-br)' }}>
            VS
          </span>
          <div className="text-center flex-1" data-tutorial="battle-enemy-status">
            {/* v0.40.6: Nome do rancheiro oponente (acima do monstro) em PvP */}
            {b?.isPvP && b.pvpOpponentName && (
              <p className="text-xs font-bold" style={{ color: '#e74c3c', marginBottom: 2 }}>
                <i className="fas fa-user mr-1"></i>{b.pvpOpponentName}
              </p>
            )}
            <p id="battle-e-name" className="rr-font-cinzel text-xs font-bold" style={{ color: '#e74c3c' }}>
              {b ? `${b.enemy.name} (Nv.${b.enemy.level})` : ''}
              {b && b.isPrey && <span className="rr-enemy-form-badge" style={{ background: 'rgba(142,68,173,.3)', color: '#b388ff', borderColor: 'rgba(142,68,173,.6)' }}>PREY</span>}
              {b && b.isColiseum && <span className="rr-enemy-form-badge" style={{ background: 'rgba(218,165,32,.2)', color: '#daa520', borderColor: 'rgba(218,165,32,.5)' }}>COLISEU</span>}
              {b && b.isBoss && !b.isPrey && !b.isColiseum && <span className="rr-enemy-form-badge" style={{ background: 'rgba(255,215,0,.2)', color: '#ffd700', borderColor: 'rgba(255,215,0,.4)' }}>BOSS</span>}
              {b && !b.isBoss && b.enemy.form === 2 && <span className="rr-enemy-form-badge">ALFA</span>}
              {b && !b.isBoss && b.enemy.form === 1 && <span className="rr-enemy-form-badge" style={{ background: 'rgba(241,196,15,.2)', color: '#f1c40f', borderColor: 'rgba(241,196,15,.3)' }}>EVOLUIDO</span>}
              {/* Debuff indicators */}
              {b && (b.enemy as any).burnStacks > 0 && <span className="rr-debuff-icon" style={{ background: '#ff4500', color: '#fff' }} title={`Queimando (${(b.enemy as any).burnStacks} stacks)`}><i className="fas fa-fire"></i></span>}
              {b && (b.enemy as any).stunned && <span className="rr-debuff-icon" style={{ background: '#8899aa', color: '#fff' }} title="Atordoado (ATK -50%)"><i className="fas fa-bolt"></i></span>}
              {b && (b.enemy as any).petrified && <span className="rr-debuff-icon" style={{ background: '#8b6914', color: '#fff' }} title="Petrificado"><i className="fas fa-mountain"></i></span>}
              {b && (b.enemy as any).blinded && <span className="rr-debuff-icon" style={{ background: '#daa520', color: '#000' }} title="Cego (40% miss)"><i className="fas fa-eye-slash"></i></span>}
              {b && (b.enemy as any).defReduced && <span className="rr-debuff-icon" style={{ background: '#008b8b', color: '#fff' }} title="DEF reduzida"><i className="fas fa-shield-halved"></i></span>}
              {b && (b.enemy as any).atkReduced && <span className="rr-debuff-icon" style={{ background: '#8b0000', color: '#fff' }} title="ATK reduzida"><i className="fas fa-arrow-down"></i></span>}
              {b && (b.enemy as any).slowed && <span className="rr-debuff-icon" style={{ background: '#4a4a6a', color: '#fff' }} title="Lento"><i className="fas fa-gauge-low"></i></span>}
              {b && (b.enemy as any).skipNextTurn && <span className="rr-debuff-icon" style={{ background: '#8899aa', color: '#fff' }} title="Pula turno"><i className="fas fa-hourglass-half"></i></span>}
              {/* LIST-0609-BATCH2: inimigo preparando ataque carregado — alerta vermelho */}
              {b && b.enemyCharging && (
                <span
                  className="rr-debuff-icon rr-anim-pulse"
                  style={{ background: '#e74c3c', color: '#fff' }}
                  title="Inimigo preparando ataque carregado — defenda!"
                >
                  <i className="fas fa-bolt"></i>
                </span>
              )}
            </p>
            {b && (
              <div className="flex justify-center gap-1 mt-0.5">
                {(() => {
                  const rel = getElementRelation(gBE(b.player.monster), b.enemy.element);
                  const relColor = rel.type === 'strong' ? '#2ecc71' : rel.type === 'weak' ? '#e74c3c' : 'var(--rr-m)';
                  const relIcon = rel.type === 'strong' ? 'fa-arrow-up' : rel.type === 'weak' ? 'fa-arrow-down' : 'fa-minus';
                  return (
                    <span className="rr-battle-element-badge" style={{ background: 'rgba(0,0,0,.4)', color: relColor, border: `1px solid ${relColor}` }}>
                      <i className={`fas ${relIcon}`}></i>{rel.label}
                    </span>
                  );
                })()}
                <span className="rr-battle-element-badge" style={{ background: 'rgba(0,0,0,.4)', color: EL[b.enemy.element].color, border: `1px solid ${EL[b.enemy.element].color}` }}>
                  <i className={`fas ${EL[b.enemy.element].icon}`}></i>{EL[b.enemy.element].name}
                </span>
              </div>
            )}
            <div className="rr-stat-bar w-36 mx-auto mt-1">
              <div id="battle-e-hp" className="rr-stat-fill" style={{ background: 'linear-gradient(90deg,#c0392b,#e74c3c)', width: b ? `${Math.max(0, (b.enemy.hp / b.enemy.maxHp) * 100)}%` : '100%' }}></div>
            </div>
            <p id="battle-e-hp-text" className="text-xs mt-0.5" style={{ color: 'var(--rr-m)' }}>
              {b ? `${Math.max(0, Math.floor(b.enemy.hp))}/${b.enemy.maxHp}` : ''}
            </p>
            {b && b.streak > 0 && (
              <p className="text-xs mt-1" style={{ color: 'var(--rr-a)' }}>
                Sequencia: {b.streak + 1}
              </p>
            )}
          </div>
        </div>

        {/* ===== v0.35.1: Banner do Torneio do Coliseu ===== */}
        {/* Mostra informações do torneio durante batalhas do coliseu (isColiseum flag). */}
        {b?.isColiseum && gsRef.current.coliseum?.activeTournament && (() => {
          const col = gsRef.current.coliseum;
          const at = col.activeTournament;
          const bracket = at.bracket;
          const playerMatch = bracket.matches.find((m: any) => m.isPlayerMatch && !m.played);
          const round = playerMatch?.round ?? bracket.currentRound;
          const roundName = round === 0 ? 'Quartas de Final' : round === 1 ? 'Semifinal' : 'FINAL';
          const totalRounds = at.type === 'regional' ? 3 : 3;
          const playerWins = bracket.matches.filter((m: any) => m.isPlayerMatch && m.played && m.winner === bracket.playerParticipantIdx).length;
          const oppName = playerMatch?.nameA === b.player.monster.name ? playerMatch?.nameB : playerMatch?.nameA;
          return (
            <div
              className="rr-card flex items-center justify-between px-3 py-2 mt-1 mb-1"
              style={{
                borderColor: '#daa520',
                background: 'linear-gradient(90deg, rgba(218,165,32,0.12), rgba(218,165,32,0.03))',
              }}
            >
              <div className="flex items-center gap-3">
                <i className="fas fa-trophy text-lg" style={{ color: '#daa520' }}></i>
                <div>
                  <div className="text-sm font-bold" style={{ color: '#daa520' }}>
                    {at.type === 'regional' ? 'Torneio Regional' : 'Grande Torneio'} — {roundName}
                  </div>
                  <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
                    {b.player.monster.name} vs {oppName || 'TBD'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {/* Indicador de progresso (rounds vencidos) */}
                <div className="flex items-center gap-1">
                  {Array.from({ length: totalRounds }).map((_, i) => (
                    <div
                      key={i}
                      style={{
                        width: 12, height: 12, borderRadius: '50%',
                        background: i < playerWins ? '#daa520' : 'rgba(255,255,255,0.15)',
                        border: '1px solid rgba(218,165,32,0.5)',
                      }}
                    />
                  ))}
                </div>
                <span className="text-xs" style={{ color: '#daa520' }}>
                  {playerWins}/{totalRounds}
                </span>
              </div>
            </div>
          );
        })()}

        {/* ===== v0.40: Banner do PvP (amistoso) ===== */}
        {b?.isPvP && (
          <div
            className="rr-card flex items-center justify-between px-3 py-2 mt-1 mb-1"
            style={{
              borderColor: '#5dade2',
              background: 'linear-gradient(90deg, rgba(93,186,226,0.15), rgba(93,186,226,0.03))',
            }}
          >
            <div className="flex items-center gap-2">
              <i className="fas fa-handshake" style={{ color: '#5dade2' }}></i>
              <span className="text-xs font-bold" style={{ color: '#5dade2' }}>AMISTOSO PvP</span>
              <span className="text-xs" style={{ color: 'var(--rr-m)' }}>· {b.pvpSessionCode}</span>
            </div>
            <div className="text-xs" style={{ color: b.pvpIsMyTurn ? '#2ecc71' : '#f1c40f' }}>
              {b.pvpIsMyTurn ? (
                <><i className="fas fa-circle mr-1" style={{ color: '#2ecc71' }}></i>Seu turno!</>
              ) : (
                <><i className="fas fa-hourglass-half mr-1"></i>Vez do oponente...</>
              )}
            </div>
          </div>
        )}

        <div className={`rr-battle-canvas-wrap ${battleShake ? 'rr-shake' : ''}`}>
          <canvas ref={battleCanvasRef} className="rr-env-canvas" width={840} height={280}></canvas>
          {battleShake === 'player' && <div className="rr-flash-red" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', borderRadius: 12 }}></div>}
        </div>
        {battleLog}
        <div id="battle-actions" className="flex gap-2 mt-1 flex-wrap justify-center">
          {b?.done ? (
            b.playerDied ? (
              <>
                <p className="text-sm font-bold mr-2" style={{ color: '#e74c3c' }}>
                  {b.isColiseum
                    ? `${b.player.monster.name} desmaiou! Você foi eliminado do torneio.`
                    : b.isPvP
                      ? `${b.player.monster.name} desmaiou! Você perdeu o amistoso.`
                      : `Infelizmente, ${b.player.monster.name} morreu.`}
                </p>
                <button className="rr-btn rr-btn-danger" onClick={endBattle}>
                  <i className="fas fa-arrow-left mr-2"></i>{b.isColiseum ? 'Ver Resultado' : b.isPvP ? 'Voltar ao Coliseu' : 'Continuar'}
                </button>
              </>
            ) : b.won ? (
              <>
                {/* Wild visit / Boss / PREY: sem streak, só botão de voltar.
                    v0.34: PREY é batalha única — não pode continuar streak.
                    v0.39: Coliseu volta ao coliseu (não ao rancho).
                    v0.40: PvP também volta ao coliseu. */}
                {/* v0.41.6: masmorra também é batalha única — volta à masmorra, não ao rancho. */}
                {b.isWildVisit || b.isBoss || b.isColiseum || b.isPvP || (b as any).isDungeon ? (
                  <button className="rr-btn" onClick={endBattle}>
                    <i className="fas fa-arrow-left mr-2"></i>{(b as any).isDungeon ? 'Voltar à Masmorra' : (b.isColiseum || b.isPvP) ? 'Voltar ao Coliseu' : 'Voltar ao Rancho'}
                  </button>
                ) : (
                  <>
                    {/* Task 2B: custo de continueBattle reduzido de 7 para 6 —
                        threshold do botão alinhado ao novo custo. */}
                    <button className="rr-btn rr-btn-fuse" onClick={continueBattle} disabled={b.player.monster.energy < 6}>
                      <i className="fas fa-forward mr-2"></i>Continuar Lutando (seq {b.streak + 1})
                    </button>
                    <button className="rr-btn" onClick={endBattle}>
                      <i className="fas fa-arrow-left mr-2"></i>Voltar ao Rancho
                    </button>
                  </>
                )}
              </>
            ) : (
              <button className="rr-btn" onClick={endBattle}>
                <i className="fas fa-arrow-left mr-2"></i>{b.isColiseum ? 'Voltar ao Coliseu' : 'Voltar ao Rancho'}
              </button>
            )
          ) : b?.turn === 'player' ? (
            <>
              <button className="rr-btn rr-btn-sm rr-battle-action-btn" data-tutorial="battle-attack" onClick={() => battleAction('attack')}>
                <i className="fas fa-hand-fist mr-1"></i>Atacar<span className="rr-kbd">1</span>
              </button>
              <button
                data-tutorial="battle-magic"
                className="rr-btn rr-btn-sm rr-battle-action-btn"
                onClick={() => {
                  // Task 2C: "Magia" abre o mini-panel de skills. Se o monstro não tem
                  // nenhuma skill aprendida, executa a ação 'magic' (ataque mágico básico).
                  const skillIds = m?.skills || [];
                  if (skillIds.length === 0) {
                    castSpell();
                  } else {
                    setSkillPanelOpen(true);
                    SFX.click();
                  }
                }}
                title="Abrir magias aprendidas"
              >
                <i className="fas fa-wand-sparkles mr-1"></i>Magia<span className="rr-kbd">2</span>
              </button>
              <button className="rr-btn rr-btn-sm rr-battle-action-btn" data-tutorial="battle-defend" onClick={() => battleAction('defend')}>
                <i className="fas fa-shield-halved mr-1"></i>Defender<span className="rr-kbd">3</span>
              </button>
              <button className="rr-btn rr-btn-sm rr-battle-action-btn" onClick={() => { setItemPanelOpen(true); SFX.click(); }} title="Usar item do inventario" disabled={gs.tutorialStep > 0} style={gs.tutorialStep > 0 ? { opacity: 0.3, cursor: "not-allowed" } : undefined}>
                <i className="fas fa-bag-shopping mr-1"></i>Itens<span className="rr-kbd">5</span>
              </button>
              <button className="rr-btn rr-btn-sm rr-btn-danger rr-battle-action-btn" onClick={() => battleAction('flee')} disabled={gs.tutorialStep > 0} style={gs.tutorialStep > 0 ? { opacity: 0.3, cursor: "not-allowed" } : undefined}>
                <i className="fas fa-person-running mr-1"></i>Fugir<span className="rr-kbd">4</span>
              </button>
            </>
          ) : (
            <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
              Inimigo agindo...
            </p>
          )}
        </div>
      </div>

      {/* ===== Task 2C: Mini-panel de skills (abre ao clicar "Magia") =====
          Layout segue o estilo dos mini-panels de alimentação/treino do rancho:
          cada skill é uma linha com nome à esquerda e custo de energia à direita
          (com ícone de raio). Desabilitada se: sem energia OU em cooldown. */}
      {skillPanelOpen && b && m && (
        <>
          <div className="rr-mini-backdrop" onClick={() => setSkillPanelOpen(false)} />
          <div
            className="rr-mini-panel"
            style={{
              display: 'block',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: 'min(360px, 92vw)',
              maxHeight: '70vh',
              zIndex: 200,
            }}
          >
            <div className="flex justify-between items-center mb-3">
              <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
                Magias
              </h3>
              <div className="flex items-center gap-2">
                <span
                  className="rr-font-cinzel text-sm font-bold"
                  style={{ color: '#5dade2' }}
                  title="Energia do monstro"
                >
                  <i className="fas fa-bolt mr-1"></i>
                  {Math.floor(b.player.energy)}
                </span>
                <button
                  className="rr-btn rr-btn-sm"
                  style={{ padding: '5px 10px' }}
                  onClick={() => {
                    setSkillPanelOpen(false);
                    SFX.click();
                  }}
                  title="Fechar (Esc)"
                  aria-label="Fechar"
                >
                  <i className="fas fa-xmark"></i>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {(m.skills || []).map((skillId) => {
                const sk = SKILLS[skillId];
                if (!sk) return null;
                const cd = (b.skillCooldowns || {})[skillId] || 0;
                const onCooldown = cd > 0;
                const canCast = !onCooldown && b.player.energy >= sk.energyCost;
                // Calcula slot original (Lvl 1, 5, 10, 15) para mostrar como subtítulo.
                const slotLabel =
                  sk.levelReq === 1 ? 'Basica' :
                  sk.levelReq === 5 ? 'Geral' :
                  sk.levelReq === 15 ? 'Super' :
                  sk.levelReq === 10 ? 'Elemental' : 'Skill';
                const catLabel =
                  sk.category === 'offensive' ? 'Ofensiva' :
                  sk.category === 'defensive' ? 'Defensiva' : 'Utilidade';
                return (
                  <div
                    key={skillId}
                    className="rr-food-item rr-card flex items-center gap-2 p-2"
                    data-tutorial="battle-skill"
                    style={{
                      opacity: canCast ? 1 : 0.45,
                      cursor: canCast ? 'pointer' : 'not-allowed',
                      borderColor: canCast ? sk.color : undefined,
                      position: 'relative', // para o overlay de cooldown centralizar sobre o card
                    }}
                    onClick={() => {
                      if (!canCast) {
                        SFX.error();
                        return;
                      }
                      castSpell(skillId);
                      setSkillPanelOpen(false);
                      SFX.click();
                    }}
                    title={sk.description}
                  >
                    {/* OVERLAY DE COOLDOWN — número grande centralizado sobre o card + descrição.
                        Substitui a tag pequena [4t] ao lado do nome.
                        Amarelo forte #ffc107 + ícone fa-clock-rotate-left AO LADO do número. */}
                    {onCooldown && (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: 'rgba(0,0,0,0.55)',
                          borderRadius: 6,
                          zIndex: 5,
                          pointerEvents: 'none',
                          gap: 6,
                        }}
                      >
                        <i
                          className="fas fa-clock-rotate-left"
                          style={{ color: '#ffc107', fontSize: 22 }}
                        ></i>
                        <span
                          style={{
                            color: '#ffc107',
                            fontSize: 32,
                            fontWeight: 800,
                            lineHeight: 1,
                            textShadow: '0 2px 8px rgba(0,0,0,0.9), 0 0 14px rgba(255,193,7,0.6)',
                            fontFamily: "'Cinzel', serif",
                          }}
                        >
                          {cd}
                        </span>
                      </div>
                    )}
                    <i
                      className={`fas ${sk.icon} text-lg`}
                      style={{ color: sk.color, width: 24, textAlign: 'center', flexShrink: 0 }}
                    ></i>
                    <div className="flex-1 min-w-0" style={{ minWidth: 0 }}>
                      <p
                        className="text-xs font-bold flex items-center gap-1"
                        style={{ whiteSpace: 'nowrap' }}
                      >
                        {sk.name}
                      </p>
                      <div className="text-[11px] leading-tight" style={{ color: 'var(--rr-m)' }}>
                        <div style={{ whiteSpace: 'nowrap' }}>
                          {slotLabel} · {catLabel}
                        </div>
                        <div
                          style={{
                            whiteSpace: 'nowrap',
                            color: 'var(--rr-m)',
                            fontSize: 10,
                            opacity: 0.85,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            maxWidth: 240,
                          }}
                        >
                          {sk.description}
                        </div>
                      </div>
                    </div>
                    {/* Ícones de energia e cooldown — centralizados verticalmente */}
                    <div
                      className="flex flex-col items-center justify-center"
                      style={{ flexShrink: 0, marginLeft: 'auto', paddingLeft: 4, alignSelf: 'center' }}
                    >
                      <i
                        className="fas fa-bolt"
                        style={{ color: '#5dade2', fontSize: 10, marginBottom: 2 }}
                      ></i>
                      <span
                        className="text-xs font-bold"
                        style={{ color: '#5dade2', whiteSpace: 'nowrap' }}
                      >
                        {sk.energyCost}
                      </span>
                    </div>
                  </div>
                );
              })}
              {/* ===== 0809-78b: Ultimate Instável (6º slot, separado) (Phase 5) =====
                  Aparece apenas se m.unstableSkill estiver set (aprendido via Fragmento Elemental).
                  - Locked (Lvl < 20): ícone 🔒 + "Lvl 20" em vermelho, skill darkened.
                  - Unlocked: fundo roxo #9b59b6, borda tracejada, prefixo ◈ no nome.
                  - HP check: se m.hp < 15% maxHp, slot desabilitado com tooltip. */}
              {m.unstableSkill && (() => {
                const sk = SKILLS[m.unstableSkill];
                if (!sk) return null;
                const cd = (b.skillCooldowns || {})[m.unstableSkill] || 0;
                const onCooldown = cd > 0;
                const levelLocked = m.level < 20;
                const hpTooLow = m.hp < m.maxHp * 0.15;
                const canCast = !onCooldown && !levelLocked && !hpTooLow && b.player.energy >= sk.energyCost;
                const tooltip = levelLocked
                  ? `Requer nível 20 para usar (atual: ${m.level})`
                  : hpTooLow
                    ? 'HP muito baixo para Ultimate Instável (mínimo 15%)'
                    : onCooldown
                      ? `${sk.name} em cooldown (${cd} turnos)`
                      : !canCast && b.player.energy < sk.energyCost
                        ? `Sem energia (precisa ${sk.energyCost})`
                        : sk.description;
                return (
                  <div
                    className={`rr-food-item rr-card flex items-center gap-2 p-2 rr-skill-unstable ${levelLocked ? 'rr-skill-locked' : ''}`}
                    style={{
                      opacity: canCast ? 1 : 0.55,
                      cursor: canCast ? 'pointer' : 'not-allowed',
                      borderColor: canCast ? sk.color : '#9b59b6',
                      position: 'relative',
                      marginTop: 6,
                    }}
                    onClick={() => {
                      if (!canCast) {
                        SFX.error();
                        return;
                      }
                      castSpell(m.unstableSkill!);
                      setSkillPanelOpen(false);
                      SFX.click();
                    }}
                    title={tooltip}
                  >
                    {onCooldown && (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: 'rgba(0,0,0,0.55)',
                          borderRadius: 6,
                          zIndex: 5,
                          pointerEvents: 'none',
                          gap: 6,
                        }}
                      >
                        <i className="fas fa-clock-rotate-left" style={{ color: '#9b59b6', fontSize: 22 }}></i>
                        <span
                          style={{
                            color: '#9b59b6',
                            fontSize: 32,
                            fontWeight: 800,
                            lineHeight: 1,
                            textShadow: '0 2px 8px rgba(0,0,0,0.9), 0 0 14px rgba(155,89,182,0.6)',
                            fontFamily: "'Cinzel', serif",
                          }}
                        >
                          {cd}
                        </span>
                      </div>
                    )}
                    <i
                      className={`fas ${sk.icon} text-lg`}
                      style={{ color: sk.color, width: 24, textAlign: 'center', flexShrink: 0 }}
                    ></i>
                    <div className="flex-1 min-w-0" style={{ minWidth: 0 }}>
                      <p
                        className="text-xs font-bold flex items-center gap-1"
                        style={{ whiteSpace: 'nowrap', color: levelLocked ? '#888' : sk.color }}
                      >
                        {levelLocked && (
                          <i className="fas fa-lock" style={{ fontSize: 10, color: '#e74c3c', marginRight: 2 }}></i>
                        )}
                        {sk.name}
                        {levelLocked && (
                          <span className="rr-skill-locked-label" style={{ fontSize: 9, color: '#e74c3c', marginLeft: 4 }}>
                            Lvl 20
                          </span>
                        )}
                      </p>
                      <div className="text-[11px] leading-tight" style={{ color: 'var(--rr-m)' }}>
                        <div style={{ whiteSpace: 'nowrap', color: '#c99cf5' }}>
                          ◈ Ultimate Instável
                        </div>
                        <div
                          style={{
                            whiteSpace: 'nowrap',
                            color: 'var(--rr-m)',
                            fontSize: 10,
                            opacity: 0.85,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            maxWidth: 240,
                          }}
                        >
                          {sk.description}
                        </div>
                      </div>
                    </div>
                    <div
                      className="flex flex-col items-center justify-center"
                      style={{ flexShrink: 0, marginLeft: 'auto', paddingLeft: 4, alignSelf: 'center' }}
                    >
                      <i className="fas fa-bolt" style={{ color: '#9b59b6', fontSize: 10, marginBottom: 2 }}></i>
                      <span className="text-xs font-bold" style={{ color: '#9b59b6', whiteSpace: 'nowrap' }}>
                        {sk.energyCost}
                      </span>
                    </div>
                  </div>
                );
              })()}
              {(m.skills || []).length === 0 && (
                <p className="text-xs text-center" style={{ color: 'var(--rr-m)' }}>
                  Nenhuma magia aprendida ainda.
                </p>
              )}
            </div>
            {!b.isPvP && gs.tutorialStep <= 0 && (
              <label className="rr-cast-toggle">
                <input type="checkbox" checked={drawRunes} onChange={toggleDrawRunes} />
                Desenhar a runa das magias de ataque
              </label>
            )}
          </div>
        </>
      )}

      {casting && b && !b.done && m && (
        <RuneCast
          element={gBE(m)}
          spellName={casting.skillId ? SKILLS[casting.skillId].name : 'Magia'}
          onCast={onRuneCast}
          onCancel={cancelCast}
        />
      )}

      {/* ===== v0.16.0 Fase 2: mini-panel de Itens de batalha ===== */}
      {/* Lista os itens consumíveis usáveis em batalha que o jogador possui.
          Click → onUseBattleItem(id) → fecha painel. */}
      {itemPanelOpen && b && (
        <>
          <div className="rr-mini-backdrop" onClick={() => setItemPanelOpen(false)} />
          <div
            className="rr-mini-panel"
            style={{
              display: 'block',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: 'min(360px, 92vw)',
              maxHeight: '70vh',
              zIndex: 200,
            }}
          >
            <div className="flex justify-between items-center mb-3">
              <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
                Itens
              </h3>
              <button
                className="rr-btn rr-btn-sm"
                style={{ padding: '5px 10px' }}
                onClick={() => { setItemPanelOpen(false); SFX.click(); }}
                title="Fechar"
                aria-label="Fechar"
              >
                <i className="fas fa-xmark"></i>
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2" style={{ maxHeight: '52vh', overflowY: 'auto' }}>
              {ALL_ITEMS
                .filter((itemDef) => itemDef.category === 'consumable' && itemDef.usableInBattle)
                .map((itemDef) => {
                  const qty = inventory?.stackable?.[itemDef.id] || 0;
                  if (qty <= 0) return null;
                  const rColor = (RARITY_COLORS as any)[itemDef.rarity] || 'var(--rr-m)';
                  return (
                    <div
                      key={itemDef.id}
                      className="rr-food-item rr-card flex items-center gap-2 p-2"
                      style={{ cursor: 'pointer', borderColor: rColor }}
                      onClick={() => {
                        onUseBattleItem(itemDef.id);
                        setItemPanelOpen(false);
                        SFX.click();
                      }}
                      title={itemDef.description}
                    >
                      <i
                        className={`fas ${itemDef.icon}`}
                        style={{ color: itemDef.color, fontSize: 20, filter: `drop-shadow(0 0 4px ${itemDef.color}88)` }}
                      ></i>
                      <div className="flex-1">
                        <div className="flex items-center gap-1">
                          <span className="rr-font-cinzel text-sm font-bold" style={{ color: rColor }}>
                            {itemDef.name}
                          </span>
                          <span
                            style={{
                              fontSize: 9, fontWeight: 700, padding: '1px 5px', borderRadius: 3,
                              background: rColor, color: '#fff',
                            }}
                          >
                            x{qty}
                          </span>
                        </div>
                        <p className="text-xs" style={{ color: 'var(--rr-m)', margin: 0 }}>
                          {itemDef.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              {/* Se não há itens usáveis, mostra mensagem */}
              {!ALL_ITEMS.some((itemDef) => itemDef.category === 'consumable' && itemDef.usableInBattle && (inventory?.stackable?.[itemDef.id] || 0) > 0) && (
                <p className="text-xs text-center" style={{ color: 'var(--rr-m)' }}>
                  Nenhum item de batalha disponivel.
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {/* ===== v0.17.4: AUTO controls — PORTAL (sempre visível, pausa fora da batalha) ===== */}
      {/* Task: renderizado via createPortal no document.body para escapar do div
          screen-battle (que fica display:none fora da batalha). Assim o painel
          auto permanece visível no rancho/mapa/cidade (paused), e o jogador pode
          retomar ao voltar para a batalha. Guard de `mounted` evita crash SSR (document undefined).
          Importante: o botão "Auto" (toggle) é SEMPRE renderizado (para o jogador poder abrir),
          mesmo quando autoPanelOpen=false. O conteúdo expandido (play/skip/A/D/M) só aparece
          quando autoPanelOpen=true E em batalha. */}
      {mounted && gs.tutorialStep <= 0 && screen === 'battle' && createPortal(
        <div style={{
          position: 'fixed', bottom: 8, left: '50%', transform: 'translateX(-50%)',
          zIndex: 300, display: 'flex', alignItems: 'center', gap: 4,
          background: 'rgba(15,11,7,0.92)', padding: '4px 8px', borderRadius: 8,
          border: '1px solid #d4a017',
          boxShadow: '0 2px 8px rgba(0,0,0,0.6), 0 0 0 1px rgba(212,160,23,0.3)',
        }}>
          {/* Botão Auto — toggle do painel (SEMPRE visível, exceto em PvP) */}
          {/* v0.40: PvP não permite modo Auto — batalhas entre jogadores devem ser manuais */}
          {!b?.isPvP && (
          <button
            className={`rr-btn rr-btn-sm ${autoPanelOpen ? 'rr-btn-active' : ''}`}
            style={{
              borderColor: autoPanelOpen ? '#2ecc71' : '#8a7a60',
              color: autoPanelOpen ? '#2ecc71' : '#c4b89a',
              background: autoPanelOpen ? 'rgba(46,204,113,0.15)' : 'transparent',
              fontSize: 11, padding: '3px 8px',
            }}
            onClick={() => {
              setAutoPanelOpen((v) => !v);
              if (autoPanelOpen) { setAutoRunning(false); setAutoSkip(false); }
              SFX.click();
            }}
            title="Abrir/fechar autobattle"
          >
            <i className={`fas ${autoPanelOpen ? 'fa-rotate' : 'fa-robot'} mr-1`}></i>Auto
          </button>
          )}

          {/* Painel de opções — inline quando autoPanelOpen */}
          {autoPanelOpen && (
            <>
              {/* > Start/Pause (status: play=rodando, pause=pausado) */}
              <button
                className={`rr-btn rr-btn-sm ${autoRunning ? 'rr-btn-active' : ''}`}
                style={{
                  borderColor: autoRunning ? '#2ecc71' : '#d4a017',
                  color: autoRunning ? '#2ecc71' : '#f0c040',
                  background: autoRunning ? 'rgba(46,204,113,0.15)' : 'transparent',
                  padding: '3px 8px', fontSize: 11, fontWeight: 700,
                }}
                onClick={() => { setAutoRunning((v) => !v); SFX.click(); }}
                title={autoRunning ? 'Rodando — clique para pausar' : 'Pausado — clique para iniciar'}
              >
                <i className={`fas ${autoRunning ? 'fa-play' : 'fa-pause'}`}></i>
              </button>

              {/* >> Skip */}
              <button
                className={`rr-btn rr-btn-sm ${autoSkip ? 'rr-btn-active' : ''}`}
                style={{
                  borderColor: autoSkip ? '#5bc0de' : '#8a7a60',
                  color: autoSkip ? '#5bc0de' : '#c4b89a',
                  background: autoSkip ? 'rgba(91,192,222,0.15)' : 'transparent',
                  padding: '3px 8px', fontSize: 11, fontWeight: 700,
                }}
                onClick={() => { setAutoSkip((v) => !v); if (!autoRunning) setAutoRunning(true); SFX.click(); }}
                title="Avancar streaks (pausa em alfa/boss/forte)"
              >
                <i className="fas fa-forward"></i>
              </button>

              {/* Flags A D M */}
              <button className={`rr-btn rr-btn-sm ${autoFlagA ? 'rr-btn-active' : ''}`}
                style={{ borderColor: autoFlagA ? '#e74c3c' : '#8a7a60', color: autoFlagA ? '#e74c3c' : '#c4b89a', background: autoFlagA ? 'rgba(231,76,60,0.15)' : 'transparent', padding: '3px 6px', fontSize: 10, fontWeight: 700 }}
                onClick={() => { setAutoFlagA((v) => !v); SFX.click(); }} title="Atacar">A</button>
              <button className={`rr-btn rr-btn-sm ${autoFlagD ? 'rr-btn-active' : ''}`}
                style={{ borderColor: autoFlagD ? '#3498db' : '#8a7a60', color: autoFlagD ? '#3498db' : '#c4b89a', background: autoFlagD ? 'rgba(52,152,219,0.15)' : 'transparent', padding: '3px 6px', fontSize: 10, fontWeight: 700 }}
                onClick={() => { setAutoFlagD((v) => !v); SFX.click(); }} title="Defender">D</button>
              <button className={`rr-btn rr-btn-sm ${autoFlagM ? 'rr-btn-active' : ''}`}
                style={{ borderColor: autoFlagM ? '#9b59b6' : '#8a7a60', color: autoFlagM ? '#9b59b6' : '#c4b89a', background: autoFlagM ? 'rgba(155,89,182,0.15)' : 'transparent', padding: '3px 6px', fontSize: 10, fontWeight: 700 }}
                onClick={() => { setAutoFlagM((v) => !v); SFX.click(); }} title="Magia">M</button>
            </>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
