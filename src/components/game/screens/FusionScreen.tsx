'use client';
/* eslint-disable react-hooks/refs -- Arquitetura do jogo: estado mutável em useRef + forceUpdate()
   no parent (RunaRancher.tsx); leitura de refs durante o render é intencional
   (freezerCanvasRefs.current[i] = el para registrar/descongelar canvases dos slots CRYO). */

import { SFX } from '../sound';
import { useEffect, useRef, useState } from 'react';
import { formatGold } from '../data';
import { gE, gFN } from '../monsterDraw';
import { estimateFusionCost, computeParentProgress, effectiveAge } from '../gameLogic';
import { RARITIES } from '../rarity';
import type { GS } from '../ui';

export interface FusionScreenProps {
  screen: string;
  gsRef: React.MutableRefObject<GS>;
  freezerCanvasRefs: React.MutableRefObject<(HTMLCanvasElement | null)[]>;
  freezerActiveCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  cryoStore: () => void;
  toggleFreezerSlot: (i: number) => void;
  thawMonster: () => void;
  executeFusion: () => void;
  showScreen: (id: string) => void;
}

export default function FusionScreen({
  screen,
  gsRef,
  freezerCanvasRefs,
  freezerActiveCanvasRef,
  cryoStore,
  toggleFreezerSlot,
  thawMonster,
  executeFusion,
  showScreen,
}: FusionScreenProps) {
  const gs = gsRef.current;

  // O monstro só vai para o CRYO depois da animação de gelo.
  const [freezing, setFreezing] = useState(false);
  const storeRef = useRef(cryoStore);
  useEffect(() => { storeRef.current = cryoStore; }, [cryoStore]);
  useEffect(() => { if (screen !== 'fusion') setFreezing(false); }, [screen]);
  useEffect(() => {
    if (!freezing) return;
    const timer = setTimeout(() => { setFreezing(false); storeRef.current(); }, 1300);
    return () => clearTimeout(timer);
  }, [freezing]);

  return (
    <div id="screen-fusion" className={`rr-screen ${screen === 'fusion' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', paddingTop: 16 }}>
      <div className="flex items-center gap-2 mb-1">
        <h2 className="rr-font-cinzel text-2xl font-bold rr-glow-text" style={{ color: 'var(--rr-al)' }}>
          Laboratório
        </h2>
      </div>
      <p className="text-xs mb-3" style={{ color: 'var(--rr-m)' }}>
        Selecione 2 monstros para fundir, ou 1 para descongelar. Status exibidos abaixo.
      </p>

      {gs.monster && (
        <div className="rr-card rr-freeze-card flex items-center gap-3 mb-3 w-full" style={{ maxWidth: 540 }}>
          {freezing && (
            <div className="rr-freeze" aria-hidden="true">
              {[[3, 8, 20], [92, 62, 18], [88, 6, 16], [5, 64, 22], [22, 30, 16], [74, 48, 18], [40, 14, 14], [58, 56, 20], [49, 34, 26]].map(([left, top, size], i) => (
                <i key={i} className="fas fa-snowflake" style={{ left: `${left}%`, top: `${top}%`, fontSize: size, animationDelay: `${i * 0.11}s` }}></i>
              ))}
            </div>
          )}
          <canvas ref={freezerActiveCanvasRef} width={80} height={80} style={{ borderRadius: 8, background: 'rgba(0,0,0,.3)' }}></canvas>
          <div className="flex-1">
            <p className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }}>
              {gs.monster.name} (ativo)
            </p>
            <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
              {gE(gs.monster).name} — {gFN(gs.monster)} Nv.{gs.monster.level}
            </p>
          </div>
          <button className="rr-btn rr-btn-sm rr-btn-cryo" onClick={() => { SFX.freeze(); setFreezing(true); }} disabled={freezing || gs.freezer.length >= 6}>
            <i className="fas fa-snowflake mr-1"></i>CRYO
          </button>
        </div>
      )}

      <div className="grid grid-cols-3 gap-3 w-full mb-3" style={{ maxWidth: 540 }}>
        {Array.from({ length: 6 }).map((_, i) => {
          const fm = gs.freezer[i];
          const sel = gs.freezerSel.indexOf(i) >= 0;
          return (
            <div
              key={i}
              className={`rr-freezer-slot rr-card text-center p-2 ${sel ? 'rr-slot-selected' : ''}`}
              data-tutorial={i === 0 ? 'freezer-monster' : undefined}
              style={{ minHeight: 110, cursor: fm ? 'pointer' : 'default' }}
              onClick={() => fm && toggleFreezerSlot(i)}
            >
              <canvas ref={(el) => {
                freezerCanvasRefs.current[i] = el;
                // clear canvas for empty slots to prevent stale drawing
                if (el && !fm) {
                  const ctx = el.getContext('2d');
                  if (ctx) ctx.clearRect(0, 0, el.width, el.height);
                }
              }} width={64} height={64} style={{ display: 'block', margin: '0 auto', borderRadius: 6, background: 'rgba(0,0,0,.2)' }}></canvas>
              {fm ? (
                <>
                  <p className="text-xs font-bold mt-1" style={{ color: 'var(--rr-al)' }}>
                    {fm.name}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
                    <i className={`fas ${gE(fm).icon}`} style={{ color: gE(fm).color }}></i> Nv.{fm.level}
                  </p>
                  {sel && (
                    <div className="slot-badge" style={{ background: 'var(--rr-a)', color: '#000' }}>
                      {gs.freezerSel.indexOf(i) + 1}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs mt-4" style={{ color: 'var(--rr-br)' }}>
                  <i className="fas fa-snowflake"></i> Vazio
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Botões Descongelar / Fundir — ACIMA dos stats dos selecionados */}
      <div className="flex gap-2 w-full mb-3" style={{ maxWidth: 540 }}>
        <button className="rr-btn rr-btn-sm rr-btn-thaw flex-1" onClick={thawMonster} disabled={!(gs.freezerSel.length === 1 && !gs.monster)} data-tutorial="thaw">
          <i className="fas fa-fire-flame-curved mr-1"></i>Descongelar
        </button>
        <button
          className="rr-btn rr-btn-sm rr-btn-fuse flex-1"
          onClick={executeFusion}
          disabled={gs.freezerSel.length !== 2 || (() => {
            const f1 = gs.freezer[gs.freezerSel[0]];
            const f2 = gs.freezer[gs.freezerSel[1]];
            if (!f1 || !f2) return true;
            const levelOk = f1.level >= 5 && f2.level >= 5;
            const dailyLimitReached = gs.fusionsToday >= 2;
            return !levelOk || dailyLimitReached;
          })()}
        >
          <i className="fas fa-atom mr-2"></i>Fundir Monstros
        </button>
      </div>

      {/* Status dos selecionados (lado a lado) */}
      {gs.freezerSel.length >= 1 && (
        <div className="w-full mb-3" style={{ maxWidth: 540 }}>
          <div className={`grid gap-2 ${gs.freezerSel.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`} style={{ maxWidth: 540, gridTemplateColumns: gs.freezerSel.length === 2 ? '1fr 1fr' : '1fr' }}>
            {gs.freezerSel.map((idx, k) => {
              const sm = gs.freezer[idx];
              if (!sm) return null;
              return (
                <div key={k} className="rr-card" style={{ padding: '6px' }}>
                  {/* Nome à esquerda + Nível/idade empilhados verticalmente à direita */}
                  <div className="flex items-start justify-between mb-1" style={{ gap: 4 }}>
                    <p className="rr-font-cinzel text-xs font-bold" style={{ color: 'var(--rr-al)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <i className={`fas ${gE(sm).icon} mr-1`} style={{ color: gE(sm).color }}></i>
                      {sm.name}
                    </p>
                    {/* Nível + idade compactos à direita */}
                    <div style={{ fontSize: 10, fontWeight: 400, color: 'var(--rr-al)', textAlign: 'right', lineHeight: 1.3, whiteSpace: 'nowrap', flexShrink: 0 }}>
                      <div><i className="fas fa-star mr-0.5"></i>{sm.level}/{sm.maxLevel}</div>
                      <div><i className="fas fa-cake-candles mr-0.5"></i>{effectiveAge(sm, gs.day)}d</div>
                      {((sm.generation || 1) >= 2) && (
                        <div style={{ color: (sm.generation || 1) >= 3 ? '#e67e22' : 'var(--rr-br)' }}>G{sm.generation}</div>
                      )}
                    </div>
                  </div>
                  {/* Forma + elemento compacto */}
                  <p className="text-[10px] mb-1" style={{ color: 'var(--rr-m)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {gE(sm).name} — {gFN(sm)}
                  </p>
                  {/* Raridade badge compacto */}
                  {sm.rarity && (
                    <p className="mb-1">
                      <span className={`rr-rarity-badge rr-rarity-${sm.rarity}`} style={{ marginLeft: 0, padding: '1px 4px', fontSize: 9 }}>
                        <i className={`fas ${RARITIES[sm.rarity].icon} mr-1`}></i>{RARITIES[sm.rarity].name}
                      </span>
                    </p>
                  )}
                  {/* Stats grid compacto (2 colunas, sem EXP para economizar espaço) */}
                  <div className="grid grid-cols-2 gap-0.5 text-[10px]">
                    {([
                      { l: 'HP', v: `${sm.hp}/${sm.maxHp}` },
                      { l: 'ATK', v: sm.attack },
                      { l: 'DEF', v: sm.defense },
                      { l: 'SPD', v: sm.speed },
                      { l: 'MAG', v: sm.magic },
                      { l: 'EXP', v: `${sm.exp}/${sm.expNext}` },
                    ] as const).map((s) => (
                      <div key={s.l} className="flex justify-between px-1 py-0.5 rounded" style={{ background: 'rgba(0,0,0,.2)' }}>
                        <span style={{ color: 'var(--rr-m)' }}>{s.l}</span>
                        <span style={{ color: 'var(--rr-t)', fontWeight: 700 }}>{s.v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--rr-br)' }}>
            <i className="fas fa-info-circle mr-1"></i>A fusao reinicia o monstro no nivel 1, herdando parte dos status dos pais.
          </p>
        </div>
      )}

      {/* Resumo da Fusão — abaixo dos stats dos selecionados (apenas quando 2 selecionados) */}
      {gs.freezerSel.length === 2 && (() => {
        const f1 = gs.freezer[gs.freezerSel[0]];
        const f2 = gs.freezer[gs.freezerSel[1]];
        if (!f1 || !f2) return null;
        // Reseta contador diário se dia mudou (espelha lógica de executeFusion)
        if (gs.lastFusionDay !== gs.day) {
          gs.fusionsToday = 0;
          gs.lastFusionDay = gs.day;
        }
        const costEst = estimateFusionCost(f1, f2);
        const levelOk = f1.level >= 5 && f2.level >= 5;
        const dailyLimitReached = gs.fusionsToday >= 2;
        const goldOk = gs.gold >= costEst.cost;
        const canFuse = levelOk && !dailyLimitReached && goldOk;
        // ===== Progresso dos pais: mede o investimento (level + stats vs caps) =====
        // Apenas exibe a barra de progresso — sem projetar caps/maxLevel (valores
        // reais dependem de sorte na fusão e gerariam falsas expectativas).
        const parentProgress = (computeParentProgress(f1) + computeParentProgress(f2)) / 2;
        return (
          <div className="w-full mb-3 rr-card p-3" style={{ maxWidth: 540, borderColor: canFuse ? 'var(--rr-a)' : '#e74c3c' }}>
            <p className="rr-font-cinzel text-sm font-bold mb-2" style={{ color: 'var(--rr-al)' }}>
              <i className="fas fa-atom mr-1"></i>Resumo da Fusao
            </p>
            {/* Custo + Nivel minimo + Fusoes hoje unificados em uma linha */}
            <div className="flex justify-between items-center px-2 py-1 rounded mb-2 text-xs" style={{ background: 'rgba(0,0,0,.2)' }}>
              <span style={{ color: goldOk ? '#f0c040' : '#e74c3c', fontWeight: 700 }}>
                <i className="fas fa-coins mr-1"></i>{formatGold(costEst.cost)}
              </span>
              <span style={{ color: levelOk ? '#2ecc71' : '#e74c3c', fontWeight: 700 }}>
                Nv.min 5 {levelOk ? '✓' : '✗'}
              </span>
              <span style={{ color: dailyLimitReached ? '#e74c3c' : '#2ecc71', fontWeight: 700 }}>
                {gs.fusionsToday}/2 hoje
              </span>
            </div>
            {/* Avisos de erro */}
            {!levelOk && (
              <p className="text-xs mt-1" style={{ color: '#e74c3c' }}>
                <i className="fas fa-exclamation-triangle mr-1"></i>Ambos precisam estar no nivel 5+!
              </p>
            )}
            {dailyLimitReached && (
              <p className="text-xs mt-1" style={{ color: '#e74c3c' }}>
                <i className="fas fa-exclamation-triangle mr-1"></i>Limite diario atingido! Volte amanha.
              </p>
            )}
            {!goldOk && levelOk && !dailyLimitReached && (
              <p className="text-xs mt-1" style={{ color: '#e74c3c' }}>
                <i className="fas fa-exclamation-triangle mr-1"></i>Ouro insuficiente! Faltam {formatGold(costEst.cost - gs.gold)}.
              </p>
            )}
            {/* === Progresso dos pais (bônus por investimento) === */}
            <div className="px-2 py-2 rounded mt-2" style={{ background: 'rgba(212,160,23,.08)', border: '1px solid rgba(212,160,23,.2)' }}>
              <div className="flex justify-between items-center mb-1">
                <span style={{ color: 'var(--rr-m)', fontSize: 11 }}>
                  <i className="fas fa-chart-line mr-1"></i>Progresso dos pais
                </span>
                <span style={{ color: '#f0c040', fontWeight: 700, fontSize: 11 }}>{Math.round(parentProgress * 100)}%</span>
              </div>
              {/* Barra de progresso visual */}
              <div style={{ height: 6, background: 'rgba(0,0,0,.4)', borderRadius: 3, overflow: 'hidden', marginBottom: 6 }}>
                <div style={{ height: '100%', width: `${parentProgress * 100}%`, background: 'linear-gradient(90deg, #d4a017, #f0c040)', borderRadius: 3, transition: 'width .3s' }}></div>
              </div>
              {parentProgress < 0.3 && (
                <p className="text-[10px] mt-1" style={{ color: 'var(--rr-br)' }}>
                  <i className="fas fa-info-circle mr-1"></i>Dica: treine e suba o nivel dos pais para um filho mais forte!
                </p>
              )}
            </div>
            {canFuse && (
              <p className="text-xs mt-2" style={{ color: '#2ecc71' }}>
                <i className="fas fa-check-circle mr-1"></i>Pronto para fundir!
              </p>
            )}
          </div>
        );
      })()}

      <button className="rr-btn rr-btn-sm" onClick={() => showScreen('ranch')}>
        <i className="fas fa-arrow-left mr-1"></i>Voltar
      </button>
    </div>
  );
}
