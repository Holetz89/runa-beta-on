// =============================================================================
// index.ts — Ponto único de importação do módulo pixelEffects
// =============================================================================
// Uso:
//   import { pixelEffects, PixelEffectLayer } from './pixelEffects';
//
// Disparar efeito (de qualquer lugar):
//   pixelEffects.spawn('fireworkBurst', { x: 400, y: 200 });
//   pixelEffects.spawn('damageNumber', { x: 300, y: 150, value: 42, crit: true });
//   pixelEffects.spawn('heal', { x: 200, y: 200 });
//
// Renderizar (uma vez no root):
//   <PixelEffectLayer enabled={pixelEffectsEnabled} />
// =============================================================================

export { pixelEffects, registerEffect, getEffect, listEffects, type ActiveEffect } from './registry';
export { PixelEffectLayer } from './PixelEffectLayer';
export type { PixelEffect, EffectOptions } from './engine';
export {
  RNG, Easing, noise2D, fbm, clamp, lerp, TAU,
  parseHex, colorLerp, packRGBA, red, green, blue, alpha,
  ParticleSystem, type Particle,
} from './engine';
export {
  fireworkBurst, damageNumber, heal, levelUp, confetti,
  screenShake, swordSlash, magicHit,
  apocalypseFlame, titanomachy, maelstrom, tempestade, annihilation, judgement, inferno,
} from './effects';
