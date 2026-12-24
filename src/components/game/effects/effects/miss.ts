// miss — poeira cinza de esquiva
import type { EffectModule, EffectInstance, EffectContext, EffectSide } from '../types';
import { fadeAlpha } from '../types';

interface Dust { x: number; y: number; vx: number; vy: number; life: number; size: number }

export const missEffect: EffectModule = {
  kind: 'miss', defaultDuration: 0.5,
  create(ctx: EffectContext, side: EffectSide): EffectInstance {
    const dust: Dust[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = Math.random() * Math.PI - Math.PI / 2;
      dust.push({ x: ctx.targetX + (Math.random()-0.5)*20, y: ctx.targetY, vx: Math.cos(ang)*30, vy: -Math.sin(ang)*30-10, life: 1, size: 3+Math.random()*3 });
    }
    return { id: 0, kind: 'miss', side, startedAt: 0, duration: 0.5, ctx, state: { dust } };
  },
  update(e, _now, dt) {
    for (const d of e.state.dust as Dust[]) { d.x += d.vx*dt; d.y += d.vy*dt; d.vy += 40*dt; d.life -= dt*2; }
  },
  draw(e: EffectInstance, g: CanvasRenderingContext2D): void {
    const p = (performance.now() / 1000 - e.startedAt) / e.duration;
    if (p > 1 || p < 0) return;  // v0.41.2: skip se timing negativo
    const a = fadeAlpha(p);
    for (const d of e.state.dust as Dust[]) {
      if (d.life <= 0) continue;
      g.fillStyle = `rgba(160, 160, 160, ${d.life * a * 0.6})`;
      g.beginPath(); g.arc(d.x, d.y, d.size, 0, Math.PI * 2); g.fill();
    }
  },
  isDone(e, now) { return (now - e.startedAt) >= e.duration; },
};
