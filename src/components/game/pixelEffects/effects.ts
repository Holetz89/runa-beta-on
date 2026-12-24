// =============================================================================
// effects.ts — Efeitos pixel art (implementações)
// =============================================================================
// Cada efeito é um objeto PixelEffect que implementa draw(ctx, opts, t, rng).
// Inspirado em patch.gg/pixel-effects, reimplementado do zero.
// =============================================================================

import {
  TAU, clamp, lerp, RNG, Easing, noise2D, fbm,
  parseHex, colorLerp, packRGBA, red, green, blue, alpha,
  type PixelEffect, type EffectOptions,
} from './engine';

// ===== Helper: pega cor da paleta por progresso =====
function paletteAt(palette: number[], t: number): number {
  const n = palette.length;
  if (n === 0) return 0xffffffff;
  const scaled = clamp(t) * (n - 1);
  const i = Math.floor(scaled);
  const f = scaled - i;
  if (i >= n - 1) return palette[n - 1];
  return colorLerp(palette[i], palette[i + 1], f);
}

// Helper: resolve palette de strings para uint32
function resolvePalette(palette?: string[]): number[] {
  return (palette || ['#ffffff']).map(parseHex);
}

// =============================================================================
// FIREWORK BURST — fogos de comemoração
// =============================================================================
// Um foguete sobe, explode numa esfera de estrelas coloridas com rastros,
// que caem por gravidade e piscam antes de desaparecer.
// =============================================================================

