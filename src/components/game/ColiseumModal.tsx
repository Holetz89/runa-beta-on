'use client';

/* eslint-disable react-hooks/refs -- Arquitetura do jogo: estado mutável em useRef + forceUpdate()
   no parent (RunaRancher.tsx); leitura de refs durante o render é intencional. */

// =============================================================================
// ColiseumModal — UI do Coliseu (Administração + Calendário + Torneio + Amistoso)
// =============================================================================
// 4 abas:
//   1. Calendário — eventos dos próximos 28 dias (regionais + grandes)
//   2. Inscrições — torneios com inscrições abertas + botão inscrever
//   3. Torneio — bracket do torneio ativo (se houver)
//   4. Amistoso — duelos 1x1 (Etapa 2.1; v0.46: sem aposta, recorde por monstro)
// =============================================================================

import { useState, useEffect, useRef } from 'react';
import type { InventoryState, Monster, TournamentType, ScheduledTournament } from './types';
import {
  TOURNAMENT_DEFS,
  MONSTER_TIERS,
  getMonsterTier,
  getMonsterStatPoints,
  getTournamentRewards,
  getTitleRoundCount,
  getRoundName,
  getRoundFullName,
  getRoundLetter,
  type TournamentReward,
} from './coliseum';
import {
  getColiseum,
  getCalendar,
  canRegister,
  registerForTournament,
  isRegistered,
  getActiveTournamentForToday,
  getTodayScheduledTournament,
  getPlayerNextMatch,
  forfeitTournament,
  getColiseumStats,
  simulateRestOfTournament,
  finalizeTournamentAfterSpectating,
  claimPendingReward,
  applyTournamentEnergyDrink,
  generateSpectatorBracket,
} from './coliseumLogic';
import { getItemDef } from './itemsData';
import { EL } from './data';
import { SFX } from './sound';
import { pixelEffects } from './pixelEffects';
import { SEASONS, getSeasonIndex, getYear } from './calendar';
import { GUILD_RANKS, getRankForPR } from './guild';
import { getTournamentCalendar } from './coliseum';
import type { UsePvpBattleResult } from './hooks/usePvpBattle';
import { authFetch, useAuth } from '@/lib/auth-context';
// v0.45: skillDefs PvP centralizadas em pvpSkillDefs.ts (fix PVP "Skill invalida.")
import { createPvpSkillDefs } from './pvpSkillDefs';
import { monsterToPvpSnapshot, type PvpMonsterSnapshot } from '@/lib/pvpBattleResolver';

// ===== v0.44.7: PADRÃO VISUAL DE BOTÕES DE COMPRA (referência: loja da cidade) =====
// Botão de inscrição do torneio segue a MOEDA: ouro = outline da loja; tokens =
//   base roxa tingida; convite = base vermelha tingida. Luminância preservada
//   (fundo escuro + texto claro). Desabilitado = cinza sobre base escura.
function entryCostButtonStyle(entryType: 'gold' | 'guildTokens' | 'championInvite'): React.CSSProperties {
  switch (entryType) {
    case 'guildTokens':
      return { background: 'linear-gradient(135deg, #3a2745, #251831)', borderColor: '#9b59b6', color: '#d7bde2' };
    case 'championInvite':
      return { background: 'linear-gradient(135deg, #3d1f1a, #26120e)', borderColor: '#e74c3c', color: '#f1948a' };
    default:
      return { borderColor: '#f0c040', color: '#f0c040' };
  }
}
const BUY_DISABLED_STYLE: React.CSSProperties = { cursor: 'not-allowed', opacity: 0.6, color: '#888', borderColor: '#666' };

// ===== v0.45: Espaçamento vertical entre cards da chave (visual de árvore) =====
// Sempre 0 na final/bronze; semis 48; quartas 8 (chave de 8) ou 18 (chave de 16);
// oitavas 6. Chaves de 8 mantêm o visual antigo (gaps 8/48).
function bracketGapSize(round: number, titleRounds: number): number {
  if (round >= titleRounds - 1) return 0;
  if (round === titleRounds - 2) return 48;
  if (round === titleRounds - 3) return titleRounds === 3 ? 8 : 18;
  return 6;
}

// Lista de índices de rodada da chave (título + bronze) — 8 = [0,1,2,3]; 16 = [0,1,2,3,4].
function bracketRoundIds(participants: number): number[] {
  return Array.from({ length: getTitleRoundCount(participants) + 1 }, (_, i) => i);
}

export interface ColiseumModalProps {
  gsRef: React.MutableRefObject<any>;
  monster: Monster | null;
  onMutate: () => void;
  onStartTournamentBattle: () => void;
  onForfeit: () => void;
  addToast: (msg: string, type?: 'info' | 'success' | 'danger' | 'gold') => void;
  onClose: () => void;
  // v0.40: Callback para iniciar batalha PvP — recebe o código da sessão e se é host.
  // O RunaRancher inicia a BattleScreen com isPvP=true e conecta ao usePvpBattle.
  onStartPvpBattle?: (sessionCode: string, isHost: boolean) => void;
  // v0.42: Hook PvP UNIFICADO — instância única criada no RunaRancher (retomada
  //   pós-refresh e aplicação da aposta acontecem lá). O painel só consome.
  pvp?: UsePvpBattleResult;
  // v0.42: aba inicial (retomada de sessão waiting abre direto em Amistoso)
  initialTab?: 'calendar' | 'registration' | 'results' | 'friendly';
}

type TabId = 'calendar' | 'registration' | 'results' | 'friendly';

export function ColiseumModal(props: ColiseumModalProps) {
  const { gsRef, monster, onMutate, onStartTournamentBattle, onForfeit, addToast, onClose, pvp, initialTab } = props;
  const gs = gsRef.current;
  const coliseum = gs.coliseum;
  const currentDay = gs.day;
  const [tab, setTab] = useState<TabId>(initialTab ?? 'calendar');
  const [, setTick] = useState(0);
  // v0.39: Tutorial do coliseu — mostra na primeira visita (quando visitedOnce é false)
  const [tutorialStep, setTutorialStep] = useState<number>(coliseum?.visitedOnce ? -1 : 0);

  const calendar = getCalendar(gs);
  const openRegs = calendar.filter((t) => t.registrationOpen);
  const activeTournament = coliseum?.activeTournament;
  const todayTournament = getActiveTournamentForToday(gs);
  const stats = getColiseumStats(gs);
  // v0.39: Recompensas pendentes (não resgatadas, dentro do prazo de 7 dias)
  const pendingRewards = (coliseum?.pendingRewards || []).filter((r: any) => !r.claimed && currentDay - r.eventDay <= 7);

  // v0.39: Auto-seleciona aba de resultados se há recompensas pendentes e nenhum torneio ativo
  useEffect(() => {
    if (!activeTournament && pendingRewards.length > 0 && tab === 'calendar') {
      setTab('results');
    }
  }, [activeTournament, pendingRewards.length, tab]);

  // v0.39: Finaliza o tutorial e marca o coliseu como visitado
  const finishTutorial = () => {
    setTutorialStep(-1);
    if (coliseum) {
      coliseum.visitedOnce = true;
      onMutate();
    }
  };

  const handleRegister = (tournament: ScheduledTournament) => {
    const r = registerForTournament(gs, tournament);
    addToast(r.message, r.toastType || 'info');
    if (r.ok) SFX.achievement();
    else SFX.error();
    onMutate();
    setTick((t) => t + 1);
  };

  const handleStartTournament = () => {
    if (!todayTournament) {
      addToast('Não há torneio hoje.', 'danger');
      return;
    }
    SFX.click();
    onClose();
    onStartTournamentBattle();
  };

  const handleForfeit = () => {
    const r = forfeitTournament(gs);
    addToast(r.message, r.toastType || 'info');
    onForfeit();
    onMutate();
    setTick((t) => t + 1);
  };

  const playerNextMatch = getPlayerNextMatch(gs);

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 135 }}>
      <div
        className="rr-card anim-slide"
        style={{
          maxWidth: 760, width: '95%', maxHeight: '92vh',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          background: 'linear-gradient(180deg, rgba(45, 30, 20, 0.96), rgba(30, 20, 14, 0.98))',
          borderColor: '#daa520', borderWidth: 2,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ===== Header ===== */}
        {/* v0.44.6 FIX MOBILE: texto da esquerda com min-w-0 + truncate — em celulares
            o subtítulo largo empurrava o botão FECHAR para fora do card (overflow
            hidden o clipava: botão invisível e o coliseu não fechava). */}
        <div
          className="flex items-center justify-between gap-2 px-4 py-3"
          style={{
            background: 'linear-gradient(90deg, rgba(218,165,32,0.2), rgba(218,165,32,0.05))',
            borderBottom: '2px solid #daa520',
          }}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              className="shrink-0"
              style={{
                width: 44, height: 44, borderRadius: 6,
                background: 'linear-gradient(135deg, #daa520, #b8860b)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '0 0 14px rgba(218,165,32,0.6)',
                border: '1px solid rgba(255,255,255,0.2)',
              }}
            >
              <i className="fas fa-landmark text-xl" style={{ color: '#fff' }}></i>
            </div>
            <div className="min-w-0">
              <h3 className="rr-font-cinzel text-lg font-bold truncate" style={{ color: 'var(--rr-al)' }}>
                Coliseu dos Rancheiros
              </h3>
              <div className="text-xs mt-0.5 truncate" style={{ color: 'var(--rr-m)' }}>
                Dia {currentDay} · Torneios: {stats.totalTournaments} · Vitórias: {stats.totalWins}
                {stats.bestPlacement > 0 && ` · Melhor: ${stats.bestPlacement}º`}
              </div>
            </div>
          </div>
          <button className="rr-btn rr-btn-sm shrink-0" style={{ padding: '5px 12px' }} onClick={onClose}>
            <i className="fas fa-xmark mr-1"></i>Fechar
          </button>
        </div>

        {/* ===== v0.44.8: Barra "Seu monstro" — sempre visível acima das abas.
            Pedido do jogador: antes a info do monstro ativo ficava só dentro da
            aba "Torneios Inscritos". Agora todas as abas mostram quem compete.
            Sem monstro ativo → faixa de aviso compacta no mesmo lugar. ===== */}
        <div
          className="flex items-center gap-2 flex-wrap px-4 py-1.5"
          style={{ background: 'rgba(0,0,0,0.25)', borderBottom: '1px solid rgba(218,165,32,0.25)' }}
        >
          {monster ? (
            <>
              <span className="text-xs" style={{ color: 'var(--rr-m)' }}>Seu monstro:</span>
              <i className={`fas ${EL[monster.element].icon} text-xs`} style={{ color: EL[monster.element].color }}></i>
              <span className="text-xs font-bold" style={{ color: '#fff' }}>{monster.name}</span>
              <span className="text-xs" style={{ color: getMonsterTier(monster).color }}>
                {getMonsterTier(monster).emoji} {getMonsterTier(monster).name} ({getMonsterStatPoints(monster)} pts)
              </span>
              <span className="text-xs" style={{ color: 'var(--rr-m)' }}>Nv.{monster.level}</span>
            </>
          ) : (
            <>
              <i className="fas fa-triangle-exclamation text-xs" style={{ color: '#e74c3c' }}></i>
              <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
                Nenhum monstro ativo — invoque um monstro no Rancho para competir.
              </span>
            </>
          )}
        </div>

        {/* ===== Tabs ===== */}
        <div className="flex gap-1 px-3 pt-2 flex-wrap" style={{ borderBottom: '1px solid rgba(218,165,32,0.3)' }}>
          <TabButton active={tab === 'calendar'} onClick={() => { SFX.click(); setTab('calendar'); }} icon="fa-calendar-days" label="Calendário" color="#daa520" />
          <TabButton active={tab === 'registration'} onClick={() => { SFX.click(); setTab('registration'); }} icon="fa-clipboard-list" label="Torneios Inscritos" color="#daa520" badge={openRegs.length > 0} />
          {pendingRewards.length > 0 && (
            <TabButton active={tab === 'results'} onClick={() => { SFX.click(); setTab('results'); }} icon="fa-gift" label="Resultados" color="#ff6b35" badge={pendingRewards.length > 0} />
          )}
          <TabButton active={tab === 'friendly'} onClick={() => { SFX.click(); setTab('friendly'); }} icon="fa-handshake" label="Amistoso" color="#daa520" />
        </div>

        {/* ===== Content ===== */}
        <div style={{ overflowY: 'auto', overflowX: 'hidden', flex: 1, padding: '14px 16px' }} className="rr-scroll-styled">
          {tab === 'calendar' && (
            <CalendarPanel calendar={calendar} currentDay={currentDay} monster={monster} onRegister={handleRegister} gs={gs} />
          )}
          {tab === 'registration' && (
            <RegistrationPanel openRegs={openRegs} onRegister={handleRegister} gs={gs} />
          )}
          {tab === 'results' && (
            <ResultsPanel gs={gs} onMutate={onMutate} addToast={addToast} setTick={setTick} />
          )}
          {tab === 'friendly' && (
            <FriendlyPanel gs={gs} monster={monster} onMutate={onMutate} addToast={addToast} pvp={pvp} />
          )}
        </div>

        {/* ===== Footer: torneio de hoje ===== */}
        {todayTournament && !activeTournament && (
          <div
            className="flex items-center justify-between px-3 py-2"
            style={{ background: 'rgba(255, 107, 53, 0.1)', borderTop: '1px solid var(--rr-a)' }}
          >
            <div className="text-xs" style={{ color: '#fff' }}>
              <i className={`${todayTournament.def.icon} mr-1`} style={{ color: todayTournament.def.color }}></i>
              {todayTournament.def.name} acontecendo HOJE!
            </div>
            <button className="rr-btn rr-btn-sm" onClick={handleStartTournament} style={{ background: 'linear-gradient(135deg, #daa520, #b8860b)', borderColor: '#daa520' }}>
              <i className="fas fa-door-open mr-1"></i>Entrar no Portão
            </button>
          </div>
        )}
      </div>
      {/* v0.39: Tutorial do coliseu — modal overlay (primeira visita) */}
      {tutorialStep >= 0 && (
        <ColiseumTutorialModal
          step={tutorialStep}
          onNext={() => {
            if (tutorialStep < 3) {
              setTutorialStep(tutorialStep + 1);
            } else {
              finishTutorial();
            }
          }}
          onSkip={finishTutorial}
        />
      )}
    </div>
  );
}

// =============================================================================
// v0.39: ColiseumTutorialModal — modal overlay de tutorial (primeira visita ao coliseu)
// Padrão idêntico ao tutorial da guilda: overlay com backdrop + zIndex alto
// (260 > 135 do ColiseumModal), fecha ao confirmar e persiste visitedOnce.
// =============================================================================

