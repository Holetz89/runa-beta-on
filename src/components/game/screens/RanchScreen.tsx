'use client';
/* eslint-disable react-hooks/refs -- Arquitetura do jogo: estado mutável em useRef + forceUpdate()
   no parent (RunaRancher.tsx); leitura de refs durante o render é intencional
   (ranchCanvasRef + gsRef.current para canvas/monster + miniPanel state). */

import type { GS } from '../ui';
import type { ToastType } from '../types';
import { EL,FOODS,TRAINS,formatGold } from '../data';
import { gE,gBE,gFN } from '../monsterDraw';
import {
  monsterAge,
  monsterMaxAge,
  monsterApexStart,
  monsterApexEnd,
  monsterHalfLife,
  isInApex,
  getCurableHpRatio,
} from '../gameLogic';
import { RARITIES } from '../rarity';
import { getYear,getDayInYear,getMonthName } from '../calendar';
import { getStrengths,getWeaknesses } from '../elementTypes';
import { getWeekNumber,maybeResetQuests } from '../quests';
import { SFX,stopHeartbeatLoop } from '../sound';
import { getActiveTournamentForToday } from '../coliseumLogic';
import { nextStep,type GuideAction } from '../runas/ranchGuide';
import { openChapters } from '../runas/story';
import { shareMonsterCard } from '../runas/monsterCard';