export const fireworkBurst: PixelEffect = {
  name: 'fireworkBurst',
  description: 'Foguete sobe e explode em estrelas coloridas com rastros.',
  tags: ['firework', 'celebration', 'sparkle', 'burst'],
  duration: 2.5,
  loop: false,
  draw(ctx, opts, t, rng) {
    const pal = resolvePalette(opts.palette);
    const scale = opts.scale ?? 1;
    const cx = opts.x, cy = opts.y;

    // Fase 1: foguete sobe (0..0.2)
    if (t < 0.2) {
      const rocketT = t / 0.2;
      const ry = lerp(cy + 60 * scale, cy - 20 * scale, Easing.outQuad(rocketT));
      // Rastro do foguete
      for (let i = 0; i < 5; i++) {
        const trailT = rocketT - i * 0.02;
        if (trailT < 0) continue;
        const ty = lerp(cy + 60 * scale, cy - 20 * scale, Easing.outQuad(trailT));
        const a = (1 - i / 5) * 0.6;
        ctx.fillStyle = `rgba(255,220,100,${a})`;
        ctx.fillRect(cx - 1 * scale, ty, 2 * scale, 3 * scale);
      }
      // Núcleo do foguete
      ctx.fillStyle = '#fff8dc';
      ctx.fillRect(cx - 1.5 * scale, ry - 1.5 * scale, 3 * scale, 3 * scale);
      return;
    }

    // Fase 2: explosão (0.2..1.0)
    const burstT = (t - 0.2) / 0.8;
    const numStars = 24;
    const burstRadius = 40 * scale * Easing.outQuad(burstT);

    // Estrelas (partículas que voam para fora)
    for (let i = 0; i < numStars; i++) {
      const angle = (i / numStars) * TAU + rng.range(-0.1, 0.1);
      const dist = burstRadius * rng.range(0.7, 1.0);
      const sx = cx + Math.cos(angle) * dist;
      const sy = cy + Math.sin(angle) * dist - burstT * 15 * scale; // gravidade puxa para baixo
      const color = paletteAt(pal, i / numStars);
      const size = (2 + rng.range(0, 1.5)) * scale * (1 - burstT * 0.5);
      const alpha2 = clamp(1 - burstT * 1.2);

      // Rastro da estrela
      const trailLen = 8 * scale * (1 - burstT);
      const trailX = sx - Math.cos(angle) * trailLen;
      const trailY = sy - Math.sin(angle) * trailLen;
      const grad = ctx.createLinearGradient(trailX, trailY, sx, sy);
      grad.addColorStop(0, `rgba(${red(color)},${green(color)},${blue(color)},0)`);
      grad.addColorStop(1, `rgba(${red(color)},${green(color)},${blue(color)},${alpha2 * 0.6})`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = size;
      ctx.beginPath();
      ctx.moveTo(trailX, trailY);
      ctx.lineTo(sx, sy);
      ctx.stroke();

      // Estrela
      ctx.fillStyle = `rgba(${red(color)},${green(color)},${blue(color)},${alpha2})`;
      ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
    }

    // Núcleo dourado (flash inicial)
    if (burstT < 0.3) {
      const flashAlpha = (1 - burstT / 0.3) * 0.8;
      const flashSize = 8 * scale * (1 + burstT * 2);
      ctx.fillStyle = `rgba(255,240,180,${flashAlpha})`;
      ctx.beginPath();
      ctx.arc(cx, cy, flashSize, 0, TAU);
      ctx.fill();
    }

    // Faíscas finais (glitter)
    if (burstT > 0.5) {
      const sparkleT = (burstT - 0.5) / 0.5;
      for (let i = 0; i < 8; i++) {
        const sa = rng.next() * TAU;
        const sd = burstRadius * rng.range(0.3, 0.9);
        const sx = cx + Math.cos(sa) * sd;
        const sy = cy + Math.sin(sa) * sd;
        const flicker = rng.chance(0.5) ? 1 : 0.3;
        const sa2 = (1 - sparkleT) * flicker;
        if (sa2 > 0.05) {
          ctx.fillStyle = `rgba(255,255,220,${sa2})`;
          ctx.fillRect(sx, sy, scale, scale);
        }
      }
    }
  },
};

// =============================================================================
// DAMAGE NUMBER — número flutuante de dano
// =============================================================================
// Um número sobe e fade out. Críticos são maiores e dourados.
// =============================================================================

export const damageNumber: PixelEffect = {
  name: 'damageNumber',
  description: 'Número flutuante de dano. Suporta críticos (maior + dourado).',
  tags: ['damage', 'number', 'combat', 'float'],
  duration: 1.2,
  loop: false,
  draw(ctx, opts, t, rng) {
    const value = opts.value ?? 0;
    const crit = opts.crit ?? false;
    const scale = opts.scale ?? 1;
    const fontSize = (crit ? 18 : 13) * scale;
    const y = opts.y - t * 40 * scale;
    const alpha2 = clamp(1 - t * 1.2);
    const color = crit ? '#ffd700' : opts.color || '#ffffff';

    ctx.save();
    ctx.font = `bold ${fontSize}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Sombra
    ctx.fillStyle = `rgba(0,0,0,${alpha2 * 0.6})`;
    ctx.fillText(String(value), opts.x + 1, y + 1);

    // Número
    ctx.fillStyle = `rgba(${parseHex(color) >> 16 & 255},${parseHex(color) >> 8 & 255},${parseHex(color) & 255},${alpha2})`;
    ctx.fillText(String(value), opts.x, y);

    // "CRIT!" label
    if (crit && t < 0.5) {
      ctx.font = `bold ${9 * scale}px monospace`;
      ctx.fillStyle = `rgba(255,215,0,${alpha2})`;
      ctx.fillText('CRIT!', opts.x, y - fontSize);
    }
    ctx.restore();
  },
};

// =============================================================================
// HEAL — cura (partículas verdes ascendentes + brilho)
// =============================================================================

export const heal: PixelEffect = {
  name: 'heal',
  description: 'Partículas verdes ascendentes + brilho curativo.',
  tags: ['heal', 'cure', 'green', 'buff', 'combat'],
  duration: 1.0,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1;
    const pal = resolvePalette(opts.palette || ['#1a5c1a', '#2ecc71', '#aaffaa', '#ffffff']);
    const numParticles = 12;

    for (let i = 0; i < numParticles; i++) {
      const seed2 = i * 0.137 + (opts.seed || 0) * 0.01;
      const angle = seed2 * TAU;
      const radius = rng.range(8, 20) * scale;
      const px = opts.x + Math.cos(angle) * radius * (1 - t);
      const py = opts.y - t * 40 * scale + Math.sin(seed2 * 10) * 3;
      const color = paletteAt(pal, rng.next());
      const size = (2 + rng.range(0, 2)) * scale * (1 - t * 0.5);
      const alpha2 = clamp(1 - t * 1.3);

      ctx.fillStyle = `rgba(${red(color)},${green(color)},${blue(color)},${alpha2 * 0.8})`;
      ctx.fillRect(px - size / 2, py - size / 2, size, size);
    }

    // Brilho central
    if (t < 0.3) {
      const glowAlpha = (1 - t / 0.3) * 0.4;
      const glowR = Math.max(0.1, 20 * scale);  // v0.41.2: clamp ≥ 0.1
      const grad = ctx.createRadialGradient(opts.x, opts.y, 0, opts.x, opts.y, glowR);
      grad.addColorStop(0, `rgba(170,255,170,${glowAlpha})`);
      grad.addColorStop(1, 'rgba(170,255,170,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(opts.x - glowR, opts.y - glowR, glowR * 2, glowR * 2);
    }
  },
};

// =============================================================================
// LEVEL UP — animação de subida de nível
// =============================================================================

export const levelUp: PixelEffect = {
  name: 'levelUp',
  description: 'Brilho dourado ascendente + estrelas + texto "LEVEL UP!".',
  tags: ['level', 'up', 'gold', 'achievement', 'combat'],
  duration: 2.0,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1;
    const pal = resolvePalette(['#daa520', '#ffd700', '#fff8dc', '#ffffff']);

    // Coluna de luz ascendente
    if (t < 0.6) {
      const beamT = t / 0.6;
      const beamAlpha = (1 - beamT) * 0.5;
      const beamH = 50 * scale * Easing.outQuad(beamT);
      const beamW = 8 * scale;
      const grad = ctx.createLinearGradient(opts.x, opts.y, opts.x, opts.y - beamH);
      grad.addColorStop(0, `rgba(255,215,0,0)`);
      grad.addColorStop(0.5, `rgba(255,215,0,${beamAlpha})`);
      grad.addColorStop(1, `rgba(255,248,220,0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(opts.x - beamW / 2, opts.y - beamH, beamW, beamH);
    }

    // Estrelas subindo
    for (let i = 0; i < 8; i++) {
      const starT = (t + i * 0.08) % 1;
      if (starT > 0.8) continue;
      const sx = opts.x + rng.range(-15, 15) * scale;
      const sy = opts.y - starT * 50 * scale;
      const size = (3 + rng.range(0, 2)) * scale * (1 - starT);
      const alpha2 = clamp(1 - starT * 1.2);
      const color = paletteAt(pal, rng.next());
      ctx.fillStyle = `rgba(${red(color)},${green(color)},${blue(color)},${alpha2})`;
      // Estrela de 4 pontas
      ctx.fillRect(sx - size / 2, sy - 0.5, size, 1);
      ctx.fillRect(sx - 0.5, sy - size / 2, 1, size);
    }

    // Texto "LEVEL UP!"
    if (t > 0.2 && t < 0.9) {
      const textT = (t - 0.2) / 0.7;
      const textAlpha = clamp(1 - textT * 1.2);
      const textScale = Easing.outBack(clamp(textT * 3)) * scale;
      const ty = opts.y - 35 * scale - textT * 15 * scale;
      ctx.save();
      ctx.font = `bold ${14 * textScale}px Cinzel, serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(0,0,0,${textAlpha * 0.6})`;
      ctx.fillText('LEVEL UP!', opts.x + 1, ty + 1);
      ctx.fillStyle = `rgba(255,215,0,${textAlpha})`;
      ctx.fillText('LEVEL UP!', opts.x, ty);
      ctx.restore();
    }
  },
};

// =============================================================================
// CONFETTI — confete colorido caindo
// =============================================================================

export const confetti: PixelEffect = {
  name: 'confetti',
  description: 'Confete colorido caindo de cima.',
  tags: ['confetti', 'celebration', 'party', 'colorful'],
  duration: 3.0,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1;
    const pal = resolvePalette(opts.palette || ['#ff6b35', '#2ecc71', '#5dade2', '#daa520', '#e74c3c', '#9b59b6']);
    const numPieces = 40;

    for (let i = 0; i < numPieces; i++) {
      const seed2 = i * 0.123 + (opts.seed || 1) * 0.01;
      const px = (rng.next() * 2 - 1) * 100 * scale + opts.x;
      const py = opts.y - 80 * scale + (t + rng.next() * 0.5) * 120 * scale;
      if (py > opts.y + 20 * scale) continue;
      const color = paletteAt(pal, rng.next());
      const size = (3 + rng.range(0, 2)) * scale;
      const rot = rng.next() * TAU + t * rng.range(-5, 5);
      const alpha2 = clamp(1 - t * 0.8);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.fillStyle = `rgba(${red(color)},${green(color)},${blue(color)},${alpha2})`;
      ctx.fillRect(-size / 2, -size / 4, size, size / 2);
      ctx.restore();
    }
  },
};

