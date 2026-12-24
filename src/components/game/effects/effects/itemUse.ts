// itemUse — burst do ícone do item
import type { EffectModule, EffectInstance, EffectContext, EffectSide } from '../types';
import { resolveColor, fadeAlpha } from '../types';

export const itemUseEffect: EffectModule = {
  kind: 'itemUse', defaultDuration: 0.5,
  create(ctx: EffectContext, side: EffectSide): EffectInstance {
    return { id: 0, kind: 'itemUse', side, startedAt: 0, duration: 0.5, ctx, state: { color: resolveColor(ctx) } };
  },
  update() {},
  draw(e: EffectInstance, g: CanvasRenderingContext2D): void {
    const p = (performance.now() / 1000 - e.startedAt) / e.duration;
    if (p > 1 || p < 0) return;  // v0.41.2: skip se timing negativo
    const a = fadeAlpha(p);
    const { targetX, targetY } = e.ctx;
    // Ring expansivo
    g.strokeStyle = `${e.state.color}${Math.floor(a*180).toString(16).padStart(2,'0')}`;
    g.lineWidth = 2;
    g.beginPath(); g.arc(targetX, targetY, 10 + p * 30, 0, Math.PI * 2); g.stroke();
    // Glow
    const grad = g.createRadialGradient(targetX, targetY, 0, targetX, targetY, 25);
    grad.addColorStop(0, `${e.state.color}${Math.floor(a*80).toString(16).padStart(2,'0')}`);
    grad.addColorStop(1, `${e.state.color}00`);
    g.fillStyle = grad; g.beginPath(); g.arc(targetX, targetY, 25, 0, Math.PI*2); g.fill();
  },
  isDone(e, now) { return (now - e.startedAt) >= e.duration; },
};
