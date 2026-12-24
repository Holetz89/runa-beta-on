/* eslint-disable react-hooks/refs */
// ===== useBattleEffects — hook React que conecta EffectManager ao canvas =====
import { useRef, useCallback } from 'react';
import { EffectManager } from './EffectManager';
import type { EffectKind, EffectContext, EffectSide } from './types';

export interface BattleEffectPositions {
  playerX: number; playerY: number;
  enemyX: number; enemyY: number;
}

export function useBattleEffects(
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>,
  positions: React.MutableRefObject<BattleEffectPositions>,
) {
  const managerRef = useRef(new EffectManager());

  const spawnEffect = useCallback((
    kind: EffectKind,
    side: EffectSide,
    ctx: Partial<EffectContext>,
  ) => {
    // Resolver posição do alvo baseado no side
    const pos = positions.current;
    const targetX = side === 'player' ? pos.playerX : pos.enemyX;
    const targetY = side === 'player' ? pos.playerY : pos.enemyY;
    const sourceX = side === 'player' ? pos.enemyX : pos.playerX;
    const sourceY = side === 'player' ? pos.enemyY : pos.playerY;
    managerRef.current.spawn(kind, side, {
      ...ctx,
      targetX: ctx.targetX ?? targetX,
      targetY: ctx.targetY ?? targetY,
      sourceX: ctx.sourceX ?? sourceX,
      sourceY: ctx.sourceY ?? sourceY,
    });
  }, [positions]);

  // Desenha efeitos no canvas (chamado dentro do animation loop existente)
  const drawEffects = useCallback((ctx: CanvasRenderingContext2D, now: number) => {
    managerRef.current.update(now);
    managerRef.current.draw(ctx);
  }, []);

  // Limpa ao sair da batalha
  const clearEffects = useCallback(() => {
    managerRef.current.clear();
  }, []);

  return { spawnEffect, drawEffects, clearEffects, manager: managerRef.current };
}
