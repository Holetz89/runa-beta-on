// shieldCast — escudo ativo: anel expansivo ao redor do alvo
import type { EffectModule, EffectInstance, EffectContext, EffectSide } from '../types';
import { fadeAlpha } from '../types';

export const shieldCast: EffectModule = {
  kind: 'shieldCast',
  defaultDuration: 0.7,

  create(ctx: EffectContext, side: EffectSide): EffectInstance {
    return {
      id: 0, kind: 'shieldCast', side, startedAt: 0,
      duration: this.defaultDuration, ctx,
      state: {},
    };
  },

  update(_e: EffectInstance, _now: number, _dt: number): void {},

  draw(e: EffectInstance, g: CanvasRenderingContext2D): void {
    const progress = (performance.now() / 1000 - e.startedAt) / e.duration;
    if (progress > 1 || progress < 0) return;  // v0.41.2: skip se timing negativo
    const alpha = fadeAlpha(progress);
    const { targetX, targetY } = e.ctx;

    // Anel expansivo (azul/ciano)
    const r = 15 + progress * 30;
    g.strokeStyle = `rgba(91, 192, 222, ${alpha * 0.8})`;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(targetX, targetY, r, 0, Math.PI * 2);
    g.stroke();

    // Segundo anel (atrasado)
    if (progress > 0.15) {
      const r2 = 15 + (progress - 0.15) * 35;
      g.strokeStyle = `rgba(91, 192, 222, ${alpha * 0.4})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(targetX, targetY, r2, 0, Math.PI * 2);
      g.stroke();
    }

    // Glow central
    const glow = g.createRadialGradient(targetX, targetY, 0, targetX, targetY, 40);
    glow.addColorStop(0, `rgba(91, 192, 222, ${alpha * 0.2})`);
    glow.addColorStop(1, 'rgba(91, 192, 222, 0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(targetX, targetY, 40, 0, Math.PI * 2);
    g.fill();
  },

  isDone(e: EffectInstance, now: number): boolean {
    return (now - e.startedAt) >= e.duration;
  },
};
