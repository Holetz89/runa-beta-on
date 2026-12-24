// defeat — desintegração: partículas que sobem e somem
import type { EffectModule, EffectInstance, EffectContext, EffectSide } from '../types';
import { resolveColor, fadeAlpha } from '../types';

interface Frag { x: number; y: number; vy: number; life: number; size: number }

export const defeatEffect: EffectModule = {
  kind: 'defeat', defaultDuration: 1.0,
  create(ctx: EffectContext, side: EffectSide): EffectInstance {
    const frags: Frag[] = [];
    for (let i = 0; i < 12; i++) {
      frags.push({ x: ctx.targetX + (Math.random()-0.5)*30, y: ctx.targetY + (Math.random()-0.5)*30, vy: -(20+Math.random()*40), life: 1, size: 2+Math.random()*4 });
    }
    return { id: 0, kind: 'defeat', side, startedAt: 0, duration: 1.0, ctx, state: { color: resolveColor(ctx), frags } };
  },
  update(e, _now, dt) {
    for (const f of e.state.frags as Frag[]) { f.y += f.vy*dt; f.vy += 15*dt; f.life -= dt*1.1; }
  },
  draw(e: EffectInstance, g: CanvasRenderingContext2D): void {
    const p = (performance.now() / 1000 - e.startedAt) / e.duration;
    if (p > 1 || p < 0) return;  // v0.41.2: skip se timing negativo
    const a = fadeAlpha(p);
    for (const f of e.state.frags as Frag[]) {
      if (f.life <= 0) continue;
      g.fillStyle = `${e.state.color}${Math.floor(f.life * a * 200).toString(16).padStart(2, '0')}`;
      g.beginPath(); g.arc(f.x, f.y, f.size, 0, Math.PI * 2); g.fill();
    }
  },
  isDone(e, now) { return (now - e.startedAt) >= e.duration; },
};
