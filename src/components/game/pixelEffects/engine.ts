// =============================================================================
// engine.ts — Motor de efeitos pixel art
// =============================================================================
// Inspirado em patch.gg/pixel-effects. Reimplementa do zero (não copia código):
// - RNG determinístico (hash-based mulberry32)
// - 22 funções de easing (linear → bounce/elastic/back)
// - Value Noise 2D (para movimento orgânico)
// - Utilidades de cor (hex→RGBA, lerp, pack/unpack)
// - Sistema de partículas (spawn/update/render com lifetime)
// =============================================================================
// Todas as funções são puras e sem dependências — podem ser usadas em qualquer
// contexto (canvas 2D, Node, etc.). O módulo é tree-shakeable.
// =============================================================================

// ===== Constantes =====
export const TAU = Math.PI * 2;

// ===== Utilidades matemáticas =====
export const clamp = (v: number, min = 0, max = 1): number => v < min ? min : v > max ? max : v;
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const fract = (a: number): number => a - Math.floor(a);
export const wrap = (a: number, n: number): number => ((a % n) + n) % n;
export const norm = (a: number, min: number, max: number): number => clamp((a - min) / (max - min));

// Smoothstep (interpolação suave)
export const smoothstep = (a: number, min: number, max: number): number => {
  const t = norm(a, min, max);
  return t * t * (3 - 2 * t);
};

