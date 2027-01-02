'use client';

/* eslint-disable react-hooks/immutability -- Arquitetura do jogo: estado mutável em gsRef.
   Mutamos gsRef.current.guild.* diretamente e chamamos onMutate() para re-render.
   Para EXP de recompensas de missão, mutamos gsRef.current.monster.exp direto. */

// =============================================================================
// GuildModal — UI da Sala da Guilda
// =============================================================================
// Modal interativo com 3 abas:
//   1. Insígnia  — banner do rank atual, barra de progresso, claim de tokens semanais
//   2. Missões   — quadro com 3 categorias (elemental/alpha/prey), aceitar/abandonar/claim
//   3. Balcão    — 2 ofertas de amuletos (compráveis com ouro OU tokens), receitas, fragmentos
//
// Estilo: paleta de madeira/pedra, banners coloridos por rank, ícones Font Awesome.
// Footer persistente: missão ativa (progresso + botão resgatar) — visível de qualquer aba.
// =============================================================================

import { useState, useEffect } from 'react';
import type { InventoryState, Monster } from './types';
import { GUILD_RANKS, MISSION_CATALOG, guildRecipesInCycle, ELEMENTAL_FRAGMENT_IDS, TOKEN_COSTS, PREY_CATALOG, type GuildMissionType } from './guild';
import { buyTraining } from './guildLogic';
import {
  getGuildRank,
  getRankProgress,
  canAcceptMission,
  acceptMission,
  abandonMission,
  claimMissionRewards,
  claimWeeklyTokens,
  canClaimWeeklyTokens,
  refreshCounterOffersIfNeeded,
  refreshCounterOffers,
  buyCounterOffer, buyCounterConsumable,
  buyRecipe,
  buyElementalFragment,
  previewMission,
  getCounterRefreshInfo,
  type MissionClaimResult, preyClues, PREY_CLUES } from './guildLogic';
import { getItemDef } from './itemsData';
import { RELIC_DEFS } from './dungeonLogic';
import { formatGold, EL, TRAIN_TIERS } from './data';
import { SFX } from './sound';

// ===== v0.44.7: PADRÃO VISUAL DE BOTÕES DE COMPRA (referência: loja da cidade) =====
// Regra: moeda diferente de OURO muda a COR BASE do botão, respeitando a
//   luminância (fundo escuro tingido + texto claro legível). Ouro usa o
//   estilo outline da loja (base escura padrão + borda/texto dourados).
//   Desabilitado é sempre o mesmo: base escura + cinza (nunca gradiente).
export type BuyCurrency = 'gold' | 'tokens' | 'essence';

export function buyButtonStyle(currency: BuyCurrency): React.CSSProperties {
  switch (currency) {
    case 'tokens':
      // Diamante roxo (TK): base roxa escura + texto lilás claro
      return { background: 'linear-gradient(135deg, #3a2745, #251831)', borderColor: '#9b59b6', color: '#d7bde2' };
    case 'essence':
      // Pata verde (EP): base verde escura + texto verde claro
      return { background: 'linear-gradient(135deg, #1d3a28, #12261a)', borderColor: '#27ae60', color: '#a9dfbf' };
    default:
      // Ouro: outline da loja da cidade (base escura + borda/texto dourado)
      return { borderColor: '#f0c040', color: '#f0c040' };
  }
}

export const BUY_DISABLED_STYLE: React.CSSProperties = {
  cursor: 'not-allowed',
  opacity: 0.6,
  color: '#888',
  borderColor: '#666',
};

export interface GuildModalProps {
  gsRef: React.MutableRefObject<any>;
  monster: Monster | null;
  inventory: InventoryState;
  onMutate: () => void;             // força re-render do parent (após mutação do gs)
  onStartPreyBattle: () => void;     // inicia batalha PREY (fecha modal + chama startBattle com flag prey)
  addToast: (msg: string, type?: 'info' | 'success' | 'danger' | 'gold') => void;
  onClose: () => void;
}

type TabId = 'rank' | 'missions' | 'counter';

