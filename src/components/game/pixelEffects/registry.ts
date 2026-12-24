// =============================================================================
// registry.ts — Registro de efeitos + API global
// =============================================================================
// Registro central de todos os efeitos disponíveis. Permite:
//   - Registrar novos efeitos
//   - Buscar efeito por nome
//   - Listar todos os efeitos
//
// A API global (pixelEffects) permite disparar efeitos de qualquer lugar:
//   pixelEffects.spawn('fireworkBurst', { x: 400, y: 200 });
//   pixelEffects.spawn('damageNumber', { x: 300, y: 150, value: 42, crit: true });
//
// O PixelEffectLayer (React) conecta-se ao registry para renderizar os efeitos
// ativos num canvas overlay.
// =============================================================================

import type { PixelEffect, EffectOptions } from './engine';
import { RNG } from './engine';
import {
  fireworkBurst, damageNumber, heal, levelUp, confetti,
  screenShake, swordSlash, magicHit,
  apocalypseFlame, titanomachy, maelstrom, tempestade, annihilation, judgement, inferno,
} from './effects';

// ===== Registro =====
const registry = new Map<string, PixelEffect>();

// Registra efeitos built-in
export function registerBuiltinEffects(): void {
  const effects = [
    fireworkBurst, damageNumber, heal, levelUp, confetti, screenShake, swordSlash, magicHit,
    apocalypseFlame, titanomachy, maelstrom, tempestade, annihilation, judgement, inferno,
  ];
  for (const e of effects) {
    registry.set(e.name, e);
  }
}

// Registra um efeito customizado
export function registerEffect(effect: PixelEffect): void {
  registry.set(effect.name, effect);
}

// Busca um efeito pelo nome
export function getEffect(name: string): PixelEffect | undefined {
  return registry.get(name);
}

// Lista todos os efeitos registrados
export function listEffects(): string[] {
  return Array.from(registry.keys());
}

// ===== Instância ativa de efeito =====
export interface ActiveEffect {
  id: number;
  effect: PixelEffect;
  options: EffectOptions;
  startTime: number; // performance.now()
  rng: import('./engine').RNG;
}

// ===== API Global =====
// pixelEffects.spawn(name, opts) → dispara um efeito
// pixelEffects.getActive() → retorna efeitos ativos (para o PixelEffectLayer)
// pixelEffects.clear() → limpa todos os efeitos ativos
// pixelEffects.setEnabled(bool) → liga/desliga o sistema (configurações)

class PixelEffectAPI {
  private active: ActiveEffect[] = [];
  private nextId = 1;
  private enabled = true;
  private listeners: Set<(active: ActiveEffect[]) => void> = new Set();

  /** Dispara um efeito. Retorna o ID do efeito (ou -1 se desabilitado). */
  spawn(name: string, opts: EffectOptions): number {
    if (!this.enabled) return -1;
    const effect = getEffect(name);
    if (!effect) {
      console.warn(`[pixelEffects] Efeito não encontrado: ${name}`);
      return -1;
    }
    const id = this.nextId++;
    const rng = new RNG(opts.seed ?? Math.floor(Math.random() * 1000000));
    this.active.push({ id, effect, options: { ...opts }, startTime: performance.now(), rng });
    this.notify();
    return id;
  }

  /** Cancela um efeito ativo pelo ID. */
  cancel(id: number): void {
    const idx = this.active.findIndex(a => a.id === id);
    if (idx >= 0) {
      this.active.splice(idx, 1);
      this.notify();
    }
  }

  /** Retorna todos os efeitos ativos (para o PixelEffectLayer renderizar). */
  getActive(): ActiveEffect[] {
    return this.active;
  }

  /** Remove efeitos expirados. Chamado pelo PixelEffectLayer a cada frame. */
  prune(now: number): void {
    const before = this.active.length;
    this.active = this.active.filter(a => {
      const elapsed = Math.max(0, (now - a.startTime) / 1000);  // v0.41.2: clamp ≥ 0
      if (a.effect.loop) return true; // loops nunca expiram
      return elapsed < a.effect.duration;
    });
    if (this.active.length !== before) this.notify();
  }

  /** Limpa todos os efeitos ativos. */
  clear(): void {
    this.active.length = 0;
    this.notify();
  }

  /** Liga/desliga o sistema de efeitos (configurações). */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.clear();
  }

  /** Verifica se o sistema está ativo. */
  isEnabled(): boolean {
    return this.enabled;
  }

  /** Assina mudanças na lista de ativos (para o React component). */
  subscribe(callback: (active: ActiveEffect[]) => void): () => void {
    this.listeners.add(callback);
    return () => { this.listeners.delete(callback); };
  }

  private notify(): void {
    for (const cb of this.listeners) cb(this.active);
  }
}

// Instância global (singleton)
export const pixelEffects = new PixelEffectAPI();

// Auto-registra efeitos built-in
registerBuiltinEffects();