// =============================================================================
// SCREEN SHAKE — tremor de tela (não desenha, retorna offset)
// =============================================================================

export const screenShake: PixelEffect = {
  name: 'screenShake',
  description: 'Tremor de tela. Retorna offset via opts (não desenha pixels).',
  tags: ['shake', 'screen', 'impact', 'combat'],
  duration: 0.4,
  loop: false,
  draw(ctx, opts, t, rng) {
    const intensity = (opts.intensity ?? 8) * (1 - t);
    opts.offsetX = rng.range(-intensity, intensity);
    opts.offsetY = rng.range(-intensity, intensity);
    if (t > 0.9) {
      opts.offsetX = 0;
      opts.offsetY = 0;
    }
  },
};

// =============================================================================
// SWORD SLASH — corte de espada
// =============================================================================

export const swordSlash: PixelEffect = {
  name: 'swordSlash',
  description: 'Arco branco de corte de espada.',
  tags: ['slash', 'sword', 'attack', 'combat', 'physical'],
  duration: 0.3,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1;
    const angle = opts.angle ?? 0;
    const arc = opts.arc ?? Math.PI * 0.6;
    const r = 25 * scale;
    const alpha2 = clamp(1 - t * 2);

    ctx.save();
    ctx.translate(opts.x, opts.y);
    ctx.rotate(angle);

    // Arco principal
    const startA = -arc / 2;
    const endA = lerp(startA, arc / 2, Easing.outQuad(t));
    ctx.strokeStyle = `rgba(255,255,255,${alpha2})`;
    ctx.lineWidth = 3 * scale * (1 - t * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, r, startA, endA);
    ctx.stroke();

    // Rastro mais fino
    ctx.strokeStyle = `rgba(200,220,255,${alpha2 * 0.5})`;
    ctx.lineWidth = 6 * scale * (1 - t * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, r, startA, endA);
    ctx.stroke();

    // Faíscas no final do corte
    if (t > 0.5) {
      const sparkT = (t - 0.5) / 0.5;
      for (let i = 0; i < 5; i++) {
        const sa = endA + rng.range(-0.2, 0.2);
        const sd = r + rng.range(0, 10) * scale * (1 - sparkT);
        const sx = Math.cos(sa) * sd;
        const sy = Math.sin(sa) * sd;
        ctx.fillStyle = `rgba(255,255,200,${alpha2 * 0.8})`;
        ctx.fillRect(sx, sy, scale, scale);
      }
    }
    ctx.restore();
  },
};

