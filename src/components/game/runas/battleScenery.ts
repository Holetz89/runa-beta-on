type Ctx = CanvasRenderingContext2D;

interface Scenery {
  sky: string[];
  light: { x: number; y: number; r: number; color: string } | null;
  layers: { color: string; base: number; height: number; shape: 'morros' | 'picos' | 'troncos' | 'mesas' | 'pilares' | 'cristais' | 'muro'; seed: number }[];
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
  volcanic_b: {
    sky: ['#07070c', '#1d1620', '#6b2418'],
    light: { x: 0.22, y: 0.34, r: 100, color: '#ff4a1c' },
    layers: [
      { color: '#2b1a20', base: 0.56, height: 0.5, shape: 'cristais', seed: 23 },
      { color: '#120b10', base: 0.6, height: 0.1, shape: 'mesas', seed: 4 },
    ],
    ground: ['#2a1512', '#0b0606'],
    detail: '#ff8a1f',
    motes: { color: '#8d8590', count: 40, rise: -16, drift: 12, size: 1.5 },
  },
  desert_b: {
    sky: ['#070b1f', '#1c2752', '#5a5f8c'],
    light: { x: 0.76, y: 0.2, r: 70, color: '#eef2ff' },
    layers: [
      { color: '#3f4470', base: 0.56, height: 0.2, shape: 'morros', seed: 13 },
      { color: '#2b2f52', base: 0.6, height: 0.12, shape: 'morros', seed: 31 },
    ],
    ground: ['#6a6488', '#262340'],
    detail: '#8f89b0',
    motes: { color: '#fff3c4', count: 22, rise: 3, drift: 8, size: 1.1 },
  },
  ocean_b: {
    sky: ['#231a45', '#8a3f6b', '#ffad66'],
    light: { x: 0.3, y: 0.5, r: 140, color: '#ffd08a' },
    layers: [
      { color: '#5a3560', base: 0.55, height: 0.05, shape: 'morros', seed: 15 },
      { color: '#33284f', base: 0.6, height: 0.34, shape: 'cristais', seed: 27 },
    ],
    ground: ['#b5697a', '#2b2246'],
    detail: '#ffd3a8',
    motes: { color: '#ffe6c8', count: 16, rise: 4, drift: 14, size: 1.3 },
  },
  sky_b: {
    sky: ['#3d2a63', '#d9788a', '#ffd9a0'],
    light: { x: 0.68, y: 0.44, r: 150, color: '#fff0c0' },
    layers: [
      { color: '#a46e94', base: 0.56, height: 0.44, shape: 'cristais', seed: 33 },
      { color: '#6d4b7c', base: 0.6, height: 0.16, shape: 'morros', seed: 9 },
    ],
    ground: ['#8c6f8e', '#3a2a4a'],
    detail: '#e9c3cf',
    motes: { color: '#fff4e6', count: 20, rise: 2, drift: 55, size: 1.4 },
  },
  dark_b: {
    sky: ['#04100f', '#0f2d2b', '#2f6657'],
    light: { x: 0.5, y: 0.22, r: 80, color: '#b8ffd9' },
    layers: [
      { color: '#1d4a42', base: 0.57, height: 0.34, shape: 'pilares', seed: 41 },
      { color: '#0a1f1d', base: 0.61, height: 0.18, shape: 'mesas', seed: 17 },
    ],
    ground: ['#163630', '#050f0e'],
    detail: '#4f9a80',
    motes: { color: '#9dffc8', count: 24, rise: 8, drift: 7, size: 1.7 },
  },
  meadow_b: {
    sky: ['#4a2f4f', '#b65f45', '#f3bf6a'],
    light: { x: 0.24, y: 0.4, r: 140, color: '#ffe09a' },
    layers: [
      { color: '#9a5a38', base: 0.56, height: 0.24, shape: 'morros', seed: 19 },
      { color: '#5b3222', base: 0.62, height: 0.55, shape: 'troncos', seed: 37 },
    ],
    ground: ['#a8742f', '#43291a'],
    detail: '#e0a74a',
    motes: { color: '#ffb347', count: 22, rise: -14, drift: 30, size: 2.1 },
  },
  tundra_b: {
    sky: ['#02060f', '#0e2140', '#24506a'],
    light: { x: 0.34, y: 0.16, r: 170, color: '#5cffb0' },
    layers: [
      { color: '#5f86a8', base: 0.56, height: 0.4, shape: 'cristais', seed: 43 },
      { color: '#2c4a66', base: 0.6, height: 0.16, shape: 'picos', seed: 29 },
    ],
    ground: ['#9fc0d4', '#2f4a63'],
    detail: '#d6eefa',
    motes: { color: '#ffffff', count: 60, rise: -55, drift: 90, size: 1.5 },
  },
  dungeon: {
    sky: ['#0a0807', '#1c1512', '#2e221a'],
    light: { x: 0.5, y: 0.34, r: 150, color: '#ff9c3c' },
    layers: [
      { color: '#2a211c', base: 0.56, height: 0.56, shape: 'muro', seed: 3 },
      { color: '#4a3a2e', base: 0.6, height: 0.56, shape: 'pilares', seed: 6 },
    ],
    ground: ['#473a31', '#140f0c'],
    detail: '#7a6553',
    motes: { color: '#ffbe6b', count: 14, rise: 14, drift: 6, size: 1.4 },
  },
  dungeon_dark: {
    sky: ['#08050f', '#150c24', '#261442'],
    light: { x: 0.5, y: 0.34, r: 150, color: '#a35cff' },
    layers: [
      { color: '#1f1533', base: 0.56, height: 0.56, shape: 'muro', seed: 3 },
      { color: '#34224f', base: 0.6, height: 0.56, shape: 'pilares', seed: 6 },
    ],
    ground: ['#332548', '#0d0816'],
    detail: '#6b4d99',
    motes: { color: '#c58bff', count: 30, rise: 12, drift: 8, size: 1.8 },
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

  if (shape === 'muro') {
    // Parede de blocos do chão até o alto, com juntas desencontradas.
    const top = h * (base - height);
    ctx.fillRect(0, top, w, bottom - top);
    ctx.strokeStyle = 'rgba(0,0,0,.45)';
    ctx.lineWidth = 2;
    const row = h * 0.075;
    for (let r = 0, y = top; y < bottom; r++, y += row) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      for (let x = (r % 2) * 34; x < w; x += 68) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + row); ctx.stroke();
      }
    }
    return;
  }

  if (shape === 'pilares') {
    const count = Math.max(3, Math.round((w / FULL_WIDTH) * 6));
    for (let i = 0; i < count; i++) {
      // Alguns pilares estão quebrados; os do meio ficam mais baixos para não cobrir a luz.
      const x = ((i + 0.5) / count) * w;
      const broken = noise(seed, i) > 0.6 || Math.abs(i - (count - 1) / 2) < 1;
      const tall = h * height * (broken ? 0.3 + noise(seed + 1, i) * 0.3 : 1);
      const top = h * base - tall;
      ctx.fillRect(x - 14, top, 28, bottom - top);
      ctx.fillRect(x - 20, bottom - 14, 40, 14);
      if (!broken) ctx.fillRect(x - 21, top, 42, 12);
      else { ctx.beginPath(); ctx.moveTo(x - 14, top); ctx.lineTo(x - 4, top - 12); ctx.lineTo(x + 3, top - 3); ctx.lineTo(x + 14, top - 16); ctx.lineTo(x + 14, top); ctx.fill(); }
    }
    return;
  }

  if (shape === 'cristais') {
    const count = Math.round((w / FULL_WIDTH) * 16);
    ctx.fillRect(0, h * base - 5, w, h * 0.06);
    for (let i = 0; i < count; i++) {
      const x = ((i + noise(seed, i)) / count) * w;
      const tall = h * height * (0.2 + noise(seed + 1, i) ** 2 * 0.8);
      const half = 7 + noise(seed + 2, i) * 16;
      const lean = (noise(seed + 3, i) - 0.5) * tall * 0.4;
      ctx.beginPath();
      ctx.moveTo(x - half, bottom);
      ctx.lineTo(x - half * 0.5 + lean * 0.7, h * base - tall * 0.75);
      ctx.lineTo(x + lean, h * base - tall);
      ctx.lineTo(x + half * 0.6 + lean * 0.7, h * base - tall * 0.65);
      ctx.lineTo(x + half, bottom);
      ctx.fill();
    }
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

  // Masmorra: tochas nas laterais, com chama tremulando.
  if (name.startsWith('dungeon')) {
    const flame = name === 'dungeon_dark' ? '#b06cff' : '#ff9c3c';
    for (const [i, fx] of [0.08, 0.92].entries()) {
      const x = w * fx;
      const y = h * 0.28;
      const flick = 1 + Math.sin(t * 9 + i * 2) * 0.12 + Math.sin(t * 23 + i) * 0.06;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 70 * flick);
      glow.addColorStop(0, flame + '99');
      glow.addColorStop(1, flame + '00');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 90, y - 90, 180, 180);
      ctx.fillStyle = '#1a120c';
      ctx.fillRect(x - 3, y + 4, 6, 22);
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(x - 7, y + 6);
      ctx.quadraticCurveTo(x - 6, y - 6, x, y - 16 * flick);
      ctx.quadraticCurveTo(x + 6, y - 6, x + 7, y + 6);
      ctx.fill();
    }
  }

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

// Nome do cenário sorteado: metade das batalhas usa a variante "_b".
export function variantScenery(type: string, alt: boolean): string {
  return alt && SCENES[`${type}_b`] ? `${type}_b` : type;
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