type MiniPanelType = 'feeding' | 'training' | null;
interface MiniPanelPos {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

export interface RanchScreenProps {
  screen: string;
  gsRef: React.MutableRefObject<GS>;
  ranchCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  ranchCanvasW: number;
  ranchCanvasH: number;
  onRanchCanvasClick: () => void;
  harvestGoldSeed: () => void;
  saveGame: () => void;
  loadGame: () => void;
  soundOn: boolean;
  toggleSoundState: () => void;
  setAchievementsOpen: (open: boolean) => void;
  setDetailedStatsOpen: (open: boolean) => void;
  setTutorialOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setShopOpen: (open: boolean) => void;
  // v0.16.0: Abre o modal de Inventário.
  setInventoryOpen: (open: boolean) => void;
  setQuestsOpen: (open: boolean) => void;
  setElementTableOpen: (open: boolean) => void;
  // LIST-0609-BATCH3: abre o modal de Skills (Magias do monstro).
  setSkillsModalOpen: (open: boolean) => void;
  // v0.16.1: Abre o painel de equipamento do monstro (amuleto + catalyst).
  onShowEquipment: () => void;
  setGalleryOpen: (open: boolean) => void;
  openJournal: () => void;
  setSaveModalMode: (mode: 'save' | 'load' | null) => void;
  setRouteSelectOpen: (open: boolean) => void;
  showScreen: (id: string) => void;
  isLevelMaxed: boolean;
  statsExpanded: boolean;
  setStatsExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  dateDisplayMode: 'cumulative' | 'year';
  setDateDisplayMode: React.Dispatch<React.SetStateAction<'cumulative' | 'year'>>;
  currentSeason: { id: string; name: string; icon: string; color: string; emoji: string };
  miniPanel: MiniPanelType;
  miniPanelPos: MiniPanelPos | null;
  setMiniPanel: (panel: MiniPanelType) => void;
  setMiniPanelPos: (pos: MiniPanelPos | null) => void;
  openMiniPanel: (type: 'feeding' | 'training') => void;
  closeMiniPanel: () => void;
  restMonster: () => void;
  treatMonster: () => void;
  playMonster: () => void;
  cryoStore: () => void;
  releaseMonster: () => void;
  feedMonster: (idx: number) => void;
  trainMonster: (idx: number) => void;
  goSummonFromRanch: () => void;
  completedQuestsCount: () => number;
  addToast: (msg: string, type?: ToastType) => void;
}

export default function RanchScreen({
  screen,
  gsRef,
  ranchCanvasRef,
  ranchCanvasW,
  ranchCanvasH,
  onRanchCanvasClick,
  harvestGoldSeed,
  saveGame,
  loadGame,
  soundOn,
  toggleSoundState,
  setAchievementsOpen,
  setDetailedStatsOpen,
  setTutorialOpen,
  setSettingsOpen,
  setShopOpen,
  setInventoryOpen,
  setQuestsOpen,
  setElementTableOpen,
  setSkillsModalOpen,
  onShowEquipment,
  setGalleryOpen,
  openJournal,
  setSaveModalMode,
  showScreen,
  isLevelMaxed,
  statsExpanded,
  setStatsExpanded,
  dateDisplayMode,
  setDateDisplayMode,
  currentSeason,
  miniPanel,
  miniPanelPos,
  setMiniPanel,
  setMiniPanelPos,
  openMiniPanel,
  closeMiniPanel,
  restMonster,
  treatMonster,
  playMonster,
  cryoStore,
  releaseMonster,
  feedMonster,
  trainMonster,
  goSummonFromRanch,
  completedQuestsCount,
  addToast,
}: RanchScreenProps) {
  const gs = gsRef.current;
  const m = gs.monster;
  const guide = nextStep(gs, completedQuestsCount());

  const openQuests = () => {
    gs.dailyQuests = maybeResetQuests(gs.dailyQuests, gs.day);
    setQuestsOpen(true);
    SFX.click();
  };

  const followGuide = (action: GuideAction) => {
    const run: Record<GuideAction, () => void> = {
      journal: openJournal,
      feed: () => openMiniPanel('feeding'),
      treat: treatMonster,
      rest: restMonster,
      play: playMonster,
      quests: openQuests,
    };
    run[action]();
  };

  const shareCard = () => {
    if (!m) return;
    SFX.click();
    shareMonsterCard(m, gs.day).catch(() => addToast('Não deu para gerar o retrato.', 'danger'));
  };

  return (
    <>
      {/* Mini panel backdrop */}
      {miniPanel && <div className="rr-mini-backdrop" onClick={closeMiniPanel} />}

      {/* Mini panel: feeding */}
      {miniPanel === 'feeding' && miniPanelPos && (
        <div className="rr-mini-panel" style={{ display: 'block', top: miniPanelPos.top, left: miniPanelPos.left, width: miniPanelPos.width, maxHeight: miniPanelPos.maxHeight }}>
          <div className="flex justify-between items-center mb-3">
            <h3 className="rr-font-cinzel text-lg font-bold flex items-center gap-2" style={{ color: 'var(--rr-al)' }}>
              Alimentar
              {/* Contador de alimentações hoje (limite 2/dia — TODAS as comidas) */}
              {(() => {
                const mon = gs.monster;
                if (!mon) return null;
                const used = (mon.statFeedDay === gs.day ? (mon.statFeedsToday ?? 0) : 0);
                return (
                  <span style={{ fontSize: 11, color: used >= 2 ? '#e74c3c' : 'var(--rr-m)', fontWeight: 700 }} title="Alimentações hoje (máx 2/dia — todas as comidas contam)">
                    ({used}/2)
                  </span>
                );
              })()}
            </h3>
            <div className="flex items-center gap-2">
              <span className="rr-gold-display rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }} title="Ouro">
                <i className="fas fa-coins mr-1"></i>
                <span>{formatGold(gs.gold)}</span>
              </span>
              <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={closeMiniPanel}>
                <i className="fas fa-xmark"></i>
              </button>
            </div>
          </div>
          {/* Mobile 2-col: 2 colunas no mobile (e acima) para economizar espaço vertical */}
          <div className="grid grid-cols-2 gap-2">
            {(() => {
              const mon = gs.monster;
              if (!mon) return null;
              // Abreviações de stat (ATK, DEF, SPD, MAG)
              const statAbbr: Record<string, string> = { attack: 'ATK', defense: 'DEF', speed: 'SPD', magic: 'MAG' };
              // Comida favorita INDIVIDUAL do monstro (até 2 favoritas) — antes era por elemento (gFP).
              const favIdx = mon.favoriteFoodIdx ?? (mon.seed % 8);
              const favIdx2 = mon.favoriteFoodIdx2;
              // Favoritas ficam primeiro (destaque visual no topo)
              const indexed = FOODS.map((f, i) => ({ f, i, isFav: i === favIdx || i === favIdx2 }));
              indexed.sort((a, b) => (b.isFav ? 1 : 0) - (a.isFav ? 1 : 0));
              const isFirstFeedToday = (mon.lastFeedDay || 0) !== gs.day;
              return indexed.map(({ f, i, isFav }, displayIdx) => {
                // ===== Limite de 2 alimentações POR DIA (TODAS as comidas) =====
                // Antes apenas comidas com stat contavam. Agora todas contam — impede
                // farm de HP/felicidade via spam de comidas baratas sem stat.
                const feedsUsed = (mon.statFeedDay === gs.day ? (mon.statFeedsToday ?? 0) : 0);
                const limitReached = feedsUsed >= 2;
                const canBuy = gs.gold >= f.cost && mon.hunger < 95 && !limitReached;
                // Stat total: se favorita E 1º alimento do dia, dobra o stat base (2x).
                // Alimentações subsequentes no mesmo dia usam stat base normal (1x).
                const totalStatGain = f.stat ? (isFav && isFirstFeedToday ? f.sv * 2 : f.sv) : 0;
                const statLabel = f.stat ? statAbbr[f.stat] : null;
                // Felicidade total: base (só 1º feed) + favorita (variável por monstro: 3-8)
                const baseHappy = isFirstFeedToday ? f.happy : 0;
                const favHappy = isFirstFeedToday && isFav ? (mon.favHappyBonus || 5) : 0;
                const totalHappy = baseHappy + favHappy;
                // Suplemento: restaura +10 energia (especial)
                const isSuplemento = f.name === 'Suplemento';
                return (
                  <div
                    key={i}
                    data-tutorial={isFav && displayIdx === 0 ? 'food-fav' : undefined}
                    className="rr-food-item rr-card flex items-center gap-2 p-2"
                    style={{
                      // Altura fixa: todos os cards de comida têm o mesmo tamanho,
                      // independentemente de ter texto de bônus (fav, stat, HP, etc).
                      // Max content ≈ 87px (name + 4 stat lines + padding p-2).
                      // overflow:hidden garante que nenhum conteúdo extra empurre a altura.
                      minHeight: 88,
                      overflow: 'hidden',
                      opacity: canBuy ? 1 : 0.4,
                      cursor: canBuy ? 'pointer' : 'default',
                      // Destaque para favorito: borda verde + glow sutil + fundo levemente verde
                      ...(isFav ? {
                        borderColor: 'rgba(46,204,113,.5)',
                        boxShadow: '0 0 8px rgba(46,204,113,.15)',
                        background: 'rgba(46,204,113,.04)',
                      } : {}),
                    }}
                    onClick={() => canBuy && feedMonster(i)}
                  >
                    <i className={`fas ${f.icon} text-lg`} style={{ color: isFav ? '#2ecc71' : 'var(--rr-a)', width: 24, textAlign: 'center', flexShrink: 0 }}></i>
                    <div className="flex-1 min-w-0" style={{ minWidth: 0 }}>
                      <p className="text-xs font-bold flex items-center gap-1" style={{ whiteSpace: 'nowrap' }}>
                        {f.name}
                        {isFav && <i className="fas fa-star" style={{ color: '#2ecc71', fontSize: 10 }}></i>}
                        {limitReached && <span style={{ color: '#e74c3c', fontSize: 9, fontWeight: 700 }}>LIMITE</span>}
                      </p>
                      {/* Stats um por linha, sem separadores — whiteSpace: nowrap evita quebra "Fome" / "+25" */}
                      <div className="text-[11px] leading-tight" style={{ color: 'var(--rr-m)' }}>
                        <div style={{ whiteSpace: 'nowrap' }}>Fome +{f.hunger}</div>
                        {f.hp ? <div style={{ whiteSpace: 'nowrap' }}>HP +{f.hp}</div> : null}
                        {isSuplemento && <div style={{ whiteSpace: 'nowrap', color: '#5dade2' }}>Energia +10</div>}
                        {statLabel && totalStatGain > 0 ? (
                          <div style={{ color: (isFav && isFirstFeedToday) ? '#2ecc71' : 'var(--rr-m)', fontWeight: (isFav && isFirstFeedToday) ? 700 : 400, whiteSpace: 'nowrap' }}>
                            {statLabel} +{totalStatGain}
                          </div>
                        ) : null}
                        {totalHappy > 0 ? (
                          <div style={{ color: (isFav && isFirstFeedToday) ? '#2ecc71' : 'var(--rr-m)', fontWeight: (isFav && isFirstFeedToday) ? 700 : 400, whiteSpace: 'nowrap' }}>
                            Feliz +{totalHappy}
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex flex-col items-center justify-center" style={{ flexShrink: 0, marginLeft: 'auto', paddingLeft: 4 }}>
                      <i className="fas fa-coins" style={{ color: 'var(--rr-al)', fontSize: 10, marginBottom: 2 }}></i>
                      <span className="text-xs font-bold" style={{ color: 'var(--rr-al)', whiteSpace: 'nowrap' }}>
                        {formatGold(f.cost)}
                      </span>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {/* Mini panel: training */}
      {miniPanel === 'training' && miniPanelPos && (
        <div className="rr-mini-panel" style={{ display: 'block', top: miniPanelPos.top, left: miniPanelPos.left, width: miniPanelPos.width, maxHeight: miniPanelPos.maxHeight }}>
          <div className="flex justify-between items-center mb-3">
            <h3 className="rr-font-cinzel text-lg font-bold flex items-center gap-2" style={{ color: 'var(--rr-al)' }}>
              Treinar
              {/* CHUVA — usa rr-cap-tag (mesmo padrão da CAP de STATUS) com override de cor */}
              {gs.weather === 'rain' && <span className="rr-cap-tag" style={{ color: '#e74c3c', borderColor: '#e74c3c' }}>CHUVA</span>}
              {/* ARCO-ÍRIS — usa rr-cap-tag + rr-tag-rainbow (gradiente animado, borda roxa #b388ff) */}
              {gs.weather === 'rain' && Array.isArray(gs.rainbowBlessedStats) && gs.rainbowBlessedStats.length > 0 && (
                <span className="rr-cap-tag rr-tag-rainbow">ARCO-ÍRIS</span>
              )}
            </h3>
            <div className="flex items-center gap-2">
              <span className="rr-gold-display rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }} title="Ouro">
                <i className="fas fa-coins mr-1"></i>
                <span>{formatGold(gs.gold)}</span>
              </span>
              <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={closeMiniPanel}>
                <i className="fas fa-xmark"></i>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {TRAINS.map((tr, i) => {
              const mon = gs.monster;
              if (!mon) return null;
              const statAbbr: Record<string, string> = { attack: 'ATK', defense: 'DEF', speed: 'SPD', magic: 'MAG' };
              // ===== Clima de chuva: treinar custa +50% energia (30 em vez de 20) =====
              const isRaining = gs.weather === 'rain';
              const rainEnergySurcharge = isRaining ? Math.floor(tr.enCost * 0.5) : 0;
              const effectiveEnCost = tr.enCost + rainEnergySurcharge;
              // custo dinâmico espelha trainMonster: base + (stat atual / 10) * 15
              const currentStatVal = (mon as any)[tr.stat] as number;
              const dynCost = tr.cost + Math.floor(currentStatVal / 10) * 15;
              const canDo = gs.gold >= dynCost && mon.energy >= effectiveEnCost;
              const statCapKey = `max${tr.stat.charAt(0).toUpperCase()}${tr.stat.slice(1)}` as keyof typeof mon;
              const statCapped = mon[statCapKey] != null && currentStatVal >= (mon[statCapKey] as number);
              // Apex: quando ativo, o ganho real é dobrado (já aplicado em trainMonster).
              // Aqui apenas refletimos o dobro no texto do card — em verde — sem alterar a lógica.
              const apexActive = isInApex(mon, gs.day);
              // ===== Spec: ganho base = 3~4 (aleatório). Card mostra o RANGE, não valor fixo. =====
              // Com ápice, o range dobra (6~8). Crítico (10%, +50%) não é mostrado no card.
              // Arco-íris (chuva, +2 base se stat abençoado) — Rework 0809-31: VISÍVEL no card.
              // Stats abençoados mostram "+5~6" (3+2 ~ 4+2) em vez de "+3~4".
              const isBlessed = isRaining && Array.isArray(gs.rainbowBlessedStats) && gs.rainbowBlessedStats.includes(tr.stat);
              const rainbowBonus = isBlessed ? 2 : 0;
              const gainMin = tr.gain + rainbowBonus;
              const gainMax = tr.gain + 1 + rainbowBonus;
              const dispMin = apexActive ? gainMin * 2 : gainMin;
              const dispMax = apexActive ? gainMax * 2 : gainMax;
              return (
                <div
                  key={i}
                  data-tutorial={i === 0 ? 'train-first' : undefined}
                  className="rr-train-item rr-card flex items-center gap-2 p-2"
                  style={{ opacity: canDo ? 1 : 0.4, cursor: canDo ? 'pointer' : 'default' }}
                  onClick={() => canDo && trainMonster(i)}
                >
                  <i className={`fas ${tr.icon} text-lg`} style={{ color: 'var(--rr-a)', width: 24, textAlign: 'center', flexShrink: 0 }}></i>
                  <div className="flex-1 min-w-0" style={{ minWidth: 0 }}>
                    <p className="text-xs font-bold" style={{ whiteSpace: 'nowrap' }}>
                      {tr.name}
                      {statCapped && <span className="rr-cap-tag" style={{ marginLeft: 4, verticalAlign: 'middle' }}>CAP</span>}
                    </p>
                    <div className="text-[11px] leading-tight" style={{ color: 'var(--rr-m)' }}>
                      {/* Range do stat: arco-íris (gradiente animado) > ápice (verde) > normal.
                          0809-36: stats abençoados brilham arco-íris. Usa rr-text-rainbow (SEM borda). */}
                      <div
                        className={isBlessed ? 'rr-text-rainbow' : undefined}
                        style={{
                          whiteSpace: 'nowrap',
                          display: 'inline-block',
                          color: isBlessed ? undefined : (apexActive ? '#2ecc71' : undefined),
                          fontWeight: (isBlessed || apexActive) ? 700 : undefined,
                        }}
                      >
                        {statAbbr[tr.stat]} +{dispMin}~{dispMax}
                      </div>
                      {/* Energia em vermelho quando chove (feedback visual do custo extra) */}
                      <div style={{ whiteSpace: 'nowrap', color: isRaining ? '#e74c3c' : undefined, fontWeight: isRaining ? 700 : undefined }}>
                        Energia -{effectiveEnCost}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-center justify-center" style={{ flexShrink: 0, marginLeft: 'auto', paddingLeft: 4 }}>
                    <i className="fas fa-coins" style={{ color: 'var(--rr-al)', fontSize: 10, marginBottom: 2 }}></i>
                    <span className="text-xs font-bold" style={{ color: 'var(--rr-al)', whiteSpace: 'nowrap' }}>
                      {formatGold(dynCost)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* RANCH */}
      <div id="screen-ranch" className={`rr-screen ${screen === 'ranch' ? 'active' : ''}`} style={{ paddingTop: 10 }}>
        <div className="rr-ranch-header w-full flex justify-between items-center mb-2 px-1 flex-wrap gap-2">
          {/* Grupo 1: Dia/Semana compacto + Ouro + Nivel — juntos */}
          <div className="rr-ranch-header-info flex items-center gap-2 flex-wrap">
            <span
              className="rr-time-of-day-compact"
              style={{ cursor: 'pointer', userSelect: 'none' }}
              onClick={() => { setDateDisplayMode((m) => m === 'cumulative' ? 'year' : 'cumulative'); SFX.click(); }}
              title={dateDisplayMode === 'cumulative'
                ? `Dia ${gs.day} — ${currentSeason.emoji} ${currentSeason.name} — Clique para formato Ano/Dia`
                : `Ano ${getYear(gs.day)}, Dia ${getDayInYear(gs.day)} — ${currentSeason.emoji} ${currentSeason.name} — ${getMonthName(gs.day)} — Clique para dia corrido`}
            >
              {/* Ícone: sol/lua normalmente, chuva quando chove (no mesmo lugar) */}
              {gs.weather === 'rain' ? (
                <i className="fas fa-cloud-rain" style={{ color: '#5dade2' }}></i>
              ) : (
                <i className={`fas ${gs.day % 8 < 2 || gs.day % 8 > 6 ? 'fa-moon' : 'fa-sun'}`} style={{ color: 'var(--rr-a)' }}></i>
              )}
              {dateDisplayMode === 'cumulative' ? (
                <span className="rr-tod-compact-day">D<span id="ranch-day">{gs.day}</span></span>
              ) : (
                <span className="rr-tod-compact-day"><span style={{ color: '#e67e22' }}>A{getYear(gs.day)}</span> D<span id="ranch-day">{getDayInYear(gs.day)}</span></span>
              )}
              <span className="rr-tod-compact-sep">·</span>
              <span className="rr-tod-compact-week">S{getWeekNumber(gs.day) + 1}</span>
              <span className="rr-tod-compact-sep">·</span>
              <span className="rr-tod-compact-week" style={{ color: currentSeason.color }} title={currentSeason.name}>
                {currentSeason.emoji} {currentSeason.id === 'verao' ? 'VER' : currentSeason.id === 'outono' ? 'OUT' : currentSeason.id === 'inverno' ? 'INV' : 'PRI'}
              </span>
            </span>
            {/* Clima de chuva removido daqui — agora o ícone de chuva aparece no lugar do sol/lua acima */}
            <span className="rr-gold-display rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }} title="Ouro">
              <i className="fas fa-coins mr-1" style={{ color: 'var(--rr-a)' }}></i>
              <span id="ranch-gold">{formatGold(gs.gold)}</span>
            </span>
            <span className="rr-level-display rr-font-cinzel text-sm font-bold flex items-center gap-2" style={{ color: 'var(--rr-m)' }} title="Nível do monstro">
              <span>
                Nv.<span id="ranch-level">{m ? m.level : '-'}</span>
                {m ? `/${m.maxLevel}` : ''}
                {m && m.level >= m.maxLevel ? <span className="rr-max-level-badge">MAX</span> : null}
              </span>
            </span>
            {/* Ampulheta da Energia Cósmica — botão próprio ao lado do nível */}
            <button
              className="rr-top-btn"
              onClick={() => {
                const charges = gs.cosmicCharges ?? 3;
                addToast(charges >= 1 ? '⚡ Energia Cósmica: Carregada' : 'Energia Cósmica: Carregando...', charges >= 1 ? 'gold' : 'info');
              }}
              title={(gs.cosmicCharges ?? 1) >= 1 ? 'Energia Cósmica: Carregada' : 'Energia Cósmica: Carregando'}
              aria-label="Energia Cósmica"
            >
              <i className="fas fa-hourglass-half" style={{ color: (gs.cosmicCharges ?? 1) >= 1 ? '#b388ff' : 'var(--rr-br)' }}></i>
            </button>
          </div>
          {/* Grupo 2: 8 botoes padronizados no topo */}
          <div className="rr-ranch-header-btns flex items-center gap-2 flex-wrap">
            <button className="rr-top-btn" onClick={() => { setAchievementsOpen(true); }} title="Conquistas" aria-label="Conquistas">
              <i className="fas fa-trophy"></i>
              {(() => {
                const seen = (gs as any).lastSeenAchievementsCount || 0;
                const newCount = gs.achievements.size - seen;
                return newCount > 0 ? <span className="rr-top-btn-badge">{newCount}</span> : null;
              })()}
            </button>
            <button className="rr-top-btn" onClick={() => setDetailedStatsOpen(true)} title="Estatísticas" aria-label="Estatísticas">
              <i className="fas fa-chart-bar"></i>
            </button>
            <button className="rr-top-btn" onClick={() => setTutorialOpen(true)} title="Como Jogar" aria-label="Como Jogar">
              <i className="fas fa-question"></i>
            </button>
            <button className="rr-top-btn" onClick={saveGame} title="Salvar jogo" aria-label="Salvar jogo">
              <i className="fas fa-floppy-disk"></i>
            </button>
            <button className="rr-top-btn" onClick={loadGame} title="Carregar save" aria-label="Carregar save">
              <i className="fas fa-folder-open"></i>
            </button>
            <button
              className={`rr-top-btn ${soundOn ? '' : 'muted'}`}
              onClick={toggleSoundState}
              title={soundOn ? 'Som ligado' : 'Som desligado'}
              aria-label={soundOn ? 'Desligar som' : 'Ligar som'}
            >
              <i className={`fas ${soundOn ? 'fa-volume-high' : 'fa-volume-xmark'}`}></i>
            </button>
            <button
              className="rr-top-btn rr-top-btn-settings"
              onClick={() => { setSettingsOpen(true); SFX.click(); }}
              title="Configurações"
              aria-label="Configurações"
            >
              <i className="fas fa-gear"></i>
            </button>
            <button
              className="rr-top-btn rr-top-btn-danger"
              onClick={() => {
                // fecha todos os modais e volta para a tela de título
                setShopOpen(false);
                setQuestsOpen(false);
                setAchievementsOpen(false);
                setTutorialOpen(false);
                setSettingsOpen(false);
                setElementTableOpen(false);
                setDetailedStatsOpen(false);
                setGalleryOpen(false);
                setSaveModalMode(null);
                setMiniPanel(null);
                setMiniPanelPos(null);
                // Para heartbeat + limpa vinheta ao sair para o menu
                stopHeartbeatLoop();
                document.body.classList.remove('rr-vignette-red', 'rr-vignette-dark');
                showScreen('title');
              }}
              title="Sair para o menu principal"
              aria-label="Sair"
            >
              <i className="fas fa-arrow-right-from-bracket"></i>
            </button>
          </div>
        </div>
        <div style={{ position: 'relative', width: '100%' }}>
        <canvas
          ref={ranchCanvasRef}
          className="rr-env-canvas"
          width={ranchCanvasW}
          height={ranchCanvasH}
          onClick={(e) => {
            // ===== Pet area limitada ao redor do monstro (não janela toda) =====
            // O monstro é desenhado em (w/2, h*0.55+20). Só conta como carinho
            // se o click estiver dentro de um raio ~140px do centro do monstro.
            // Fora disso, o click é ignorado (não ativa pet).
            const canvas = ranchCanvasRef.current;
            if (!canvas) return;
            const rect = canvas.getBoundingClientRect();
            const scaleX = canvas.width / rect.width;
            const scaleY = canvas.height / rect.height;
            const clickX = (e.clientX - rect.left) * scaleX;
            const clickY = (e.clientY - rect.top) * scaleY;
            const monsterX = canvas.width / 2;
            const monsterY = canvas.height * 0.55 + 20;
            const dx = clickX - monsterX;
            const dy = clickY - monsterY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > 140) return; // fora da área do monstro — ignora
            onRanchCanvasClick();
          }}
          style={{ cursor: m ? 'pointer' : 'default' }}
        ></canvas>
        {/* v0.39: Tag pulsante de torneio HOJE — centralizada no topo do canvas (acima do monstro) */}
        {(() => {
          const today = getActiveTournamentForToday(gs);
          if (!today || gs.coliseum?.activeTournament) return null;
          return (
            <div
              style={{
                position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)',
                zIndex: 10, pointerEvents: 'auto',
              }}
              onClick={() => { SFX.click(); showScreen('coliseum'); }}
            >
              <div
                className="rr-card flex items-center gap-2 px-3 py-1.5"
                style={{
                  borderColor: today.def.color,
                  background: `linear-gradient(90deg, ${today.def.color}30, ${today.def.color}10)`,
                  animation: 'pulse 2s ease-in-out infinite',
                  boxShadow: `0 0 12px ${today.def.color}40`,
                  cursor: 'pointer',
                }}
              >
                <i className={`fas ${today.def.icon}`} style={{ color: today.def.color }}></i>
                <span className="text-sm font-bold" style={{ color: '#fff' }}>
                  {today.def.emoji} {today.def.name} — HOJE!
                </span>
                <i className="fas fa-chevron-right text-xs" style={{ color: today.def.color }}></i>
              </div>
            </div>
          );
        })()}
        {/* v0.40: Overlay clicável da semente/flor dourada — movido para a ESQUERDA + 50% maior */}
        {gs.goldSeedPlantDay >= 0 && (
          <div
            onClick={(e) => { e.stopPropagation(); harvestGoldSeed(); }}
            style={{
              position: 'absolute',
              bottom: 20,
              left: -10,
              width: 210,
              height: 210,
              cursor: 'pointer',
              zIndex: 5,
            }}
            title="Clique para ver o progresso da semente"
          />
        )}
        </div>

        {m ? (
          <div id="ranch-monster-info" className="w-full flex flex-col items-center">
            <div className="flex items-center gap-2 mt-2 flex-wrap justify-center">
              <p id="ranch-name" className="rr-font-cinzel text-lg font-bold text-center" style={{ color: 'var(--rr-al)' }}>
                {m.name}
              </p>
              {/* Task 1E: indicador Cromático (antigo "Shiny") — estrela dourada com glow ao lado do nome */}
              {m.shiny && (
                <span
                  className="rr-shiny-badge"
                  title="Monstro Cromático! Cores invertidas e faíscas mágicas"
                  aria-label="Monstro cromático"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    color: '#FFD700',
                    textShadow: '0 0 6px #FFD700, 0 0 12px rgba(255, 215, 0, 0.6)',
                    fontSize: '1rem',
                    lineHeight: 1,
                    animation: 'rr-shiny-pulse 1.2s ease-in-out infinite',
                  }}
                >
                  ✨
                </span>
              )}
              {m.rarity && (
                <span className={`rr-rarity-badge rr-rarity-${m.rarity}`} title={`Raridade: ${RARITIES[m.rarity].name}`}>
                  <i className={`fas ${RARITIES[m.rarity].icon}`}></i>
                  {RARITIES[m.rarity].name}
                </span>
              )}
              <span
                className="rr-mood"
                title={`Felicidade: ${Math.floor(m.happiness)}%`}
                aria-label={`Humor: ${m.happiness >= 60 ? 'feliz' : m.happiness >= 20 ? 'neutro' : 'triste'}`}
              >
                {m.happiness >= 80 ? '😄' : m.happiness >= 60 ? '🙂' : m.happiness >= 40 ? '😐' : m.happiness >= 20 ? '😟' : '😢'}
              </span>
              {m.level >= m.maxLevel && <span className="rr-max-level-badge">MAX</span>}
            </div>
            <p id="ranch-element" className="rr-font-cinzel text-xs mb-2 text-center" style={{ color: 'var(--rr-m)' }}>
              <span
                title={`${gE(m).name} — Forte contra: ${getStrengths(gBE(m)).map((el) => EL[el].name).join(', ')}. Fraco contra: ${getWeaknesses(gBE(m)).map((el) => EL[el].name).join(', ')}.`}
                style={{ cursor: 'help' }}
              >
                <i className={`fas ${gE(m).icon} mr-1`} style={{ color: gE(m).color }}></i>
                {gE(m).name}
              </span>
              {' — '}{gFN(m)} (Nv.{m.level}
              {isLevelMaxed ? ' MAX' : ''}) —{' '}
              {(() => {
                const age = monsterAge(m, gs.day);
                const maxA = monsterMaxAge(m.maxLevel);
                const apexS = monsterApexStart(m.maxLevel);
                const apexE = monsterApexEnd(m.maxLevel);
                const half = monsterHalfLife(m.maxLevel);
                let color = 'var(--rr-t)';
                let suffix = '';
                if (age >= maxA) {
                  color = '#e74c3c';
                  suffix = ' ⚠';
                } else if (age >= half) {
                  color = '#e74c3c';
                  suffix = ' ⚠';
                } else if (age >= apexS && age < apexE) {
                  color = '#f0c040';
                  suffix = ' ★';
                } else if (age < apexS) {
                  color = '#2ecc71';
                } else {
                  color = 'var(--rr-t)';
                }
                return (
                  <span style={{ color }}>
                    Idade: {age}d{suffix}
                  </span>
                );
              })()}
            </p>
            <div className="rr-ranch-layout">
              {/* AREA DE STATUS */}
              <div className="rr-ranch-stats-panel">
                <div className="rr-card">
                  <div id="ranch-bars">
                    {(() => {
                      // Pré-computa o cap curável de HP para desenhar a seção cinza
                      const curableRatio = getCurableHpRatio(m, gs.day);
                      const curableMax = Math.floor(m.maxHp * curableRatio);
                      const grayPct = Math.max(0, Math.min(100, (1 - curableRatio) * 100));
                      const barData = [
                        { label: 'HP', val: m.hp, max: m.maxHp, color: '#27ae60', color2: '#2ecc71', id: 'ranch-hp', tip: 'HP — Pontos de vida. Chega a 0 = morte em combate.' },
                        { label: 'Fome', val: m.hunger, max: 100, color: '#e67e22', color2: '#f39c12', id: 'ranch-hunger', tip: 'Fome — se chegar a 0, o monstro perde HP a cada dia.' },
                        { label: 'Felicidade', val: m.happiness, max: 100, color: '#e74c3c', color2: '#ff6b6b', id: 'ranch-happy', tip: 'Felicidade — monstros infelizes se recusam a treinar.' },
                        { label: 'Energia', val: m.energy, max: 100, color: '#3498db', color2: '#5dade2', id: 'ranch-energy', tip: 'Energia — necessária para ações no rancho e batalha.' },
                      ];
                      return barData.map((b) => {
                        const pct = Math.max(0, Math.min(100, (b.val / b.max) * 100));
                        const isHpLow = b.id === 'ranch-hp' && m.hp < m.maxHp * 0.3;
                        const isHpBar = b.id === 'ranch-hp';
                        return (
                          <div key={b.id} className="flex items-center gap-2 mb-1" data-tutorial={b.id === 'ranch-hunger' ? 'hunger-bar' : b.id === 'ranch-hp' ? 'hp-bar' : b.id === 'ranch-energy' ? 'energy-bar' : undefined}>
                            <span className="text-xs w-16 flex items-center gap-1" style={{ color: 'var(--rr-m)' }} title={b.tip}>
                              {b.label}
                            </span>
                            <div className="rr-stat-bar flex-1" style={isHpBar ? { position: 'relative', overflow: 'hidden' } : undefined} title={b.tip}>
                              <div id={b.id} className={`rr-stat-fill ${isHpLow ? 'rr-hp-low' : ''}`} style={{ background: `linear-gradient(90deg,${b.color},${b.color2})`, width: `${pct}%` }}></div>
                              {isHpBar && grayPct > 0.5 && (
                                <div
                                  className="rr-hp-gray-section"
                                  style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: `${grayPct}%` }}
                                  title={`HP não curável: ${m.maxHp - curableMax}/${m.maxHp} (envelhecimento)`}
                                  aria-hidden="true"
                                ></div>
                              )}
                            </div>
                            <span className="text-xs w-12 text-right" style={{ color: 'var(--rr-t)' }}>
                              {Math.floor(b.val)}/{b.max}
                            </span>
                          </div>
                        );
                      });
                    })()}
                    <div className="flex items-center gap-2 mb-1 mt-1">
                      <span className="text-xs w-16" style={{ color: 'var(--rr-a)' }}>
                        EXP
                      </span>
                      <div className="rr-stat-bar flex-1">
                        <div id="ranch-exp" className="rr-stat-fill" style={{ background: 'linear-gradient(90deg,#d4a017,#f0c040)', width: `${Math.max(0, Math.min(100, (m.exp / m.expNext) * 100))}%` }}></div>
                      </div>
                      <span className="text-xs w-12 text-right" style={{ color: 'var(--rr-al)' }}>
                        {m.exp}/{m.expNext}
                      </span>
                    </div>
                  </div>
                  <div id="ranch-stats-panel" className="mt-2">
                    {/* Toggle — quando recolhido, fica à direita abaixo da EXP */}
                    {/* Magias (esquerda) · Tabela Elemental (centro) · ▼ (direita) */}
                    {/* Task 0809-24: layout responsivo — em telas pequenas (<sm)
                        o rótulo do meio encurta para "Tabela", os ícones das
                        tabelas ficam ocultos abaixo de 380px, e o gap reduz
                        para 1. whitespace-nowrap impede quebra de linha.
                        justify-between mantém o botão do meio CENTRALIZADO. */}
                    {!statsExpanded && (
                      <div className="flex items-center justify-between gap-1 sm:gap-2 mb-1 w-full">
                        <button
                          className="rr-btn rr-btn-sm rr-stats-table-btn whitespace-nowrap"
                          onClick={() => { setSkillsModalOpen(true); SFX.click(); }}
                          title="Ver magias aprendidas pelo monstro"
                          aria-label="Magias"
                        >
                          <i className="fas fa-wand-sparkles mr-1"></i>Magias
                        </button>
                        <button
                          className="rr-btn rr-btn-sm rr-stats-table-btn whitespace-nowrap"
                          onClick={() => { onShowEquipment(); SFX.click(); }}
                          title="Ver equipamento do monstro (amuleto e catalisador)"
                          aria-label="Equipamento"
                        >
                          <i className="fas fa-shield-halved mr-1"></i>Equip
                        </button>
                        <button
                          className="rr-btn rr-btn-sm rr-stats-table-btn whitespace-nowrap"
                          onClick={() => { setElementTableOpen(true); SFX.click(); }}
                          title="Ver tabela elemental completa"
                          aria-label="Tabela elemental"
                        >
                          <i className="fas fa-table mr-1"></i>Tabela Elemental
                        </button>
                        <button
                          className="rr-btn rr-btn-sm rr-stats-toggle-btn whitespace-nowrap"
                          style={{ padding: 0 }}
                          onClick={() => setStatsExpanded((v) => !v)}
                          title="Expandir stats"
                          aria-label="Expandir stats"
                        >
                          <i className="fas fa-chevron-down"></i>
                        </button>
                      </div>
                    )}
                    {statsExpanded && (
                      <>
                        <div className="grid grid-cols-2 gap-1 text-xs">
                          {([
                            { l: 'ATK', v: m.attack, id: 'rs-atk', cap: m.maxAttack, buff: m.tempBuffs?.attack || 0, tip: 'Ataque — afeta o dano físico causado em combate' },
                            { l: 'DEF', v: m.defense, id: 'rs-def', cap: m.maxDefense, buff: m.tempBuffs?.defense || 0, tip: 'Defesa — reduz o dano físico recebido' },
                            { l: 'SPD', v: m.speed, id: 'rs-spd', cap: m.maxSpeed, buff: m.tempBuffs?.speed || 0, tip: 'Velocidade — determina a ordem dos turnos e chance de fuga' },
                            { l: 'MAG', v: m.magic, id: 'rs-mag', cap: m.maxMagic, buff: m.tempBuffs?.magic || 0, tip: 'Magia — afeta o dano mágico e chance de aplicar debuffs' },
                          ] as const).map((s) => {
                            const isCapped = s.cap != null && s.v >= s.cap;
                            const hasBuff = s.buff > 0;
                            return (
                              <div key={s.l} className="flex items-center justify-between px-2 py-1 rounded" style={{ background: 'rgba(0,0,0,.2)' }} title={s.tip}>
                                <span style={{ color: 'var(--rr-m)' }} title={s.tip}>{s.l}</span>
                                <span id={s.id} title={s.tip} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: isCapped ? '#888' : gE(m).color, fontWeight: 800 }}>
                                  {/* +X buff badge ANTES do valor base (se houver buff) */}
                                  {hasBuff && (
                                    <span style={{ fontSize: 9, color: '#f0c040', fontWeight: 700, background: 'rgba(240,192,64,.15)', border: '1px solid rgba(240,192,64,.4)', borderRadius: 3, padding: '0 3px' }} title={`Buff temporário +${s.buff}`}>
                                      +{s.buff}
                                    </span>
                                  )}
                                  {/* valor base */}
                                  <span>{s.v}</span>
                                  {/* CAP logo à direita do status base (quando aplicável) */}
                                  {isCapped && (
                                    <span style={{ marginLeft: 2, fontSize: 9, color: '#888', border: '1px solid #666', borderRadius: 3, padding: '0 3px' }}>
                                      CAP
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        {/* Botões + Tags alinhados */}
                        <div className="mt-2 pt-2 border-t border-gray-700/50">
                          {/* Linha 1: Magias (esquerda) · Tabela Elemental (centro) · ▲ (direita) */}
                          {/* Task 0809-24: layout responsivo — em telas pequenas (<sm)
                              o rótulo do meio encurta para "Tabela", ícones das
                              tabelas ocultos abaixo de 380px, gap reduzido para 1.
                              whitespace-nowrap impede quebra. justify-between
                              mantém o botão do meio CENTRALIZADO entre os outros. */}
                          <div className="flex items-center justify-between gap-1 sm:gap-2 mb-2 w-full">
                            <button
                              className="rr-btn rr-btn-sm rr-stats-table-btn whitespace-nowrap"
                              onClick={() => { setSkillsModalOpen(true); SFX.click(); }}
                              title="Ver magias aprendidas pelo monstro"
                              aria-label="Magias"
                            >
                              <i className="fas fa-wand-sparkles mr-1"></i>Magias
                            </button>
                            <button
                              className="rr-btn rr-btn-sm rr-stats-table-btn whitespace-nowrap"
                              onClick={() => { onShowEquipment(); SFX.click(); }}
                              title="Ver equipamento do monstro (amuleto e catalisador)"
                              aria-label="Equipamento"
                            >
                              <i className="fas fa-shield-halved mr-1"></i>Equip
                            </button>
                            <button
                              className="rr-btn rr-btn-sm rr-stats-table-btn whitespace-nowrap"
                              onClick={() => { setElementTableOpen(true); SFX.click(); }}
                              title="Ver tabela elemental completa"
                              aria-label="Tabela elemental"
                            >
                              <i className="fas fa-table mr-1"></i>Tabela Elemental
                            </button>
                            <button
                              className="rr-btn rr-btn-sm rr-stats-toggle-btn whitespace-nowrap"
                              style={{ padding: 0 }}
                              onClick={() => setStatsExpanded((v) => !v)}
                              title="Recolher stats"
                              aria-label="Recolher stats"
                            >
                              <i className="fas fa-chevron-up"></i>
                            </button>
                          </div>
                          {/* Linha 2: Forte (esquerda) + Fraco (direita) — mesma linha */}
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            {/* Forte — lado esquerdo */}
                            <div className="flex items-center gap-1 flex-wrap">
                              <span className="rr-element-label text-xs rr-hide-mobile" style={{ color: 'var(--rr-m)' }}>Forte:</span>
                              {getStrengths(gBE(m)).map((el) => (
                                <span key={el} className="rr-element-tag rr-element-strong text-xs" style={{ color: '#2ecc71', borderColor: 'rgba(46,204,113,.3)' }} title={`${gE(m).name} é forte contra ${EL[el].name}`}>
                                  <i className={`fas ${EL[el].icon} mr-0.5`}></i>{EL[el].name}
                                </span>
                              ))}
                            </div>
                            {/* Fraco — lado direito */}
                            <div className="flex items-center gap-1 flex-wrap">
                              <span className="rr-element-label text-xs rr-hide-mobile" style={{ color: 'var(--rr-m)' }}>Fraco:</span>
                              {getWeaknesses(gBE(m)).map((el) => (
                                <span key={el} className="rr-element-tag rr-element-weak text-xs" style={{ color: '#e74c3c', borderColor: 'rgba(231,76,60,.3)' }} title={`${gE(m).name} é fraco contra ${EL[el].name}`}>
                                  <i className={`fas ${EL[el].icon} mr-0.5`}></i>{EL[el].name}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* AREA DE ACOES */}
              <div className="rr-ranch-actions-panel">
                {guide && (
                  <div className="rr-next-step">
                    <p>{guide.text}</p>
                    {guide.button && (
                      <button className="rr-btn rr-btn-sm" onClick={() => followGuide(guide.button!.action)}>{guide.button.label}</button>
                    )}
                  </div>
                )}
                  <button id="btn-map" data-tutorial="map" className="rr-btn rr-btn-map rr-btn-main"
                    onClick={() => showScreen('map')}
                    disabled={!m || m.hp <= 0}
                    title="Abrir o Mapa do Mundo — rotas, cidade e coliseu">
                    <i className="fas fa-map mr-1"></i>Mapa
                  </button>
                <div className="rr-ranch-btns-grid" role="group" aria-label="Cuidar">
                  <button id="btn-open-feeding" data-tutorial="feed" className="rr-btn" onClick={() => openMiniPanel('feeding')} disabled={!(m.hunger < 95)} title="Alimentar seu monstro (custa ouro)">
                    <i className="fas fa-drumstick-bite mr-1"></i>Alimentar
                  </button>
                  <button id="btn-open-training" data-tutorial="train" className="rr-btn" onClick={() => openMiniPanel('training')} disabled={!(m.energy >= 20)} title="Treinar para ganhar stats (custa ouro e energia)">
                    <i className="fas fa-dumbbell mr-1"></i>Treinar
                  </button>
                  <button id="btn-play" className="rr-btn" onClick={playMonster} disabled={!(m.hunger >= 15 && m.energy >= 15)} title="Brincar: +15 felicidade, passa o dia, -fome, -energia">
                    <i className="fas fa-baseball mr-1"></i>Brincar
                  </button>
                  <button id="btn-treat" data-tutorial="treat" className="rr-btn" onClick={treatMonster} disabled={!(m.hp < m.maxHp && m.hunger >= 15 && m.energy >= 10)} title="Tratar (medicamento): +40% do HP máximo, passa o dia, -fome, -energia">
                    <i className="fas fa-plus mr-1"></i>Tratar
                  </button>
                  <button id="btn-rest" className="rr-btn" onClick={restMonster} disabled={!(m.energy < 90)} title="Descansar para avançar o dia e restaurar energia. Pode triggerar eventos!">
                    <i className="fas fa-bed mr-1"></i>Descansar
                  </button>
                </div>
                <div className="rr-ranch-btns-grid" role="group" aria-label="Rancho">
                  <button id="btn-inventory" className="rr-btn" onClick={() => { setInventoryOpen(true); SFX.click(); }} title="Inventário — itens, equipamentos e crafting">
                    <i className="fas fa-bag-shopping mr-1"></i>Inventário
                  </button>
                  <button
                    id="btn-quests"
                    className="rr-btn"
                    onClick={openQuests}
                    title="Desafios diários, semanais e mensais"
                  >
                    <i className="fas fa-scroll mr-1"></i>Desafios
                    {completedQuestsCount() > 0 && (
                      <span className="rr-top-btn-badge" style={{ position: 'static', marginLeft: 4, marginBottom: 2 }}>
                        {completedQuestsCount()}
                      </span>
                    )}
                  </button>
                  <button id="btn-fusion" className="rr-btn" onClick={() => showScreen('fusion')} title="Ir para tela de Fusão">
                    <i className="fas fa-atom mr-1"></i>Fusão
                  </button>
                  <button id="btn-gallery" className="rr-btn" onClick={() => setGalleryOpen(true)} title="Ver formas descobertas">
                    <i className="fas fa-book mr-1"></i>Galeria
                  </button>
                  <button className="rr-btn" onClick={openJournal} title="A história do rancho">
                    <i className="fas fa-feather mr-1"></i>Diário
                    {openChapters(gs) > gs.chaptersRead && <span className="rr-new-dot" aria-label="página nova"></span>}
                  </button>
                </div>
                <div className="rr-ranch-btns-grid rr-ranch-btns-quiet" role="group" aria-label="Criatura">
                  <button className="rr-btn" onClick={shareCard} title="Gerar uma imagem para compartilhar">
                    <i className="fas fa-image mr-1"></i>Retrato
                  </button>
                  <button id="btn-cryo" className="rr-btn" onClick={cryoStore} disabled={!(gs.freezer.length < 6)} title="Guardar esta criatura congelada (até 6). Dá para descongelar depois.">
                    <i className="fas fa-snowflake mr-1"></i>Congelar
                    <span className="rr-cryo-slots" aria-hidden="true">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <span key={i} className={`rr-cryo-slot ${i < gs.freezer.length ? 'filled' : ''}`}></span>
                      ))}
                    </span>
                  </button>
                  <button id="btn-release" className="rr-btn rr-btn-danger" onClick={releaseMonster} title="Libertar monstro permanentemente (pede confirmação)">
                    <i className="fas fa-door-open mr-1"></i>Libertar
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div id="ranch-no-monster" className="w-full">
            <div className="rr-ranch-empty-center">
              <p className="rr-font-cinzel text-sm mb-3" style={{ color: 'var(--rr-m)' }}>
                Nenhum monstro ativo no rancho.
              </p>
              <button
                id="btn-summon-ranch"
                className="rr-btn rr-btn-main rr-empty-cta"
                onClick={goSummonFromRanch}
                style={{ fontSize: 16, padding: '12px 28px', minHeight: 48 }}
              >
                <i className="fas fa-hat-wizard mr-2"></i>Invocar Monstro
              </button>
              <p className="text-xs mt-3" style={{ color: 'var(--rr-m)' }}>
                {gs.freezer.length > 0 ? 'Ou descongele um monstro do CRYO.' : 'Sem monstros congelados no CRYO.'}
              </p>
              <button
                data-tutorial="cryo"
                className="rr-btn rr-btn-cryo rr-empty-cta"
                onClick={() => showScreen('fusion')}
                disabled={gs.freezer.length === 0}
                style={{ fontSize: 14, padding: '10px 22px', minHeight: 44, opacity: gs.freezer.length === 0 ? 0.4 : 1, filter: gs.freezer.length === 0 ? 'grayscale(0.7)' : 'none' }}
                title={gs.freezer.length === 0 ? 'CRYO vazio — invoque um novo monstro' : 'Ver CRYO — Congelados e Fusão'}
              >
                <i className="fas fa-snowflake mr-1"></i>Ver CRYO
                <span className="rr-cryo-slots" aria-hidden="true">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <span key={i} className={`rr-cryo-slot ${i < gs.freezer.length ? 'filled' : ''}`}></span>
                  ))}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