// =============================================================================
// MAGIC HIT — impacto mágico (orbe + anel expansivo)
// =============================================================================

export const magicHit: PixelEffect = {
  name: 'magicHit',
  description: 'Orbe colorido explosivo + anel expansivo. Tinted por paleta.',
  tags: ['magic', 'hit', 'impact', 'orb', 'combat'],
  duration: 0.5,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1;
    const pal = resolvePalette(opts.palette || ['#5dade2', '#ffffff']);
    const color = paletteAt(pal, t);
    const alpha2 = clamp(1 - t * 1.5);

    // Orbe central
    const orbR = Math.max(0.1, 12 * scale * Easing.outQuad(t) * (1 - t * 0.3));  // v0.41.2: clamp
    const grad = ctx.createRadialGradient(opts.x, opts.y, 0, opts.x, opts.y, orbR);
    grad.addColorStop(0, `rgba(255,255,255,${alpha2})`);
    grad.addColorStop(0.5, `rgba(${red(color)},${green(color)},${blue(color)},${alpha2 * 0.8})`);
    grad.addColorStop(1, `rgba(${red(color)},${green(color)},${blue(color)},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(opts.x - orbR, opts.y - orbR, orbR * 2, orbR * 2);

    // Anel expansivo
    const ringR = 25 * scale * Easing.outQuad(t);
    ctx.strokeStyle = `rgba(${red(color)},${green(color)},${blue(color)},${alpha2 * 0.6})`;
    ctx.lineWidth = 2 * scale * (1 - t);
    ctx.beginPath();
    ctx.arc(opts.x, opts.y, ringR, 0, TAU);
    ctx.stroke();

    // Partículas de explosão
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const d = ringR * rng.range(0.8, 1.0);
      const px = opts.x + Math.cos(a) * d;
      const py = opts.y + Math.sin(a) * d;
      const ps = 2 * scale * (1 - t);
      ctx.fillStyle = `rgba(${red(color)},${green(color)},${blue(color)},${alpha2})`;
      ctx.fillRect(px - ps / 2, py - ps / 2, ps, ps);
    }
  },
};

// =============================================================================
// EFEITOS ELABORADOS PARA SKILLS DE NÍVEL 15, 20 E 25
// =============================================================================
// Cada efeito é único e visualmente distinto, refletindo o poder da skill.
// Inspirado nas descrições das skills (Apocalipse Flamejante, Titanomaquia,
// Maelstrom Abissal, Tempestade Final, Aniquilação Sombria, Julgamento Radiante).
// =============================================================================

// ===== APOCALIPSE FLAMEJANTE (ig_apocalypse, lvl 25) =====
// Explosão massiva de fogo: ondas de chamas expandindo + chuva de meteoros +
// flash de tela + brasas voando. Tinted vermelho/laranja.
export const apocalypseFlame: PixelEffect = {
  name: 'apocalypseFlame',
  description: 'Apocalipse Flamejante: ondas de fogo + meteoros + flash.',
  tags: ['fire', 'apocalypse', 'explosion', 'ultimate', 'ignis'],
  duration: 2.0,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1.5;
    const pal = resolvePalette(opts.palette || ['#4a1712', '#8a1f17', '#c9281f', '#f2561d', '#ff8a2a', '#ffc23d', '#ffe26b', '#fff3a6', '#ffffff']);
    const cx = opts.x, cy = opts.y;

    // Fase 1: Flash de tela (0..0.1)
    if (t < 0.1) {
      const flashAlpha = (1 - t / 0.1) * 0.7;
      ctx.fillStyle = `rgba(255,200,100,${flashAlpha})`;
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    }

    // Fase 2: Ondas de chamas (3 anéis expansivos)
    for (let ring = 0; ring < 3; ring++) {
      const ringT = clamp((t - ring * 0.15) / 0.6);
      if (ringT <= 0 || ringT >= 1) continue;
      const radius = 80 * scale * Easing.outQuad(ringT);
      const alpha2 = clamp(1 - ringT) * 0.6;
      const color = paletteAt(pal, ringT * 0.5 + 0.3);
      ctx.strokeStyle = `rgba(${red(color)},${green(color)},${blue(color)},${alpha2})`;
      ctx.lineWidth = 4 * scale * (1 - ringT * 0.5);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, TAU);
      ctx.stroke();
    }

    // Fase 3: Chuva de meteoros (0.1..0.8)
    if (t > 0.1 && t < 0.8) {
      for (let i = 0; i < 12; i++) {
        const meteorT = (t - 0.1 + i * 0.05) % 0.7;
        if (meteorT < 0 || meteorT > 0.7) continue;
        const angle = (i / 12) * TAU + rng.range(-0.2, 0.2);
        const dist = 60 * scale * Easing.inQuad(meteorT);
        const mx = cx + Math.cos(angle) * dist;
        const my = cy + Math.sin(angle) * dist - 30 * scale * (1 - meteorT);
        const mSize = (3 + rng.range(0, 3)) * scale * (1 - meteorT * 0.5);
        const mAlpha = clamp(1 - meteorT * 1.2);
        const mColor = paletteAt(pal, 0.6 + rng.next() * 0.3);
        // Rastro do meteoro
        ctx.strokeStyle = `rgba(${red(mColor)},${green(mColor)},${blue(mColor)},${mAlpha * 0.5})`;
        ctx.lineWidth = mSize;
        ctx.beginPath();
        ctx.moveTo(mx - Math.cos(angle) * 15 * scale, my - Math.sin(angle) * 15 * scale + 10);
        ctx.lineTo(mx, my);
        ctx.stroke();
        // Núcleo
        ctx.fillStyle = `rgba(255,240,180,${mAlpha})`;
        ctx.fillRect(mx - mSize / 2, my - mSize / 2, mSize, mSize);
      }
    }

    // Fase 4: Brasas subindo (0.3..1.0)
    if (t > 0.3) {
      const emberT = (t - 0.3) / 0.7;
      for (let i = 0; i < 15; i++) {
        const ex = cx + rng.range(-50, 50) * scale;
        const ey = cy + 20 * scale - emberT * 60 * scale + rng.range(-5, 5);
        const eSize = (2 + rng.range(0, 1)) * scale * (1 - emberT);
        const eAlpha = clamp(1 - emberT * 1.2) * rng.range(0.5, 1);
        const eColor = paletteAt(pal, 0.5 + rng.next() * 0.4);
        ctx.fillStyle = `rgba(${red(eColor)},${green(eColor)},${blue(eColor)},${eAlpha})`;
        ctx.fillRect(ex, ey, eSize, eSize);
      }
    }
  },
};

// ===== TITANOMAQUIA (te_titanomachia, lvl 25) =====
// Terra rachando: fissuras expandindo do centro + rochas voando + tremor visual.
// Tinted marrom/terra.
export const titanomachy: PixelEffect = {
  name: 'titanomachy',
  description: 'Titanomaquia: fissuras de terra + rochas + tremor.',
  tags: ['earth', 'quake', 'rock', 'ultimate', 'terra'],
  duration: 1.8,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1.5;
    const pal = resolvePalette(opts.palette || ['#3b2216', '#5a3520', '#8a5a34', '#b9884f', '#daa520', '#ffffff']);
    const cx = opts.x, cy = opts.y;

    // Fissuras radiais (8 linhas que se expandem)
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * TAU + rng.range(-0.1, 0.1);
      const fissureT = clamp(t * 1.5 - i * 0.03);
      if (fissureT <= 0 || fissureT >= 1) continue;
      const len = 70 * scale * Easing.outQuad(fissureT);
      const fx = cx + Math.cos(angle) * len;
      const fy = cy + Math.sin(angle) * len;
      const alpha2 = clamp(1 - t) * 0.8;
      const color = paletteAt(pal, 0.3 + fissureT * 0.4);
      ctx.strokeStyle = `rgba(${red(color)},${green(color)},${blue(color)},${alpha2})`;
      ctx.lineWidth = 3 * scale * (1 - t * 0.3);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      // Linha irregular (zigzag)
      const segments = 5;
      for (let s = 1; s <= segments; s++) {
        const sx = cx + Math.cos(angle) * (len * s / segments) + rng.range(-5, 5) * scale;
        const sy = cy + Math.sin(angle) * (len * s / segments) + rng.range(-5, 5) * scale;
        ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    // Rochas voando (0.1..0.7)
    if (t > 0.1 && t < 0.7) {
      const rockT = (t - 0.1) / 0.6;
      for (let i = 0; i < 10; i++) {
        const angle = (i / 10) * TAU + rng.range(-0.3, 0.3);
        const dist = 50 * scale * Easing.outQuad(rockT);
        const rx = cx + Math.cos(angle) * dist;
        const ry = cy + Math.sin(angle) * dist - rockT * 30 * scale; // gravidade
        const rSize = (3 + rng.range(0, 4)) * scale * (1 - rockT * 0.3);
        const rAlpha = clamp(1 - rockT);
        const rColor = paletteAt(pal, rng.next() * 0.5);
        ctx.fillStyle = `rgba(${red(rColor)},${green(rColor)},${blue(rColor)},${rAlpha})`;
        ctx.fillRect(rx - rSize / 2, ry - rSize / 2, rSize, rSize);
      }
    }

    // Onda de poeira (0.3..1.0)
    if (t > 0.3) {
      const dustT = (t - 0.3) / 0.7;
      const dustR = 80 * scale * Easing.outQuad(dustT);
      const dustAlpha = clamp(1 - dustT) * 0.3;
      ctx.fillStyle = `rgba(180,150,100,${dustAlpha})`;
      ctx.beginPath();
      ctx.arc(cx, cy, dustR, 0, TAU);
      ctx.fill();
    }
  },
};

// ===== MAELSTROM ABISSAL (aq_maelstrom, lvl 25) =====
// Vórtice de água girando: espiral de água + bolhas + jato central.
// Tinted azul/ciano.
export const maelstrom: PixelEffect = {
  name: 'maelstrom',
  description: 'Maelstrom Abissal: vórtice de água + bolhas + jato.',
  tags: ['water', 'vortex', 'whirlpool', 'ultimate', 'aqua'],
  duration: 1.8,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1.5;
    const pal = resolvePalette(opts.palette || ['#0a2a3a', '#1a4a5a', '#2a7a8a', '#5dade2', '#a0e0ff', '#ffffff']);
    const cx = opts.x, cy = opts.y;

    // Espiral girando (3 braços)
    const rotation = t * TAU * 2;
    for (let arm = 0; arm < 3; arm++) {
      const armOffset = (arm / 3) * TAU;
      for (let s = 0; s < 20; s++) {
        const sT = s / 20;
        const angle = armOffset + rotation + sT * TAU * 1.5;
        const radius = sT * 60 * scale * Easing.outQuad(t);
        const px = cx + Math.cos(angle) * radius;
        const py = cy + Math.sin(angle) * radius;
        const pSize = (3 - sT * 2) * scale * clamp(1 - t * 0.5);
        const pAlpha = clamp(1 - t) * (1 - sT * 0.5);
        const pColor = paletteAt(pal, sT * 0.6);
        ctx.fillStyle = `rgba(${red(pColor)},${green(pColor)},${blue(pColor)},${pAlpha})`;
        ctx.fillRect(px - pSize / 2, py - pSize / 2, pSize, pSize);
      }
    }

    // Bolhas subindo
    for (let i = 0; i < 12; i++) {
      const bT = (t + i * 0.08) % 1;
      const bx = cx + rng.range(-30, 30) * scale;
      const by = cy + 20 * scale - bT * 60 * scale;
      const bSize = (2 + rng.range(0, 3)) * scale * (1 - bT * 0.5);
      const bAlpha = clamp(1 - bT) * 0.7;
      ctx.fillStyle = `rgba(160,224,255,${bAlpha})`;
      ctx.beginPath();
      ctx.arc(bx, by, bSize, 0, TAU);
      ctx.fill();
    }

    // Jato central
    if (t < 0.6) {
      const jetT = t / 0.6;
      const jetH = 50 * scale * Easing.outQuad(jetT);
      const jetAlpha = (1 - jetT) * 0.5;
      const grad = ctx.createLinearGradient(cx, cy, cx, cy - jetH);
      grad.addColorStop(0, `rgba(93,173,226,${jetAlpha})`);
      grad.addColorStop(1, `rgba(255,255,255,0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(cx - 6 * scale, cy - jetH, 12 * scale, jetH);
    }
  },
};

