// debuff — drip colorido para baixo
import type { EffectModule, EffectInstance, EffectContext, EffectSide } from '../types';
import { resolveColor, fadeAlpha } from '../types';

interface Drip { x: number; y: number; vy: number; life: number; size: number }

export const debuffEffect: EffectModule = {
  kind: 'debuff', defaultDuration: 0.6,
  create(ctx: EffectContext, side: EffectSide): EffectInstance {
    const drips: Drip[] = [];
    for (let i = 0; i < 6; i++) {
      drips.push({ x: ctx.targetX + (Math.random()-0.5)*25, y: ctx.targetY - 15, vy: 20+Math.random()*30, life: 1, size: 2+Math.random()*2 });
    }
    return { id: 0, kind: 'debuff', side, startedAt: 0, duration: 0.6, ctx, state: { color: resolveColor(ctx), drips } };
  },
  update(e, _now, dt) {
    for (const d of e.state.drips as Drip[]) { d.y += d.vy*dt; d.life -= dt*1.5; }
  },
  draw(e: EffectInstance, g: CanvasRenderingContext2D): void {
    const p = (performance.now() / 1000 - e.startedAt) / e.duration;
    if (p > 1 || p < 0) return;  // v0.41.2: skip se timing negativo
    const a = fadeAlpha(p);
    for (const d of e.state.drips as Drip[]) {
      if (d.life <= 0) continue;
      g.fillStyle = `${e.state.color}${Math.floor(d.life*a*200).toString(16).padStart(2,'0')}`;
      g.beginPath(); g.arc(d.x, d.y, d.size, 0, Math.PI * 2); g.fill();
    }
  },
  isDone(e, now) { return (now - e.startedAt) >= e.duration; },
};
