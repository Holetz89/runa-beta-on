'use client';
/* eslint-disable react-hooks/refs -- Arquitetura do jogo: estado mutável em useRef + forceUpdate()
   no parent (RunaRancher.tsx); leitura de refs durante o render é intencional
   (pity bar lê gs.summonsSinceLegendary, botões lêem runeStrokesRef.current.length). */

import { summonsLeft, SUMMONS_PER_WEEK } from '../summonLimit';
import type React from 'react';
import type { GS } from '../ui';
import type { RunePoint } from '../gameLogic';

export interface SummonScreenProps {
  screen: string;
  gsRef: React.MutableRefObject<GS>;
  runeCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  runeStrokesRef: React.MutableRefObject<RunePoint[][]>;
  onRunePointerDown: (e: React.PointerEvent) => void;
  onRunePointerMove: (e: React.PointerEvent) => void;
  onRunePointerUp: () => void;
  clearRune: () => void;
  summonMonster: () => void;
  showScreen: (id: string) => void;
}

export default function SummonScreen({
  screen,
  gsRef,
  runeCanvasRef,
  runeStrokesRef,
  onRunePointerDown,
  onRunePointerMove,
  onRunePointerUp,
  clearRune,
  summonMonster,
  showScreen,
}: SummonScreenProps) {
  const gs = gsRef.current;

  // Pity system lendário: barra de progresso "Energia Lendária".
  // Enche a cada invocação sem lendário. Quando cheia (≥50), a próxima
  // invocação tem 20% de chance (vs 2% base) de ser lendária — e a barra
  // brilha com estrelas/sparkles.
  const pityPct = gs.summonsSinceLegendary / 50;
  const pityFull = gs.summonsSinceLegendary >= 50;

  return (
    <div id="screen-summon" className={`rr-screen ${screen === 'summon' ? 'active' : ''}`} style={{ justifyContent: 'center' }}>
      <div className="flex items-center gap-2 mb-2">
        <h2 className="rr-font-cinzel text-2xl font-bold rr-glow-text" style={{ color: 'var(--rr-al)' }}>
          Desenhe a Runa
        </h2>
        <span
          className="rr-tip-clickable"
          onClick={(e) => { e.currentTarget.classList.toggle('active'); }}
          data-tip="Os elementos obedecem às formas da natureza — dos picos vulcânicos às curvas das nascentes, em meio ao horizonte das planícies ou à profundidade da escuridão. Sua forma obedece, concedendo-lhe poder. Formas complexas podem revelar algo... extraordinário."
        >
          <i className="fas fa-circle-info"></i>
        </span>
      </div>
      <div style={{ position: 'relative', maxWidth: '100%' }}>
      <canvas
        ref={runeCanvasRef}
        className="rr-rune-canvas"
        width={320}
        height={320}
        onPointerDown={onRunePointerDown}
        onPointerMove={onRunePointerMove}
        onPointerUp={onRunePointerUp}
        onPointerLeave={onRunePointerUp}
      ></canvas>
      {/* marca do altar: um visco negro rasteja pela borda da mandala */}
      {gs.ebanoMark && (
        <svg className="rr-visco" viewBox="0 0 320 320" aria-hidden="true">
          <g className="rr-visco-a">
            <circle cx="160" cy="160" r="111" strokeWidth="9" strokeDasharray="95 26 40 18 130 34 60 30" />
            <circle cx="160" cy="49" r="8" />
            <circle cx="256" cy="216" r="6" />
          </g>
          <g className="rr-visco-b">
            <circle cx="160" cy="160" r="116" strokeWidth="4" strokeDasharray="30 70 85 45 20 90" />
            <circle cx="47" cy="134" r="5" />
          </g>
        </svg>
      )}
      </div>
      <div style={{ width: '100%', maxWidth: 320, marginTop: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 4, marginBottom: 4 }}>
          <i className="fas fa-star" style={{ fontSize: 10, color: pityFull ? '#ffd700' : 'var(--rr-a)' }}></i>
          <span className="text-xs rr-font-cinzel" style={{ color: pityFull ? '#f59e0b' : 'var(--rr-m)' }}>Energia Lendária</span>
          <i className="fas fa-star" style={{ fontSize: 10, color: pityFull ? '#ffd700' : 'var(--rr-a)' }}></i>
        </div>
        <div style={{ width: '100%', height: 6, background: 'rgba(0,0,0,.4)', borderRadius: 3, position: 'relative' }}>
          <div
            style={{
              width: `${Math.min(100, (pityPct * 100))}%`,
              height: '100%',
              background: pityFull ? 'linear-gradient(90deg, #f59e0b, #ffd700)' : 'var(--rr-a)',
              borderRadius: 3,
              transition: 'width .5s ease',
              boxShadow: pityFull ? '0 0 16px rgba(245,158,11,1), 0 0 28px rgba(255,215,0,.6), 0 0 40px rgba(255,215,0,.3)' : 'none',
            }}
          />
          {/* Sparkle overlay — fagulhas de fogo emanando de dentro da barra */}
          {pityFull && (
            <div className="rr-pity-sparkle-overlay" style={{
              position: 'absolute', top: 0, left: 0, right: 0, height: 8,
              pointerEvents: 'none', overflow: 'visible',
            }}>
              {Array.from({ length: 30 }).map((_, i) => {
                const left = ((i * 37 + 13) % 100);
                const delay = ((i * 0.11) % 1.3);
                const dur = 0.8 + ((i * 7) % 9) / 12;
                const drift = ((i * 23) % 12 - 6);
                const size = 2 + (i % 2); // 2 ou 3px — pequenas
                return (
                  <span key={i} style={{
                    left: `${left}%`,
                    bottom: 0,
                    width: size, height: size,
                    animation: `rr-pity-ember ${dur}s ease-out ${delay}s infinite`,
                    '--drift': `${drift}px`,
                  } as React.CSSProperties} />
                );
              })}
            </div>
          )}
        </div>
      </div>
      {summonsLeft(gs) > 0 ? (
        <p className="text-xs rr-font-cinzel mt-2" style={{ color: 'var(--rr-m)' }}>
          Invocações nesta semana: {summonsLeft(gs)}/{SUMMONS_PER_WEEK}
        </p>
      ) : (
        <div role="alert" className="text-center mt-2 px-3 py-2 rounded-lg" style={{ maxWidth: 320, border: '2px solid #e74c3c', background: 'rgba(231,76,60,.12)' }}>
          <p className="rr-font-cinzel text-sm font-bold" style={{ color: '#ff7b6b' }}>
            <i className="fas fa-battery-empty mr-2"></i>Exaustão
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>
            Você está exausto e incapaz de realizar uma nova invocação. As forças voltam na virada da semana.
          </p>
        </div>
      )}
      <div className="flex gap-3 mt-3">
        <button className="rr-btn rr-btn-sm" onClick={clearRune} disabled={runeStrokesRef.current.length === 0}>
          <i className="fas fa-eraser mr-1"></i>Limpar
        </button>
        <button className="rr-btn" onClick={summonMonster} disabled={runeStrokesRef.current.length === 0 || summonsLeft(gs) <= 0}>
          <i className="fas fa-hat-wizard mr-2"></i>Invocar
        </button>
        <button className="rr-btn rr-btn-sm" onClick={() => {
          // se já tem monstro ativo ou freezer, volta pro rancho; senão vai pro título
          if (gsRef.current.monster || gsRef.current.freezer.length > 0) {
            showScreen('ranch');
          } else {
            showScreen('title');
          }
        }}>
          <i className="fas fa-arrow-left mr-1"></i>Voltar
        </button>
      </div>
    </div>
  );
}