// ===== TEMPESTADE FINAL (ve_tempestade, lvl 25) =====
// Tempestade de vento: raios convergentes + ciclone + faíscas elétricas.
// Tinted cinza/branco.
export const tempestade: PixelEffect = {
  name: 'tempestade',
  description: 'Tempestade Final: raios convergentes + ciclone + faíscas.',
  tags: ['wind', 'storm', 'lightning', 'ultimate', 'ventus'],
  duration: 1.6,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1.5;
    const pal = resolvePalette(opts.palette || ['#4a5a6a', '#8899aa', '#cce0ff', '#ffffff']);
    const cx = opts.x, cy = opts.y;

    // Raios convergentes (0..0.4)
    if (t < 0.4) {
      const convergeT = t / 0.4;
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * TAU;
        const startDist = 80 * scale * (1 - convergeT);
        const sx = cx + Math.cos(angle) * startDist;
        const sy = cy + Math.sin(angle) * startDist;
        const alpha2 = convergeT * 0.8;
        const color = paletteAt(pal, 0.7);
        ctx.strokeStyle = `rgba(${red(color)},${green(color)},${blue(color)},${alpha2})`;
        ctx.lineWidth = 2 * scale * convergeT;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        // Linha zigzag (estilo raio)
        const segments = 4;
        for (let s = 1; s <= segments; s++) {
          const p = s / segments;
          const lx = lerp(sx, cx, p) + rng.range(-8, 8) * scale;
          const ly = lerp(sy, cy, p) + rng.range(-8, 8) * scale;
          ctx.lineTo(lx, ly);
        }
        ctx.stroke();
      }
    }

    // Impacto central (0.4..0.6)
    if (t >= 0.4 && t < 0.6) {
      const impactT = (t - 0.4) / 0.2;
      const impactR = Math.max(0.1, 30 * scale * Easing.outQuad(impactT));  // v0.41.2: clamp
      const impactAlpha = (1 - impactT) * 0.8;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, impactR);
      grad.addColorStop(0, `rgba(255,255,255,${impactAlpha})`);
      grad.addColorStop(1, `rgba(200,220,255,0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(cx - impactR, cy - impactR, impactR * 2, impactR * 2);
    }

    // Ciclone expansivo (0.4..1.0)
    if (t > 0.4) {
      const cycloneT = (t - 0.4) / 0.6;
      const rotation = cycloneT * TAU * 3;
      for (let i = 0; i < 15; i++) {
        const angle = (i / 15) * TAU + rotation;
        const radius = 40 * scale * Easing.outQuad(cycloneT) * (0.7 + rng.range(0, 0.3));
        const px = cx + Math.cos(angle) * radius;
        const py = cy + Math.sin(angle) * radius;
        const pSize = 2 * scale * (1 - cycloneT);
        const pAlpha = clamp(1 - cycloneT) * 0.6;
        ctx.fillStyle = `rgba(204,224,255,${pAlpha})`;
        ctx.fillRect(px, py, pSize, pSize);
      }
    }
  },
};

// ===== ANIQUILAÇÃO SOMBRIA (um_annihilation, lvl 25) =====
// Escuridão devoradora: void expanding + mãos sombrias + dreno de alma.
// Tinted roxo/preto.
export const annihilation: PixelEffect = {
  name: 'annihilation',
  description: 'Aniquilação Sombria: void + mãos sombrias + dreno.',
  tags: ['shadow', 'dark', 'void', 'drain', 'ultimate', 'umbra'],
  duration: 1.8,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1.5;
    const pal = resolvePalette(opts.palette || ['#0a0a1a', '#2a1a3a', '#4a2a6a', '#6b3a7d', '#9b59b6', '#d4a0ff']);
    const cx = opts.x, cy = opts.y;

    // Void expandindo (esfera negra crescendo)
    const voidR = Math.max(0.1, 50 * scale * Easing.outQuad(t));  // v0.41.2: clamp
    const voidAlpha = clamp(1 - t * 0.8) * 0.6;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, voidR);
    grad.addColorStop(0, `rgba(10,5,20,${voidAlpha})`);
    grad.addColorStop(0.7, `rgba(40,20,60,${voidAlpha * 0.5})`);
    grad.addColorStop(1, `rgba(107,58,125,0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, voidR, 0, TAU);
    ctx.fill();

    // Mãos sombrias (tentáculos que agarram)
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * TAU + rng.range(-0.2, 0.2);
      const handT = clamp(t * 1.5 - i * 0.05);
      if (handT <= 0 || handT >= 1) continue;
      const len = 60 * scale * Easing.outQuad(handT) * (1 - t * 0.3);
      const hx = cx + Math.cos(angle) * len;
      const hy = cy + Math.sin(angle) * len;
      const hAlpha = clamp(1 - t) * 0.7;
      const hColor = paletteAt(pal, 0.4 + handT * 0.3);
      // Tentáculo (linha grossa)
      ctx.strokeStyle = `rgba(${red(hColor)},${green(hColor)},${blue(hColor)},${hAlpha})`;
      ctx.lineWidth = 4 * scale * (1 - t * 0.3);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      // Mão (ponto maior na ponta)
      ctx.fillStyle = `rgba(${red(hColor)},${green(hColor)},${blue(hColor)},${hAlpha})`;
      ctx.fillRect(hx - 3 * scale, hy - 3 * scale, 6 * scale, 6 * scale);
    }

    // Partículas de dreno (sendo puxadas para o centro)
    if (t > 0.3 && t < 0.9) {
      const drainT = (t - 0.3) / 0.6;
      for (let i = 0; i < 10; i++) {
        const angle = rng.next() * TAU;
        const startDist = 60 * scale;
        const dist = startDist * (1 - drainT);
        const px = cx + Math.cos(angle) * dist;
        const py = cy + Math.sin(angle) * dist;
        const pAlpha = clamp(1 - drainT * 1.2) * 0.6;
        const pColor = paletteAt(pal, 0.5 + rng.next() * 0.3);
        ctx.fillStyle = `rgba(${red(pColor)},${green(pColor)},${blue(pColor)},${pAlpha})`;
        ctx.fillRect(px, py, scale, scale);
      }
    }
  },
};