// ===== RNG determinístico (hash-based, estilo patch.gg) =====
export function hash(...args: number[]): number {
  let h = 2654435769;
  for (const a of args) {
    h = Math.imul(h ^ (a | 0), 2246822507);
    h ^= h >>> 13;
    h = Math.imul(h, 3266489909);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

export const rand = (...args: number[]): number => hash(...args) / 4294967296;

// Classe RNG com estado (para sequências reprodutíveis)
export class RNG {
  private s: number;
  constructor(seed: number = 1) {
    this.s = seed >>> 0 || 1;
  }
  next(): number {
    let t = this.s = (this.s + 1831565813) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(min: number, max: number): number { return min + (max - min) * this.next(); }
  int(min: number, max: number): number { return Math.floor(this.range(min, max + 1)); }
  chance(p: number): boolean { return this.next() < p; }
  sign(): number { return this.next() < 0.5 ? -1 : 1; }
  pick<T>(arr: T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  // Gaussiana aproximada (soma de 4 uniformes, centrada em 0)
  gauss(): number { return (this.next() + this.next() + this.next() + this.next() - 2) * 1.732; }
}

// ===== Funções de Easing (22 curvas) =====
export type EasingFn = (t: number) => number;

export const Easing: Record<string, EasingFn> = {
  linear: (a) => a,
  inQuad: (a) => a * a,
  outQuad: (a) => 1 - (1 - a) * (1 - a),
  inOutQuad: (a) => a < 0.5 ? 2 * a * a : 1 - Math.pow(-2 * a + 2, 2) / 2,
  inCubic: (a) => a * a * a,
  outCubic: (a) => 1 - Math.pow(1 - a, 3),
  inOutCubic: (a) => a < 0.5 ? 4 * a * a * a : 1 - Math.pow(-2 * a + 2, 3) / 2,
  inQuart: (a) => a * a * a * a,
  outQuart: (a) => 1 - Math.pow(1 - a, 4),
  inExpo: (a) => a <= 0 ? 0 : Math.pow(2, 10 * a - 10),
  outExpo: (a) => a >= 1 ? 1 : 1 - Math.pow(2, -10 * a),
  inSine: (a) => 1 - Math.cos(a * Math.PI / 2),
  outSine: (a) => Math.sin(a * Math.PI / 2),
  inOutSine: (a) => -(Math.cos(Math.PI * a) - 1) / 2,
  inBack: (a, s = 1.70158) => a <= 0 ? 0 : a >= 1 ? 1 : (s + 1) * a * a * a - s * a * a,
  outBack: (a, s = 1.70158) => a <= 0 ? 0 : a >= 1 ? 1 : 1 + (s + 1) * Math.pow(a - 1, 3) + s * Math.pow(a - 1, 2),
  outElastic: (a) => a <= 0 ? 0 : a >= 1 ? 1 : Math.pow(2, -10 * a) * Math.sin((a * 10 - 0.75) * (2 * Math.PI / 3)) + 1,
  outBounce: (a) => {
    if (a < 1 / 2.75) return 7.5625 * a * a;
    if (a < 2 / 2.75) { a -= 1.5 / 2.75; return 7.5625 * a * a + 0.75; }
    if (a < 2.5 / 2.75) { a -= 2.25 / 2.75; return 7.5625 * a * a + 0.9375; }
    a -= 2.625 / 2.75; return 7.5625 * a * a + 0.984375;
  },
  outOvershoot: (a) => Easing.outBack(a, 2),
  inOutBack: (a) => a < 0.5
    ? 2 * a * a * (2 * a * 2 - 1) + 1
    : 1 - 2 * (1 - a) * (1 - a) * (2 * (1 - a) * 2 - 1),
};

// ===== Value Noise 2D (para movimento orgânico) =====
// Baseado no hash. Permite gerar texturas/campos suaves sem dependências.
export function noise2D(x: number, y: number, seed: number = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = rand(xi, yi, seed);
  const b = rand(xi + 1, yi, seed);
  const c = rand(xi, yi + 1, seed);
  const d = rand(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}

// Noise fractal (múltiplas oitavas para detalhe)
export function fbm(x: number, y: number, seed: number = 0, octaves: number = 3): number {
  let sum = 0, amp = 0.5, freq = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2D(x * freq, y * freq, seed + i * 101) * amp;
    total += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / total;
}

// ===== Utilidades de Cor =====
// Empacota RGBA num único uint32 (little-endian: ABGR na memória)
export function packRGBA(r: number, g: number, b: number, a: number = 255): number {
  return (a & 255) << 24 | (b & 255) << 16 | (g & 255) << 8 | (r & 255);
}
export const red = (c: number) => c & 255;
export const green = (c: number) => (c >>> 8) & 255;
export const blue = (c: number) => (c >>> 16) & 255;
export const alpha = (c: number) => (c >>> 24) & 255;

// Converte hex string → uint32 RGBA
export function parseHex(hex: string): number {
  if (typeof hex === 'number') return hex;
  let h = hex.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h.slice(0, 6), 16);
  return packRGBA(n >> 16 & 255, n >> 8 & 255, n & 255);
}

// Converte uint32 RGBA → hex string
export function toHex(c: number): string {
  return '#' + [red(c), green(c), blue(c)].map(v => v.toString(16).padStart(2, '0')).join('');
}

// Interpolação de cores (lerp em RGBA)
export function colorLerp(a: number, b: number, t: number): number {
  t = clamp(t);
  return packRGBA(
    red(a) + (red(b) - red(a)) * t,
    green(a) + (green(b) - green(a)) * t,
    blue(a) + (blue(b) - blue(a)) * t,
    alpha(a) + (alpha(b) - alpha(a)) * t,
  );
}

// ===== Sistema de Partículas =====
export interface Particle {
  x: number; y: number;
  vx: number; vy: number;
  life: number;     // tempo restante (segundos)
  maxLife: number;  // vida total (para calcular progresso 0..1)
  size: number;
  color: number;    // uint32 RGBA
  rotation: number;
  vr: number;       // velocidade angular
  gravity: number;
  drag: number;     // atrito do ar (0 = sem atrito, 1 = para instantaneamente)
  // Dados customizados por efeito
  data?: any;
}

export class ParticleSystem {
  particles: Particle[] = [];

  spawn(p: Partial<Particle> & { x: number; y: number }): Particle {
    const particle: Particle = {
      x: p.x, y: p.y,
      vx: p.vx ?? 0, vy: p.vy ?? 0,
      life: p.life ?? 1, maxLife: p.life ?? 1,
      size: p.size ?? 2,
      color: p.color ?? 0xffffffff,
      rotation: p.rotation ?? 0,
      vr: p.vr ?? 0,
      gravity: p.gravity ?? 0,
      drag: p.drag ?? 0,
      data: p.data,
    };
    this.particles.push(particle);
    return particle;
  }

  update(dt: number): void {
    const dragFactor = 1 - 0; // placeholder — drag é aplicado por partícula
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      // Física
      p.vy += p.gravity * dt;
      const drag = Math.max(0, 1 - p.drag * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vr * dt;
    }
  }

  clear(): void {
    this.particles.length = 0;
  }

  get count(): number {
    return this.particles.length;
  }
}

// ===== Interface de Efeito =====
// Cada efeito implementa esta interface. O motor chama draw() a cada frame
// com o progresso (0..1) e um RNG determinístico para reprodutibilidade.
export interface PixelEffect {
  name: string;
  description: string;
  tags: string[];
  duration: number;  // segundos (0 = instantâneo)
  loop: boolean;
  // Função de renderização. Chamada a cada frame com:
  //   ctx   — contexto do canvas 2D
  //   opts  — opções (posição, paleta, seed, etc.)
  //   t     — progresso 0..1 (tempo / duration)
  //   rng   — RNG determinístico (seed = opts.seed)
  draw: (ctx: CanvasRenderingContext2D, opts: EffectOptions, t: number, rng: RNG) => void;
}

export interface EffectOptions {
  x: number;         // posição X no canvas (centro do efeito)
  y: number;         // posição Y no canvas
  palette?: string[];// cores do efeito (hex strings)
  seed?: number;     // seed para RNG determinístico
  scale?: number;    // escala (1 = tamanho padrão)
  [key: string]: any;// opções customizadas por efeito
}
