type Ctx = CanvasRenderingContext2D;

interface Scenery {
  sky: string[];
  light: { x: number; y: number; r: number; color: string } | null;
  layers: { color: string; base: number; height: number; shape: 'morros' | 'picos' | 'troncos' | 'mesas'; seed: number }[];
  ground: [string, string];
  detail: string; // riscos do chão
  motes: { color: string; count: number; rise: number; drift: number; size: number };
}

const HORIZON = 0.56;
const FULL_WIDTH = 840;

const SCENES: Record<string, Scenery> = {
  volcanic: {
    sky: ['#150a12', '#4b1a1c', '#b4472a'],
    light: { x: 0.5, y: 0.5, r: 150, color: '#ff7a33' },
    layers: [
      { color: '#4a1b1e', base: 0.56, height: 0.42, shape: 'picos', seed: 3 },
      { color: '#260f14', base: 0.6, height: 0.16, shape: 'picos', seed: 8 },
    ],
    ground: ['#3a1c18', '#140a0a'],
    detail: '#ff6a2a',
    motes: { color: '#ffb066', count: 26, rise: 26, drift: 14, size: 1.6 },
  },
  desert: {
    sky: ['#3b3354', '#a4654f', '#eab16b'],
    light: { x: 0.52, y: 0.45, r: 120, color: '#ffe0a3' },
    layers: [
      { color: '#8f5a4c', base: 0.56, height: 0.24, shape: 'mesas', seed: 5 },
      { color: '#a9714a', base: 0.6, height: 0.1, shape: 'morros', seed: 2 },
    ],
    ground: ['#c08a50', '#5f3d2a'],
    detail: '#7d5234',
    motes: { color: '#ffe2b0', count: 16, rise: 2, drift: 34, size: 1.3 },
  },
  ocean: {
    sky: ['#0e2038', '#2d5f80', '#9cc9c6'],
    light: { x: 0.5, y: 0.42, r: 110, color: '#e4fff2' },
    layers: [
      { color: '#33627a', base: 0.52, height: 0.16, shape: 'picos', seed: 11 },
      { color: '#1f5a70', base: 0.6, height: 0.03, shape: 'morros', seed: 4 },
    ],
    ground: ['#4d8a86', '#173a45'],
    detail: '#a9dcd2',
    motes: { color: '#dffcf5', count: 14, rise: 5, drift: 10, size: 1.4 },
  },
  sky: {
    sky: ['#24406b', '#6796bf', '#e4e6dc'],
    light: { x: 0.5, y: 0.3, r: 130, color: '#fffbe6' },
    layers: [
      { color: '#8badc4', base: 0.56, height: 0.36, shape: 'picos', seed: 14 },
      { color: '#5d8197', base: 0.6, height: 0.18, shape: 'picos', seed: 6 },
    ],
    ground: ['#7f9a86', '#344f55'],
    detail: '#c3d6c3',
    motes: { color: '#ffffff', count: 18, rise: 3, drift: 70, size: 1.2 },
  },
  dark: {
    sky: ['#0b0a18', '#231d42', '#5b4a7d'],
    light: { x: 0.5, y: 0.26, r: 90, color: '#d8ccff' },
    layers: [
      { color: '#3a2f59', base: 0.58, height: 0.62, shape: 'troncos', seed: 9 },
      { color: '#171229', base: 0.62, height: 0.7, shape: 'troncos', seed: 21 },
    ],
    ground: ['#2c2545', '#0c0a16'],
    detail: '#5a4a80',
    motes: { color: '#cdb7ff', count: 16, rise: 6, drift: 9, size: 1.8 },
  },
  meadow: {
    sky: ['#3a6795', '#8bb9cc', '#f3e2b0'],
    light: { x: 0.5, y: 0.36, r: 130, color: '#fff3c4' },
    layers: [
      { color: '#7ba08e', base: 0.56, height: 0.22, shape: 'morros', seed: 7 },
      { color: '#4d7f4e', base: 0.6, height: 0.12, shape: 'morros', seed: 12 },
    ],
    ground: ['#6d9a48', '#2c4f2b'],
    detail: '#a8c465',
    motes: { color: '#fff6c9', count: 16, rise: 4, drift: 16, size: 1.5 },
  },
  tundra: {
    sky: ['#0d1a33', '#2f5c80', '#a9d3dc'],
    light: { x: 0.5, y: 0.2, r: 150, color: '#8ff0cf' },
    layers: [
      { color: '#7fa9bd', base: 0.56, height: 0.36, shape: 'picos', seed: 17 },
      { color: '#4c7690', base: 0.6, height: 0.14, shape: 'picos', seed: 19 },
    ],
    ground: ['#c3dbe2', '#54798d'],
    detail: '#8fb3c4',
    motes: { color: '#ffffff', count: 34, rise: -30, drift: 18, size: 1.6 },
  },
};

