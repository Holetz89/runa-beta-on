// magicHit — impacto mágico: orbe explosivo + anéis + partículas + flash de tela
import type { EffectModule, EffectInstance, EffectContext, EffectSide } from '../types';
import { resolveColor, fadeAlpha } from '../types';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; size: number }

export const magicHit: EffectModule = {
  kind: 'magicHit',
  defaultDuration: 0.9,

  create(ctx: EffectContext, side: EffectSide): EffectInstance {
    const color = resolveColor(ctx);
    const intensity = ctx.isCrit ? 2.0 : ctx.relation === 'strong' ? 1.7 : 1.3;
    // Partículas explosivas (estrelas/fragmentos)
    const numParticles = 14 + Math.floor(ctx.magnitude ? Math.min(10, ctx.magnitude / 4) : 6);
    const particles: Particle[] = [];
    for (let i = 0; i < numParticles; i++) {
      const ang = (i / numParticles) * Math.PI * 2 + Math.random() * 0.3;
      const speed = (60 + Math.random() * 80) * intensity;
      particles.push({
        x: ctx.targetX, y: ctx.targetY,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
        life: 1, size: 3 + Math.random() * 4,
      });
    }
    return {
      id: 0, kind: 'magicHit', side, startedAt: 0,
      duration: this.defaultDuration, ctx,
      state: { color, intensity, particles },
    };
  },

  update(e: EffectInstance, _now: number, dt: number): void {
    const parts = e.state.particles as Particle[];
    for (const p of parts) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92; // desacelera
      p.vy *= 0.92;
      p.life -= dt * 1.8;
    }
  },

  draw(e: EffectInstance, g: CanvasRenderingContext2D): void {
    const progress = (performance.now() / 1000 - e.startedAt) / e.duration;
    if (progress > 1 || progress < 0) return;  // v0.41.2: skip se timing negativo
    const alpha = fadeAlpha(progress);
    const color = e.state.color as string;
    const intensity = e.state.intensity as number;
    const { targetX, targetY } = e.ctx;

    // 1. FLASH de tela (branco que pisca rápido no início)
    if (progress < 0.15) {
      const flashAlpha = (1 - progress / 0.15) * 0.2 * intensity;
      g.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
      g.fillRect(0, 0, 840, 280);
    }

    // 2. Orbe central GRANDE (brilho que cresce)
    // v0.41.2: Math.max garante raio ≥ 0.1 — previne createRadialGradient crash
    //   quando progress < 0 (timing/clock) torna orbR negativo.
    const orbR = Math.max(0.1, (20 + progress * 50) * intensity);
    const orbAlpha = (1 - progress * 0.7) * alpha;
    const grad = g.createRadialGradient(targetX, targetY, 0, targetX, targetY, orbR);
    grad.addColorStop(0, `rgba(255, 255, 255, ${orbAlpha})`);
    grad.addColorStop(0.2, `rgba(255, 255, 255, ${orbAlpha * 0.7})`);
    grad.addColorStop(0.5, `${color}${Math.floor(orbAlpha * 220).toString(16).padStart(2, '0')}`);
    grad.addColorStop(1, `${color}00`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(targetX, targetY, orbR, 0, Math.PI * 2);
    g.fill();

    // 3. Múltiplos anéis expansivos (3 anéis sobrepostos)
    for (let ringI = 0; ringI < 3; ringI++) {
      const ringProgress = progress - ringI * 0.1;
      if (ringProgress <= 0) continue;
      const ringR = ringProgress * 70 * intensity;
      const ringAlpha = Math.max(0, (1 - ringProgress) * alpha * 0.9);
      g.strokeStyle = color;
      g.lineWidth = (4 - ringI) * intensity * Math.max(0.3, 1 - ringProgress * 0.5);
      g.globalAlpha = ringAlpha;
      g.beginPath();
      g.arc(targetX, targetY, ringR, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;

    // 4. Partículas explosivas (estrelas coloridas que voam para fora)
    const parts = e.state.particles as Particle[];
    for (const p of parts) {
      if (p.life <= 0) continue;
      const pa = p.life * alpha;
      // Partícula principal (cor da skill)
      g.fillStyle = color;
      g.globalAlpha = pa;
      g.beginPath();
      g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      g.fill();
      // Núcleo brilhante branco
      g.fillStyle = `rgba(255, 255, 255, ${pa * 0.8})`;
      g.beginPath();
      g.arc(p.x, p.y, p.size * 0.4, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  },

  isDone(e: EffectInstance, now: number): boolean {
    return (now - e.startedAt) >= e.duration;
  },
};