// ===== JULGAMENTO RADIANTE (lu_judgement, lvl 25) =====
// Luz divina descendo: pilar de luz + anel sagrado + raios de luz + partículas douradas.
// Tinted dourado/branco.
export const judgement: PixelEffect = {
  name: 'judgement',
  description: 'Julgamento Radiante: pilar de luz + anel sagrado + raios.',
  tags: ['light', 'holy', 'divine', 'judgement', 'ultimate', 'lux'],
  duration: 2.0,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1.5;
    const pal = resolvePalette(opts.palette || ['#daa520', '#ffd700', '#fff8dc', '#ffffff']);
    const cx = opts.x, cy = opts.y;

    // Pilar de luz descendo (0..0.3)
    if (t < 0.3) {
      const beamT = t / 0.3;
      const beamH = 100 * scale * Easing.outQuad(beamT);
      const beamAlpha = beamT * 0.6;
      const grad = ctx.createLinearGradient(cx, cy - beamH, cx, cy);
      grad.addColorStop(0, `rgba(255,255,255,0)`);
      grad.addColorStop(0.5, `rgba(255,248,220,${beamAlpha})`);
      grad.addColorStop(1, `rgba(255,215,0,${beamAlpha * 0.5})`);
      ctx.fillStyle = grad;
      ctx.fillRect(cx - 15 * scale, cy - beamH, 30 * scale, beamH);
    }

    // Anel sagrado expandindo (0.2..1.0)
    if (t > 0.2) {
      const ringT = (t - 0.2) / 0.8;
      const ringR = 70 * scale * Easing.outQuad(ringT);
      const ringAlpha = clamp(1 - ringT) * 0.7;
      const ringColor = paletteAt(pal, 0.3 + ringT * 0.5);
      ctx.strokeStyle = `rgba(${red(ringColor)},${green(ringColor)},${blue(ringColor)},${ringAlpha})`;
      ctx.lineWidth = 3 * scale * (1 - ringT * 0.5);
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, TAU);
      ctx.stroke();
      // Segundo anel mais fino
      ctx.strokeStyle = `rgba(255,255,255,${ringAlpha * 0.5})`;
      ctx.lineWidth = 1 * scale;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR * 0.8, 0, TAU);
      ctx.stroke();
    }

    // Raios de luz (6 linhas radiais brilhantes)
    if (t > 0.1 && t < 0.7) {
      const rayT = (t - 0.1) / 0.6;
      const rayAlpha = clamp(1 - rayT) * 0.5;
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * TAU;
        const rayLen = 60 * scale * Easing.outQuad(rayT);
        const rx = cx + Math.cos(angle) * rayLen;
        const ry = cy + Math.sin(angle) * rayLen;
        const grad = ctx.createLinearGradient(cx, cy, rx, ry);
        grad.addColorStop(0, `rgba(255,255,255,${rayAlpha})`);
        grad.addColorStop(1, `rgba(255,215,0,0)`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(rx, ry);
        ctx.stroke();
      }
    }

    // Partículas douradas descendo
    for (let i = 0; i < 15; i++) {
      const pT = (t + i * 0.06) % 1;
      const px = cx + rng.range(-40, 40) * scale;
      const py = cy - 40 * scale + pT * 80 * scale;
      const pSize = (2 + rng.range(0, 2)) * scale * (1 - pT * 0.5);
      const pAlpha = clamp(1 - pT) * 0.8;
      const pColor = paletteAt(pal, rng.next());
      ctx.fillStyle = `rgba(${red(pColor)},${green(pColor)},${blue(pColor)},${pAlpha})`;
      ctx.fillRect(px, py, pSize, pSize);
    }
  },
};

