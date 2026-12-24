// heal — cura: sparkles verdes ascendentes + glow
import type { EffectModule, EffectInstance, EffectContext, EffectSide } from '../types';
import { fadeAlpha } from '../types';

interface Sparkle { x: number; y: number; vy: number; life: number; size: number }

export const healEffect: EffectModule = {
  kind: 'heal',
  defaultDuration: 0.8,

  create(ctx: EffectContext, side: EffectSide): EffectInstance {
    const numSparkles = 8 + Math.floor(ctx.magnitude ? Math.min(6, ctx.magnitude / 8) : 4);
    const sparkles: Sparkle[] = [];
    for (let i = 0; i < numSparkles; i++) {
      sparkles.push({
        x: ctx.targetX + (Math.random() - 0.5) * 40,
        y: ctx.targetY + 10,
        vy: -(30 + Math.random() * 40),
        life: 1,
        size: 2 + Math.random() * 3,
      });
    }
    return {
      id: 0, kind: 'heal', side, startedAt: 0,
      duration: this.defaultDuration, ctx,
      state: { sparkles },
    };
  },

  update(e: EffectInstance, _now: number, dt: number): void {
    const sparkles = e.state.sparkles as Sparkle[];
    for (const s of sparkles) {
      s.y += s.vy * dt;
      s.vy *= 0.95; // desacelera
      s.life -= dt * 1.2;
    }
  },

  draw(e: EffectInstance, g: CanvasRenderingContext2D): void {
    const progress = (performance.now() / 1000 - e.startedAt) / e.duration;
    if (progress > 1 || progress < 0) return;  // v0.41.2: skip se timing negativo
    const alpha = fadeAlpha(progress);
    const { targetX, targetY } = e.ctx;

    // Glow de cura
    const glowR = Math.max(0.1, 35 + Math.sin(progress * Math.PI) * 10);  // v0.41.2: clamp ≥ 0.1
    const glowAlpha = alpha * 0.3;
    const grad = g.createRadialGradient(targetX, targetY, 0, targetX, targetY, glowR);
    grad.addColorStop(0, `rgba(46, 204, 113, ${glowAlpha})`);
    grad.addColorStop(1, 'rgba(46, 204, 113, 0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(targetX, targetY, glowR, 0, Math.PI * 2);
    g.fill();

    // Sparkles ascendentes
    const sparkles = e.state.sparkles as Sparkle[];
    for (const s of sparkles) {
      if (s.life <= 0) continue;
      const sa = s.life * alpha;
      g.fillStyle = `rgba(46, 204, 113, ${sa})`;
      g.beginPath();
      g.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      g.fill();
      // Brilho
      g.fillStyle = `rgba(255, 255, 255, ${sa * 0.5})`;
      g.beginPath();
      g.arc(s.x, s.y, s.size * 0.4, 0, Math.PI * 2);
      g.fill();
    }
  },

  isDone(e: EffectInstance, now: number): boolean {
    return (now - e.startedAt) >= e.duration;
  },
};
