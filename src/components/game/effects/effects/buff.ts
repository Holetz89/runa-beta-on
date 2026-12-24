// buff — aura pulsante colorida ao redor do alvo
import type { EffectModule, EffectInstance, EffectContext, EffectSide } from '../types';
import { resolveColor, fadeAlpha } from '../types';

export const buffEffect: EffectModule = {
  kind: 'buff', defaultDuration: 0.6,
  create(ctx: EffectContext, side: EffectSide): EffectInstance {
    return { id: 0, kind: 'buff', side, startedAt: 0, duration: 0.6, ctx, state: { color: resolveColor(ctx) } };
  },
  update() {},
  draw(e: EffectInstance, g: CanvasRenderingContext2D): void {
    const p = (performance.now() / 1000 - e.startedAt) / e.duration;
    if (p > 1 || p < 0) return;  // v0.41.2: skip se timing negativo
    const a = fadeAlpha(p);
    const { targetX, targetY } = e.ctx;
    const r = Math.max(0.1, 25 + Math.sin(p * Math.PI * 3) * 8);  // v0.41.2: clamp ≥ 0.1
    const grad = g.createRadialGradient(targetX, targetY, 0, targetX, targetY, r);
    grad.addColorStop(0, `${e.state.color}${Math.floor(a * 60).toString(16).padStart(2, '0')}`);
    grad.addColorStop(1, `${e.state.color}00`);
    g.fillStyle = grad;
    g.beginPath(); g.arc(targetX, targetY, r, 0, Math.PI * 2); g.fill();
  },
  isDone(e, now) { return (now - e.startedAt) >= e.duration; },
};