// ===== INFERNO (ig_inferno/ig_eruption, lvl 15) =====
// Versão elaborada do magicHit para skills de nível 15.
// Pilar de fogo + chamas dançantes.
export const inferno: PixelEffect = {
  name: 'inferno',
  description: 'Pilar de fogo + chamas dançantes para skills de nível 15.',
  tags: ['fire', 'pillar', 'flame', 'ignis'],
  duration: 1.2,
  loop: false,
  draw(ctx, opts, t, rng) {
    const scale = opts.scale ?? 1.3;
    const pal = resolvePalette(opts.palette || ['#8a1f17', '#c9281f', '#f2561d', '#ff8a2a', '#ffc23d', '#fff3a6']);
    const cx = opts.x, cy = opts.y;

    // Pilar de fogo
    if (t < 0.5) {
      const pillarT = t / 0.5;
      const pillarH = 40 * scale * Easing.outQuad(pillarT);
      const pillarAlpha = (1 - pillarT * 0.5) * 0.7;
      const grad = ctx.createLinearGradient(cx, cy, cx, cy - pillarH);
      grad.addColorStop(0, `rgba(255,200,60,${pillarAlpha})`);
      grad.addColorStop(1, `rgba(255,80,20,0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(cx - 8 * scale, cy - pillarH, 16 * scale, pillarH);
    }

    // Chamas dançantes (partículas que sobem e tremem)
    for (let i = 0; i < 20; i++) {
      const fT = (t + i * 0.05) % 1;
      const fx = cx + Math.sin(fT * 10 + i) * 10 * scale;
      const fy = cy - fT * 40 * scale;
      const fSize = (3 + rng.range(0, 2)) * scale * (1 - fT * 0.7);
      const fAlpha = clamp(1 - fT * 1.2) * 0.8;
      const fColor = paletteAt(pal, fT * 0.6);
      ctx.fillStyle = `rgba(${red(fColor)},${green(fColor)},${blue(fColor)},${fAlpha})`;
      ctx.fillRect(fx - fSize / 2, fy - fSize / 2, fSize, fSize);
    }
  },
};
