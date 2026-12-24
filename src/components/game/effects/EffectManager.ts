// ===== EffectManager — gerencia fila de efeitos ativos =====
// Classe pura (sem React). Mantém um array de EffectInstance ativos,
// atualiza e desenha a cada frame. Cada efeito é um EffectModule registrado.

import type { EffectKind, EffectContext, EffectSide, EffectInstance, EffectModule } from './types';
import { getRegistry } from './registry';

let _nextId = 1;

export class EffectManager {
  private effects: EffectInstance[] = [];
  private lastTime: number = 0;

  // Spawna um novo efeito
  spawn(kind: EffectKind, side: EffectSide, ctx: Partial<EffectContext>): void {
    const mod = getRegistry().get(kind);
    if (!mod) {
      console.warn(`[EffectManager] Efeito não registrado: ${kind}`);
      return;
    }
    // Preencher campos obrigatórios com defaults
    const fullCtx: EffectContext = {
      targetX: ctx.targetX ?? 420,
      targetY: ctx.targetY ?? 140,
      sourceX: ctx.sourceX,
      sourceY: ctx.sourceY,
      element: ctx.element,
      skillColor: ctx.skillColor,
      magnitude: ctx.magnitude,
      relation: ctx.relation,
      isCrit: ctx.isCrit,
      isCharged: ctx.isCharged,
    };
    const instance = mod.create(fullCtx, side);
    instance.id = _nextId++;
    instance.startedAt = performance.now() / 1000;  // Task: setar tempo real de início
    this.effects.push(instance);
  }

  // Atualiza todos os efeitos (chamado a cada frame)
  update(now: number): void {
    const dt = this.lastTime > 0 ? Math.min(0.05, now - this.lastTime) : 0.016;
    this.lastTime = now;
    const registry = getRegistry();
    this.effects = this.effects.filter((e) => {
      const mod = registry.get(e.kind);
      if (!mod) return false;
      mod.update(e, now, dt);
      return !mod.isDone(e, now);
    });
  }

  // Desenha todos os efeitos no canvas (chamado após desenhar monstros)
  draw(g: CanvasRenderingContext2D): void {
    const registry = getRegistry();
    for (const e of this.effects) {
      const mod = registry.get(e.kind);
      if (mod) mod.draw(e, g);
    }
  }

  // Limpa todos os efeitos (ao sair da batalha)
  clear(): void {
    this.effects = [];
    this.lastTime = 0;
  }

  // Quantidade de efeitos ativos
  get count(): number {
    return this.effects.length;
  }
}