const noise = (seed: number, i: number) => {
  const n = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

function drawLayer(ctx: Ctx, w: number, h: number, layer: Scenery['layers'][number]) {
  const { base, height, seed, shape, color } = layer;
  const bottom = h * (base + 0.04);
  ctx.fillStyle = color;

  if (shape === 'troncos') {
    for (let i = 0; i < 13; i++) {
      const x = ((i + noise(seed, i) * 0.8) / 13) * w;
      const width = 8 + noise(seed + 1, i) * 16;
      ctx.beginPath();
      ctx.moveTo(x - width * 0.9, bottom);
      ctx.quadraticCurveTo(x - width * 0.3, h * base - 30, x - width * 0.35, 0);
      ctx.lineTo(x + width * 0.35, 0);
      ctx.quadraticCurveTo(x + width * 0.3, h * base - 30, x + width * 0.9, bottom);
      ctx.fill();
    }
    ctx.fillRect(0, h * base - 4, w, h * 0.08);
    return;
  }

  const steps = Math.max(4, Math.round((w / FULL_WIDTH) * (shape === 'picos' ? 11 : shape === 'mesas' ? 9 : 6)));
  const top = (i: number) => h * base - h * height * (0.25 + noise(seed, i) * 0.75);
  ctx.beginPath();
  ctx.moveTo(0, bottom);
  ctx.lineTo(0, top(0));
  for (let i = 1; i <= steps; i++) {
    const x = (i / steps) * w;
    const half = w / steps / 2;
    if (shape === 'morros') {
      ctx.quadraticCurveTo(x - half, top(i) - h * 0.03, x, (top(i) + top(i + 1)) / 2);
    } else if (shape === 'mesas') {
      ctx.lineTo(x - half * 0.5, top(i - 1));
      ctx.lineTo(x - half * 0.2, i % 2 ? h * base - 6 : top(i));
      ctx.lineTo(x, i % 2 ? h * base - 6 : top(i));
    } else {
      ctx.lineTo(x - half * (0.6 + noise(seed + 3, i) * 0.8), h * base - h * height * 0.18 * noise(seed + 5, i));
      ctx.lineTo(x, top(i));
    }
  }
  ctx.lineTo(w, bottom);
  ctx.fill();
}

function paintBackdrop(type: string, w: number, h: number): HTMLCanvasElement {
  const scene = SCENES[type];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const horizon = h * HORIZON;

  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  scene.sky.forEach((c, i) => sky.addColorStop(i / (scene.sky.length - 1), c));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  if (scene.light) {
    const { x, y, r, color } = scene.light;
    const glow = ctx.createRadialGradient(w * x, h * y, 0, w * x, h * y, r);
    glow.addColorStop(0, color + 'cc');
    glow.addColorStop(0.16, color + '77');
    glow.addColorStop(1, color + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }

  scene.layers.forEach((layer) => drawLayer(ctx, w, h, layer));

  const ground = ctx.createLinearGradient(0, horizon, 0, h);
  ground.addColorStop(0, scene.ground[0]);
  ground.addColorStop(1, scene.ground[1]);
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.moveTo(0, horizon + 6);
  ctx.quadraticCurveTo(w / 2, horizon - 8, w, horizon + 6);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.fill();

  // Riscos crescem na direção de quem olha, o que dá profundidade ao chão.
  ctx.strokeStyle = scene.detail;
  ctx.lineCap = 'round';
  for (let i = 0; i < (70 * w) / FULL_WIDTH; i++) {
    const depth = noise(31, i) ** 1.4;
    const x = noise(47, i) * w;
    const y = horizon + 10 + depth * (h - horizon - 12);
    const len = 5 + depth * 34;
    ctx.globalAlpha = 0.16 + depth * 0.3;
    ctx.lineWidth = 0.8 + depth * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len / 2, y - 2 - depth * 3, x + len, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvas;
}

const cache = new Map<string, HTMLCanvasElement>();

export function drawBattleScenery(ctx: Ctx, w: number, h: number, type: string, t: number): void {
  const name = SCENES[type] ? type : 'meadow';
  const key = `${name}:${w}x${h}`;
  let backdrop = cache.get(key);
  if (!backdrop) {
    backdrop = paintBackdrop(name, w, h);
    cache.set(key, backdrop);
  }
  ctx.drawImage(backdrop, 0, 0);

  const { motes } = SCENES[name];
  ctx.save();
  ctx.fillStyle = motes.color;
  for (let i = 0; i < motes.count; i++) {
    const speed = 0.6 + noise(5, i) * 0.8;
    const x = (noise(1, i) * w + t * motes.drift * speed + Math.sin(t + i) * 8) % w;
    const y = (((noise(2, i) * h - t * motes.rise * speed) % h) + h) % h;
    ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t * 1.7 + i * 2);
    ctx.beginPath();
    ctx.arc(x, y, motes.size * speed, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawContactShadow(ctx: Ctx, x: number, footY: number, scale: number): void {
  ctx.save();
  ctx.translate(x, footY);
  ctx.scale(1, 0.24);
  const r = 62 * scale;
  const shade = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
  shade.addColorStop(0, 'rgba(8,5,10,.62)');
  shade.addColorStop(0.55, 'rgba(8,5,10,.34)');
  shade.addColorStop(1, 'rgba(8,5,10,0)');
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