export function GuildModal(props: GuildModalProps) {
  const { gsRef, monster, inventory, onMutate, onStartPreyBattle, addToast, onClose } = props;
  const gs = gsRef.current;
  const guild = gs.guild;
  const currentDay = gs.day;
  const rank = getGuildRank(gs);
  const rankProgress = getRankProgress(gs);
  const counterInfo = getCounterRefreshInfo(gs, currentDay);

  const [tab, setTab] = useState<TabId>('rank');
  // v0.34.2: Quantidades individuais por fragmento elemental (para compra em lote).
  const [fragQtys, setFragQtys] = useState<Record<string, number>>({});
  const [, setTick] = useState(0); // força re-render interno após mutações locais
  // v0.34.2: Tutorial da guilda — mostra na primeira visita (quando visitedOnce é false).
  // Passos: 0=bem-vindo, 1=insígnia/rank, 2=missões, 3=balcão, -1=concluído.
  const [tutorialStep, setTutorialStep] = useState<number>(guild?.visitedOnce ? -1 : 0);
  // v0.41: Modal de entrega de relíquias da guilda (de masmorras).
  // Ao abrir a guilda, verifica se há relíquias no inventário e oferece entregá-las.
  const [relicDelivery, setRelicDelivery] = useState<Array<{ type: string; name: string; qty: number; pr: number; tokens: number }> | null>(null);

  // v0.34.2: Finaliza o tutorial e marca a guilda como visitada.
  const finishTutorial = () => {
    setTutorialStep(-1);
    if (guild) {
      guild.visitedOnce = true;
      onMutate();
    }
  };

  // Auto-refresh do balcão ao abrir o modal (se passou 15 dias desde o último refresh).
  // Intencional: roda apenas uma vez ao montar o modal (deps vazias) — refreshCounterOffersIfNeeded
  // lê o estado atual do gs no momento da montagem.
  useEffect(() => {
    const refreshed = refreshCounterOffersIfNeeded(gs, currentDay);
    if (refreshed) {
      addToast('Balcão da guilda reabastecido! Novos itens disponíveis.', 'gold');
      onMutate();
    }
    // v0.41: Verifica relíquias da guilda no inventário (de masmorras).
    // Se houver, abre o modal de entrega para o jogador confirmar.
    const inv = gs.inventory;
    if (inv && guild) {
      const found: Array<{ type: string; name: string; qty: number; pr: number; tokens: number }> = [];
      for (const rdef of RELIC_DEFS) {
        // Relíquias são 'special' → armazenadas em equipments como instâncias únicas.
        const count = inv.equipments.filter((e) => e.itemId === rdef.itemId).length;
        if (count > 0) {
          found.push({ type: rdef.type, name: rdef.name, qty: count, pr: rdef.pr * count, tokens: rdef.tokens * count });
        }
      }
      if (found.length > 0) {
        setRelicDelivery(found);
      }
    }
  }, []);

  // ===== Handlers (mutam gs + chamam onMutate) =====
  const handleAccept = (type: GuildMissionType) => {
    const result = canAcceptMission(gs, type, currentDay);
    if (!result.ok) {
      addToast(result.message, result.toastType || 'info');
      SFX.error();
      return;
    }
    const r = acceptMission(gs, type, currentDay);
    addToast(r.message, r.toastType || 'info');
    if (r.ok) SFX.achievement();
    else SFX.error();
    onMutate();
    setTick((t) => t + 1);
  };

  const handleAbandon = () => {
    const r = abandonMission(gs, currentDay);
    addToast(r.message, r.toastType || 'info');
    if (r.ok) SFX.click();
    else SFX.error();
    onMutate();
    setTick((t) => t + 1);
  };

  const handleClaim = () => {
    const r: MissionClaimResult = claimMissionRewards(gs, currentDay);
    addToast(r.message, r.toastType || 'info');
    if (r.ok) {
      SFX.achievement();
      // Se for missão prey e tiver EXP reward, aplica ao monstro ativo
      if (r.rewards && monster && r.rewards.exp > 0) {
        monster.exp += r.rewards.exp;
        addToast(`+${r.rewards.exp} EXP para ${monster.name}!`, 'success');
      }
    } else {
      SFX.error();
    }
    onMutate();
    setTick((t) => t + 1);
  };

  const handleClaimTokens = () => {
    const r = claimWeeklyTokens(gs, currentDay);
    addToast(r.message, r.toastType || 'info');
    if (r.ok) SFX.achievement();
    else SFX.error();
    onMutate();
    setTick((t) => t + 1);
  };

  const handleBuyConsumable = (offerIdx: number) => {
    const r = buyCounterConsumable(gs, offerIdx);
    addToast(r.message, r.toastType || 'info');
    if (r.ok) SFX.toast();
    else SFX.error();
    onMutate();
    setTick((t) => t + 1);
  };

  const handleBuyCounter = (offerIdx: number, payment: 'gold' | 'tokens') => {
    const r = buyCounterOffer(gs, offerIdx, payment);
    addToast(r.message, r.toastType || 'info');
    if (r.ok) SFX.toast();
    else SFX.error();
    onMutate();
    setTick((t) => t + 1);
  };

  const handleBuyRecipe = (recipeId: string) => {
    const r = buyRecipe(gs, recipeId);
    addToast(r.message, r.toastType || 'info');
    if (r.ok) SFX.toast();
    else SFX.error();
    onMutate();
    setTick((t) => t + 1);
  };

  const handleBuyFragment = (fragmentId: string, qty: number = 1) => {
    const r = buyElementalFragment(gs, fragmentId, qty);
    addToast(r.message, r.toastType || 'info');
    if (r.ok) SFX.toast();
    else SFX.error();
    onMutate();
    setTick((t) => t + 1);
  };

  // v0.34.2: Compra em lote de todos os fragmentos selecionados de uma vez.
  const handleBuyAllFragments = () => {
    let totalBought = 0;
    let lastMsg = '';
    for (const [fragId, qty] of Object.entries(fragQtys)) {
      if (qty <= 0) continue;
      const r = buyElementalFragment(gs, fragId, qty);
      if (r.ok) {
        totalBought += qty;
      } else {
        lastMsg = r.message;
        addToast(r.message, r.toastType || 'danger');
        SFX.error();
        break; // para no primeiro erro (provavelmente tokens insuficientes)
      }
    }
    if (totalBought > 0) {
      addToast(`${totalBought} fragmento(s) comprado(s)!`, 'success');
      SFX.toast();
      setFragQtys({}); // reset quantidades após compra
      onMutate();
    } else if (!lastMsg) {
      addToast('Selecione quantidades para comprar.', 'info');
    }
    setTick((t) => t + 1);
  };

  const setFragQty = (fragId: string, qty: number) => {
    setFragQtys((prev) => ({ ...prev, [fragId]: Math.max(0, Math.min(99, qty)) }));
  };

  const handleStartPrey = () => {
    if (!guild.activeMission || guild.activeMission.type !== 'prey') return;
    if (guild.activeMission.completed) {
      addToast('PREY já derrotado! Resgate sua recompensa.', 'info');
      return;
    }
    if (!monster || monster.hp <= 0) {
      addToast('Você precisa de um monstro vivo para caçar a PREY.', 'danger');
      SFX.error();
      return;
    }
    const clues = preyClues(guild.activeMission);
    if (clues < PREY_CLUES) {
      addToast(`Ainda faltam pistas da Presa (${clues}/${PREY_CLUES}). Vença lutas para encontrá-las.`, 'info');
      SFX.error();
      return;
    }
    SFX.click();
    onClose();
    onStartPreyBattle();
  };

  // ===== Render =====
  const activeMission = guild.activeMission;
  const tokensClaimable = canClaimWeeklyTokens(gs, currentDay);

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 130 }}>
      <div
        className="rr-card anim-slide"
        style={{
          maxWidth: 720, width: '95%', maxHeight: '92vh',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          background: 'linear-gradient(180deg, rgba(40, 28, 18, 0.96), rgba(28, 20, 14, 0.98))',
          borderColor: rank.color, borderWidth: 2,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ===== Header ===== */}
        <GuildHeader
          rank={rank}
          reputation={guild.reputation}
          tokens={guild.tokens}
          onClose={onClose}
        />

        {/* ===== Tabs ===== */}
        <div className="flex gap-1 px-3 pt-2" style={{ borderBottom: `1px solid ${rank.color}40` }}>
          <TabButton active={tab === 'rank'} onClick={() => { SFX.click(); setTab('rank'); }} icon="fa-shield" label="Insígnia" color={rank.color} />
          <TabButton active={tab === 'missions'} onClick={() => { SFX.click(); setTab('missions'); }} icon="fa-scroll" label="Missões" color={rank.color} badge={!!activeMission} />
          <TabButton active={tab === 'counter'} onClick={() => { SFX.click(); setTab('counter'); }} icon="fa-store" label="Balcão" color={rank.color} />
        </div>

        {/* ===== Content (scrollable) ===== */}
        <div style={{ overflowY: 'auto', overflowX: 'hidden', flex: 1, padding: '14px 16px' }} className="rr-scroll-styled">
          {tab === 'rank' && (
            <RankPanel
              rank={rank}
              rankProgress={rankProgress}
              tokens={guild.tokens}
              tokensClaimable={tokensClaimable}
              weeklyTokens={rank.weeklyTokens}
              onClaimTokens={handleClaimTokens}
              guild={guild}
            />
          )}
          {tab === 'missions' && (
            <MissionsPanel
              guild={guild}
              currentDay={currentDay}
              monster={monster}
              onAccept={handleAccept}
              onAbandon={handleAbandon}
              onClaim={handleClaim}
              onStartPrey={handleStartPrey}
            />
          )}
          {tab === 'counter' && TRAIN_TIERS[(gs.trainingTier ?? 0) + 1] && (() => {
            const t = TRAIN_TIERS[(gs.trainingTier ?? 0) + 1];
            return (
              <div className="rr-card p-3 mb-3">
                <div className="text-sm font-bold" style={{ color: 'var(--rr-al)' }}><i className="fas fa-dumbbell mr-2"></i>Treino {t.name}</div>
                <div className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>
                  +{t.gain}~{t.gain + 1} por treino, {t.enCost} de energia, ouro ×{t.goldMult}. Liberação permanente.
                </div>
                <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
                  Requer rank {GUILD_RANKS.find((r) => r.id === t.rank)!.name} e monstro ativo Nv.{t.level}.
                </div>
                <button className="rr-btn rr-btn-sm mt-2 w-full" onClick={() => {
                  const res = buyTraining(gs, monster?.level ?? 0);
                  addToast(res.message, res.ok ? 'success' : 'danger');
                  if (res.ok) { SFX.achievement(); onMutate(); setTick((v) => v + 1); } else SFX.error();
                }}>
                  Comprar: {formatGold(t.price)} ouro + {t.tokens} tokens
                </button>
              </div>
            );
          })()}
          {tab === 'counter' && (
            <CounterPanel
              guild={guild}
              rank={rank}
              gold={gs.gold}
              inventory={inventory}
              counterInfo={counterInfo}
              onRefresh={() => { refreshCounterOffers(gs, currentDay); onMutate(); setTick((t) => t + 1); }}
              onBuyCounter={handleBuyCounter}
              onBuyConsumable={handleBuyConsumable}
              onBuyRecipe={handleBuyRecipe}
              onBuyFragment={handleBuyFragment}
              onBuyAllFragments={handleBuyAllFragments}
              fragQtys={fragQtys}
              setFragQty={setFragQty}
            />
          )}
        </div>

        {/* ===== Footer: missão ativa (persistente) ===== */}
        {activeMission && (
          <ActiveMissionBar
            mission={activeMission}
            currentDay={currentDay}
            onClaim={handleClaim}
            onStartPrey={handleStartPrey}
          />
        )}
      </div>

      {/* ===== v0.34.3: Tutorial da guilda — modal overlay (primeira visita) ===== */}
      {/* Padrão idêntico ao tutorial do mapa-mundi: overlay com zIndex alto, */}
      {/* abre por cima do GuildModal, fecha ao confirmar e persiste visitedOnce. */}
      {tutorialStep >= 0 && (
        <GuildTutorialModal
          step={tutorialStep}
          rank={rank}
          onNext={() => {
            if (tutorialStep < 3) {
              setTutorialStep(tutorialStep + 1);
              setTab(tutorialStep === 0 ? 'rank' : tutorialStep === 1 ? 'missions' : 'counter');
            } else {
              finishTutorial();
            }
          }}
          onSkip={finishTutorial}
        />
      )}

      {/* ===== v0.41: Modal de entrega de relíquias da guilda ===== */}
      {/* Modal separado (zIndex 200) que abre por cima do GuildModal quando o
          inventário tem relíquias de masmorra. Pode ser recusado ("Depois") sem
          perder as relíquias — o jogador pode entregar numa próxima visita. */}
      {relicDelivery && (() => {
        const totalPR = relicDelivery.reduce((s, r) => s + r.pr, 0);
        const totalTokens = relicDelivery.reduce((s, r) => s + r.tokens, 0);
        const handleDeliver = () => {
          const inv = gs.inventory;
          if (!inv || !guild) return;
          // Remove todas as relíquias do inventário.
          const relicIds = RELIC_DEFS.map((r) => r.itemId);
          inv.equipments = inv.equipments.filter((e) => !relicIds.includes(e.itemId));
          // Adiciona PR + tokens à guilda.
          guild.reputation += totalPR;
          guild.totalPR = (guild.totalPR || 0) + totalPR;
          guild.tokens += totalTokens;
          // Marca a masmorra (se ativa) como relíquia entregue.
          if (gs.dungeon) gs.dungeon.relicDelivered = true;
          addToast(`Relíquias entregues! +${totalPR} PR, +${totalTokens} tokens.`, 'gold');
          SFX.achievement();
          setRelicDelivery(null);
          onMutate();
        };
        return (
          <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setRelicDelivery(null)}>
            <div className="rr-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440, width: '90%', padding: 20, borderColor: '#daa520', borderWidth: 2, textAlign: 'center', background: 'linear-gradient(180deg, rgba(45,30,20,0.98), rgba(20,14,10,0.99))' }}>
              <i className="fas fa-scroll" style={{ fontSize: 36, color: '#daa520', marginBottom: 8 }}></i>
              <h3 style={{ color: '#daa520', fontSize: 18, fontWeight: 700, marginBottom: 12 }}>Relíquias Encontradas!</h3>
              <p style={{ color: 'var(--rr-m)', fontSize: 13, marginBottom: 12 }}>
                Você trouxe relíquias perdidas de uma masmorra. A guilda recompensa generosamente a devolução.
              </p>
              <div className="mb-3" style={{ background: 'rgba(0,0,0,0.3)', padding: 10, borderRadius: 6 }}>
                {relicDelivery.map((r, i) => (
                  <div key={i} className="flex items-center justify-between text-sm py-1" style={{ borderBottom: i < relicDelivery.length - 1 ? '1px solid rgba(90,74,42,0.3)' : 'none' }}>
                    <span style={{ color: '#fff' }}>{r.name}{r.qty > 1 ? ` ×${r.qty}` : ''}</span>
                    <span style={{ color: 'var(--rr-m)', fontSize: 11 }}>+{r.pr} PR, +{r.tokens} tokens</span>
                  </div>
                ))}
              </div>
              <div className="text-sm font-bold mb-3" style={{ color: '#daa520' }}>
                Total: +{totalPR} PR, +{totalTokens} tokens
              </div>
              <div className="flex gap-2">
                <button className="rr-btn flex-1" onClick={() => setRelicDelivery(null)} style={{ borderColor: 'var(--rr-br)' }}>
                  <i className="fas fa-clock mr-1"></i>Depois
                </button>
                <button className="rr-btn flex-1" onClick={handleDeliver} style={{ background: 'linear-gradient(135deg, #daa520, #b8860b)', borderColor: '#daa520' }}>
                  <i className="fas fa-hand-holding-heart mr-1"></i>Entregar
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// =============================================================================
// Subcomponentes
// =============================================================================

function GuildHeader({ rank, reputation, tokens, onClose }: {
  rank: ReturnType<typeof getGuildRank>;
  reputation: number;
  tokens: number;
  onClose: () => void;
}) {
  return (
    <div
      className="flex items-center justify-between px-4 py-3"
      style={{
        background: `linear-gradient(90deg, ${rank.color}30, ${rank.color}10, ${rank.color}30)`,
        borderBottom: `2px solid ${rank.color}`,
      }}
    >
      <div className="flex items-center gap-3">
        <div>
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)', lineHeight: 1 }}>
            Sala da Guilda
          </h3>
          <div className="flex items-center gap-2 mt-1 text-xs" style={{ color: 'var(--rr-m)' }}>
            {/* v0.44.7: moedas padronizadas — PR = estrela branca, TK = diamante roxo */}
            <span><i className="fas fa-star mr-1" style={{ color: '#fff' }}></i>{reputation} PR</span>
            <span style={{ opacity: 0.5 }}>·</span>
            <span><i className="fas fa-gem mr-1" style={{ color: '#9b59b6' }}></i>{tokens} tokens</span>
          </div>
        </div>
      </div>
      <button className="rr-btn rr-btn-sm" style={{ padding: '5px 12px' }} onClick={onClose}>
        <i className="fas fa-xmark mr-1"></i>Fechar
      </button>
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
        <span
          style={{
            position: 'absolute', top: 4, right: 4,
            width: 8, height: 8, borderRadius: '50%',
            background: '#ff6b35', boxShadow: '0 0 6px #ff6b35',
          }}
        />
      )}
    </button>
  );
}

// =============================================================================
// RankPanel
// =============================================================================

function RankPanel({ rank, rankProgress, tokens, tokensClaimable, weeklyTokens, onClaimTokens, guild }: {
  rank: ReturnType<typeof getGuildRank>;
  rankProgress: ReturnType<typeof getRankProgress>;
  tokens: number;
  tokensClaimable: boolean;
  weeklyTokens: number;
  onClaimTokens: () => void;
  guild: any;
}) {
  const { current, next, prIntoCurrent, prNeededForNext, pct } = rankProgress;
  return (
    <div>
      {/* ===== Card do rank atual ===== */}
      <div
        className="rr-card mb-4"
        style={{
          padding: 16,
          background: `linear-gradient(135deg, ${rank.color}25, transparent)`,
          borderColor: rank.color,
        }}
      >
        <div className="flex items-center gap-4 mb-3">
          <div
            style={{
              width: 64, height: 64, borderRadius: 8,
              background: `linear-gradient(135deg, ${rank.color}, ${rank.color}80)`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: `0 0 24px ${rank.color}80, inset 0 0 12px rgba(0,0,0,0.5)`,
              border: '2px solid rgba(255,255,255,0.25)',
            }}
          >
            <i className={`fas ${rank.icon} text-3xl`} style={{ color: '#fff', textShadow: '0 2px 6px rgba(0,0,0,0.7)' }}></i>
          </div>
          <div className="flex-1">
            <div className="text-xs uppercase tracking-widest" style={{ color: 'var(--rr-m)' }}>Rank Atual</div>
            <div className="rr-font-cinzel text-2xl font-bold" style={{ color: rank.color }}>
              {rank.emoji} {rank.name}
            </div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--rr-m)' }}>
              {rank.goldBonusPct > 0 && <span className="mr-3"><i className="fas fa-coins mr-1" style={{ color: '#daa520' }}></i>+{Math.round(rank.goldBonusPct * 100)}% ouro</span>}
              {/* v0.44.8: bônus de EXP usa fa-bolt azul — antes fa-star azul, confundível com PR */}
              {rank.expBonusPct > 0 && <span className="mr-3"><i className="fas fa-bolt mr-1" style={{ color: '#5dade2' }}></i>+{Math.round(rank.expBonusPct * 100)}% EXP</span>}
              {rank.weeklyTokens > 0 && <span><i className="fas fa-gem mr-1" style={{ color: '#9b59b6' }}></i>{rank.weeklyTokens} tokens/sem</span>}
              {rank.goldBonusPct === 0 && rank.expBonusPct === 0 && rank.weeklyTokens === 0 && (
                <span style={{ fontStyle: 'italic', opacity: 0.7 }}>Sem bônus ainda</span>
              )}
            </div>
          </div>
        </div>

        {/* Barra de progresso para próximo rank */}
        {next ? (
          <div>
            <div className="flex justify-between text-xs mb-1" style={{ color: 'var(--rr-m)' }}>
              <span>Progresso para <b style={{ color: next.color }}>{next.emoji} {next.name}</b></span>
              <span><i className="fas fa-star mr-1" style={{ color: '#fff' }}></i>{prIntoCurrent}/{prNeededForNext} PR</span>
            </div>
            <div style={{ height: 12, background: 'rgba(0,0,0,0.4)', borderRadius: 6, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)' }}>
              <div
                style={{
                  height: '100%',
                  width: `${pct * 100}%`,
                  background: `linear-gradient(90deg, ${rank.color}, ${next.color})`,
                  transition: 'width 0.4s ease',
                  boxShadow: `0 0 8px ${next.color}80`,
                }}
              />
            </div>
            <div className="text-xs mt-1 text-center" style={{ color: 'var(--rr-m)' }}>
              Faltam <b style={{ color: '#fff' }}>{prNeededForNext - prIntoCurrent} Pontos de Rank</b> para o próximo rank.
            </div>
          </div>
        ) : (
          <div className="text-center text-sm py-2" style={{ color: '#daa520' }}>
            <i className="fas fa-trophy mr-2"></i>
            Você alcançou o rank máximo — LENDA!
          </div>
        )}
      </div>

      {/* ===== Tokens semanais ===== */}
      <div className="rr-card mb-4" style={{ padding: 14, borderColor: '#9b59b6' }}>
        <div className="flex justify-between items-center">
          <div>
            <div className="text-sm font-semibold" style={{ color: '#fff' }}>
              <i className="fas fa-gem mr-2" style={{ color: '#9b59b6' }}></i>
              Tokens Semanais
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>
              Seu rank concede <b style={{ color: '#9b59b6' }}>{weeklyTokens} tokens</b> por semana.
            </div>
          </div>
          <button
            className="rr-btn rr-btn-sm"
            disabled={!tokensClaimable}
            onClick={onClaimTokens}
            style={{
              opacity: tokensClaimable ? 1 : 0.4,
              cursor: tokensClaimable ? 'pointer' : 'not-allowed',
              background: tokensClaimable ? 'linear-gradient(135deg, #9b59b6, #8e44ad)' : undefined,
              borderColor: '#9b59b6',
            }}
          >
            <i className="fas fa-hand-holding-dollar mr-1"></i>
            {tokensClaimable ? `Resgatar +${weeklyTokens}` : 'Resgatado'}
          </button>
        </div>
      </div>

      {/* ===== Estatísticas ===== */}
      <div className="grid grid-cols-3 gap-2 mt-3">
        <StatCard icon="fa-fire-flame-simple" label="Eliminação" value={guild.completedElemental} color="#ff6b35" />
        <StatCard icon="fa-skull-crossbones" label="Ameaças" value={guild.completedAlpha} color="#e74c3c" />
        <StatCard icon="fa-paw" label="Press" value={guild.completedPrey} color="#27ae60" />
      </div>
    </div>
  );
}

function StatCard({ icon, label, value, color }: { icon: string; label: string; value: number; color: string }) {
  return (
    <div className="rr-card text-center" style={{ padding: 10, borderColor: `${color}40` }}>
      <i className={`fas ${icon} text-lg`} style={{ color }}></i>
      <div className="text-xl font-bold mt-1" style={{ color: '#fff' }}>{value}</div>
      <div className="text-xs" style={{ color: 'var(--rr-m)' }}>{label}</div>
    </div>
  );
}

// =============================================================================
// MissionsPanel
// =============================================================================

function MissionsPanel({ guild, currentDay, monster, onAccept, onAbandon, onClaim, onStartPrey }: {
  guild: any;
  currentDay: number;
  monster: Monster | null;
  onAccept: (type: GuildMissionType) => void;
  onAbandon: () => void;
  onClaim: () => void;
  onStartPrey: () => void;
}) {
  const active = guild.activeMission;

  return (
    <div>
      {/* ===== Missão ativa (se houver) ===== */}
      {active && (
        <div
          className="rr-card mb-4"
          style={{
            padding: 14,
            borderColor: active.completed ? '#2ecc71' : 'var(--rr-a)',
            background: active.completed ? 'rgba(46, 204, 113, 0.08)' : 'rgba(255, 107, 53, 0.05)',
          }}
        >
          <div className="flex justify-between items-start">
            <div className="flex-1">
              <div className="text-xs uppercase tracking-widest" style={{ color: 'var(--rr-m)' }}>
                {active.completed ? '✓ Missão Completa!' : 'Missão Ativa'}
              </div>
              <div className="text-base font-bold" style={{ color: '#fff' }}>
                {MISSION_CATALOG.find((m) => m.type === active.type)?.title}
              </div>
              {/* v0.34.1: Mostra elemento-alvo para missões elementais ativas */}
              {active.type === 'elemental' && active.targetElement && (
                <div className="text-xs mt-0.5" style={{ color: EL[active.targetElement].color }}>
                  <i className={`fas ${EL[active.targetElement].icon} mr-1`}></i>
                  Alvos: inimigos {EL[active.targetElement].name}
                </div>
              )}
              {/* v0.34.1: Mostra nome da PREY para missões de presa ativas */}
              {active.type === 'prey' && active.preyId && (() => {
                const prey = PREY_CATALOG.find((p) => p.id === active.preyId);
                return prey ? (
                  <div className="text-xs mt-0.5" style={{ color: prey.color }}>
                    <i className={`fas ${prey.icon} mr-1`}></i>
                    Alvo: {prey.name} — {prey.title}
                  </div>
                ) : null;
              })()}
              <div className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>
                Aceita no dia {active.acceptedDay} · Expira no dia {active.expiresDay}
                {(currentDay > active.expiresDay) && <span style={{ color: '#e74c3c' }}> · EXPIRADA</span>}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs" style={{ color: 'var(--rr-m)' }}>Progresso</div>
              <div className="text-lg font-bold" style={{ color: active.completed ? '#2ecc71' : '#fff' }}>
                {active.progress}/{active.target}
              </div>
            </div>
          </div>

          {/* Barra de progresso */}
          <div style={{ height: 8, background: 'rgba(0,0,0,0.4)', borderRadius: 4, marginTop: 10, overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${Math.min(100, (active.progress / active.target) * 100)}%`,
                background: active.completed
                  ? 'linear-gradient(90deg, #27ae60, #2ecc71)'
                  : 'linear-gradient(90deg, var(--rr-a), #ff6b35)',
                transition: 'width 0.4s ease',
              }}
            />
          </div>

          {active.type === 'prey' && !active.completed && (
            <div className="text-xs mt-2" style={{ color: preyClues(active) >= PREY_CLUES ? '#2ecc71' : 'var(--rr-al)' }}>
              <i className="fas fa-magnifying-glass mr-1"></i>
              Pistas {preyClues(active)}/{PREY_CLUES}{' '}
              {Array.from({ length: PREY_CLUES }, (_, i) => (
                <i key={i} className="fas fa-paw mr-1" style={{ opacity: i < preyClues(active) ? 1 : 0.25 }}></i>
              ))}
              {preyClues(active) < PREY_CLUES ? '· vença qualquer luta para achá-las' : '· a Presa foi localizada!'}
            </div>
          )}

          {/* Recompensas previstas */}
          <div className="flex flex-wrap gap-3 mt-3 text-xs">
            {/* v0.44.8: ícones padronizados — EXP = fa-bolt azul (antes fa-star azul),
                PR = fa-star branca (antes fa-star-of-life, que parecia um asterisco) */}
            {active.rewards.gold > 0 && <span><i className="fas fa-coins mr-1" style={{ color: '#daa520' }}></i>{active.rewards.gold} ouro</span>}
            {active.rewards.exp > 0 && <span><i className="fas fa-bolt mr-1" style={{ color: '#5dade2' }}></i>{active.rewards.exp} EXP</span>}
            <span><i className="fas fa-gem mr-1" style={{ color: '#9b59b6' }}></i>{active.rewards.tokens} tokens</span>
            <span><i className="fas fa-star mr-1" style={{ color: '#fff' }}></i>{active.rewards.pr} PR</span>
            {active.rewards.drops && active.rewards.drops.map((d: string) => {
              const def = getItemDef(d);
              return def && <span key={d}><i className={`fas ${def.icon} mr-1`} style={{ color: def.color }}></i>{def.name}</span>;
            })}
          </div>

          {/* Ações */}
          <div className="flex gap-2 mt-3">
            {active.completed ? (
              <button className="rr-btn rr-btn-sm" onClick={onClaim} style={{ background: 'linear-gradient(135deg, #27ae60, #2ecc71)', borderColor: '#27ae60' }}>
                <i className="fas fa-gift mr-1"></i>Resgatar Recompensas
              </button>
            ) : active.type === 'prey' ? (
              <button className="rr-btn rr-btn-sm" onClick={onStartPrey} style={{ background: 'linear-gradient(135deg, #8e44ad, #9b59b6)', borderColor: '#8e44ad' }}>
                <i className="fas fa-crosshairs mr-1"></i>{preyClues(active) < PREY_CLUES ? `Pistas ${preyClues(active)}/${PREY_CLUES}` : 'Caçar PREY'}
              </button>
            ) : (
              <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
                <i className="fas fa-info-circle mr-1"></i>
                Complete batalhas para progredir. Vitórias contra ALFAs contam para a missão de Ameaças.
              </div>
            )}
            <button className="rr-btn rr-btn-sm rr-btn-danger ml-auto" onClick={onAbandon}>
              <i className="fas fa-xmark mr-1"></i>Abandonar
            </button>
          </div>
        </div>
      )}

      {/* ===== Quadro de missões disponíveis ===== */}
      <div className="text-sm font-semibold mb-2" style={{ color: 'var(--rr-al)' }}>
        <i className="fas fa-thumbtack mr-2"></i>Quadro de Missões
      </div>
      <div className="flex flex-col gap-2">
        {MISSION_CATALOG.map((cat) => {
          const preview = previewMission(cat.type, { guild }, currentDay);
          const isActive = active?.type === cat.type;
          return (
            <div
              key={cat.type}
              className="rr-card"
              style={{
                padding: 10,
                opacity: !preview.available && !isActive ? 0.6 : 1,
                borderColor: isActive ? 'var(--rr-a)' : preview.available ? 'var(--rr-br)' : 'rgba(120,120,120,0.3)',
                // v0.44.7: nada de conteúdo vazando para fora da área da missão
                overflow: 'hidden',
              }}
            >
              {/* v0.44.8 (restructure): card reorganizado em 3 faixas de largura
                  total — topo (ícone + título + cadência), conteúdo (descrição,
                  alvo/PREY e recompensas) e ação na base. Antes a ação vivia numa
                  coluna à direita que espremia o texto; agora tudo é full-width. */}
              {/* Linha do topo: ícone da categoria + título + badge de cadência */}
              <div className="flex items-center gap-2">
                <div
                  style={{
                    width: 40, height: 40, borderRadius: 6,
                    background: 'rgba(0,0,0,0.4)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    border: '1px solid var(--rr-br)',
                    flexShrink: 0,
                  }}
                >
                  <i className={`fas ${cat.icon} text-lg`} style={{ color: 'var(--rr-a)' }}></i>
                </div>
                <div className="flex-1 min-w-0 flex items-center gap-2 flex-wrap">
                  <span className="font-semibold" style={{ color: '#fff' }}>{cat.title}</span>
                  <span
                    className="text-xs px-1.5 py-0.5 rounded"
                    style={{ background: 'rgba(0,0,0,0.4)', color: 'var(--rr-m)' }}
                  >
                    {cat.cadence}
                  </span>
                </div>
              </div>

              {/* v0.44.8: bloco de conteúdo — usa toda a largura do card */}
              <div className="mt-2">
                {cat.description && (
                  <div className="text-xs" style={{ color: 'var(--rr-m)' }}>{cat.description}</div>
                )}

                {/* v0.34.1: Elemento-alvo para missões elementais */}
                {cat.type === 'elemental' && preview.targetElement && (
                  <div className="flex items-center gap-2 mt-2 p-2 rounded" style={{ background: `${EL[preview.targetElement].color}20`, border: `1px solid ${EL[preview.targetElement].color}50` }}>
                    <i className={`fas ${EL[preview.targetElement].icon}`} style={{ color: EL[preview.targetElement].color, fontSize: 16 }}></i>
                    <div>
                      <div className="text-xs" style={{ color: 'var(--rr-m)' }}>Elemento-alvo desta semana:</div>
                      <div className="text-sm font-bold" style={{ color: EL[preview.targetElement].color }}>
                        {EL[preview.targetElement].name}
                      </div>
                    </div>
                  </div>
                )}

                {/* v0.34.1: Detalhes da PREY para missões de Caça de Presa */}
                {cat.type === 'prey' && preview.preyInfo && (
                  <div className="mt-2 p-2 rounded" style={{ background: `${preview.preyInfo.color}15`, border: `1px solid ${preview.preyInfo.color}50` }}>
                    <div className="flex items-start gap-2">
                      <div
                        style={{
                          width: 32, height: 32, borderRadius: 4,
                          background: `${preview.preyInfo.color}30`,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          border: `1px solid ${preview.preyInfo.color}`,
                          flexShrink: 0,
                        }}
                      >
                        <i className={`fas ${preview.preyInfo.icon}`} style={{ color: preview.preyInfo.color, fontSize: 14 }}></i>
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold" style={{ color: preview.preyInfo.color }}>
                            {preview.preyInfo.name}
                          </span>
                          <span className="text-xs italic" style={{ color: 'var(--rr-m)' }}>
                            {preview.preyInfo.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 mt-0.5 text-xs">
                          <span style={{ color: EL[preview.preyInfo.element].color }}>
                            <i className={`fas ${EL[preview.preyInfo.element].icon} mr-1`}></i>
                            {EL[preview.preyInfo.element].name}
                          </span>
                          <span style={{ color: 'var(--rr-m)' }}>
                            <i className="fas fa-chart-simple mr-1"></i>Nv.{preview.preyInfo.levelPreview}
                          </span>
                        </div>
                        <div className="text-xs mt-1" style={{ color: 'var(--rr-m)', fontStyle: 'italic' }}>
                          {preview.preyInfo.description}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Preview de alvos e recompensas */}
                <div className="flex flex-wrap gap-2 mt-2 text-xs">
                  {/* v0.34.2: Esconde a contagem de alvos para missões de Prey (é sempre 1 fera única — redundante) */}
                  {cat.type !== 'prey' && (
                    <span style={{ color: '#fff' }}>
                      <i className="fas fa-bullseye mr-1" style={{ color: 'var(--rr-a)' }}></i>
                      {preview.mission.target} alvo{preview.mission.target === 1 ? '' : 's'}
                    </span>
                  )}
                  {/* v0.44.8: ícones de recompensa padronizados — ouro = fa-coins,
                      EXP = fa-bolt azul com rótulo "EXP" (antes fa-star azul,
                      confundível com PR), TK = fa-gem roxa com rótulo "TK",
                      PR = fa-star branca (antes fa-star-of-life) */}
                  {preview.mission.rewards.gold > 0 && <span><i className="fas fa-coins mr-1" style={{ color: '#daa520' }}></i>{preview.mission.rewards.gold}</span>}
                  {preview.mission.rewards.exp > 0 && <span><i className="fas fa-bolt mr-1" style={{ color: '#5dade2' }}></i>{preview.mission.rewards.exp} EXP</span>}
                  <span><i className="fas fa-gem mr-1" style={{ color: '#9b59b6' }}></i>{preview.mission.rewards.tokens} TK</span>
                  <span><i className="fas fa-star mr-1" style={{ color: '#fff' }}></i>{preview.mission.rewards.pr} PR</span>
                </div>
              </div>

              {/* v0.44.8: linha de ação — largura total na base do card
                  (antes: coluna apertada à direita com botão compacto) */}
              <div className="mt-2">
                {isActive ? (
                  <div className="text-xs px-2 py-1 rounded w-full text-center" style={{ background: 'var(--rr-a)', color: '#fff' }}>
                    <i className="fas fa-check mr-1"></i>Ativa
                  </div>
                ) : preview.available ? (
                  <button
                    className="rr-btn w-full"
                    disabled={!!active && !active.claimed}
                    onClick={() => onAccept(cat.type)}
                    style={{
                      opacity: (active && !active.claimed) ? 0.4 : 1,
                      cursor: (active && !active.claimed) ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <i className="fas fa-hand-paper mr-1"></i>Aceitar
                  </button>
                ) : (
                  <div
                    className="text-xs rounded w-full text-center"
                    style={{ background: 'rgba(0,0,0,0.3)', color: 'var(--rr-m)', border: '1px dashed var(--rr-br)', padding: 6 }}
                  >
                    <i className="fas fa-clock mr-1"></i>
                    Disponível em {preview.daysUntil}d
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Aviso de regra */}
      <div className="text-xs mt-3 p-2 rounded" style={{ background: 'rgba(0,0,0,0.3)', color: 'var(--rr-m)' }}>
        <i className="fas fa-circle-info mr-1"></i>
        Você pode ter apenas <b>1 missão ativa por vez</b>. Missões expiram em <b>15 dias</b>.
        Cooldown após concluir: elemental 7d, ameaças 15d, presa 30d.
      </div>
    </div>
  );
}

// =============================================================================
// CounterPanel — balcão de equipamentos + receitas + fragmentos
// =============================================================================

function CounterPanel({ guild, rank, gold, inventory, counterInfo, onRefresh, onBuyCounter, onBuyConsumable, onBuyRecipe, onBuyFragment, onBuyAllFragments, fragQtys, setFragQty }: {
  guild: any;
  rank: ReturnType<typeof getGuildRank>;
  gold: number;
  inventory: InventoryState;
  counterInfo: ReturnType<typeof getCounterRefreshInfo>;
  onRefresh: () => void;
  onBuyCounter: (offerIdx: number, payment: 'gold' | 'tokens') => void;
  onBuyConsumable: (offerIdx: number) => void;
  onBuyRecipe: (recipeId: string) => void;
  onBuyFragment: (fragmentId: string, qty: number) => void;
  onBuyAllFragments: () => void;
  fragQtys: Record<string, number>;
  setFragQty: (fragId: string, qty: number) => void;
}) {
  const offers = guild.counterOffers || [];
  const learnedSet = new Set(inventory.learnedRecipes || []);
  const preyEssenceQty = inventory.stackable?.['prey_essence'] || 0;

  // v0.34.1: Filtra receitas por rank — só mostra receitas cujo minRank seja <= rank atual.
  // Cada rank tem um índice na hierarquia (0=Recreta ... 5=Lenda). Se o índice do rank
  // atual for >= o índice do minRank da receita, ela é visível.
  const currentRankIdx = GUILD_RANKS.findIndex((r) => r.id === rank.id);
  const cycleRecipes = guildRecipesInCycle(guild.counterRefreshDay);
  const visibleRecipes = cycleRecipes.filter((r) => {
    const minIdx = GUILD_RANKS.findIndex((rr) => rr.id === r.minRank);
    return currentRankIdx >= minIdx;
  });
  const lockedRecipes = cycleRecipes.filter((r) => !visibleRecipes.includes(r));
  // v0.34.2: Calcula custo total de todos os fragmentos selecionados.
  const totalFragQty = Object.values(fragQtys).reduce((sum, q) => sum + (q || 0), 0);
  const totalFragCost = TOKEN_COSTS.elementalFragment * totalFragQty;
  const canAffordFrag = guild.tokens >= totalFragCost;

  return (
    <div>
      {/* ===== Balcão de equipamentos ===== */}
      <div className="rr-card mb-3" style={{ padding: 12, borderColor: rank.color }}>
        <div className="flex justify-between items-center mb-2">
          <div className="text-sm font-semibold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-store mr-2" style={{ color: rank.color }}></i>
            Balcão da Guilda
          </div>
          <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
            <i className="fas fa-clock-rotate-left mr-1"></i>
            {counterInfo.daysUntilRefresh > 0
              ? `Renova em ${counterInfo.daysUntilRefresh}d`
              : 'Renova hoje'}
          </div>
        </div>

        {offers.length === 0 ? (
          <div className="text-center py-3 text-xs" style={{ color: 'var(--rr-m)' }}>
            <i className="fas fa-box-open text-2xl block mb-1" style={{ color: 'var(--rr-br)' }}></i>
            Balcão vazio. Aguarde o próximo ciclo (15 dias).
            <button className="rr-btn rr-btn-sm block mx-auto mt-2" onClick={onRefresh}>
              <i className="fas fa-rotate mr-1"></i>Reabastecer agora
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {offers.map((offer: any, idx: number) => {
              const def = getItemDef(offer.itemId);
              if (!def) return null;
              return (
                <div
                  key={idx}
                  className="rr-card"
                  style={{
                    padding: 10,
                    opacity: offer.bought ? 0.4 : 1,
                    borderColor: def.color,
                  }}
                >
                  <div className="flex items-start gap-2">
                    <div
                      style={{
                        width: 36, height: 36, borderRadius: 4,
                        background: `${def.color}25`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        border: `1px solid ${def.color}`,
                      }}
                    >
                      <i className={`fas ${def.icon}`} style={{ color: def.color }}></i>
                    </div>
                    <div className="flex-1">
                      <div className="text-sm font-semibold" style={{ color: '#fff' }}>{def.name}</div>
                      <div className="text-xs" style={{ color: 'var(--rr-m)' }}>{def.description}</div>
                    </div>
                  </div>
                  <div className="flex gap-1 mt-2">
                    {/* v0.44.7: padrão de compra — ouro = outline da loja; tokens = base roxa tingida */}
                    <button
                      className="rr-btn rr-btn-sm flex-1"
                      disabled={offer.bought || gold < offer.goldPrice}
                      onClick={() => onBuyCounter(idx, 'gold')}
                      style={(offer.bought || gold < offer.goldPrice) ? BUY_DISABLED_STYLE : buyButtonStyle('gold')}
                    >
                      <i className="fas fa-coins mr-1"></i>{formatGold(offer.goldPrice)}
                    </button>
                    <button
                      className="rr-btn rr-btn-sm flex-1"
                      disabled={offer.bought || guild.tokens < offer.tokenPrice}
                      onClick={() => onBuyCounter(idx, 'tokens')}
                      style={(offer.bought || guild.tokens < offer.tokenPrice) ? BUY_DISABLED_STYLE : buyButtonStyle('tokens')}
                    >
                      <i className="fas fa-gem mr-1"></i>{offer.tokenPrice}
                    </button>
                  </div>
                  {offer.bought && (
                    <div className="text-xs text-center mt-1" style={{ color: '#2ecc71' }}>
                      <i className="fas fa-check mr-1"></i>Comprado
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ===== Consumíveis (tokens) ===== */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
          {(guild.consumableOffers || []).map((offer: any, idx: number) => {
            const def = getItemDef(offer.itemId);
            if (!def) return null;
            const off = offer.stock <= 0 || guild.tokens < offer.tokenPrice;
            return (
              <div key={offer.itemId} className="rr-card" style={{ padding: 10, opacity: offer.stock <= 0 ? 0.4 : 1, borderColor: def.color }}>
                <div className="flex items-start gap-2">
                  <div style={{ width: 36, height: 36, borderRadius: 4, background: `${def.color}25`, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${def.color}` }}>
                    <i className={`fas ${def.icon}`} style={{ color: def.color }}></i>
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-semibold" style={{ color: '#fff' }}>{def.name}</div>
                    <div className="text-xs" style={{ color: 'var(--rr-m)' }}>{def.description}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
                    {offer.stock > 0 ? `Restam ${offer.stock}` : 'Esgotado'}
                  </span>
                  <button
                    className="rr-btn rr-btn-sm flex-1"
                    disabled={off}
                    onClick={() => onBuyConsumable(idx)}
                    style={off ? BUY_DISABLED_STYLE : buyButtonStyle('tokens')}
                  >
                    <i className="fas fa-gem mr-1"></i>{offer.tokenPrice}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ===== Receitas da guilda ===== */}
      <div className="rr-card mb-3" style={{ padding: 12 }}>
        <div className="flex justify-between items-center mb-2">
          <div className="text-sm font-semibold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-scroll mr-2" style={{ color: '#b388ff' }}></i>
            Receitas da Guilda
          </div>
          <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
            {/* v0.44.7: EP padronizada — pata de animal verde */}
            <i className="fas fa-paw mr-1" style={{ color: '#27ae60' }}></i>
            Essência de Presa: <b style={{ color: '#fff' }}>{preyEssenceQty}</b>
          </div>
        </div>
        <div className="text-xs mb-2" style={{ color: 'var(--rr-m)' }}>
          Os tônicos se revezam a cada 15 dias.
        </div>
        <div className="flex flex-col gap-2">
          {visibleRecipes.length === 0 && (
            <div className="text-center py-3 text-xs" style={{ color: 'var(--rr-m)' }}>
              <i className="fas fa-lock text-2xl block mb-1" style={{ color: 'var(--rr-br)' }}></i>
              Nenhuma receita disponível para seu rank ainda. Suba de rank para desbloquear receitas.
            </div>
          )}
          {visibleRecipes.map((recipe) => {
            const learned = learnedSet.has(recipe.id);
            const result = getItemDef(recipe.resultItemId);
            const canAfford = guild.tokens >= recipe.tokenCost;
            const tierColor = recipe.tier === 'basic' ? '#7d7d7d' : recipe.tier === 'rare' ? '#27ae60' : '#8e44ad';
            return (
              <div key={recipe.id} className="rr-card" style={{ padding: 10, borderColor: `${tierColor}40`, opacity: learned ? 0.6 : 1 }}>
                <div className="flex items-start gap-2">
                  <div style={{
                    width: 32, height: 32, borderRadius: 4,
                    background: `${tierColor}25`, border: `1px solid ${tierColor}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <i className={`fas ${result?.icon || 'fa-scroll'}`} style={{ color: tierColor }}></i>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold" style={{ color: '#fff' }}>{recipe.name}</span>
                      <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: `${tierColor}30`, color: tierColor, textTransform: 'uppercase', fontSize: 9 }}>
                        {recipe.tier}
                      </span>
                    </div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--rr-m)' }}>{recipe.description}</div>
                    <div className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>
                      <span className="mr-3"><i className="fas fa-coins mr-1" style={{ color: '#daa520' }}></i>{recipe.goldCost}</span>
                      {Object.entries(recipe.materials).map(([mid, qty]) => {
                        const m = getItemDef(mid);
                        if (!m) return null;
                        const have = inventory.stackable?.[mid] || 0;
                        const enough = have >= (qty as number);
                        return (
                          <span key={mid} className="mr-2" style={{ color: enough ? '#2ecc71' : '#e74c3c' }}>
                            <i className={`fas ${m.icon} mr-1`} style={{ color: m.color }}></i>{qty as number}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    {learned ? (
                      <span className="text-xs px-2 py-1 rounded" style={{ background: 'rgba(46,204,113,0.2)', color: '#2ecc71' }}>
                        <i className="fas fa-check mr-1"></i>Aprendida
                      </span>
                    ) : (
                      <button
                        className="rr-btn rr-btn-sm"
                        disabled={!canAfford}
                        onClick={() => onBuyRecipe(recipe.id)}
                        style={canAfford ? buyButtonStyle('tokens') : BUY_DISABLED_STYLE}
                      >
                        <i className="fas fa-gem mr-1"></i>{recipe.tokenCost}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {lockedRecipes.length > 0 && (
          <div className="mt-2 text-xs text-center" style={{ color: 'var(--rr-br)' }}>
            <i className="fas fa-lock mr-1"></i>
            {lockedRecipes.length} receita{lockedRecipes.length === 1 ? '' : 's'} bloqueada{lockedRecipes.length === 1 ? '' : 's'} — suba de rank para desbloquear.
          </div>
        )}
      </div>

      {/* ===== Fragmentos elementais ===== */}
      <div className="rr-card" style={{ padding: 12 }}>
        <div className="flex justify-between items-center mb-2">
          <div className="text-sm font-semibold" style={{ color: 'var(--rr-al)' }}>
            {/* v0.44.8: diamante roxo do TK (antes diamante azul) — fragmentos são
                comprados com tokens da guilda */}
            <i className="fas fa-gem mr-2" style={{ color: '#9b59b6' }}></i>
            Fragmentos Elementais
          </div>
          <div className="text-xs" style={{ color: 'var(--rr-m)' }}>
            Custo: <b style={{ color: '#9b59b6' }}>{TOKEN_COSTS.elementalFragment} tokens</b> cada
          </div>
        </div>

        {/* v0.34.2: Seletor de quantidade individual por elemento + botão de compra final */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
          {ELEMENTAL_FRAGMENT_IDS.map((frag) => {
            const qty = fragQtys[frag.id] || 0;
            return (
              <div
                key={frag.id}
                className="rr-card"
                style={{ padding: 10, borderColor: frag.color, textAlign: 'center' }}
              >
                <i className={`fas ${frag.icon} text-2xl`} style={{ color: frag.color }}></i>
                <div className="text-xs mt-1" style={{ color: '#fff' }}>{frag.name}</div>
                {/* Seletor [- qty +] abaixo de cada elemento */}
                <div className="flex items-center justify-center gap-1 mt-1.5">
                  <button
                    className="rr-btn rr-btn-sm"
                    style={{ padding: '1px 7px', minWidth: 24, lineHeight: 1 }}
                    onClick={() => setFragQty(frag.id, qty - 1)}
                    disabled={qty <= 0}
                  >
                    <i className="fas fa-minus" style={{ fontSize: 9 }}></i>
                  </button>
                  <span className="text-sm font-bold" style={{ color: qty > 0 ? frag.color : 'var(--rr-m)', minWidth: 20, textAlign: 'center' }}>{qty}</span>
                  <button
                    className="rr-btn rr-btn-sm"
                    style={{ padding: '1px 7px', minWidth: 24, lineHeight: 1 }}
                    onClick={() => setFragQty(frag.id, qty + 1)}
                    disabled={qty >= 99}
                  >
                    <i className="fas fa-plus" style={{ fontSize: 9 }}></i>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Botão de compra final com preço total */}
        <button
          className="rr-btn w-full"
          disabled={totalFragQty === 0 || !canAffordFrag}
          onClick={onBuyAllFragments}
          style={{
            ...((totalFragQty === 0 || !canAffordFrag) ? BUY_DISABLED_STYLE : buyButtonStyle('tokens')),
            padding: '8px 16px',
          }}
        >
          <i className="fas fa-cart-shopping mr-2"></i>
          {totalFragQty === 0
            ? 'Selecione quantidades'
            : `Comprar ${totalFragQty}x — ${totalFragCost} tokens`}
        </button>
      </div>

      {/* v0.44.7: o descritivo de usos da Essência de Presa foi REMOVIDO daqui —
          falava de custos sem explicar nada ("Usos: 1 básica · 3 rara...").
          A descrição de funcionalidade das moedas agora vive no INVENTÁRIO
          (chips de TK/PR/EP com tooltip), onde o jogador consulta de verdade. */}
    </div>
  );
}

// =============================================================================
// ActiveMissionBar — footer persistente
// =============================================================================

function ActiveMissionBar({ mission, currentDay, onClaim, onStartPrey }: {
  mission: any;
  currentDay: number;
  onClaim: () => void;
  onStartPrey: () => void;
}) {
  const cat = MISSION_CATALOG.find((m) => m.type === mission.type);
  const expired = currentDay > mission.expiresDay && !mission.completed;
  return (
    <div
      className="flex items-center justify-between px-3 py-2"
      style={{
        background: mission.completed ? 'rgba(46, 204, 113, 0.15)' : expired ? 'rgba(231, 76, 60, 0.15)' : 'rgba(255, 107, 53, 0.1)',
        borderTop: `1px solid ${mission.completed ? '#2ecc71' : expired ? '#e74c3c' : 'var(--rr-a)'}`,
      }}
    >
      <div className="flex items-center gap-2 text-xs">
        <i className={`fas ${cat?.icon || 'fa-scroll'}`} style={{ color: mission.completed ? '#2ecc71' : expired ? '#e74c3c' : 'var(--rr-a)' }}></i>
        <span style={{ color: '#fff' }}>
          {cat?.title}
        </span>
        <span style={{ color: 'var(--rr-m)' }}>
          {mission.progress}/{mission.target}
        </span>
        {mission.completed && <span style={{ color: '#2ecc71' }}>· Pronta para resgate!</span>}
        {expired && <span style={{ color: '#e74c3c' }}>· Expirada</span>}
      </div>
      <div className="flex gap-1">
        {mission.completed ? (
          <button className="rr-btn rr-btn-sm" onClick={onClaim} style={{ background: 'linear-gradient(135deg, #27ae60, #2ecc71)', borderColor: '#27ae60' }}>
            <i className="fas fa-gift mr-1"></i>Resgatar
          </button>
        ) : mission.type === 'prey' && !expired ? (
          <button className="rr-btn rr-btn-sm" onClick={onStartPrey} style={{ background: 'linear-gradient(135deg, #8e44ad, #9b59b6)', borderColor: '#8e44ad' }}>
            <i className="fas fa-crosshairs mr-1"></i>{preyClues(mission) < PREY_CLUES ? `Pistas ${preyClues(mission)}/${PREY_CLUES}` : 'Caçar'}
          </button>
        ) : null}
      </div>
    </div>
  );
}

// =============================================================================
// GuildTutorialModal — modal overlay de tutorial (primeira visita à guilda)
// =============================================================================
// Padrão idêntico ao tutorial do mapa-mundi: overlay com backdrop + zIndex alto
// (260 > 130 do GuildModal), fecha ao confirmar e persiste visitedOnce.
// 4 passos explicando cada aba (Insígnia, Missões, Balcão) + boas-vindas.

function GuildTutorialModal({ step, rank, onNext, onSkip }: {
  step: number;
  rank: ReturnType<typeof getGuildRank>;
  onNext: () => void;
  onSkip: () => void;
}) {
  const steps = [
    {
      icon: 'fa-hand-wave',
      title: 'Bem-vindo à Guilda!',
      text: 'Aqui você sobe de rank completando missões. Cada rank concede bônus passivos de ouro e EXP, além de tokens semanais. Use os tokens para comprar receitas, equipamentos e fragmentos elementais.',
      highlight: null as null | { icon: string; label: string; color: string },
    },
    {
      icon: 'fa-shield',
      title: 'Aba Insígnia — Seu Rank',
      text: 'Mostra seu rank atual, PR acumulado e progresso para o próximo rank. Reivindique aqui seus tokens semanais gratuitos (a quantidade varia por rank).',
      highlight: { icon: 'fa-shield', label: 'Insígnia', color: rank.color },
    },
    {
      icon: 'fa-scroll',
      title: 'Aba Missões — Três Tipos',
      text: 'Eliminação Elemental (semanal, elemento-alvo rotativo), Abates de Ameaças (quinzenal, 5 ALFAs) e Caça de Presa (mensal, fera rara). Apenas 1 missão ativa por vez. Todas dropam Essência de Presa.',
      highlight: { icon: 'fa-scroll', label: 'Missões', color: rank.color },
    },
    {
      icon: 'fa-store',
      title: 'Aba Balcão — Equipamentos e Receitas',
      text: 'A cada 15 dias, 2 amuletos são sorteados do pool do seu rank. Compre com ouro ou tokens. Receitas exclusivas são desbloqueadas por rank — requerem Essência de Presa para fabricar.',
      highlight: { icon: 'fa-store', label: 'Balcão', color: rank.color },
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
          borderColor: rank.color, borderWidth: 2,
          boxShadow: `0 0 30px ${rank.color}60`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex justify-between items-center mb-3 px-4 py-3"
          style={{
            background: `linear-gradient(90deg, ${rank.color}30, ${rank.color}10)`,
            borderBottom: `1px solid ${rank.color}`,
            margin: '-1px -1px 12px -1px',
          }}
        >
          <h3 className="rr-font-cinzel text-base font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className={`fas ${current.icon} mr-2`} style={{ color: rank.color }}></i>
            {current.title}
          </h3>
          <span style={{ fontSize: 10, color: rank.color, fontWeight: 700 }}>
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

        {/* Highlight da aba atual (passos 1-3) */}
        {current.highlight && (
          <div
            className="mx-4 mb-3 p-3 rounded flex items-center gap-3"
            style={{
              background: `${current.highlight.color}20`,
              border: `1px solid ${current.highlight.color}50`,
            }}
          >
            <div
              style={{
                width: 40, height: 40, borderRadius: 6,
                background: `${current.highlight.color}30`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                border: `1px solid ${current.highlight.color}`,
              }}
            >
              <i className={`fas ${current.highlight.icon} text-lg`} style={{ color: current.highlight.color }}></i>
            </div>
            <div>
              <div className="text-xs" style={{ color: 'var(--rr-m)' }}>Veja a aba:</div>
              <div className="text-sm font-bold" style={{ color: current.highlight.color }}>
                {current.highlight.label}
              </div>
            </div>
          </div>
        )}

        {/* Indicador de progresso (pontos) */}
        <div className="flex items-center justify-center gap-2 mb-3">
          {steps.map((_, i) => (
            <div
              key={i}
              style={{
                width: 8, height: 8, borderRadius: '50%',
                background: i === step ? rank.color : 'rgba(255,255,255,0.2)',
                boxShadow: i === step ? `0 0 6px ${rank.color}` : 'none',
                transition: 'all 0.3s ease',
              }}
            />
          ))}
        </div>

        {/* Botões */}
        <div className="flex gap-2 px-4 pb-4">
          <button
            className="rr-btn rr-btn-sm flex-1"
            onClick={onSkip}
            style={{ borderColor: 'var(--rr-br)', color: 'var(--rr-m)' }}
          >
            <i className="fas fa-forward mr-1"></i>Pular
          </button>
          <button
            className="rr-btn rr-btn-sm flex-1"
            onClick={onNext}
            style={{
              background: `linear-gradient(135deg, ${rank.color}, ${rank.color}80)`,
              borderColor: rank.color,
            }}
          >
            {isLast ? (
              <><i className="fas fa-check mr-1"></i>Entendi!</>
            ) : (
              <><i className="fas fa-chevron-right mr-1"></i>Próximo</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
