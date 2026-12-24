// defend — parede de escudo que pisca
import type { EffectModule, EffectInstance, EffectContext, EffectSide } from '../types';
import { fadeAlpha } from '../types';

export const defendEffect: EffectModule = {
  kind: 'defend', defaultDuration: 0.4,
  create(ctx: EffectContext, side: EffectSide): EffectInstance {
    return { id: 0, kind: 'defend', side, startedAt: 0, duration: 0.4, ctx, state: {} };
  },
  update() {},
  draw(e: EffectInstance, g: CanvasRenderingContext2D): void {
    const p = (performance.now() / 1000 - e.startedAt) / e.duration;
    if (p > 1 || p < 0) return;  // v0.41.2: skip se timing negativo
    const a = fadeAlpha(p);
    const { targetX, targetY } = e.ctx;
    // Semi-círculo de escudo à frente do monstro
    g.strokeStyle = `rgba(52, 152, 219, ${a * 0.8})`;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(targetX, targetY, 30, -Math.PI / 3, Math.PI / 3);
    g.stroke();
    // Linhas internas
    g.strokeStyle = `rgba(52, 152, 219, ${a * 0.4})`;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(targetX, targetY, 25, -Math.PI / 3, Math.PI / 3);
    g.stroke();
  },
  isDone(e, now) { return (now - e.startedAt) >= e.duration; },
};
