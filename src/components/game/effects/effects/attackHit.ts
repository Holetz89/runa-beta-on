// attackHit — impacto de ataque físico: slash + flash + partículas elementais
import type { EffectModule, EffectInstance, EffectContext, EffectSide } from '../types';
import { resolveColor, fadeAlpha } from '../types';

interface Particle { x: number; y: number; vx: number; vy: number; life: number; size: number }

export const attackHit: EffectModule = {
  kind: 'attackHit',
  defaultDuration: 0.7,

  create(ctx: EffectContext, side: EffectSide): EffectInstance {
    const color = resolveColor(ctx);
    const intensity = ctx.isCrit ? 2.0 : ctx.relation === 'strong' ? 1.6 : 1.3;
    const numParticles = 12 + Math.floor(ctx.magnitude ? Math.min(10, ctx.magnitude / 4) : 6);
    const particles: Particle[] = [];
    for (let i = 0; i < numParticles; i++) {
      const ang = (i / numParticles) * Math.PI * 2 + Math.random() * 0.3;
      const speed = (50 + Math.random() * 70) * intensity;
      particles.push({
        x: ctx.targetX, y: ctx.targetY,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
        life: 1, size: 3 + Math.random() * 4,
      });
    }
    return {
      id: 0, kind: 'attackHit', side, startedAt: 0,
      duration: this.defaultDuration, ctx,
      state: { color, particles, intensity, slashAngle: Math.random() * Math.PI },
    };
  },

  update(e: EffectInstance, now: number, dt: number): void {
    const parts = e.state.particles as Particle[];
    for (const p of parts) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
      p.vx *= 0.93;
      p.life -= dt * 2;
    }
  },

  draw(e: EffectInstance, g: CanvasRenderingContext2D): void {
    const progress = (performance.now() / 1000 - e.startedAt) / e.duration;
    if (progress > 1 || progress < 0) return;  // v0.41.2: skip se timing negativo
    const alpha = fadeAlpha(progress);
    const color = e.state.color as string;
    const intensity = e.state.intensity as number;
    const { targetX, targetY } = e.ctx;

    // 1. FLASH branco rápido
    if (progress < 0.12) {
      const flashAlpha = (1 - progress / 0.12) * 0.17 * intensity;
      g.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
      g.fillRect(0, 0, 840, 280);
    }

    // 2. Slash duplo (cruz/X branco brilhante)
    if (progress < 0.35) {
      const slashAlpha = (1 - progress / 0.35) * 0.9;
      const ang = e.state.slashAngle as number;
      const len = 45 * intensity;
      g.save();
      g.translate(targetX, targetY);
      // Slash 1
      g.rotate(ang);
      g.strokeStyle = `rgba(255, 255, 255, ${slashAlpha})`;
      g.lineWidth = 4 * intensity;
      g.beginPath(); g.moveTo(-len, 0); g.lineTo(len, 0); g.stroke();
      // Glow do slash
      g.strokeStyle = `${color}${Math.floor(slashAlpha * 100).toString(16).padStart(2, '0')}`;
      g.lineWidth = 8 * intensity;
      g.stroke();
      // Slash 2 (perpendicular = X)
      g.rotate(Math.PI / 2);
      g.strokeStyle = `rgba(255, 255, 255, ${slashAlpha * 0.7})`;
      g.lineWidth = 3 * intensity;
      g.beginPath(); g.moveTo(-len * 0.8, 0); g.lineTo(len * 0.8, 0); g.stroke();
      g.restore();
    }

    // 3. Impacto radial (glow colorido)
    // v0.41.2: Math.max garante raio ≥ 0.1 — previne crash se progress < 0.
    const impactR = Math.max(0.1, (15 + progress * 35) * intensity);
    const impactAlpha = (1 - progress * 0.6) * alpha * 0.7;
    const grad = g.createRadialGradient(targetX, targetY, 0, targetX, targetY, impactR);
    grad.addColorStop(0, `rgba(255, 255, 255, ${impactAlpha})`);
    grad.addColorStop(0.4, `${color}${Math.floor(impactAlpha * 180).toString(16).padStart(2, '0')}`);
    grad.addColorStop(1, `${color}00`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(targetX, targetY, impactR, 0, Math.PI * 2);
    g.fill();

    // 4. Partículas
    const parts = e.state.particles as Particle[];
    for (const p of parts) {
      if (p.life <= 0) continue;
      const pa = p.life * alpha;
      g.fillStyle = color;
      g.globalAlpha = pa;
      g.beginPath();
      g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      g.fill();
      // Núcleo branco
      g.fillStyle = `rgba(255, 255, 255, ${pa * 0.6})`;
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