function ColiseumTutorialModal({ step, onNext, onSkip }: {
  step: number;
  onNext: () => void;
  onSkip: () => void;
}) {
  const steps = [
    {
      icon: 'fa-landmark',
      title: 'Bem-vindo ao Coliseu!',
      text: 'Aqui voce participa de torneios de combate entre rancheiros. Inscreva-se com antecedencia, lute no dia do evento e ganhe ouro, tokens e itens. Torneios especiais podem promover seu rank na guilda!',
    },
    {
      icon: 'fa-calendar-days',
      title: 'Calendario — Proximos Eventos',
      text: 'Veja os torneios dos proximos 28 dias. Clique em um torneio para ver detalhes (recompensas, custo, categoria) e se inscrever. Inscricoes abrem 1 semana antes do evento.',
    },
    {
      icon: 'fa-clipboard-list',
      title: 'Torneios Inscritos e Recompensas',
      text: 'A aba "Torneios Inscritos" mostra onde voce ja esta inscrito. Apos um torneio terminar, suas recompensas ficam pendentes — resgate-as na aba "Resultados" (ate 7 dias apos o evento).',
    },
    {
      icon: 'fa-trophy',
      title: 'Categorias e Bebida Energetica',
      text: 'Torneios sao limitados por categoria: Regional (Bronze-Prata), Grande (ate Ouro), Ascensao (ate Platina) e Campeoes (Diamante). Batalhas do torneio nao custam energia inicial, e voce pode usar uma bebida energetica (+40 energia) uma vez por torneio.',
    },
  ];
  const current = steps[step] || steps[0];
  const isLast = step === steps.length - 1;

  return (
    <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 260 }} onClick={onSkip}>
      <div
        className="rr-card anim-slide"
        style={{
          maxWidth: 480, width: '90%', maxHeight: '85vh', overflowY: 'auto',
          background: 'linear-gradient(135deg, rgba(20,16,12,0.98), rgba(10,8,6,0.99))',
          borderColor: '#daa520', borderWidth: 2,
          boxShadow: '0 0 30px rgba(218,165,32,0.4)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex justify-between items-center mb-3 px-4 py-3"
          style={{
            background: 'linear-gradient(90deg, rgba(218,165,32,0.3), rgba(218,165,32,0.1))',
            borderBottom: '1px solid #daa520',
            margin: '-1px -1px 12px -1px',
          }}
        >
          <h3 className="rr-font-cinzel text-base font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className={`fas ${current.icon} mr-2`} style={{ color: '#daa520' }}></i>
            {current.title}
          </h3>
          <span style={{ fontSize: 10, color: '#daa520', fontWeight: 700 }}>
            Passo {step + 1}/{steps.length}
          </span>
        </div>

        {/* Texto explicativo */}
        <div
          className="text-sm mb-3 px-4"
          style={{ color: 'var(--rr-al)', lineHeight: 1.6, minHeight: 60 }}
        >
          {current.text}
        </div>

        {/* Footer: botoes */}
        <div className="flex justify-between items-center px-4 pb-4 pt-2">
          <button className="rr-btn rr-btn-sm" style={{ color: 'var(--rr-m)', borderColor: 'var(--rr-br)' }} onClick={onSkip}>
            <i className="fas fa-forward mr-1"></i>Pular
          </button>
          <button
            className="rr-btn rr-btn-sm"
            onClick={onNext}
            style={{ background: 'linear-gradient(135deg, #daa520, #b8860b)', borderColor: '#daa520' }}
          >
            {isLast ? (
              <><i className="fas fa-check mr-1"></i>Entendi!</>
            ) : (
              <><i className="fas fa-arrow-right mr-1"></i>Proximo</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function TabButton({ active, onClick, icon, label, color, badge }: {
  active: boolean;
  onClick: () => void;
  icon: string;
  label: string;
  color: string;
  badge?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className="px-3 py-2 text-sm font-semibold transition-all relative"
      style={{
        background: active ? `${color}30` : 'transparent',
        color: active ? '#fff' : 'var(--rr-m)',
        borderBottom: active ? `2px solid ${color}` : '2px solid transparent',
        borderRadius: '4px 4px 0 0',
      }}
    >
      <i className={`fas ${icon} mr-1.5`}></i>{label}
      {badge && (
        <span style={{
          position: 'absolute', top: 4, right: 4,
          width: 8, height: 8, borderRadius: '50%',
          background: '#ff6b35', boxShadow: '0 0 6px #ff6b35',
        }} />
      )}
    </button>
  );
}

// =============================================================================
// CalendarPanel — mostra eventos dos próximos 28 dias
// =============================================================================

function CalendarPanel({ calendar, currentDay, monster, onRegister, gs }: {
  calendar: ScheduledTournament[];
  currentDay: number;
  monster: Monster | null;
  onRegister: (t: ScheduledTournament) => void;
  gs: any;
}) {
  const upcoming = calendar.filter((t) => t.status !== 'past');
  const [selected, setSelected] = useState<ScheduledTournament | null>(null);
  return (
    <div>
      <div className="text-sm font-semibold mb-2" style={{ color: 'var(--rr-al)' }}>
        <i className="fas fa-calendar-days mr-2" style={{ color: '#daa520' }}></i>
        Próximos Eventos (28 dias)
      </div>
      <div className="flex flex-col gap-2">
        {upcoming.length === 0 && (
          <div className="text-center py-4 text-xs" style={{ color: 'var(--rr-m)' }}>
            Nenhum evento nos próximos 28 dias.
          </div>
        )}
        {upcoming.map((t, i) => {
          const def = t.def;
          const registered = isRegisteredForDisplay(t, gs);
          return (
            <div
              key={`${t.type}_${t.eventDay}_${i}`}
              className="rr-card cursor-pointer transition-all hover:brightness-110"
              style={{
                padding: 12,
                borderColor: t.isToday ? '#ff6b35' : registered ? '#2ecc71' : t.registrationOpen ? '#2ecc71' : `${def.color}40`,
                background: t.isToday ? 'rgba(255,107,53,0.08)' : registered ? 'rgba(46,204,113,0.06)' : t.registrationOpen ? 'rgba(46,204,113,0.05)' : 'transparent',
              }}
              onClick={() => { SFX.click(); setSelected(t); }}
            >
              <div className="flex items-start gap-3">
                <div
                  style={{
                    width: 40, height: 40, borderRadius: 6,
                    background: `${def.color}25`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    border: `1px solid ${def.color}`,
                  }}
                >
                  <i className={`fas ${def.icon} text-lg`} style={{ color: def.color }}></i>
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold" style={{ color: '#fff' }}>{def.name}</span>
                    <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: `${def.color}30`, color: def.color }}>
                      {def.participants} participantes
                    </span>
                    {t.isToday && (
                      <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: '#ff6b35', color: '#fff', fontWeight: 700 }}>
                        HOJE
                      </span>
                    )}
                    {registered ? (
                      <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: '#2ecc71', color: '#fff', fontWeight: 700 }}>
                        <i className="fas fa-check mr-1"></i>INSCRITO
                      </span>
                    ) : t.registrationOpen && !t.isToday && (
                      <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: '#2ecc71', color: '#fff', fontWeight: 700 }}>
                        INSCRIÇÕES ABERTAS
                      </span>
                    )}
                  </div>
                  <div className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>
                    {def.description}
                  </div>
                  <div className="flex flex-wrap gap-3 mt-1.5 text-xs">
                    <span style={{ color: 'var(--rr-al)' }}>
                      <i className="fas fa-calendar-day mr-1" style={{ color: '#daa520' }}></i>
                      Dia {t.eventDay}
                      {t.daysUntilEvent > 0 && ` (em ${t.daysUntilEvent}d)`}
                    </span>
                    {/* v0.44.8: ícones de moedas no resumo de recompensas (padrão do projeto) */}
                    <span style={{ color: 'var(--rr-m)' }}>
                      <i className="fas fa-trophy mr-1" style={{ color: def.color }}></i>
                      1º: <i className="fas fa-coins mx-0.5" style={{ color: '#daa520' }}></i>{getTournamentRewards(t.type, 1).gold}g + <i className="fas fa-gem mx-0.5" style={{ color: '#9b59b6' }}></i>{getTournamentRewards(t.type, 1).guildTokens} TK
                    </span>
                  </div>
                </div>
                {/* Indicador de clique */}
                <div>
                  <i className="fas fa-chevron-right text-xs" style={{ color: 'var(--rr-m)' }}></i>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {/* v0.39: Modal detalhado do torneio selecionado */}
      {selected && (
        <TournamentDetailModal
          tournament={selected}
          monster={monster}
          gs={gs}
          registered={isRegisteredForDisplay(selected, gs)}
          onRegister={(t) => { onRegister(t); setSelected(null); }}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function isRegisteredForDisplay(t: ScheduledTournament, gs: any): boolean {
  const col = gs?.coliseum;
  if (!col) return false;
  const key = `${t.type}_${t.eventDay}`;
  return !!col.registrations[key]?.registered;
}

// =============================================================================
// v0.39: TournamentDetailModal — modal detalhado do torneio (recompensas explicadas)
// =============================================================================

function TournamentDetailModal({ tournament, monster, gs, registered, onRegister, onClose }: {
  tournament: ScheduledTournament;
  monster: Monster | null;
  gs: any;
  registered: boolean;
  onRegister: (t: ScheduledTournament) => void;
  onClose: () => void;
}) {
  const def = tournament.def;
  const rewards1st = getTournamentRewards(tournament.type, 1);
  const rewards2nd = getTournamentRewards(tournament.type, 2);
  const rewards3rd = getTournamentRewards(tournament.type, 3);
  const canAfford = (() => {
    const cost = def.entryCost;
    if (cost.type === 'gold') return gs.gold >= cost.amount;
    if (cost.type === 'guildTokens') return gs.guild?.tokens >= cost.amount;
    if (cost.type === 'championInvite') return (gs.inventory?.stackable?.['champion_invite'] || 0) >= cost.amount;
    return false;
  })();

  return (
    <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 150 }} onClick={onClose}>
      <div
        className="rr-card anim-slide"
        style={{
          maxWidth: 480, width: '92%',
          background: 'linear-gradient(180deg, rgba(45, 30, 20, 0.97), rgba(30, 20, 14, 0.98))',
          borderColor: def.color, borderWidth: 2,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header — v0.44.6 FIX MOBILE: nome do torneio com min-w-0 + truncate;
            o X ficava empurrado para fora do card em telas estreitas (invisível). */}
        <div className="flex items-center justify-between gap-2 px-4 py-3" style={{ background: `${def.color}20`, borderBottom: `2px solid ${def.color}` }}>
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="shrink-0" style={{ width: 40, height: 40, borderRadius: 6, background: `${def.color}25`, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${def.color}` }}>
              <i className={`fas ${def.icon} text-xl`} style={{ color: def.color }}></i>
            </div>
            <div className="min-w-0">
              <h3 className="rr-font-cinzel text-base font-bold truncate" style={{ color: def.color }}>{def.name}</h3>
              <div className="text-xs truncate" style={{ color: 'var(--rr-m)' }}>Dia {tournament.eventDay}{tournament.daysUntilEvent > 0 ? ` (em ${tournament.daysUntilEvent}d)` : ' — HOJE'}</div>
            </div>
          </div>
          <button className="rr-btn rr-btn-sm shrink-0" onClick={onClose}><i className="fas fa-xmark"></i></button>
        </div>

        {/* Conteúdo */}
        <div className="p-4 rr-scroll-styled" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
          <p className="text-xs mb-3" style={{ color: 'var(--rr-m)' }}>{def.description}</p>

          {/* Info do torneio */}
          <div className="rr-card mb-3" style={{ padding: 10, borderColor: `${def.color}40` }}>
            <div className="flex flex-wrap gap-3 text-xs">
              <span style={{ color: 'var(--rr-al)' }}><i className="fas fa-users mr-1" style={{ color: def.color }}></i>{def.participants} participantes</span>
              <span style={{ color: 'var(--rr-al)' }}><i className="fas fa-shield-halved mr-1" style={{ color: def.color }}></i>Rank mín: {def.minRank}</span>
              <span style={{ color: def.isSpecial ? '#e74c3c' : 'var(--rr-al)' }}>
                <i className="fas fa-ticket mr-1" style={{ color: def.isSpecial ? '#e74c3c' : '#daa520' }}></i>
                Custo: <b>{def.entryCost.label}</b>
              </span>
            </div>
          </div>

          {/* Recompensas explicadas */}
          <div className="text-xs font-semibold mb-2" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-trophy mr-1" style={{ color: '#daa520' }}></i>Recompensas
          </div>
          <div className="flex flex-col gap-2 mb-3">
            {/* 1º lugar */}
            <RewardRow placement={1} rewards={rewards1st} highlight />
            {/* 2º lugar */}
            <RewardRow placement={2} rewards={rewards2nd} />
            {/* 3º lugar */}
            <RewardRow placement={3} rewards={rewards3rd} />
          </div>

          {/* Legenda de termos — v0.44.8: rótulos alinhados ao padrão de moedas */}
          <div className="text-xs mb-3" style={{ color: 'var(--rr-m)', background: 'rgba(0,0,0,0.2)', padding: 8, borderRadius: 4 }}>
            <i className="fas fa-info-circle mr-1" style={{ color: '#5dade2' }}></i>
            <b>TK</b> = Tokens da Guilda (usados em missões e receitas) · <b>PR</b> = Pontos de Rank (sobe seu rank na guilda) · <b>g</b> = ouro
          </div>
        </div>

        {/* Footer: botão de inscrição */}
        <div className="px-4 py-3" style={{ borderTop: '1px solid rgba(218,165,32,0.3)' }}>
          {registered ? (
            <div className="text-center text-sm font-bold" style={{ color: '#2ecc71' }}>
              <i className="fas fa-check-circle mr-1"></i>Você está inscrito!
            </div>
          ) : tournament.registrationOpen ? (
            <button
              className="rr-btn w-full"
              disabled={!monster || !canAfford}
              onClick={() => onRegister(tournament)}
              style={(!monster || !canAfford) ? BUY_DISABLED_STYLE : entryCostButtonStyle(def.entryCost.type)}
            >
              <i className="fas fa-pen-to-square mr-2"></i>
              Inscrever — {def.entryCost.label}
            </button>
          ) : (
            <div className="text-center text-xs" style={{ color: 'var(--rr-m)' }}>
              <i className="fas fa-clock mr-1"></i>
              {tournament.daysUntilRegistration > 0 ? `Inscrições abrem em ${tournament.daysUntilRegistration} dia(s)` : 'Inscrições encerradas'}
            </div>
          )}
          {!canAfford && !registered && tournament.registrationOpen && (
            <div className="text-center text-xs mt-1" style={{ color: '#e74c3c' }}>
              <i className="fas fa-exclamation-triangle mr-1"></i>
              Você não tem recursos suficientes para se inscrever.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// v0.44.8: rótulos explícitos no padrão de moedas — TK em maiúsculo (alinhado à legenda).
function RewardRow({ placement, rewards, highlight }: { placement: number; rewards: any; highlight?: boolean }) {
  const medal = placement === 1 ? '🥇' : placement === 2 ? '🥈' : '🥉';
  const color = placement === 1 ? '#daa520' : placement === 2 ? '#c0c0c0' : '#cd7f32';
  return (
    <div className="rr-card flex items-center gap-2" style={{ padding: 8, borderColor: `${color}40`, background: highlight ? `${color}10` : 'transparent' }}>
      <span className="text-lg">{medal}</span>
      <div className="flex-1 flex flex-wrap gap-2 text-xs">
        <span style={{ color: '#daa520' }}><i className="fas fa-coins mr-1"></i>{rewards.gold}g</span>
        {rewards.guildTokens > 0 && <span style={{ color: '#9b59b6' }}><i className="fas fa-gem mr-1"></i>{rewards.guildTokens} TK</span>}
        {rewards.pr && <span style={{ color: '#fff' }}><i className="fas fa-star mr-1"></i>{rewards.pr} PR</span>}
        {rewards.items.map((it: any, i: number) => (
          <span key={i} style={{ color: 'var(--rr-m)' }}><i className={`fas ${getItemDef(it.itemId)?.icon || 'fa-box'} mr-1`} style={{ color: getItemDef(it.itemId)?.color || '#888' }}></i>{it.quantity}x {getItemDef(it.itemId)?.name || it.itemId}</span>
        ))}
      </div>
    </div>
  );
}

// =============================================================================
// v0.39: ResultsPanel — recompensas pendentes (resgate via botão)
// =============================================================================

function ResultsPanel({ gs, onMutate, addToast, setTick }: {
  gs: any;
  onMutate: () => void;
  addToast: (msg: string, type?: 'info' | 'success' | 'danger' | 'gold') => void;
  setTick: (fn: (t: number) => number) => void;
}) {
  const col = gs.coliseum;
  const currentDay = gs.day;
  const pending = (col?.pendingRewards || []).filter((r: any) => !r.claimed && currentDay - r.eventDay <= 7);
  const expired = (col?.pendingRewards || []).filter((r: any) => !r.claimed && currentDay - r.eventDay > 7);

  const handleClaim = (idx: number) => {
    // Encontra o índice real no array pendingRewards
    const realIdx = col.pendingRewards.findIndex((r: any, i: number) => i === idx && !r.claimed);
    if (realIdx < 0) return;
    const r = claimPendingReward(gs, realIdx);
    addToast(r.message, r.toastType || 'info');
    if (r.ok) SFX.achievement();
    else SFX.error();
    onMutate();
    setTick((t) => t + 1);
  };

  return (
    <div>
      <div className="text-sm font-semibold mb-2" style={{ color: 'var(--rr-al)' }}>
        <i className="fas fa-gift mr-2" style={{ color: '#ff6b35' }}></i>
        Recompensas Pendentes
      </div>
      <div className="text-xs mb-3" style={{ color: 'var(--rr-m)' }}>
        Resgate suas recompensas de torneios finalizados. Você tem até 7 dias após o evento.
      </div>
      {pending.length === 0 && expired.length === 0 && (
        <div className="text-center py-4 text-xs" style={{ color: 'var(--rr-m)' }}>
          Nenhuma recompensa pendente.
        </div>
      )}
      <div className="flex flex-col gap-2">
        {pending.map((r: any, i: number) => {
          const def = TOURNAMENT_DEFS[r.type as TournamentType];
          const daysLeft = 7 - (currentDay - r.eventDay);
          return (
            <div key={i} className="rr-card" style={{ padding: 10, borderColor: `${def.color}40` }}>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <i className={`fas ${def.icon}`} style={{ color: def.color }}></i>
                  <div>
                    <div className="font-semibold text-sm" style={{ color: '#fff' }}>{def.name}</div>
                    <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
                      Dia {r.eventDay} · Colocação: <b style={{ color: r.placement === 1 ? '#daa520' : '#fff' }}>{r.placement}º</b>
                    </div>
                  </div>
                </div>
                <span className="text-xs px-2 py-1 rounded" style={{ background: daysLeft <= 2 ? 'rgba(231,76,60,0.2)' : 'rgba(218,165,32,0.15)', color: daysLeft <= 2 ? '#e74c3c' : '#daa520' }}>
                  Expira em {daysLeft}d
                </span>
              </div>
              {/* v0.44.8: ícones de moedas padrão — TK (gema) e PR (estrela branca) */}
              <div className="flex flex-wrap gap-2 text-xs mb-2" style={{ color: 'var(--rr-m)' }}>
                <span style={{ color: '#daa520' }}><i className="fas fa-coins mr-1"></i>{r.rewards.gold}g</span>
                {r.rewards.guildTokens > 0 && <span style={{ color: '#9b59b6' }}><i className="fas fa-gem mr-1"></i>{r.rewards.guildTokens} TK</span>}
                {r.rewards.pr && <span style={{ color: '#fff' }}><i className="fas fa-star mr-1"></i>{r.rewards.pr} PR</span>}
                {r.rewards.items.map((it: any, j: number) => (
                  <span key={j}><i className={`fas ${getItemDef(it.itemId)?.icon || 'fa-box'} mr-1`} style={{ color: getItemDef(it.itemId)?.color || '#888' }}></i>{it.quantity}x {getItemDef(it.itemId)?.name || it.itemId}</span>
                ))}
              </div>
              <button
                className="rr-btn rr-btn-sm w-full"
                onClick={() => handleClaim(col.pendingRewards.indexOf(r))}
                style={{ background: 'linear-gradient(135deg, #daa520, #b8860b)', borderColor: '#daa520' }}
              >
                <i className="fas fa-hand-holding-dollar mr-1"></i>Resgatar Recompensa
              </button>
            </div>
          );
        })}
        {expired.length > 0 && (
          <div className="text-center py-2 text-xs" style={{ color: '#e74c3c' }}>
            <i className="fas fa-times-circle mr-1"></i>{expired.length} recompensa(s) expirada(s) (mais de 7 dias).
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// v0.39: RegistrationPanel — agora lista "Torneios Inscritos" (não inscrições abertas)
//   Mostra apenas torneios onde o jogador já está inscrito (registrado).
// =============================================================================

// v0.44.8: prop `monster` removida — o card "Seu monstro" e o aviso de monstro
//   ausente agora vivem na barra fixa acima das abas (componente ColiseumModal).
function RegistrationPanel({ openRegs, onRegister, gs }: {
  openRegs: ScheduledTournament[];
  onRegister: (t: ScheduledTournament) => void;
  gs: any;
}) {
  // v0.39: Lista apenas torneios onde o jogador já está inscrito
  const col = gs.coliseum;
  const currentDay = gs.day;
  const registeredTournaments: ScheduledTournament[] = [];
  if (col?.registrations) {
    for (const [key, reg] of Object.entries(col.registrations)) {
      if (!(reg as any).registered) continue;
      const [type, eventDayStr] = key.split('_');
      const eventDay = parseInt(eventDayStr);
      // Encontra o tournament no calendar ou cria a partir da def
      const def = TOURNAMENT_DEFS[type as TournamentType];
      if (!def) continue;
      const calendarMatch = openRegs.find((t) => t.type === type && t.eventDay === eventDay);
      if (calendarMatch) {
        registeredTournaments.push(calendarMatch);
      } else {
        // Cria um ScheduledTournament sintético para torneios já inscritos
        registeredTournaments.push({
          type: type as TournamentType,
          def,
          eventDay,
          eventWeek: Math.floor(eventDay / 7),
          registrationOpenDay: eventDay - def.registrationWeeks * 7,
          registrationOpen: false,
          isToday: eventDay === currentDay,
          daysUntilEvent: eventDay - currentDay,
          daysUntilRegistration: -1,
          status: eventDay < currentDay ? 'past' : eventDay === currentDay ? 'today' : 'announced',
        });
      }
    }
  }
  // Ordena por eventDay
  registeredTournaments.sort((a, b) => a.eventDay - b.eventDay);

  return (
    <div>
      <div className="text-sm font-semibold mb-2" style={{ color: 'var(--rr-al)' }}>
        <i className="fas fa-clipboard-list mr-2" style={{ color: '#daa520' }}></i>
        Torneios Inscritos
      </div>
      {/* v0.44.8: card "Seu monstro" + aviso de monstro ausente removidos daqui —
          a barra fixa acima das abas (ColiseumModal) cobre os dois casos. */}
      <div className="flex flex-col gap-2">
        {/* v0.44.8: empty-state em card centralizado (antes era linha de texto inline) */}
        {registeredTournaments.length === 0 && (
          <div className="rr-card text-center" style={{ padding: 16, borderColor: 'var(--rr-br)' }}>
            <i className="fas fa-clipboard-list text-2xl block mb-2" style={{ color: 'var(--rr-br)', opacity: 0.4 }}></i>
            <div className="text-sm" style={{ color: '#fff' }}>Você não está inscrito em nenhum torneio.</div>
            <div className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>Veja a aba Calendário para se inscrever.</div>
          </div>
        )}
        {registeredTournaments.map((t, i) => {
          const def = t.def;
          return (
            <div key={i} className="rr-card" style={{ padding: 12, borderColor: `${def.color}40`, background: t.isToday ? 'rgba(255,107,53,0.06)' : 'rgba(46,204,113,0.05)' }}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <i className={`fas ${def.icon}`} style={{ color: def.color }}></i>
                  <div>
                    <div className="font-semibold text-sm" style={{ color: '#fff' }}>{def.name}</div>
                    <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
                      Dia {t.eventDay} · {def.participants} participantes
                      {t.isToday && <span style={{ color: '#ff6b35', fontWeight: 700 }}> · HOJE!</span>}
                      {t.daysUntilEvent > 0 && <span> · em {t.daysUntilEvent}d</span>}
                    </div>
                  </div>
                </div>
                <span className="text-xs px-2 py-1 rounded" style={{ background: 'rgba(46,204,113,0.2)', color: '#2ecc71' }}>
                  <i className="fas fa-check mr-1"></i>Inscrito
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// =============================================================================
// TournamentPanel — bracket do torneio ativo
// =============================================================================

function TournamentPanel({ activeTournament, playerNextMatch, monster, onStartBattle, onForfeit, gs }: {
  activeTournament: any;
  playerNextMatch: any;
  monster: Monster | null;
  onStartBattle: () => void;
  onForfeit: () => void;
  gs: any;
}) {
  const bracket = activeTournament.bracket;
  const def = TOURNAMENT_DEFS[activeTournament.type as TournamentType];
  return (
    <div>
      <div className="text-sm font-semibold mb-2" style={{ color: def.color }}>
        <i className={`fas ${def.icon} mr-2`}></i>
        {def.name} — Dia {activeTournament.eventDay}
      </div>

      {/* Próxima batalha */}
      {playerNextMatch && monster && (
        <div
          className="rr-card mb-3"
          style={{ padding: 14, borderColor: '#ff6b35', background: 'rgba(255,107,53,0.05)' }}
        >
          <div className="text-xs uppercase tracking-widest mb-2" style={{ color: '#ff6b35' }}>
            Próxima Batalha — {getRoundFullName(playerNextMatch.round, bracket.participants)}
          </div>
          <div className="flex items-center justify-center gap-4">
            {/* Player */}
            <div className="text-center">
              <div
                style={{
                  width: 50, height: 50, borderRadius: 6,
                  background: `${EL[monster.element].color}25`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: `2px solid ${EL[monster.element].color}`,
                  margin: '0 auto',
                }}
              >
                <i className={`fas ${EL[monster.element].icon} text-xl`} style={{ color: EL[monster.element].color }}></i>
              </div>
              <div className="text-sm font-bold mt-1" style={{ color: '#fff' }}>{monster.name}</div>
              <div className="text-xs" style={{ color: getMonsterTier(monster).color }}>
                {getMonsterTier(monster).emoji} {getMonsterTier(monster).name}
              </div>
            </div>
            {/* VS */}
            <div className="text-2xl font-bold" style={{ color: '#ff6b35' }}>VS</div>
            {/* Opponent */}
            <div className="text-center">
              <div
                style={{
                  width: 50, height: 50, borderRadius: 6,
                  background: `${EL[playerNextMatch.elementA || playerNextMatch.elementB]?.color || '#888'}25`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: `2px solid ${EL[playerNextMatch.elementA || playerNextMatch.elementB]?.color || '#888'}`,
                  margin: '0 auto',
                }}
              >
                <i className={`fas ${EL[playerNextMatch.elementA || playerNextMatch.elementB]?.icon || 'fa-question'}`} style={{ color: EL[playerNextMatch.elementA || playerNextMatch.elementB]?.color || '#888' }}></i>
              </div>
              <div className="text-sm font-bold mt-1" style={{ color: '#fff' }}>
                {playerNextMatch.nameA === monster.name ? playerNextMatch.nameB : playerNextMatch.nameA}
              </div>
              <div className="text-xs" style={{ color: MONSTER_TIERS.find((t) => t.id === (playerNextMatch.tierA || playerNextMatch.tierB))?.color }}>
                {MONSTER_TIERS.find((t) => t.id === (playerNextMatch.tierA || playerNextMatch.tierB))?.emoji} {MONSTER_TIERS.find((t) => t.id === (playerNextMatch.tierA || playerNextMatch.tierB))?.name}
              </div>
            </div>
          </div>
          <button
            className="rr-btn w-full mt-3"
            onClick={onStartBattle}
            style={{ background: 'linear-gradient(135deg, #a83015, #7a1f0c)', borderColor: '#ff6b35', color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,.8)' }}
          >
            <i className="fas fa-swords mr-2"></i>LUTAR
          </button>
          <button className="rr-btn rr-btn-sm rr-btn-danger w-full mt-1" onClick={onForfeit}>
            <i className="fas fa-flag mr-1"></i>Desistir
          </button>
        </div>
      )}

      {/* Bracket visual */}
      <div className="text-xs font-semibold mb-2" style={{ color: 'var(--rr-al)' }}>Chave do Torneio</div>
      <div className="flex gap-3 overflow-x-auto" style={{ paddingBottom: 8 }}>
        {bracketRoundIds(bracket.participants).map((round) => {
          const roundMatches = bracket.matches.filter((m: any) => m.round === round);
          // v0.44.7: sem matches da bronze (saves antigos) → não renderiza coluna vazia
          if (roundMatches.length === 0) return null;
          const roundName = getRoundName(round, bracket.participants);
          return (
            <div key={round} className="flex flex-col gap-2" style={{ minWidth: 120 }}>
              <div className="text-xs font-bold text-center" style={{ color: '#daa520' }}>{roundName}</div>
              {roundMatches.map((match: any, i: number) => (
                <div
                  key={i}
                  className="rr-card"
                  style={{
                    padding: 6,
                    borderColor: match.isPlayerMatch ? '#ff6b35' : 'var(--rr-br)',
                    background: match.isPlayerMatch ? 'rgba(255,107,53,0.08)' : 'transparent',
                    opacity: match.played || (match.nameA && match.nameB) ? 1 : 0.4,
                  }}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: match.winner === match.participantA ? '#2ecc71' : 'var(--rr-m)' }}>
                      {match.nameA || 'TBD'}
                    </span>
                    {match.played && <i className="fas fa-check" style={{ color: '#2ecc71', fontSize: 9 }}></i>}
                  </div>
                  <div className="flex items-center justify-between text-xs mt-0.5">
                    <span style={{ color: match.winner === match.participantB ? '#2ecc71' : 'var(--rr-m)' }}>
                      {match.nameB || 'TBD'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {/* Recompensas por colocação — v0.44.8: agora com os ícones de moedas via
          RewardRow (mesmo padrão do modal de detalhes), incluindo PR e itens. */}
      <div className="mt-3 text-xs" style={{ color: 'var(--rr-m)' }}>
        <b style={{ color: '#daa520' }}>Recompensas:</b>
        <div className="flex flex-col gap-1 mt-1">
          {[1, 2, 3].map((p) => (
            <RewardRow key={p} placement={p} rewards={getTournamentRewards(activeTournament.type, p)} />
          ))}
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// FriendlyPanel — Amistosos (Etapa 2.1)
// =============================================================================
// v0.42: O hook PvP (usePvpBattle) vem via PROPS do RunaRancher — instância única,
//   fonte única de verdade. A detecção de "oponente entrou" (início da batalha) e
//   a aplicação do recorde POR MONSTRO AGORA ACONTECEM NO RunaRancher (efeitos de
//   nível raiz), corrigindo:
//     - o recorde nunca era aplicado (o painel desmonta quando a batalha começa)
//     - a sessão se perdia ao fechar o modal / no refresh da página
// v0.46: sem aposta — só vitórias/derrotas do MONSTRO ATIVO.
// =============================================================================

function FriendlyPanel({ gs, monster, onMutate, addToast, pvp }: {
  gs: any;
  monster: Monster | null;
  onMutate: () => void;
  addToast: (msg: string, type?: 'info' | 'success' | 'danger' | 'gold') => void;
  pvp?: UsePvpBattleResult;
}) {
  const [joinSessionId, setJoinSessionId] = useState<string>('');
  const [authWarning, setAuthWarning] = useState<boolean>(false);

  // v0.42: estado de autenticação via CONTEXTO (AuthProvider do layout) — reativo
  //   a login/logout, sem setState-dentro-de-efeito (regra set-state-in-effect).
  const { user: authUser } = useAuth();
  const isAuthed = !!authUser;

  // v0.40.6: Busca lobby ao montar e atualiza a cada 10s (apenas quando não há sessão ativa)
  useEffect(() => {
    if (pvp && isAuthed && !pvp.session) {
      pvp.fetchLobby();
      const interval = setInterval(() => pvp.fetchLobby(), 10000);
      return () => clearInterval(interval);
    }
  }, [isAuthed, pvp]);

  // v0.40.8: Pré-visualização da sessão (modal de confirmação antes de ingressar)
  const [previewSession, setPreviewSession] = useState<{
    code: string;
    hostName: string;
    hostRank: string;
    hostRankColor: string;
    hostMonster: PvpMonsterSnapshot;
    rankDiff: boolean;
  } | null>(null);

  // v0.42: sem hook no RunaRancher → o painel não renderiza nada de PvP.
  // (depois de TODOS os hooks — respeita a ordem de chamadas)
  if (!pvp) {
    return (
      <div className="rr-card" style={{ padding: 10, borderColor: '#e74c3c' }}>
        <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
          <i className="fas fa-plug-circle-xmark mr-1" style={{ color: '#e74c3c' }}></i>
          Duelos online indisponíveis nesta tela.
        </div>
      </div>
    );
  }

  // Helper: cria snapshot do monstro para enviar ao servidor (usa monsterToPvpSnapshot)
  const createMonsterSnapshot = (m: Monster): PvpMonsterSnapshot => monsterToPvpSnapshot(m);

  const handleCreateSession = async () => {
    if (!monster) { addToast('Você precisa de um monstro ativo.', 'danger'); return; }
    if (!isAuthed) { setAuthWarning(true); addToast('Conecte sua conta para jogar online.', 'danger'); return; }
    const snapshot = createMonsterSnapshot(monster);
    // v0.45: defs compartilhadas — incluem a Ultimate Instável (unstableSkill)
    const skillDefs = createPvpSkillDefs(monster);
    const result = await pvp.createSession(snapshot, skillDefs);
    if (result.ok) {
      addToast(`Sessão criada: ${pvp.session?.code}. Compartilhe com seu oponente!`, 'gold');
      SFX.achievement();
    } else {
      addToast(result.error || 'Erro ao criar sessão.', 'danger');
    }
    onMutate();
  };

  // Busca os dados da sessão para pré-visualização (sem entrar)
  const handlePreviewSession = async (code: string) => {
    if (!monster) { addToast('Você precisa de um monstro ativo.', 'danger'); return; }
    if (!isAuthed) { setAuthWarning(true); addToast('Conecte sua conta para jogar online.', 'danger'); return; }
    if (code.length < 4) { addToast('Session ID inválido.', 'danger'); return; }
    try {
      const res = await authFetch(`/api/pvp/preview?code=${code.toUpperCase()}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        addToast(data.error || 'Sessão não encontrada.', 'danger');
        return;
      }
      const data = await res.json();
      // Verifica diferença de rank
      const myRank = getRankForPR(gs.guild?.reputation || 0);
      const rankDiff = data.hostRankIdx !== GUILD_RANKS.findIndex((r) => r.id === myRank.id);
      setPreviewSession({
        code: data.code,
        hostName: data.hostName,
        hostRank: data.hostRankName,
        hostRankColor: data.hostRankColor,
        hostMonster: data.monster,
        rankDiff,
      });
    } catch (e) {
      // v0.43: loga a causa real no console — antes a exceção era engolida e o
      //   jogador só via "Erro ao buscar dados da sessão." sem detalhe.
      console.error('[PVP preview]', e);
      addToast('Erro ao buscar dados da sessão.', 'danger');
    }
  };

  // Confirma ingresso na sessão (após pré-visualização)
  const handleConfirmJoin = async () => {
    if (!monster || !previewSession) return;
    const snapshot = createMonsterSnapshot(monster);
    const result = await pvp.joinSession(previewSession.code, snapshot);
    if (result.ok) {
      addToast(`Conectado à sessão ${previewSession.code}!`, 'success');
      SFX.click();
    } else {
      addToast(result.error || 'Erro ao entrar na sessão.', 'danger');
    }
    setPreviewSession(null);
    onMutate();
  };

  const handleJoinSession = async (code?: string) => {
    // v0.43: blindagem — onClick={fn} passaria o MouseEvent como 1º argumento;
    //   só aceita string válida, senão usa o campo joinSessionId.
    const target = (typeof code === 'string' && code.length >= 4 ? code : undefined) || joinSessionId;
    await handlePreviewSession(target);
  };

  const handleCancel = async () => {
    const result = await pvp.cancelSession();
    if (result.ok) {
      addToast('Sessão encerrada.', 'info');
    } else {
      addToast(result.error || 'Erro ao encerrar.', 'danger');
    }
    onMutate();
  };

  // ===== Ação de batalha =====
  const handleAction = async (action: 'attack' | 'magic' | 'defend' | 'flee' | 'skill', skillId?: string) => {
    SFX.click();
    const result = await pvp.sendAction({ type: action, skillId });
    if (!result.ok) {
      addToast(result.error || 'Erro ao enviar ação.', 'danger');
    }
    onMutate();
  };

  // ===== UI: Sessão em andamento (waiting ou finished — active é tratado pela BattleScreen) =====
  if (pvp.session) {
    const s = pvp.session;
    const state = s.state;
    const isWaiting = s.status === 'waiting';
    const isActive = s.status === 'active';
    const isFinished = s.status === 'finished';

    // v0.44.7 (fix): quando a batalha está ativa, NUNCA mais retorna null —
    //   na v0.44.4, se o startPvpBattle falhava (deadlock do guard), o painel
    //   virava nada: o jogador ficava sem interface, sem cancelar e sem entrar.
    //   Agora mostra um cartão de "batalha em andamento" com botão de desistir.
    if (isActive) {
      return (
        <div>
          <div className="text-sm font-semibold mb-2" style={{ color: '#daa520' }}>
            <i className="fas fa-handshake mr-2"></i>
            Sessão de Amistoso
          </div>
          <div className="rr-card mb-3" style={{ padding: 12, borderColor: '#2ecc71', textAlign: 'center' }}>
            <div className="text-xl font-bold" style={{ color: '#2ecc71', letterSpacing: 4 }}>{s.code}</div>
            <div className="text-xs mt-2" style={{ color: 'var(--rr-m)' }}>
              <i className="fas fa-crosshairs mr-1"></i>
              Batalha em andamento — o duelo roda na tela de combate.
            </div>
            {s.opponentName && <div className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>vs {s.opponentName}</div>}
          </div>
          <button className="rr-btn rr-btn-sm rr-btn-danger w-full" onClick={handleCancel}>
            <i className="fas fa-flag mr-1"></i>Desistir do Duelo
          </button>
        </div>
      );
    }

    return (
      <div>
        <div className="text-sm font-semibold mb-2" style={{ color: '#daa520' }}>
          <i className="fas fa-handshake mr-2"></i>
          {isFinished ? 'Resultado do Amistoso' : 'Sessão de Amistoso'}
        </div>

        {/* Código da sessão + status */}
        <div className="rr-card mb-3" style={{ padding: 12, borderColor: isWaiting ? '#2ecc71' : '#daa520', textAlign: 'center' }}>
          <div className="text-xs" style={{ color: 'var(--rr-m)' }}>Session ID:</div>
          <div className="text-2xl font-bold mt-1" style={{ color: '#2ecc71', letterSpacing: 4 }}>{s.code}</div>
          <div className="text-xs mt-1" style={{ color: isWaiting ? '#2ecc71' : 'var(--rr-m)' }}>
            <i className="fas fa-circle mr-1" style={{ color: isWaiting ? '#2ecc71' : '#888' }}></i>
            {isWaiting && 'Aguardando oponente...'}
            {/* v0.44.7: winner null (abandonada/GC) não é derrota — sessão encerrada sem resultado */}
            {isFinished && (s.winner == null
              ? 'Sessão encerrada sem resultado.'
              : s.winner === (s.isHost ? 'A' : 'B') ? 'Você venceu!' : 'Você perdeu.')}
          </div>
          {s.opponentName && <div className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>vs {s.opponentName}</div>}
        </div>

        {isWaiting && (
          <div className="rr-card mb-3" style={{ padding: 10, textAlign: 'center' }}>
            <i className="fas fa-hourglass-half text-2xl block mb-1" style={{ color: 'var(--rr-br)' }}></i>
            <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
              Compartilhe o código acima com seu oponente.
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--rr-br)' }}>
              A batalha começa automaticamente quando ele entrar.
            </div>
          </div>
        )}

        {/* Botão de encerrar */}
        {!isFinished && (
          <button className="rr-btn rr-btn-sm rr-btn-danger w-full" onClick={handleCancel}>
            <i className="fas fa-xmark mr-1"></i>Cancelar Sessão
          </button>
        )}
        {isFinished && (
          <button className="rr-btn w-full" onClick={() => { pvp.cancelSession(); onMutate(); }} style={{ borderColor: '#daa520', color: '#f0c040' }}>
            <i className="fas fa-check mr-1"></i>Fechar
          </button>
        )}
      </div>
    );
  }

  // ===== UI: Menu inicial (criar/entrar) =====
  return (
    <div>
      <div className="text-sm font-semibold mb-2" style={{ color: '#daa520' }}>
        <i className="fas fa-handshake mr-2"></i>
        Amistoso — Duelo 1x1
      </div>
      <div className="text-xs mb-3" style={{ color: 'var(--rr-m)' }}>
        Desafie outro rancheiro para um duelo por turnos. Crie uma sessão ou entre numa existente!
      </div>

      {authWarning && !isAuthed && (
        <div className="rr-card mb-3" style={{ padding: 10, borderColor: '#e74c3c', background: 'rgba(231,76,60,0.08)' }}>
          <div className="text-xs" style={{ color: '#e74c3c' }}>
            <i className="fas fa-exclamation-triangle mr-1"></i>
            Você precisa conectar sua conta (botão "Conectar" no menu) para jogar amistosos online.
          </div>
        </div>
      )}

      {monster && (() => {
        const rank = getRankForPR(gs.guild?.reputation || 0);
        const points = getMonsterStatPoints(monster);
        return (
          <div className="rr-card mb-3" style={{ padding: 10, borderColor: '#daa520' }}>
            <div className="flex items-center gap-2 flex-wrap">
              <i className={`fas ${EL[monster.element].icon}`} style={{ color: EL[monster.element].color }}></i>
              <span className="font-bold text-sm" style={{ color: '#fff' }}>{monster.name}</span>
              <span className="text-xs" style={{ color: getMonsterTier(monster).color }}>
                {getMonsterTier(monster).emoji} {getMonsterTier(monster).name}
              </span>
              <span className="text-xs" style={{ color: 'var(--rr-m)' }}>· Nv.{monster.level}</span>
              <span className="text-xs" style={{ color: rank.color }}>
                <i className={`fas ${rank.icon} mr-0.5`}></i>{rank.name}
              </span>
              <span className="text-xs" style={{ color: '#5dade2' }}>{points} pts</span>
            </div>
          </div>
        );
      })()}

      {/* v0.46: Criar/Entrar (sem aposta — o card mantém o padrão visual do painel) */}
      <div className="rr-card mb-3" style={{ padding: 12, borderColor: '#daa520' }}>
        <div className="grid grid-cols-2 gap-2">
          {/* Criar sessão */}
          <button
            className="rr-btn"
            disabled={!monster || pvp.loading}
            onClick={handleCreateSession}
            style={{
              opacity: (monster && !pvp.loading) ? 1 : 0.4,
              background: 'linear-gradient(135deg, #2ecc71, #27ae60)',
              borderColor: '#2ecc71',
            }}
          >
            <i className="fas fa-plus mr-1"></i>{pvp.loading ? 'Criando...' : 'Criar Sessão'}
          </button>
          {/* Entrar por ID */}
          <div className="flex gap-1">
            <input
              type="text"
              style={{
                padding: '4px 8px', background: 'rgba(0,0,0,0.4)', border: '1px solid var(--rr-br)',
                borderRadius: 4, color: '#fff', fontSize: 12, textAlign: 'center', letterSpacing: 1,
                flex: 1, minWidth: 0,
              }}
              placeholder="ID"
              maxLength={6}
              value={joinSessionId}
              onChange={(e) => setJoinSessionId(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                // v0.43: Enter no campo ID também conecta (mesma rota do botão)
                if (e.key === 'Enter' && joinSessionId.length >= 4) {
                  handleJoinSession(joinSessionId);
                }
              }}
            />
            <button
              className="rr-btn rr-btn-sm"
              disabled={!monster || joinSessionId.length < 4 || pvp.loading}
              onClick={() => handleJoinSession(joinSessionId)}
              title="Conectar à sessão pelo ID"
              style={{
                opacity: (monster && joinSessionId.length >= 4 && !pvp.loading) ? 1 : 0.4,
                background: 'linear-gradient(135deg, #5dade2, #3498db)',
                borderColor: '#5dade2',
              }}
            >
              <i className="fas fa-sign-in-alt"></i>
            </button>
          </div>
        </div>
      </div>

      {/* v0.40.6: Lobby — sessões abertas */}
      {isAuthed && pvp.lobby.length > 0 && (
        <div className="rr-card mb-3" style={{ padding: 10, borderColor: '#5dade2' }}>
          <div className="text-xs font-semibold mb-2" style={{ color: '#5dade2' }}>
            <i className="fas fa-list mr-1"></i>Sessões Abertas ({pvp.lobby.length})
          </div>
          <div className="flex flex-col gap-1" style={{ maxHeight: 120, overflowY: 'auto' }}>
            {pvp.lobby.map((s) => (
              <button
                key={s.code}
                className="rr-card flex items-center justify-between"
                style={{ padding: '4px 8px', borderColor: '#5dade240', cursor: 'pointer', fontSize: 11 }}
                onClick={() => { setJoinSessionId(s.code); }}
                title={`Entrar na sessão de ${s.hostName}`}
              >
                <span style={{ color: '#fff' }}>{s.hostName}</span>
                <span style={{ color: '#5dade2', letterSpacing: 2 }}>{s.code}</span>
              </button>
            ))}
          </div>
          <div className="text-xs mt-1 text-center" style={{ color: 'var(--rr-br)' }}>
            Clique em uma sessão para preencher o ID, depois clique em Conectar.
          </div>
        </div>
      )}

      {pvp.error && (
        <div className="rr-card mb-3" style={{ padding: 8, borderColor: '#e74c3c' }}>
          <div className="text-xs" style={{ color: '#e74c3c' }}>
            <i className="fas fa-exclamation-circle mr-1"></i>{pvp.error}
          </div>
        </div>
      )}

      {/* v0.46: Recorde de amistosos POR MONSTRO (o monstro ativo carrega o próprio
          histórico — substitui as estatísticas globais + aposta removidas) */}
      {monster ? (
        <div>
          <div className="text-xs font-semibold mb-1 mt-3" style={{ color: '#daa520' }}>
            <i className="fas fa-scroll mr-1"></i>Recorde de {monster.name}:
          </div>
          <div className="grid grid-cols-2 gap-2">
            <StatBox label="Vitórias" value={monster.pvpWins || 0} color="#2ecc71" icon="fa-trophy" />
            <StatBox label="Derrotas" value={monster.pvpLosses || 0} color="#e74c3c" icon="fa-skull" />
          </div>
        </div>
      ) : (
        <div className="text-xs mt-3" style={{ color: 'var(--rr-m)' }}>
          <i className="fas fa-paw mr-1"></i>Sem monstro ativo — invoque um monstro para duelar.
        </div>
      )}

      {/* v0.40.8: Modal de confirmação com dados do inimigo + aviso de rank */}
      {previewSession && (() => {
        const pm = previewSession.hostMonster;
        const pmPoints = pm ? pm.attack + pm.defense + pm.speed + pm.magic + Math.floor(pm.maxHp / 10) : 0;
        return (
          <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 160 }} onClick={() => setPreviewSession(null)}>
            <div
              className="rr-card anim-slide"
              style={{ maxWidth: 440, width: '92%', borderColor: previewSession.rankDiff ? '#f1c40f' : '#5dade2', borderWidth: 2 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3" style={{ background: '#5dade220', borderBottom: '2px solid #5dade2' }}>
                <h3 className="rr-font-cinzel text-base font-bold" style={{ color: '#5dade2' }}>
                  <i className="fas fa-handshake mr-2"></i>Ingressar no Amistoso
                </h3>
                <button className="rr-btn rr-btn-sm" onClick={() => setPreviewSession(null)}><i className="fas fa-xmark"></i></button>
              </div>
              <div className="p-4">
                {/* Aviso de diferença de rank */}
                {previewSession.rankDiff && (
                  <div className="rr-card mb-3" style={{ padding: 8, borderColor: '#f1c40f', background: 'rgba(241,196,15,0.1)' }}>
                    <div className="text-xs" style={{ color: '#f1c40f' }}>
                      <i className="fas fa-exclamation-triangle mr-1"></i>
                      Aviso: você e o oponente têm ranks diferentes. O combate pode ser desequilibrado.
                    </div>
                  </div>
                )}
                {/* Dados do oponente */}
                <div className="rr-card mb-3" style={{ padding: 10, borderColor: '#e74c3c40' }}>
                  <div className="text-xs font-semibold mb-2" style={{ color: '#e74c3c' }}>
                    <i className="fas fa-user mr-1"></i>Oponente
                  </div>
                  <div className="text-sm font-bold" style={{ color: '#fff' }}>{previewSession.hostName}</div>
                  <div className="text-xs mt-1 flex items-center gap-2 flex-wrap">
                    <span style={{ color: previewSession.hostRankColor }}>
                      <i className="fas fa-shield-halved mr-1"></i>{previewSession.hostRank}
                    </span>
                    {pm && (
                      <>
                        <span style={{ color: EL[pm.element as keyof typeof EL]?.color }}>
                          <i className={`fas ${EL[pm.element as keyof typeof EL]?.icon} mr-1`}></i>{pm.name} (Nv.{pm.level})
                        </span>
                        <span style={{ color: '#5dade2' }}>{pmPoints} pts</span>
                      </>
                    )}
                  </div>
                </div>
                {/* Código */}
                <div className="text-xs mb-3 text-center" style={{ color: 'var(--rr-m)' }}>
                  Sessão: <b style={{ letterSpacing: 2 }}>{previewSession.code}</b>
                </div>
              </div>
              <div className="flex gap-2 px-4 pb-4">
                <button className="rr-btn flex-1" onClick={() => setPreviewSession(null)} style={{ borderColor: 'var(--rr-br)' }}>
                  <i className="fas fa-xmark mr-1"></i>Cancelar
                </button>
                <button
                  className="rr-btn flex-1"
                  onClick={handleConfirmJoin}
                  style={{ background: 'linear-gradient(135deg, #5dade2, #3498db)', borderColor: '#5dade2' }}
                >
                  <i className="fas fa-sign-in-alt mr-1"></i>Ingressar
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

function StatBox({ label, value, color, icon }: { label: string; value: number; color: string; icon: string }) {
  return (
    <div className="rr-card text-center" style={{ padding: 8, borderColor: `${color}40` }}>
      <i className={`fas ${icon} text-sm`} style={{ color }}></i>
      <div className="text-base font-bold mt-0.5" style={{ color: '#fff' }}>{value}</div>
      <div className="text-xs" style={{ color: 'var(--rr-m)' }}>{label}</div>
    </div>
  );
}

// =============================================================================
// TournamentLiveModal — Placar do Torneio (modal estilo RPG clássico)
// =============================================================================
// Modal SEPARADO do ColiseumModal. Mostra o bracket do torneio ao vivo.
// v0.35.4: Agora é um MODAL (não full-screen) — mais legível e nos padrões do jogo.
// Layout:
//   - Esquerda: bracket vertical com chips de participantes (seed + nome).
//   - Direita: tabela de resultados (participantes vs rounds, com O/X/.).
//   - Base: painel de diálogo com resultado + botões (LUTAR, ITENS, ASSISTIR, FINALIZAR).
// =============================================================================

export function TournamentLiveModal({ gsRef, onMutate, onStartNextBattle, onOpenInventory, onGoRanch, onClose, addToast }: {
  gsRef: React.MutableRefObject<any>;
  onMutate: () => void;
  onStartNextBattle: () => void;
  onOpenInventory?: () => void;
  onGoRanch?: () => void;
  onClose: () => void;
  addToast: (msg: string, type?: 'info' | 'success' | 'danger' | 'gold') => void;
}) {
  const gs = gsRef.current;
  const col = gs.coliseum;
  const activeTournament = col?.activeTournament;
  const [spectated, setSpectated] = useState(false);
  const [, setTick] = useState(0);
  // v0.36.2: Estado dos fogos de comemoração (mostra ao vencer o torneio)
  const [showFireworks, setShowFireworks] = useState(false);

  // v0.36.2: Dispara fogos ao detectar vitória do torneio (antes do return condicional)
  const _isChampion = activeTournament?.bracket?.playerPlacement === 1 && activeTournament?.bracket?.finished;
  useEffect(() => {
    if (_isChampion && !showFireworks) {
      setShowFireworks(true);
      SFX.achievement();
      // v0.37: Dispara fogos pixel art profissionais via pixelEffects
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      pixelEffects.spawn('fireworkBurst', { x: cx - 80, y: cy - 20, seed: 1, scale: 1.5 });
      setTimeout(() => pixelEffects.spawn('fireworkBurst', { x: cx + 80, y: cy - 40, seed: 2, scale: 1.3, palette: ['#ff6b35', '#ffc23d', '#fff3a6', '#ffffff'] }), 400);
      setTimeout(() => pixelEffects.spawn('confetti', { x: cx, y: cy - 100, seed: 3, scale: 1.2 }), 200);
      setTimeout(() => pixelEffects.spawn('fireworkBurst', { x: cx, y: cy - 60, seed: 4, scale: 1.8, palette: ['#9b59b6', '#ff86e6', '#ffd2f6', '#ffffff'] }), 800);
      const timer = setTimeout(() => setShowFireworks(false), 5000);
      return () => clearTimeout(timer);
    }
  }, [_isChampion]);

  if (!activeTournament) {
    return null;
  }

  const bracket = activeTournament.bracket;
  const playerEliminated = bracket.playerEliminated;
  // v0.44.7: o resultado da ÚLTIMA BATALHA não deriva mais de playerEliminated.
  //   Quem perde a semi não é eliminado — cai para a disputa de 3º lugar — e o
  //   modal precisa mostrar "Derrota" mesmo com playerEliminated=false.
  const lastMatch = bracket.matches
    .filter((m: any) => m.isPlayerMatch && m.played)
    .sort((a: any, b: any) => b.round - a.round)[0];
  const playerWon = lastMatch ? lastMatch.winner === bracket.playerParticipantIdx : !playerEliminated;
  const playerPlacement = bracket.playerPlacement;
  const nextMatch = getPlayerNextMatch(gs);
  const isTournamentFinished = bracket.finished;
  const isChampion = playerPlacement === 1;

  const lastRound = lastMatch?.round ?? 0;
  const roundName = getRoundFullName(lastRound, bracket.participants);

  const handleSpectate = () => {
    const result = simulateRestOfTournament(gs);
    setSpectated(true);
    if (result) {
      addToast(`${result.winnerName} venceu o torneio!`, 'gold');
    }
    onMutate();
    setTick((t) => t + 1);
  };

  const handleContinue = () => {
    // Captura a colocação antes de finalizar (finishTournament limpa activeTournament).
    // Se o jogador teve uma colocação (venceu ou foi eliminado com placement > 0),
    // suas recompensas serão adicionadas a pendingRewards em finalizeTournamentAfterSpectating.
    const placement = bracket?.playerPlacement ?? 0;
    // Finaliza o torneio (distribui recompensas se já não foi feito)
    finalizeTournamentAfterSpectating(gs);
    onMutate();
    // v0.42: Avisa o jogador para resgatar os prêmios na administração.
    // v0.44.7: apenas o PÓDIO tem prêmio — fora do top-3 não há nada para resgatar.
    if (placement > 0 && placement <= 3) {
      addToast('Passe na administração para receber seus prêmios.', 'gold');
    }
    onClose();
  };

  const def = TOURNAMENT_DEFS[activeTournament.type as TournamentType];

  return (
    <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 145 }} onClick={onClose}>
      <div
        className="rr-card anim-slide"
        style={{
          maxWidth: 680, width: '95%', maxHeight: '92vh',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          background: 'linear-gradient(180deg, rgba(45, 30, 20, 0.96), rgba(30, 20, 14, 0.98))',
          borderColor: isChampion ? '#daa520' : playerWon ? '#2ecc71' : '#e74c3c',
          borderWidth: 2,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ===== Header ===== */}
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{
            background: isChampion
              ? 'linear-gradient(90deg, rgba(218,165,32,0.3), rgba(218,165,32,0.05))'
              : playerWon
                ? 'linear-gradient(90deg, rgba(46,204,113,0.2), rgba(46,204,113,0.05))'
                : 'linear-gradient(90deg, rgba(231,76,60,0.2), rgba(231,76,60,0.05))',
            borderBottom: `2px solid ${isChampion ? '#daa520' : playerWon ? '#2ecc71' : '#e74c3c'}`,
          }}
        >
          <div className="flex items-center gap-3">
            <i className={`fas ${isChampion ? 'fa-trophy' : playerWon ? 'fa-check-circle' : 'fa-times-circle'} text-2xl`}
              style={{ color: isChampion ? '#daa520' : playerWon ? '#2ecc71' : '#e74c3c' }}></i>
            <div>
              <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
                {isChampion ? '🏆 CAMPEÃO!' : playerWon ? 'Vitória!' : 'Derrota'}
              </h3>
              <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
                {def.name} · {roundName}
              </div>
            </div>
          </div>
          {!playerEliminated && !isTournamentFinished && (
            <button className="rr-btn rr-btn-sm" style={{ padding: '5px 12px' }} onClick={onClose}>
              <i className="fas fa-xmark mr-1"></i>Fechar
            </button>
          )}
        </div>

        {/* ===== Content ===== */}
        <div style={{ overflowY: 'auto', overflowX: 'hidden', flex: 1, padding: '14px 16px' }} className="rr-scroll-styled">

          {/* Resultado da batalha */}
          <div className="rr-card mb-3" style={{ padding: 12, textAlign: 'center', borderColor: playerWon ? '#2ecc71' : '#e74c3c' }}>
            <div className="text-sm" style={{ color: playerWon ? '#2ecc71' : '#e74c3c', fontWeight: 700 }}>
              {playerWon ? '✓ Você venceu esta batalha!' : '✗ Você foi derrotado!'}
            </div>
            {playerEliminated && (
              <div className="text-lg font-bold mt-1" style={{ color: '#daa520' }}>
                Colocação: {playerPlacement}º
              </div>
            )}
            {isChampion && (
              <div className="text-sm mt-1" style={{ color: 'var(--rr-al)' }}>
                Você conquistou o {def.name}! Recompensas adicionadas ao seu inventário.
              </div>
            )}
          </div>

          {/* Bracket visual — ÁRVORE DE CHAVES com linhas de conexão */}
          <div className="text-xs font-semibold mb-2" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-sitemap mr-1"></i>Chave do Torneio
          </div>
          <div className="overflow-x-auto mb-3" style={{ paddingBottom: 8, display: 'flex', justifyContent: 'center' }}>
            <div style={{ display: 'flex', gap: 28, minWidth: 520, padding: '4px 8px' }}>
              {bracketRoundIds(bracket.participants).map((round) => {
                const roundMatches = bracket.matches.filter((m: any) => m.round === round);
                // v0.44.7: bronze só existe em brackets novos — sem match, sem coluna
                if (roundMatches.length === 0) return null;
                const rName = getRoundName(round, bracket.participants);
                // v0.39: Gaps maiores em rounds avançados para visualização de árvore
                const gapSize = bracketGapSize(round, getTitleRoundCount(bracket.participants));
                return (
                  <div key={round} style={{ display: 'flex', flexDirection: 'column', minWidth: 140 }}>
                    <div className="text-xs font-bold text-center mb-2" style={{ color: '#daa520' }}>{rName}</div>
                    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1, gap: gapSize }}>
                      {roundMatches.map((match: any, i: number) => {
                        const isPlayerA = match.nameA === gs.monster?.name;
                        const isPlayerB = match.nameB === gs.monster?.name;
                        const playerInMatch = isPlayerA || isPlayerB;
                        const playerWonThis = match.played && match.winner === bracket.playerParticipantIdx && playerInMatch;
                        const playerLostThis = match.played && playerInMatch && !playerWonThis;
                        return (
                          <div key={i} style={{ position: 'relative' }}>
                            {/* Linha conectora horizontal da esquerda */}
                            {round > 0 && (
                              <div style={{ position: 'absolute', left: -28, top: '50%', width: 28, height: 2, background: 'rgba(218,165,32,0.4)' }} />
                            )}
                            <div className="rr-card" style={{
                              padding: '5px 8px',
                              borderColor: playerInMatch ? (playerWonThis ? '#2ecc71' : playerLostThis ? '#e74c3c' : '#daa520') : 'var(--rr-br)',
                              background: playerInMatch ? 'rgba(218,165,32,0.08)' : 'transparent',
                              opacity: (match.played || (match.nameA && match.nameB)) ? 1 : 0.35,
                              fontSize: 10,
                              minWidth: 130,
                            }}>
                              <div className="flex items-center justify-between gap-1">
                                <span style={{ color: match.played && match.winner === match.participantA ? '#2ecc71' : 'var(--rr-m)', fontWeight: isPlayerA ? 700 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {match.nameA || 'TBD'} {isPlayerA && '👤'}
                                </span>
                                {match.played && match.winner === match.participantA && <i className="fas fa-check" style={{ color: '#2ecc71', fontSize: 8, flexShrink: 0 }}></i>}
                              </div>
                              <div style={{ height: 1, background: 'rgba(90,74,42,0.3)', margin: '3px 0' }} />
                              <div className="flex items-center justify-between gap-1">
                                <span style={{ color: match.played && match.winner === match.participantB ? '#2ecc71' : 'var(--rr-m)', fontWeight: isPlayerB ? 700 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {match.nameB || 'TBD'} {isPlayerB && '👤'}
                                </span>
                                {match.played && match.winner === match.participantB && <i className="fas fa-check" style={{ color: '#2ecc71', fontSize: 8, flexShrink: 0 }}></i>}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {/* Coluna do Campeão */}
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 100, justifyContent: 'center' }}>
                <div className="text-xs font-bold text-center mb-2" style={{ color: '#daa520' }}>Camp.</div>
                <div style={{ textAlign: 'center', position: 'relative' }}>
                  <div style={{ position: 'absolute', left: -28, top: '50%', width: 28, height: 2, background: 'rgba(218,165,32,0.4)' }} />
                  {(() => {
                    const finalMatch = bracket.matches.find((m: any) => m.round === getTitleRoundCount(bracket.participants) - 1);
                    if (!finalMatch?.played) {
                      return <div className="rr-card" style={{ padding: 8, textAlign: 'center', opacity: 0.3 }}><i className="fas fa-trophy" style={{ color: '#daa520', fontSize: 16 }}></i><div style={{ fontSize: 9, color: 'var(--rr-m)' }}>TBD</div></div>;
                    }
                    const winnerName = finalMatch.winner === finalMatch.participantA ? finalMatch.nameA : finalMatch.nameB;
                    const isPlayer = winnerName === gs.monster?.name;
                    return <div className="rr-card" style={{ padding: 10, textAlign: 'center', borderColor: '#daa520', background: 'rgba(218,165,32,0.12)' }}><i className="fas fa-trophy" style={{ color: '#daa520', fontSize: 18 }}></i><div style={{ fontSize: 10, fontWeight: 700, color: isPlayer ? '#2ecc71' : '#daa520', marginTop: 3 }}>{winnerName} {isPlayer && '👤'}</div></div>;
                  })()}
                </div>
              </div>
            </div>
          </div>

          {/* v0.40.8: Tabela de classificação por pontos (V/X por rodada) */}
          {(() => {
            const participants = activeTournament.participants || [];
            if (participants.length === 0) return null;
            // Calcula V/X de cada participante por rodada
            const standings = participants.map((p: any, pIdx: number) => {
              const actualIdx = participants.findIndex((pp: any) => pp.name === p.name);
              const perRound: ('V' | 'X' | null)[] = [];
              let wins = 0;
              let losses = 0;
              for (let round = 0; round <= getTitleRoundCount(bracket.participants); round++) {
                const match = bracket.matches.find(
                  (m: any) => m.round === round && (m.participantA === actualIdx || m.participantB === actualIdx),
                );
                if (match?.played && match.winner != null) {
                  if (match.winner === actualIdx) { perRound[round] = 'V'; wins++; }
                  else { perRound[round] = 'X'; losses++; }
                } else {
                  perRound[round] = null; // ainda não jogou
                }
              }
              const points = wins * 2; // vitória = 2 pontos
              return { name: p.name, isPlayer: p.isPlayer, perRound, wins, losses, points, eliminated: losses > 0 };
            }).sort((a: any, b: any) => b.points - a.points || b.wins - a.wins);
            return (
              <div className="rr-card mb-3" style={{ padding: 10, borderColor: '#daa52040' }}>
                <div className="text-xs font-semibold mb-2" style={{ color: '#daa520' }}>
                  <i className="fas fa-table-list mr-1"></i>Classificação por Pontos (V = vitória, X = derrota)
                </div>
                <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ color: 'var(--rr-m)' }}>
                      <th style={{ textAlign: 'left', padding: '2px 4px' }}>Participante</th>
                      {bracketRoundIds(bracket.participants).map((r) => (
                        <th key={r} style={{ padding: '2px 3px' }}>{getRoundLetter(r, bracket.participants)}</th>
                      ))}
                      <th style={{ padding: '2px 3px' }}>V</th>
                      <th style={{ padding: '2px 3px' }}>X</th>
                      <th style={{ padding: '2px 3px' }}>Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((s: any, i: number) => (
                      <tr key={i} style={{ borderTop: '1px solid rgba(90,74,42,0.3)', opacity: s.eliminated ? 0.55 : 1 }}>
                        <td style={{ padding: '3px 4px', color: s.isPlayer ? '#2ecc71' : 'var(--rr-al)', fontWeight: s.isPlayer ? 700 : 400 }}>
                          {s.name} {s.isPlayer && '👤'}
                        </td>
                        {s.perRound.map((r: any, ri: number) => (
                          <td key={ri} style={{ padding: '2px 3px', textAlign: 'center' }}>
                            {r === 'V' && <span style={{ color: '#2ecc71', fontWeight: 700 }}>V</span>}
                            {r === 'X' && <span style={{ color: '#e74c3c', fontWeight: 700 }}>X</span>}
                            {r === null && <span style={{ color: 'var(--rr-br)' }}>·</span>}
                          </td>
                        ))}
                        <td style={{ padding: '2px 3px', textAlign: 'center', color: '#2ecc71' }}>{s.wins}</td>
                        <td style={{ padding: '2px 3px', textAlign: 'center', color: '#e74c3c' }}>{s.losses}</td>
                        <td style={{ padding: '2px 3px', textAlign: 'center', color: '#daa520', fontWeight: 700 }}>{s.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}

          {/* Recompensas (se o torneio terminou) — v0.44.7: só o pódio (1º-3º) tem prêmio */}
          {isTournamentFinished && playerPlacement > 0 && playerPlacement <= 3 && (() => {
            const rewards = getTournamentRewards(activeTournament.type, playerPlacement);
            return (
              <div className="rr-card mb-3" style={{ padding: 10, borderColor: '#daa520' }}>
                <div className="text-xs font-semibold mb-1" style={{ color: '#daa520' }}>
                  <i className="fas fa-gift mr-1"></i>Recompensas ({playerPlacement}º lugar)
                </div>
                {/* v0.44.8: rótulos no padrão de moedas — g / TK / PR (estrela branca) */}
                <div className="flex flex-wrap gap-2 text-xs">
                  <span><i className="fas fa-coins mr-1" style={{ color: '#daa520' }}></i>{rewards.gold}g</span>
                  <span><i className="fas fa-gem mr-1" style={{ color: '#9b59b6' }}></i>{rewards.guildTokens} TK</span>
                  {rewards.pr && <span><i className="fas fa-star mr-1" style={{ color: '#fff' }}></i>{rewards.pr} PR</span>}
                  {rewards.items.map((it, i) => (
                    <span key={i}>
                      <i className={`fas ${getItemDef(it.itemId)?.icon || 'fa-box'} mr-1`} style={{ color: getItemDef(it.itemId)?.color || '#888' }}></i>
                      {it.quantity}x {getItemDef(it.itemId)?.name || it.itemId}
                    </span>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Vencedor do torneio (se spectated ou se o jogador é o campeão) */}
          {(spectated || isTournamentFinished) && (() => {
            const finalMatch = bracket.matches.find((m: any) => m.round === getTitleRoundCount(bracket.participants) - 1);
            const winnerIdx = finalMatch?.winner;
            if (winnerIdx == null) return null;
            const winnerName = finalMatch?.nameA === gs.monster?.name ? finalMatch.nameA : finalMatch?.nameB === gs.monster?.name ? finalMatch.nameB : (finalMatch?.winner === finalMatch?.participantA ? finalMatch?.nameA : finalMatch?.nameB);
            return (
              <div className="rr-card mb-3" style={{ padding: 12, textAlign: 'center', borderColor: '#daa520', background: 'rgba(218,165,32,0.1)' }}>
                <i className="fas fa-trophy text-2xl" style={{ color: '#daa520' }}></i>
                <div className="text-sm font-bold mt-1" style={{ color: '#daa520' }}>
                  Vencedor: {winnerName || '???'}
                </div>
              </div>
            );
          })()}
        </div>

        {/* ===== v0.39: Status do monstro do jogador (HP/energia/felicidade) ===== */}
        {gs.monster && !isTournamentFinished && (
          <div className="rr-card mx-4 mb-2" style={{ padding: 8, borderColor: '#daa52040' }}>
            <div className="flex items-center gap-3 text-xs">
              <div className="flex items-center gap-1">
                <i className={`fas ${EL[gs.monster.element].icon}`} style={{ color: EL[gs.monster.element].color }}></i>
                <span className="font-bold" style={{ color: '#fff' }}>{gs.monster.name}</span>
              </div>
              {/* HP bar */}
              <div className="flex-1 flex items-center gap-1">
                <i className="fas fa-heart" style={{ color: '#e74c3c', fontSize: 10 }}></i>
                <div style={{ flex: 1, height: 8, background: 'rgba(0,0,0,0.4)', borderRadius: 4, overflow: 'hidden' }}>
                  <div style={{ width: `${(gs.monster.hp / gs.monster.maxHp) * 100}%`, height: '100%', background: 'linear-gradient(90deg, #e74c3c, #ff6b6b)', transition: 'width 0.3s' }} />
                </div>
                <span style={{ color: '#fff', minWidth: 50 }}>{gs.monster.hp}/{gs.monster.maxHp}</span>
              </div>
              {/* Energy */}
              <div className="flex items-center gap-1">
                <i className="fas fa-bolt" style={{ color: '#f1c40f', fontSize: 10 }}></i>
                <span style={{ color: '#f1c40f' }}>{gs.monster.energy}</span>
              </div>
              {/* Happiness */}
              <div className="flex items-center gap-1">
                <i className="fas fa-face-smile" style={{ color: '#2ecc71', fontSize: 10 }}></i>
                <span style={{ color: '#2ecc71' }}>{gs.monster.happiness}</span>
              </div>
            </div>
          </div>
        )}

        {/* ===== Footer: ações ===== */}
        <div className="flex gap-2 px-4 pb-4 pt-2 flex-wrap">
          {/* v0.39: Bebida energética — uma vez por torneio, +40 energia */}
          {gs.monster && !isTournamentFinished && !playerEliminated && !col?.energyDrinkUsed && (
            <button
              className="rr-btn rr-btn-sm"
              onClick={() => {
                const r = applyTournamentEnergyDrink(gs);
                addToast(r.message, r.toastType || 'info');
                if (r.ok) SFX.achievement();
                else SFX.error();
                onMutate();
                setTick((t) => t + 1);
              }}
              style={{ borderColor: '#f1c40f', color: '#f1c40f', padding: '6px 12px', background: 'rgba(241,196,15,0.08)' }}
              title="Bebida Energética: recupera 40 de energia (uma vez por torneio)"
            >
              <i className="fas fa-bottle-water mr-1"></i>Energético
            </button>
          )}
          {gs.monster && !isTournamentFinished && !playerEliminated && col?.energyDrinkUsed && (
            <span className="text-xs flex items-center gap-1 px-2" style={{ color: 'var(--rr-m)', opacity: 0.6 }}>
              <i className="fas fa-bottle-water"></i>Energético usado
            </span>
          )}
          {/* Botão ITENS — sempre disponível (para o jogador se curar durante o torneio) */}
          {onOpenInventory && !isTournamentFinished && (
            <button
              className="rr-btn rr-btn-sm"
              onClick={onOpenInventory}
              style={{ borderColor: '#5dade2', color: '#5dade2', padding: '6px 12px' }}
              title="Abrir Inventário (curar/use itens)"
            >
              <i className="fas fa-bag-shopping mr-1"></i>Itens
            </button>
          )}
          {/* Botão SAIR PARA O RANCHO — sem avançar o dia, pode voltar depois */}
          {onGoRanch && !isTournamentFinished && !playerEliminated && (
            <button
              className="rr-btn rr-btn-sm"
              onClick={onGoRanch}
              style={{ borderColor: 'var(--rr-br)', color: 'var(--rr-m)', padding: '6px 12px' }}
              title="Ir ao rancho/cidade (sem avançar o dia). Volte pelo Coliseu para continuar."
            >
              <i className="fas fa-house-chimney mr-1"></i>Rancho
            </button>
          )}
          {/* Se há próxima batalha (título OU disputa de 3º) */}
          {nextMatch && !isTournamentFinished && (
            <button
              className="rr-btn flex-1"
              onClick={onStartNextBattle}
              style={{ background: 'linear-gradient(135deg, #daa520, #b8860b)', borderColor: '#daa520' }}
            >
              <i className="fas fa-swords mr-2"></i>{nextMatch.round === getTitleRoundCount(bracket.participants) ? 'Disputa de 3º Lugar' : 'Próxima Batalha'}
            </button>
          )}
          {/* Se venceu o torneio (campeão) */}
          {isChampion && isTournamentFinished && (
            <button
              className="rr-btn flex-1"
              onClick={handleContinue}
              style={{ background: 'linear-gradient(135deg, #daa520, #b8860b)', borderColor: '#daa520' }}
            >
              <i className="fas fa-check mr-2"></i>Receber Recompensas
            </button>
          )}
          {/* Se foi eliminado e ainda não assistiu */}
          {playerEliminated && !spectated && !isTournamentFinished && (
            <button
              className="rr-btn flex-1"
              onClick={handleSpectate}
              style={{ background: 'linear-gradient(135deg, #5dade2, #3498db)', borderColor: '#5dade2' }}
            >
              <i className="fas fa-eye mr-2"></i>Assistir Torneio
            </button>
          )}
          {/* Se foi eliminado e já assistiu (ou torneio acabou) */}
          {playerEliminated && (spectated || isTournamentFinished) && (
            <button
              className="rr-btn flex-1"
              onClick={handleContinue}
              style={{ background: 'linear-gradient(135deg, #e74c3c, #c0392b)', borderColor: '#e74c3c' }}
            >
              <i className="fas fa-arrow-right mr-2"></i>Continuar
            </button>
          )}
          {/* Fechar (quer sair sem lutar a próxima agora) */}
          {nextMatch && !isTournamentFinished && (
            <button className="rr-btn rr-btn-sm" onClick={onClose} style={{ borderColor: 'var(--rr-br)' }}>
              <i className="fas fa-xmark mr-1"></i>Depois
            </button>
          )}
        </div>
      </div>

      {/* ===== v0.36.2: Fogos de comemoração ao vencer o torneio ===== */}
      {showFireworks && <FireworksOverlay />}

      {/* ===== v0.36.2: Modal de Vitória com premiação destacada ===== */}
      {isChampion && isTournamentFinished && (
        <VictoryOverlay
          def={def}
          // v0.44.8 fix: "monsterName" não existia neste escopo (TS2304/ReferenceError
          // ao renderizar o overlay de vitória) — usa o nome do monstro ativo do gs.
          monsterName={gs.monster?.name || 'Seu monstro'}
          rewards={getTournamentRewards(activeTournament.type, 1)}
          onClose={handleContinue}
        />
      )}
    </div>
  );
}
// ===== Componente: Chip do bracket (estilo DS) =====
function BracketChip({ seed, name, isPlayer, won, lost }: {
  seed: number;
  name: string;
  isPlayer: boolean;
  won: boolean;
  lost: boolean;
}) {
  return (
    <div
      style={{
        display: 'flex', alignItems: 'center', gap: 4,
        padding: '3px 6px',
        background: won
          ? 'rgba(46,204,113,0.15)'
          : lost
            ? 'rgba(231,76,60,0.10)'
            : 'rgba(90,74,42,0.20)',
        borderRadius: 4,
        border: `1px solid ${won ? '#2ecc71' : lost ? 'rgba(231,76,60,0.3)' : '#5a4a2a'}`,
        opacity: lost ? 0.5 : 1,
      }}
    >
      {/* Seed (quadrado escuro) */}
      <div style={{
        width: 18, height: 18,
        background: '#2a1a0a',
        color: '#daa520',
        fontSize: 9, fontWeight: 700,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        borderRadius: 2, flexShrink: 0,
        border: '1px solid #5a4a2a',
      }}>
        {seed}
      </div>
      {/* Nome */}
      <span style={{
        fontSize: 10,
        color: isPlayer ? '#2ecc71' : won ? '#fff' : '#a89870',
        fontWeight: isPlayer ? 700 : 400,
        flex: 1,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>
        {name} {isPlayer && '👤'}
      </span>
      {/* Status */}
      {won && <i className="fas fa-check" style={{ color: '#2ecc71', fontSize: 8 }}></i>}
      {lost && <i className="fas fa-xmark" style={{ color: '#e74c3c', fontSize: 8 }}></i>}
    </div>
  );
}

// ===== Componente: Célula de resultado da tabela =====
function ResultCell({ result }: { result: 'win' | 'loss' | null }) {
  return (
    <div style={{
      width: 22, height: 20,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 10, fontWeight: 700,
      background: result === null ? 'rgba(0,0,0,0.3)' : 'transparent',
      borderRadius: 2, margin: '0 1px',
    }}>
      {result === 'win' ? (
        <span style={{ color: '#2ecc71' }}>O</span>
      ) : result === 'loss' ? (
        <span style={{ color: '#e74c3c' }}>X</span>
      ) : (
        <span style={{ color: '#3a2a1a' }}>·</span>
      )}
    </div>
  );
}

// =============================================================================
// v0.44.4: SpectateTournamentModal — ACOMPANHAR o torneio do dia (não-inscrito)
// =============================================================================
// Aberto pelo portão/botão "Entrar no Torneio" quando HÁ torneio hoje mas o
// jogador NÃO está inscrito. Mostra a chave completa (lutas + vitórias) e a
// classificação — tudo simulado entre NPCs, determinístico pelo dia.
// NÃO grava nada no save; apenas leitura (espírito oldschool: só observar).
// =============================================================================

export function SpectateTournamentModal({ gsRef, onClose }: {
  gsRef: React.MutableRefObject<any>;
  onClose: () => void;
}) {
  const gs = gsRef.current;
  // v0.44.4: torneio AGENDADO para hoje (calendário) — não exige inscrição,
  //   pois este modal é justamente o MODO ESPECTADOR do não-inscrito.
  const today = getTodayScheduledTournament(gs);
  // Gera UMA vez por montagem — determinístico por eventDay (reabrir = mesma chave).
  const [view] = useState(() => (today ? generateSpectatorBracket(gs, today) : null));
  if (!view) return null;
  const { bracket, participants, defName, defIcon, defColor } = view;

  // Campeão: vencedor da final (rodada dinâmica — 16 participantes = round 3)
  const finalMatch = bracket.matches.find((m: any) => m.round === getTitleRoundCount(bracket.participants) - 1);
  const championName = finalMatch?.played && finalMatch.winner != null
    ? (finalMatch.winner === finalMatch.participantA ? finalMatch.nameA : finalMatch.nameB)
    : null;

  return (
    <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 145 }} onClick={onClose}>
      <div
        className="rr-card anim-slide"
        style={{
          maxWidth: 680, width: '95%', maxHeight: '92vh',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          background: 'linear-gradient(180deg, rgba(45, 30, 20, 0.96), rgba(30, 20, 14, 0.98))',
          borderColor: defColor, borderWidth: 2,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header — v0.44.6 FIX MOBILE: min-w-0 + truncate (mesmo fix dos demais headers) */}
        <div
          className="flex items-center justify-between gap-2 px-4 py-3"
          style={{ background: `linear-gradient(90deg, ${defColor}30, ${defColor}05)`, borderBottom: `2px solid ${defColor}` }}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <i className={`fas ${defIcon} text-2xl shrink-0`} style={{ color: defColor }}></i>
            <div className="min-w-0">
              <h3 className="rr-font-cinzel text-lg font-bold truncate" style={{ color: 'var(--rr-al)' }}>{defName}</h3>
              <div className="text-xs truncate" style={{ color: 'var(--rr-m)' }}>Você não está inscrito — arquibancada</div>
            </div>
          </div>
          <button className="rr-btn rr-btn-sm shrink-0" style={{ padding: '5px 12px' }} onClick={onClose}>
            <i className="fas fa-xmark mr-1"></i>Fechar
          </button>
        </div>

        {/* Content */}
        <div style={{ overflowY: 'auto', overflowX: 'hidden', flex: 1, padding: '14px 16px' }} className="rr-scroll-styled">

          {/* Chave do torneio — mesmo visual do placar (árvore com 3 rodadas + campeão) */}
          <div className="text-xs font-semibold mb-2" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-sitemap mr-1"></i>Chave do Torneio
          </div>
          <div className="overflow-x-auto mb-3" style={{ paddingBottom: 8, display: 'flex', justifyContent: 'center' }}>
            <div style={{ display: 'flex', gap: 28, minWidth: 520, padding: '4px 8px' }}>
              {bracketRoundIds(bracket.participants).map((round) => {
                const roundMatches = bracket.matches.filter((m: any) => m.round === round);
                // v0.44.7: bronze (última rodada) só existe em brackets novos
                if (roundMatches.length === 0) return null;
                const rName = getRoundName(round, bracket.participants);
                const gapSize = bracketGapSize(round, getTitleRoundCount(bracket.participants));
                return (
                  <div key={round} style={{ display: 'flex', flexDirection: 'column', minWidth: 140 }}>
                    <div className="text-xs font-bold text-center mb-2" style={{ color: '#daa520' }}>{rName}</div>
                    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1, gap: gapSize }}>
                      {roundMatches.map((match: any, i: number) => (
                        <div key={i} style={{ position: 'relative' }}>
                          {round > 0 && (
                            <div style={{ position: 'absolute', left: -28, top: '50%', width: 28, height: 2, background: 'rgba(218,165,32,0.4)' }} />
                          )}
                          <div className="rr-card" style={{
                            padding: '5px 8px',
                            borderColor: 'var(--rr-br)',
                            background: 'transparent',
                            opacity: (match.played || (match.nameA && match.nameB)) ? 1 : 0.35,
                            fontSize: 10,
                            minWidth: 130,
                          }}>
                            <div className="flex items-center justify-between gap-1">
                              <span style={{ color: match.played && match.winner === match.participantA ? '#2ecc71' : 'var(--rr-m)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {match.nameA || 'TBD'}
                              </span>
                              {match.played && match.winner === match.participantA && <i className="fas fa-check" style={{ color: '#2ecc71', fontSize: 8, flexShrink: 0 }}></i>}
                            </div>
                            <div style={{ height: 1, background: 'rgba(90,74,42,0.3)', margin: '3px 0' }} />
                            <div className="flex items-center justify-between gap-1">
                              <span style={{ color: match.played && match.winner === match.participantB ? '#2ecc71' : 'var(--rr-m)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {match.nameB || 'TBD'}
                              </span>
                              {match.played && match.winner === match.participantB && <i className="fas fa-check" style={{ color: '#2ecc71', fontSize: 8, flexShrink: 0 }}></i>}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
              {/* Coluna do Campeão */}
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 100, justifyContent: 'center' }}>
                <div className="text-xs font-bold text-center mb-2" style={{ color: '#daa520' }}>Camp.</div>
                <div style={{ textAlign: 'center', position: 'relative' }}>
                  <div style={{ position: 'absolute', left: -28, top: '50%', width: 28, height: 2, background: 'rgba(218,165,32,0.4)' }} />
                  {championName ? (
                    <div className="rr-card" style={{ padding: 10, textAlign: 'center', borderColor: '#daa520', background: 'rgba(218,165,32,0.12)' }}>
                      <i className="fas fa-trophy" style={{ color: '#daa520', fontSize: 18 }}></i>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#daa520', marginTop: 3 }}>{championName}</div>
                    </div>
                  ) : (
                    <div className="rr-card" style={{ padding: 8, textAlign: 'center', opacity: 0.3 }}>
                      <i className="fas fa-trophy" style={{ color: '#daa520', fontSize: 16 }}></i>
                      <div style={{ fontSize: 9, color: 'var(--rr-m)' }}>TBD</div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Classificação por pontos (V/X) — mesmo visual do placar */}
          {(() => {
            const standings = participants.map((p: any) => {
              const actualIdx = participants.findIndex((pp: any) => pp.name === p.name);
              const perRound: ('V' | 'X' | null)[] = [];
              let wins = 0;
              let losses = 0;
              for (let round = 0; round <= getTitleRoundCount(bracket.participants); round++) {
                const match = bracket.matches.find(
                  (m: any) => m.round === round && (m.participantA === actualIdx || m.participantB === actualIdx),
                );
                if (match?.played && match.winner != null) {
                  if (match.winner === actualIdx) { perRound[round] = 'V'; wins++; }
                  else { perRound[round] = 'X'; losses++; }
                } else {
                  perRound[round] = null;
                }
              }
              const points = wins * 2;
              return { name: p.name, perRound, wins, losses, points, eliminated: losses > 0 };
            }).sort((a: any, b: any) => b.points - a.points || b.wins - a.wins);
            return (
              <div className="rr-card mb-3" style={{ padding: 10, borderColor: '#daa52040' }}>
                <div className="text-xs font-semibold mb-2" style={{ color: '#daa520' }}>
                  <i className="fas fa-table-list mr-1"></i>Classificação por Pontos (V = vitória, X = derrota)
                </div>
                <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ color: 'var(--rr-m)' }}>
                      <th style={{ textAlign: 'left', padding: '2px 4px' }}>Participante</th>
                      {bracketRoundIds(bracket.participants).map((r) => (
                        <th key={r} style={{ padding: '2px 3px' }}>{getRoundLetter(r, bracket.participants)}</th>
                      ))}
                      <th style={{ padding: '2px 3px' }}>V</th>
                      <th style={{ padding: '2px 3px' }}>X</th>
                      <th style={{ padding: '2px 3px' }}>Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((s: any, i: number) => (
                      <tr key={i} style={{ borderTop: '1px solid rgba(90,74,42,0.3)', opacity: s.eliminated ? 0.55 : 1 }}>
                        <td style={{ padding: '3px 4px', color: 'var(--rr-al)' }}>{s.name}</td>
                        {s.perRound.map((r: any, ri: number) => (
                          <td key={ri} style={{ padding: '2px 3px', textAlign: 'center' }}>
                            {r === 'V' && <span style={{ color: '#2ecc71', fontWeight: 700 }}>V</span>}
                            {r === 'X' && <span style={{ color: '#e74c3c', fontWeight: 700 }}>X</span>}
                            {r === null && <span style={{ color: 'var(--rr-br)' }}>·</span>}
                          </td>
                        ))}
                        <td style={{ padding: '2px 3px', textAlign: 'center', color: '#2ecc71' }}>{s.wins}</td>
                        <td style={{ padding: '2px 3px', textAlign: 'center', color: '#e74c3c' }}>{s.losses}</td>
                        <td style={{ padding: '2px 3px', textAlign: 'center', color: '#daa520', fontWeight: 700 }}>{s.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}

          {/* Vencedor */}
          {championName && (
            <div className="rr-card mb-3" style={{ padding: 12, textAlign: 'center', borderColor: '#daa520', background: 'rgba(218,165,32,0.1)' }}>
              <i className="fas fa-trophy text-2xl" style={{ color: '#daa520' }}></i>
              <div className="text-sm font-bold mt-1" style={{ color: '#daa520' }}>Vencedor: {championName}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// CalendarModal — Calendário de Torneios (modal independente)
// =============================================================================
// Abre ao clicar no mural/painel de madeira do coliseu ou no botão "Calendário".
// Mostra um calendário visual (4 semanas) + lista de torneios abaixo.
// NÃO tem abas — é apenas o calendário, separado das outras funções do coliseu.
// =============================================================================

export function CalendarModal({ gsRef, onMutate, monster, onClose, addToast }: {
  gsRef: React.MutableRefObject<any>;
  onMutate: () => void;
  monster: Monster | null;
  onClose: () => void;
  addToast: (msg: string, type?: 'info' | 'success' | 'danger' | 'gold') => void;
}) {
  const gs = gsRef.current;
  const currentDay = gs.day;
  const [, setTick] = useState(0);
  // v0.37.1: Navegação por estações. O jogador pode ver a estação atual,
  // a anterior e a próxima, navegando com botões « ».
  const currentSeasonIdx = getSeasonIndex(currentDay);
  const [viewSeasonIdx, setViewSeasonIdx] = useState(currentSeasonIdx);
  // v0.39: Navegação por terço da estação (1/3, 2/3, 3/3 = 25 dias cada)
  // Determina o terço atual baseado no dia dentro da estação
  const dayInSeason = ((currentDay - 1) % 75);
  const currentSegment = Math.floor(dayInSeason / 25); // 0, 1, ou 2
  const [viewSegment, setViewSegment] = useState(currentSegment);
  // v0.40.8: Ano da estação visível (ANO 1, 2...). Se navegar para próxima estação
  //   a partir da primavera (4), volta ao verão do próximo ano.
  const currentYear = getYear(currentDay);
  const [viewYear, setViewYear] = useState(currentYear);

  // Estações (1=Verão, 2=Outono, 3=Inverno, 4=Primavera)
  const seasonInfo = SEASONS[(viewSeasonIdx - 1 + 4) % 4];
  const prevSeason = SEASONS[(viewSeasonIdx - 2 + 4) % 4];
  const nextSeason = SEASONS[viewSeasonIdx % 4];

  // Calcula o dia inicial e final da estação visível
  // Cada estação tem 75 dias. Estação 1 = dias 1-75, 2 = 76-150, etc.
  // v0.40.9: yearStart considera o ANO visível (viewYear). Antes usava apenas o
  //   ano atual, então navegar entre anos mostrava os dias da estação do ano
  //   errado (Verão do ANO 2 exibia os dias do Verão do ANO 1).
  const dayInYear = ((currentDay - 1) % 300) + 1;
  const currentYearStart = currentDay - dayInYear + 1; // dia absoluto do dia 1 do ano atual
  const yearStart = currentYearStart + (viewYear - currentYear) * 300;
  const seasonStartDay = yearStart + (viewSeasonIdx - 1) * 75;
  const seasonEndDay = seasonStartDay + 74; // 75 dias por estação
  // v0.40.9: ordem absoluta (ano*4 + estação) para comparar estações entre anos
  const viewOrder = viewYear * 4 + viewSeasonIdx;
  const currentOrder = currentYear * 4 + currentSeasonIdx;
  const isCurrentSeason = viewOrder === currentOrder;
  const isFutureSeason = viewOrder > currentOrder;
  const isPastSeason = viewOrder < currentOrder;

  // v0.39: Terço visível (25 dias). segmentStartDay = início do terço.
  const segmentStartDay = seasonStartDay + viewSegment * 25;
  const segmentEndDay = segmentStartDay + 24; // 25 dias por terço
  const isCurrentSegment = isCurrentSeason && viewSegment === currentSegment;

  // Gera calendário para a estação visível (75 dias = ~11 semanas)
  // v0.40.8: Passa o dia ATUAL real (gs.day) para cálculos corretos de
  //   registrationOpen/daysUntilEvent. Antes passava seasonStartDay, que fazia
  //   torneios a 76+ dias parecerem com inscrição aberta.
  const seasonCalendar = getTournamentCalendar(
    gs.day,
    // v0.40.9: janela dinâmica — garante torneios gerados até o FIM da estação
    //   visível, mesmo quando ela está em anos futuros (a geração é determinística
    //   por semana, então estender a janela é barato). Estações passadas usam a
    //   base de 300 dias (eventos antigos são filtrados dentro do gerador).
    Math.max(300, seasonEndDay - currentDay + 7),
    gs.ranchSeed ?? 1,
    GUILD_RANKS.findIndex((r) => r.id === getRankForPR(gs.guild?.reputation || 0).id),
  ).filter((t) => t.eventDay >= seasonStartDay && t.eventDay <= seasonEndDay);

  const handleRegister = (tournament: ScheduledTournament) => {
    const r = registerForTournament(gs, tournament);
    addToast(r.message, r.toastType || 'info');
    if (r.ok) SFX.achievement();
    else SFX.error();
    onMutate();
    setTick((t) => t + 1);
  };

  // v0.39: Gera os dias do TERÇO visível (25 dias em semanas de 7)
  // v0.39.1: Alinha os dias ao dia da semana correto. O dia 1 do ano é Domingo
  //   (weekday 0). Cada dia subsequente avança o weekday: weekday(day) = (day - 1) % 7.
  //   Assim, ao trocar de terço, os dias continuam caindo na coluna certa.
  const days: number[] = [];
  for (let i = 0; i < 25; i++) days.push(segmentStartDay + i);
  // Calcula o weekday do primeiro dia do terço (0=Dom, 1=Seg, ..., 6=Sáb)
  const firstWeekday = (segmentStartDay - 1) % 7;
  // Adiciona células vazias (padding) no início para alinhar com a coluna do weekday
  const paddedDays: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) paddedDays.push(null);
  for (const d of days) paddedDays.push(d);
  // Divide em semanas de 7 (a última semana pode ter menos de 7)
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < paddedDays.length; i += 7) {
    const week = paddedDays.slice(i, i + 7);
    weeks.push(week);
    // Preenche a última semana com nulls até 7 células para manter o grid alinhado
  }
  // Garante que a última semana tenha 7 células
  const lastWeek = weeks[weeks.length - 1];
  if (lastWeek && lastWeek.length < 7) {
    while (lastWeek.length < 7) lastWeek.push(null);
  }
  const tournamentByDay = new Map<number, ScheduledTournament>();
  for (const t of seasonCalendar) tournamentByDay.set(t.eventDay, t);

  // Filtra torneios do terço visível para a lista
  const segmentTournaments = seasonCalendar.filter((t) => t.eventDay >= segmentStartDay && t.eventDay <= segmentEndDay && (t.status !== 'past' || isCurrentSeason));

  return (
    <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 135 }} onClick={onClose}>
      <div
        className="rr-card anim-slide"
        style={{
          maxWidth: 600, width: '95%', maxHeight: '88vh',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          background: 'linear-gradient(180deg, rgba(45, 30, 20, 0.96), rgba(30, 20, 14, 0.98))',
          borderColor: seasonInfo.color, borderWidth: 2,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header com navegação de estações */}
        {/* v0.44.6 FIX MOBILE: antes era UMA linha com 3 blocos (título ~120px +
            navegação de estação ~185px + Fechar ~74px ≈ 420px de largura mínima).
            Em celulares (card 95% de ~390px) o botão FECHAR era empurrado para fora
            do card — overflow:hidden o clipava e o calendário não fechava. Agora o
            header tem 2 linhas: título + Fechar (sempre visíveis, shrink-0) em cima,
            navegação de estações embaixo. */}
        <div className="flex items-center justify-between gap-2 px-4 py-3" style={{
          background: `linear-gradient(90deg, ${seasonInfo.color}25, ${seasonInfo.color}05)`,
        }}>
          <div className="flex items-center gap-2 min-w-0">
            <i className="fas fa-calendar-days text-lg shrink-0" style={{ color: '#daa520' }}></i>
            <h3 className="rr-font-cinzel text-base font-bold truncate" style={{ color: 'var(--rr-al)' }}>
              Calendário
            </h3>
          </div>
          <button className="rr-btn rr-btn-sm shrink-0" style={{ padding: '5px 12px' }} onClick={onClose}>
            <i className="fas fa-xmark mr-1"></i>Fechar
          </button>
        </div>
        {/* Navegação de estações — linha própria (cabe em qualquer tela) */}
        <div className="flex items-center justify-center flex-wrap gap-1 px-4 py-2" style={{
          background: `linear-gradient(90deg, ${seasonInfo.color}25, ${seasonInfo.color}05)`,
          borderBottom: `2px solid ${seasonInfo.color}`,
        }}>
          <button
            className="rr-btn rr-btn-sm"
            style={{ padding: '3px 8px', borderColor: prevSeason.color, color: prevSeason.color }}
            onClick={() => {
              SFX.click();
              // v0.40.9: calcula o novo valor FORA dos updaters. Antes, o callback
              //   de setViewYear referenciava `v` (parâmetro do callback de
              //   setViewSeasonIdx) → ReferenceError "v is not defined".
              const nv = viewSeasonIdx <= 1 ? 4 : viewSeasonIdx - 1;
              const ny = viewSeasonIdx === 1 ? viewYear - 1 : viewYear;
              // Guarda: não navega antes do ANO 1 / Verão (início do jogo)
              if (ny * 4 + nv >= 5) {
                setViewSeasonIdx(nv);
                setViewSegment(0);
                setViewYear(ny);
              }
            }}
            title={`Estação anterior: ${prevSeason.name}`}
          >
            <i className="fas fa-chevron-left"></i>
          </button>
          {/* Estação atual (destaque) */}
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded" style={{
            background: `${seasonInfo.color}20`,
            border: `1px solid ${seasonInfo.color}60`,
          }}>
            <span style={{ fontSize: 14 }}>{seasonInfo.emoji}</span>
            <span style={{ fontSize: 12, fontWeight: 700, color: seasonInfo.color }}>{seasonInfo.name}</span>
            {isCurrentSeason && <span style={{ fontSize: 9, color: '#ff6b35', fontWeight: 700 }}>(ATUAL)</span>}
          </div>
          <button
            className="rr-btn rr-btn-sm"
            style={{ padding: '3px 8px', borderColor: nextSeason.color, color: nextSeason.color }}
            onClick={() => {
              SFX.click();
              // v0.40.9: idem — valor calculado fora dos updaters (fix crash)
              const nv = viewSeasonIdx >= 4 ? 1 : viewSeasonIdx + 1;
              setViewSeasonIdx(nv);
              setViewSegment(0);
              // Avançando de Primavera (4) para Verão (1): avança 1 ano
              if (viewSeasonIdx === 4) setViewYear((y) => y + 1);
            }}
            title={`Próxima estação: ${nextSeason.name}`}
          >
            <i className="fas fa-chevron-right"></i>
          </button>
        </div>

        <div style={{ overflowY: 'auto', overflowX: 'hidden', flex: 1, padding: '14px 16px' }} className="rr-scroll-styled">
          {/* Info da estação + terço */}
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
              {/* v0.40.8: Informação de ano (ANO 1, 2...) */}
              <span style={{ color: '#daa520', fontWeight: 700 }}>ANO {viewYear}</span>
              <span className="mx-1">·</span>
              <i className={`fas ${seasonInfo.icon} mr-1`} style={{ color: seasonInfo.color }}></i>
              {seasonInfo.name} · Dias {segmentStartDay}–{segmentEndDay}
              {!isCurrentSeason && isPastSeason && ' (passada)'}
              {!isCurrentSeason && isFutureSeason && ' (futura)'}
            </div>
            {/* v0.39: Navegação de terços (1/3, 2/3, 3/3) */}
            <div className="flex gap-1">
              {[0, 1, 2].map((seg) => (
                <button
                  key={seg}
                  className="rr-btn rr-btn-sm"
                  style={{
                    padding: '2px 8px', fontSize: 10,
                    borderColor: viewSegment === seg ? seasonInfo.color : 'var(--rr-br)',
                    color: viewSegment === seg ? '#fff' : 'var(--rr-m)',
                    background: viewSegment === seg ? `${seasonInfo.color}30` : 'transparent',
                  }}
                  onClick={() => { SFX.click(); setViewSegment(seg); }}
                  title={`Terço ${seg + 1}/3 (dias ${seasonStartDay + seg * 25}–${seasonStartDay + seg * 25 + 24})`}
                >
                  {seg + 1}/3
                </button>
              ))}
            </div>
          </div>

          {/* Calendário visual (grid de semanas do terço) */}
          <div className="mb-4">
            <div className="grid grid-cols-7 gap-1.5 mb-1">
              {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => (
                <div key={i} className="text-center text-xs font-bold" style={{ color: 'var(--rr-m)' }}>{d}</div>
              ))}
            </div>
            {weeks.map((week, wi) => (
              <div key={wi} className="grid grid-cols-7 gap-1.5 mb-1.5">
                {week.map((day, di) => {
                  // v0.39.1: Células null são padding (espaços vazios para alinhar weekdays)
                  if (day === null) {
                    return <div key={`pad-${wi}-${di}`} style={{ minHeight: 44 }} />;
                  }
                  const t = tournamentByDay.get(day);
                  const isToday = day === currentDay;
                  const isPast = day < currentDay;
                  const isFuture = day > currentDay;
                  // v0.40.10: borda + fundo verdes SÓ quando a inscrição está aberta
                  //   (não em qualquer dia com torneio). O ✓ marca apenas dias em que
                  //   o jogador JÁ ESTÁ inscrito. Dias com torneio anunciado (sem
                  //   inscrição aberta) mostram só o ícone, sem destaque verde.
                  const hasOpenReg = !!t?.registrationOpen;
                  const tKey = t ? `${t.type}_${t.eventDay}` : '';
                  const isRegistered = !!(t && gs.coliseum?.registrations[tKey]?.registered);
                  return (
                    <div key={day} className="text-center rounded" style={{
                      padding: '5px 2px',
                      background: isToday ? 'rgba(255,107,53,0.25)' : hasOpenReg ? 'rgba(46,204,113,0.18)' : 'rgba(0,0,0,0.2)',
                      border: isToday ? '2px solid #ff6b35' : hasOpenReg ? '2px solid #2ecc71' : '1px solid var(--rr-br)',
                      opacity: isPast ? 0.45 : isFuture ? 0.85 : 1, minHeight: 44,
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                      cursor: t ? 'pointer' : 'default',
                    }}>
                      <span style={{ fontSize: 11, color: isToday ? '#ff6b35' : t ? t.def.color : 'var(--rr-m)', fontWeight: isToday || t ? 700 : 400 }}>{day}</span>
                      {t && (t.def.emoji
                        ? <span style={{ fontSize: 13, marginTop: 2, display: 'block' }}>{t.def.emoji}</span>
                        : <i className={`fas ${t.def.icon}`} style={{ color: t.def.color, fontSize: 13, marginTop: 2 }}></i>
                      )}
                      {/* v0.40.10: ✓ só quando o jogador JÁ está inscrito neste torneio.
                          O destaque verde (borda/fundo) é controlado por hasOpenReg acima. */}
                      {isRegistered && (
                        <i className="fas fa-circle-check" style={{ fontSize: 8, color: '#2ecc71', marginTop: 1 }}></i>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Lista de torneios do terço */}
          <div className="text-sm font-semibold mb-2" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-list mr-1"></i>Torneios de {seasonInfo.name} ({viewSegment + 1}/3)
          </div>
          <div className="flex flex-col gap-2">
            {segmentTournaments.length === 0 && (
              <div className="text-center py-4 text-xs" style={{ color: 'var(--rr-m)' }}>
                <i className="fas fa-calendar-xmark text-xl block mb-1" style={{ color: 'var(--rr-br)' }}></i>
                Nenhum torneio neste terço.
              </div>
            )}
            {segmentTournaments.map((t, i) => {
              const def = t.def;
              const key = `${t.type}_${t.eventDay}`;
              const registered = !!gs.coliseum?.registrations[key]?.registered;
              const canRegister = isCurrentSeason || t.eventDay > currentDay;
              return (
                <div key={i} className="rr-card" style={{
                  padding: 10,
                  borderColor: t.isToday ? '#ff6b35' : t.registrationOpen ? '#2ecc71' : `${def.color}40`,
                  background: t.isToday ? 'rgba(255,107,53,0.05)' : t.registrationOpen ? 'rgba(46,204,113,0.03)' : 'transparent',
                  opacity: t.eventDay < currentDay ? 0.5 : 1,
                }}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <i className={`fas ${def.icon}`} style={{ color: def.color }}></i>
                      <div>
                        <div className="font-semibold text-sm" style={{ color: '#fff' }}>{def.name}</div>
                        <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
                          Dia {t.eventDay}
                          {t.isToday && <span style={{ color: '#ff6b35', fontWeight: 700 }}> · HOJE!</span>}
                          {t.registrationOpen && !t.isToday && <span style={{ color: '#2ecc71' }}> · Inscrições abertas</span>}
                          {!t.isToday && !t.registrationOpen && t.daysUntilEvent > 0 && ` · em ${t.daysUntilEvent}d`}
                          {t.eventDay < currentDay && ' · (passado)'}
                        </div>
                        {/* Custo */}
                        <div className="text-xs mt-0.5" style={{ color: def.isSpecial ? '#e74c3c' : '#daa520' }}>
                          <i className="fas fa-ticket mr-1"></i>Custo: {def.entryCost.label}
                        </div>
                      </div>
                    </div>
                    {registered ? (
                      <span className="text-xs px-2 py-1 rounded" style={{ background: 'rgba(46,204,113,0.2)', color: '#2ecc71' }}>
                        <i className="fas fa-check mr-1"></i>Inscrito
                      </span>
                    ) : t.registrationOpen && monster && canRegister ? (
                      <button className="rr-btn rr-btn-sm" onClick={() => handleRegister(t)}
                        style={entryCostButtonStyle(def.entryCost.type)}>
                        <i className="fas fa-pen mr-1"></i>{def.entryCost.label}
                      </button>
                    ) : t.eventDay < currentDay ? (
                      <span className="text-xs" style={{ color: 'var(--rr-br)' }}>Finalizado</span>
                    ) : (
                      <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
                        {t.daysUntilRegistration > 0 ? `Inscr. em ${t.daysUntilRegistration}d` : '—'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// FireworksOverlay — fogos de comemoração animados (CSS)
// =============================================================================
function FireworksOverlay() {
  // Gera 30 partículas com posições e cores aleatórias
  const particles = Array.from({ length: 30 }, (_, i) => {
    const colors = ['#daa520', '#ff6b35', '#2ecc71', '#e74c3c', '#9b59b6', '#5dade2', '#f1c40f'];
    const color = colors[i % colors.length];
    const left = Math.random() * 100;
    const delay = Math.random() * 2;
    const duration = 2 + Math.random() * 2;
    const size = 4 + Math.random() * 6;
    return { color, left, delay, duration, size, id: i };
  });
  return (
    <div style={{
      position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 200,
    }}>
      {particles.map((p) => (
        <div
          key={p.id}
          style={{
            position: 'absolute',
            left: `${p.left}%`,
            bottom: '-20px',
            width: p.size,
            height: p.size,
            background: p.color,
            borderRadius: '50%',
            boxShadow: `0 0 ${p.size * 2}px ${p.color}`,
            animation: `firework-rise ${p.duration}s ease-out ${p.delay}s forwards`,
          }}
        />
      ))}
      <style>{`
        @keyframes firework-rise {
          0% { bottom: -20px; opacity: 1; transform: scale(1); }
          60% { opacity: 1; }
          100% { bottom: 110%; opacity: 0; transform: scale(0.3); }
        }
      `}</style>
    </div>
  );
}

// =============================================================================
// VictoryOverlay — modal de vitória com premiação destacada
// =============================================================================
function VictoryOverlay({ def, monsterName, rewards, onClose }: {
  def: { name: string; emoji: string; color: string; icon: string };
  monsterName: string;
  rewards: { gold: number; guildTokens: number; pr?: number; items: { itemId: string; quantity: number }[] };
  onClose: () => void;
}) {
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 210,
        background: 'rgba(0,0,0,0.7)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        className="rr-card anim-slide"
        style={{
          maxWidth: 400, width: '90%',
          background: 'linear-gradient(180deg, rgba(60,40,15,0.98), rgba(40,25,10,0.99))',
          borderColor: '#daa520', borderWidth: 3,
          boxShadow: '0 0 40px rgba(218,165,32,0.6)',
          textAlign: 'center',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Troféu grande */}
        <div style={{ padding: '20px 20px 10px' }}>
          <div style={{
            display: 'inline-block',
            fontSize: 48,
            animation: 'trophy-bounce 1s ease-in-out infinite alternate',
          }}>
            🏆
          </div>
          <style>{`
            @keyframes trophy-bounce {
              0% { transform: translateY(0) scale(1); }
              100% { transform: translateY(-8px) scale(1.08); }
            }
          `}</style>
        </div>
        {/* Título */}
        <h2 className="rr-font-cinzel text-xl font-bold" style={{ color: '#daa520', textShadow: '2px 2px 4px #000' }}>
          CAMPEÃO!
        </h2>
        <p style={{ color: '#fff', fontSize: 13, marginTop: 4 }}>
          {monsterName} vence o {def.name}!
        </p>
        {/* Premiação */}
        <div className="rr-card mx-4 my-3" style={{ padding: 12, borderColor: '#daa520', background: 'rgba(218,165,32,0.1)' }}>
          <div className="text-xs font-semibold mb-2" style={{ color: '#daa520' }}>
            <i className="fas fa-gift mr-1"></i>Recompensas
          </div>
          {/* v0.44.8: rótulos no padrão de moedas (g / TK / PR) */}
          <div className="flex flex-wrap gap-3 justify-center text-sm">
            <span style={{ color: '#daa520' }}><i className="fas fa-coins mr-1"></i>{rewards.gold}g</span>
            <span style={{ color: '#9b59b6' }}><i className="fas fa-gem mr-1"></i>{rewards.guildTokens} TK</span>
            {rewards.pr && <span style={{ color: '#fff' }}><i className="fas fa-star mr-1"></i>{rewards.pr} PR</span>}
          </div>
          {rewards.items.length > 0 && (
            <div className="flex flex-wrap gap-2 justify-center mt-2 text-xs" style={{ color: 'var(--rr-al)' }}>
              {rewards.items.map((it, i) => {
                const itemDef = getItemDef(it.itemId);
                return (
                  <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <i className={`fas ${itemDef?.icon || 'fa-box'}`} style={{ color: itemDef?.color || '#888' }}></i>
                    {it.quantity}x {itemDef?.name || it.itemId}
                  </span>
                );
              })}
            </div>
          )}
        </div>
        {/* Botão */}
        <div style={{ padding: '0 20px 20px' }}>
          <button
            className="rr-btn w-full"
            onClick={onClose}
            style={{ background: 'linear-gradient(135deg, #daa520, #b8860b)', borderColor: '#daa520', fontSize: 14, padding: '10px 16px' }}
          >
            <i className="fas fa-check mr-2"></i>Receber Recompensas
          </button>
        </div>
      </div>
    </div>
  );
}
