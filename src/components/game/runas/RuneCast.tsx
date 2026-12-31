'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ElementKey } from '../types';
import type { RunePoint } from '../gameLogic';
import { EL } from '../data';
import { SFX } from '../sound';
import { PLAIN_CAST, glyphPath, gradeRune, isGlyphComplete, spellGlyph, type CastResult } from './runeGlyphs';
import type { Skill } from '../skills';

// mais tempo para as runas mais complexas
const CAST_TIME = { 1: 7000, 2: 9000, 3: 11000 } as const;
const RESULT_TIME = 650;

interface RuneCastProps {
  element: ElementKey;
  skill?: Skill;
  spellName: string;
  onCast: (result: CastResult) => void;
  onCancel: () => void;
}

const toPath = (s: RunePoint[]) => 'M' + s.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L');

export default function RuneCast({ element, skill, spellName, onCast, onCancel }: RuneCastProps) {
  const [strokes, setStrokes] = useState<RunePoint[][]>([]);
  const [result, setResult] = useState<CastResult | null>(null);
  const strokesRef = useRef<RunePoint[][]>([]);
  const drawing = useRef(false);
  const finished = useRef(false);
  const target = useMemo(() => spellGlyph(element, skill), [element, skill]);
  const ink = target.ink;
  // os nove braços pedem mais tempo
  const time = skill?.id === 'eb_soma_zero' ? 16000 : CAST_TIME[target.tier];
  const neutral = skill?.element === 'general';
  const runeName = neutral ? spellName : EL[(skill?.element as ElementKey) ?? element].name;

  const finish = useCallback((cast: CastResult) => {
    if (finished.current) return;
    finished.current = true;
    setResult(cast);
    if (cast.mult > 1) SFX.reveal();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => finish(gradeRune(strokesRef.current, target)), time);
    return () => clearTimeout(timer);
  }, [target, time, finish]);

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => onCast(result), result.label ? RESULT_TIME : 0);
    return () => clearTimeout(timer);
  }, [result, onCast]);

  // Enquanto a runa está aberta, os atalhos da batalha não podem agir por baixo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !finished.current) onCancel();
      if (e.key === 'Escape' || /^[1-5]$/.test(e.key)) e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel]);

  const pointAt = (e: React.PointerEvent<SVGSVGElement>): RunePoint => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 108 - 4, y: ((e.clientY - r.top) / r.height) * 108 - 4 };
  };

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (finished.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    strokesRef.current = [...strokesRef.current, [pointAt(e)]];
    SFX.draw();
  };

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawing.current || finished.current) return;
    const list = strokesRef.current;
    strokesRef.current = [...list.slice(0, -1), [...list[list.length - 1], pointAt(e)]];
    setStrokes(strokesRef.current);
  };

  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    strokesRef.current = strokesRef.current.filter((s) => s.length > 1);
    if (isGlyphComplete(strokesRef.current, target)) finish(gradeRune(strokesRef.current, target));
  };

  return (
    <div className="rr-cast" role="dialog" aria-modal="true" aria-label={`Desenhar a runa de ${runeName}`} style={{ '--ink': ink } as React.CSSProperties}>
      <div className="rr-cast-box">
        <h3 className="rr-font-cinzel">{spellName}</h3>
        <p>Trace a runa de {runeName}. Quanto mais fiel, mais forte.</p>
        <svg
          className="rr-cast-pad"
          viewBox="-4 -4 108 108"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <path className="rr-cast-guide" d={glyphPath(target.strokes)} />
          {strokes.map((s, i) => (
            <path key={i} className="rr-cast-ink" d={toPath(s)} />
          ))}
        </svg>
        <div className="rr-cast-time"><span style={{ animationDuration: `${time}ms`, animationPlayState: result ? 'paused' : 'running' }} /></div>
        {result?.label ? (
          <p className="rr-cast-result rr-font-cinzel" role="status">{result.label} ×{result.mult.toLocaleString('pt-BR')}</p>
        ) : (
          <div className="rr-cast-actions">
            <button className="rr-btn rr-btn-sm" onClick={onCancel}>Voltar</button>
            <button className="rr-btn rr-btn-sm" autoFocus onClick={() => finish(PLAIN_CAST)}>Lançar sem desenhar</button>
          </div>
        )}
      </div>
    </div>
  );
}
