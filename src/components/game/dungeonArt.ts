// =============================================================================
// dungeonArt.ts — Renderer pixel art da masmorra (v0.42)
// =============================================================================
// Redesenho completo do labirinto em pixel art, no MESMO estilo visual que o
// rancho e a cidade já usam: paleta terrosa, pixels "chunky" (fillRect), texturas
// determinísticas por seed, tochas com flicker, sem gradientes radiais (todos os
// poços de luz são retângulos alpha em camadas — estilo pixel).
//
// Camadas de desenho:
//   1. Fundo — caverna escura com speckles determinísticos
//   2. Corredores — passagem de pedra entre salas visíveis
//   3. Salas — piso de pedra em tiles + bevel de parede; salas VISTAS mas não
//      visitadas ficam em tom escuro (silhueta) e PERMANECEM no mapa (regra v0.42)
//   4. Decorações por conteúdo (baú, caveira, olhos, relíquia, pedestal, tochas)
//      — armadilhas NÃO aparecem; identificadas via Busca ganham um "!" laranja
//   5. Marcador do jogador + poço de luz da tocha (flicker por t)
//   6. Moldura de pedra escura nas bordas do canvas
// =============================================================================

import type { DungeonState, DungeonRoom } from './types';
import { getVisibleRoomIds } from './dungeonLogic';

// ===== PRNG determinístico (mesma família do dungeonLogic/monsterDraw) =====
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let r = Math.imul(s ^ (s >>> 15), 1 | s);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// ===== Paleta (terrosa — mesma família do chão da cidade: #2a2010, #3a3a20…) =====
const PAL = {
  void: '#0d0a06',
  voidSpeck: '#1c1509',
  voidSpeck2: '#151009',
  // Piso visitado — pedra quente (contraste reforçado p/ leitura do tile 6px)
  floorA: '#2e2618',
  floorB: '#3a3120',
  floorC: '#443822',
  floorSpeck: '#1c160c',
  // Piso VISTO não-visitado — silhueta escura (permanece no mapa)
  //   v0.43.1: um tom acima do vazio + aresta mais legível: lê-se "sala em
  //   sombra", não "retângulo inexplicável".
  seenFloor: '#181109',
  seenEdge: '#2e2416',
  // Paredes (bevel pixel: claro em cima/esquerda, sombra embaixo/direita)
  wallLight: '#6a5838',
  wallDark: '#0a0805',
  // Corredor
  corridorFloor: '#262012',
  corridorEdge: '#14100a',
  // Entrada (musgo)
  mossA: '#24301e',
  mossB: '#2e3a26',
  // Boss
  bossA: '#3a1414',
  bossB: '#2e1010',
  // Tesouro
  sandA: '#3e3218',
  chestBody: '#6b4a26',
  chestDark: '#4a3018',
  chestBand: '#daa520',
  chestLock: '#f0d060',
  // Relíquia / pedestal
  arcaneA: '#2e2038',
  gemDark: '#8a5cd8',
  gemLight: '#d0b0ff',
  statue: '#4a3a5a',
  statueLight: '#6a5a7a',
  // Armadilha identificada (TIPO nunca revelado)
  trapMark: '#e67e22',
  // Monstro (olhos)
  eyeRed: '#ff4444',
  eyeDark: '#8a1818',
  // Caveira
  skull: '#d8d0c0',
  skullDark: '#a09888',
  socket: '#180808',
  // Jogador
  playerCloak: '#8a6a3a',
  playerCloakDark: '#5a4226',
  playerFace: '#e8c8a0',
  playerLegs: '#3a2c1a',
  torchWood: '#6b4a2a',
  flameA: '#ffb340',
  flameB: '#ff7b30',
  flameC: '#ffe8a0',
  // Repovoado (bloqueio "?")
  amber: '#daa520',
};

// Cache de speckles por sala (padrão determinístico — computado 1x por sala)
interface RoomPattern {
  speckles: Array<[number, number, number]>; // fx, fy (fração 0..1), tamanho
}
const patternCache = new Map<string, RoomPattern>();

function getRoomPattern(seed: number, roomId: number): RoomPattern {
  const key = `${seed}_${roomId}`;
  let p = patternCache.get(key);
  if (p) return p;
  const rng = mulberry32((seed ^ (roomId * 2654435761)) >>> 0);
  const speckles: Array<[number, number, number]> = [];
  const count = 8 + Math.floor(rng() * 8);
  for (let i = 0; i < count; i++) {
    speckles.push([rng(), rng(), rng() < 0.3 ? 3 : 2]);
  }
  p = { speckles };
  patternCache.set(key, p);
  return p;
}

// ===== Pixel helper =====
function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

// ===== Piso de pedra com tiles pixel =====
function drawFloor(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  base: string, alt: string, alt2: string,
  seed: number, roomId: number,
) {
  px(ctx, x, y, w, h, base);
  // Tiles 6px alternados (xadrez sutil de pedra)
  const cell = 6;
  for (let iy = 0; iy < h; iy += cell) {
    for (let ix = 0; ix < w; ix += cell) {
      const odd = (((ix / cell) | 0) + ((iy / cell) | 0)) % 2 === 1;
      if (odd) px(ctx, x + ix, y + iy, cell, cell, alt);
    }
  }
  // Speckles maiores e visíveis (contraste do piso)
  const pat = getRoomPattern(seed, roomId);
  for (const [fx, fy, sz] of pat.speckles) {
    px(ctx, x + fx * (w - 4), y + fy * (h - 4), sz + 1, sz + 1, PAL.floorSpeck);
  }
  // Alguns tiles mais claros (brilho de pedra polida)
  const rng = mulberry32((seed ^ (roomId * 97) ^ 0xBEEF) >>> 0);
  const shines = 2 + (roomId % 3);
  for (let i = 0; i < shines; i++) {
    const sx = rng() * (w - 10);
    const sy = rng() * (h - 10);
    px(ctx, x + sx, y + sy, 4, 2, alt2);
    px(ctx, x + sx + 1, y + sy + 2, 2, 1, alt2);
  }
}

// ===== Bevel de parede pixel (borda 3px: claro cima/esq, sombra baixo/dir) =====
function drawWalls(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, dark: string) {
  const b = 3;
  // Topo claro + esquerda clara
  px(ctx, x, y, w, b, PAL.wallLight);
  px(ctx, x, y, b, h, PAL.wallLight);
  // Sombra: baixo + direita (mais escura — canto realça)
  px(ctx, x, y + h - b, w, b, dark);
  px(ctx, x + w - b, y, b, h, dark);
  // Cantos de pedra (2x2 blocos escuros — "junta" de parede)
  px(ctx, x, y, 2, 2, dark);
  px(ctx, x + w - 2, y, 2, 2, dark);
  px(ctx, x, y + h - 2, 2, 2, dark);
  px(ctx, x + w - 2, y + h - 2, 2, 2, dark);
}

// ===== Tocha de parede (flame animada por t) =====
function drawTorch(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, scale: number) {
  const s = Math.max(1, Math.round(scale));
  // Suporte de madeira
  px(ctx, x, y, 2 * s, 4 * s, PAL.torchWood);
  px(ctx, x, y + 4 * s, 2 * s, s, PAL.wallDark);
  // Chama — flicker determinístico (não random: seno + t)
  const f = Math.sin(t * 9 + x) * 0.5 + 0.5; // 0..1
  const f2 = Math.sin(t * 14 + x * 2) * 0.5 + 0.5;
  const h1 = Math.round(2 + f * 2);
  px(ctx, x - s, y - h1 * s, 4 * s, h1 * s, PAL.flameB);
  px(ctx, x, y - (h1 + 1) * s + s, 2 * s, h1 * s, PAL.flameA);
  px(ctx, x + (f2 > 0.5 ? 0 : s), y - (h1 + 2) * s + s, s, s, PAL.flameC);
}

// ===== Poço de luz pixel (camadas de retângulos alpha — sem radial gradient) =====
function drawLightPool(ctx: CanvasRenderingContext2D, cx: number, cy: number, t: number, scale: number) {
  const flicker = 0.85 + 0.15 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
  const sizes = [64, 42, 24];
  const alphas = [0.05, 0.07, 0.10];
  ctx.save();
  for (let i = 0; i < sizes.length; i++) {
    const s = sizes[i] * scale * flicker;
    ctx.fillStyle = `rgba(255, 178, 90, ${alphas[i]})`;
    ctx.fillRect(Math.round(cx - s / 2), Math.round(cy - s / 2 * 0.8), Math.round(s), Math.round(s * 0.8));
  }
  ctx.restore();
}

// ===== Caveira pixel (boss) =====
function drawSkull(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, t: number, alive: boolean) {
  // s = tamanho base (ex.: 4)
  const u = Math.max(2, Math.round(s));
  // Crânio
  px(ctx, cx - 2 * u, cy - 2 * u, 4 * u, 3 * u, alive ? PAL.skull : PAL.skullDark);
  px(ctx, cx - 1.5 * u, cy + u, 3 * u, 1.5 * u, alive ? PAL.skull : PAL.skullDark);
  // Órbitas
  px(ctx, cx - 1.5 * u, cy - u, u, u, PAL.socket);
  px(ctx, cx + 0.5 * u, cy - u, u, u, PAL.socket);
  // Nariz
  px(ctx, cx - 0.5 * u, cy, u, 0.5 * u, PAL.socket);
  // Dentes
  px(ctx, cx - 1 * u, cy + u, 0.5 * u, u, PAL.socket);
  px(ctx, cx + 0.5 * u, cy + u, 0.5 * u, u, PAL.socket);
  // Brilho vermelho pulsante nos olhos quando vivo
  if (alive) {
    const pulse = (Math.sin(t * 3) * 0.5 + 0.5) * 0.7 + 0.3;
    ctx.fillStyle = `rgba(231, 76, 60, ${pulse * 0.5})`;
    ctx.fillRect(Math.round(cx - 1.5 * u - 1), Math.round(cy - u - 1), Math.round(u + 2), Math.round(u + 2));
    ctx.fillRect(Math.round(cx + 0.5 * u - 1), Math.round(cy - u - 1), Math.round(u + 2), Math.round(u + 2));
  }
}

// ===== Baú pixel (tesouro) =====
function drawChest(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  const u = Math.max(2, Math.round(s));
  // Corpo
  px(ctx, cx - 2 * u, cy - u, 4 * u, 2.5 * u, PAL.chestBody);
  px(ctx, cx - 2 * u, cy - u, 4 * u, u, PAL.chestDark); // tampa
  // Faixa metálica
  px(ctx, cx - 0.5 * u, cy - u, u, 2.5 * u, PAL.chestBand);
  px(ctx, cx - 2 * u, cy + 0.25 * u, 4 * u, 0.4 * u, PAL.chestBand);
  // Fechadura
  px(ctx, cx - 0.3 * u, cy + 0.3 * u, 0.6 * u, 0.7 * u, PAL.chestLock);
  // Sombra no chão
  px(ctx, cx - 2 * u, cy + 1.6 * u, 4 * u, 0.5 * u, PAL.floorSpeck);
}

// Marcador de sala com monstro: borda vermelha pulsante + selo com caveira.
function drawMonsterMark(ctx: CanvasRenderingContext2D, rx: number, ry: number, rw: number, rh: number, t: number) {
  const pulse = Math.sin(t * 4 + rx) * 0.5 + 0.5;
  const cx = rx + rw / 2;
  const cy = ry + rh / 2;
  const r = Math.max(15, Math.min(rw, rh) * 0.3);
  ctx.save();
  ctx.strokeStyle = `rgba(255, 70, 60, ${0.6 + 0.4 * pulse})`;
  ctx.lineWidth = 4;
  ctx.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4);
  ctx.shadowColor = '#ff3b30';
  ctx.shadowBlur = 8 + 10 * pulse;
  ctx.fillStyle = '#d92d20';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(cx, cy - r * 0.12, r * 0.55, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(cx - r * 0.3, cy + r * 0.2, r * 0.6, r * 0.42);
  ctx.fillStyle = '#7a100a';
  ctx.beginPath();
  ctx.arc(cx - r * 0.22, cy - r * 0.12, r * 0.15, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.22, cy - r * 0.12, r * 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(cx - r * 0.04, cy + r * 0.32, r * 0.08, r * 0.3);
  ctx.restore();
}

// ===== Gema relíquia (guild_relic) =====
function drawRelicGem(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, t: number) {
  const u = Math.max(2, Math.round(s));
  const pulse = (Math.sin(t * 2.5) * 0.5 + 0.5);
  ctx.save();
  ctx.fillStyle = `rgba(179, 136, 255, ${0.10 + pulse * 0.10})`;
  ctx.fillRect(Math.round(cx - 3 * u), Math.round(cy - 3 * u), Math.round(6 * u), Math.round(6 * u));
  ctx.restore();
  // Losango pixel
  px(ctx, cx - u, cy - 2 * u, 2 * u, u, PAL.gemDark);
  px(ctx, cx - 2 * u, cy - u, 4 * u, 2 * u, PAL.gemDark);
  px(ctx, cx - u, cy + u, 2 * u, u, PAL.gemDark);
  px(ctx, cx - u, cy - u, u, u, PAL.gemLight);
}

// ===== Pedestal do deus esquecido =====
function drawPedestal(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  const u = Math.max(2, Math.round(s));
  // Obelisco
  px(ctx, cx - 1.5 * u, cy - 3 * u, 3 * u, 4 * u, PAL.statue);
  px(ctx, cx - 1.5 * u, cy - 3 * u, u, 4 * u, PAL.statueLight);
  // Topo (ofertório)
  px(ctx, cx - 2 * u, cy - 3.5 * u, 4 * u, u, PAL.statueLight);
  // Base
  px(ctx, cx - 2 * u, cy + u, 4 * u, u, PAL.statue);
  px(ctx, cx - 2 * u, cy + u, 4 * u, 0.4 * u, PAL.statueLight);
}

// ===== Escadaria da entrada =====
function drawStairs(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  const u = Math.max(2, Math.round(s));
  px(ctx, cx - 2.5 * u, cy - 0.5 * u, 5 * u, u, PAL.wallLight);
  px(ctx, cx - 2 * u, cy - 1.5 * u, 4 * u, u, '#6a5a3a');
  px(ctx, cx - 1.5 * u, cy - 2.5 * u, 3 * u, u, PAL.wallLight);
  // Contorno do vão (escuridão acima — "para fora")
  px(ctx, cx - 1.5 * u, cy - 3.5 * u, 3 * u, u, PAL.wallDark);
}

// ===== Marcador do jogador (pequeno explorador pixel com tocha — maior e mais
//      legível: u base 4 e cores mais claras) =====
function drawPlayer(ctx: CanvasRenderingContext2D, cx: number, cy: number, t: number, scale: number) {
  const u = Math.max(3, Math.round(4 * scale));
  const bob = Math.round(Math.sin(t * 3) * 1); // caminhada parada — leve bob
  const y = cy - bob;
  // Sombra no chão
  px(ctx, cx - 2 * u, y + 2.2 * u, 4 * u, 0.6 * u, PAL.floorSpeck);
  // Aura de luz quente ao redor (leve — destaca o jogador)
  ctx.save();
  ctx.fillStyle = 'rgba(255, 200, 120, 0.10)';
  ctx.fillRect(Math.round(cx - 2.4 * u), Math.round(y - 3.4 * u), Math.round(4.8 * u), Math.round(6 * u));
  ctx.restore();
  // Pernas
  px(ctx, cx - u, y + u, 0.8 * u, 1.2 * u, PAL.playerLegs);
  px(ctx, cx + 0.3 * u, y + u, 0.8 * u, 1.2 * u, PAL.playerLegs);
  // Capa
  px(ctx, cx - 1.4 * u, y - 1.4 * u, 2.8 * u, 2.4 * u, PAL.playerCloak);
  px(ctx, cx - 1.4 * u, y - 1.4 * u, 1 * u, 2.4 * u, PAL.playerCloakDark);
  // Cabeça
  px(ctx, cx - 0.6 * u, y - 2.6 * u, 1.2 * u, 1.1 * u, PAL.playerFace);
  px(ctx, cx - 0.6 * u, y - 2.9 * u, 1.2 * u, 0.4 * u, PAL.playerCloakDark); // capuz
  // Tocha (braço direito) — chama flicker
  px(ctx, cx + 1.5 * u, y - 0.8 * u, 0.5 * u, 1.8 * u, PAL.torchWood);
  const f = Math.sin(t * 10) * 0.5 + 0.5;
  const fh = Math.round(1.5 + f * 1.5);
  px(ctx, cx + 1.2 * u, y - 0.8 * u - fh * u * 0.6, 1.1 * u, fh * u * 0.6, PAL.flameB);
  px(ctx, cx + 1.4 * u, y - 0.8 * u - fh * u * 0.6 - 0.4 * u, 0.6 * u, 0.5 * u, PAL.flameA);
}

// ===== Vagalumes/brasas no vazio (v0.43 — vida ambiente da caverna) =====
// Determinísticos por seed: mesma masmorra, mesmo enxame. Deriva suave por
// seno/cossé (Lissajous), twinkle por fase — pontos quentes 2x2 com glow em
// retângulos alpha (sem gradiente radial, fiel ao estilo pixel).
function drawFireflies(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, seed: number) {
  const rng = mulberry32((seed ^ 0xF1EF1E) >>> 0);
  for (let i = 0; i < 22; i++) {
    const bx = rng() * W;
    const by = rng() * H;
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const sp1 = 0.4 + rng() * 0.5;
    const sp2 = 0.3 + rng() * 0.4;
    const ax = 14 + rng() * 24;
    const ay = 10 + rng() * 16;
    const x = bx + Math.sin(t * sp1 + p1) * ax;
    const y = by + Math.cos(t * sp2 + p2) * ay;
    const tw = 0.5 + 0.5 * Math.sin(t * 2.2 + p1 * 3); // cintilação
    const ember = i % 3 === 0; // 1 em cada 3 é brasa alaranjada
    ctx.fillStyle = ember ? `rgba(255, 150, 70, ${0.13 * tw})` : `rgba(200, 255, 150, ${0.12 * tw})`;
    ctx.fillRect(Math.round(x - 4), Math.round(y - 3), 8, 6);
    px(ctx, x - 1, y - 1, 2, 2, ember
      ? (tw > 0.6 ? '#ffc050' : '#e89a40')
      : (tw > 0.6 ? '#e8ffb0' : '#a8cc70'));
  }
}

// ===== Silhuetas da caverna (v0.43.1) — estalactites no teto + pedras no rodapé.
//      Desenhadas no vazio ANTES das salas: onde há sala, a sala pinta por cima.
//      Preenche o "preto infinito" com relevo sutil — a caverna parece caverna.
function drawCaveDecor(ctx: CanvasRenderingContext2D, W: number, H: number, seed: number) {
  const rng = mulberry32((seed ^ 0x57A17E) >>> 0);
  // Estalactites: triângulos pixel em degraus, aresta iluminada
  //   v0.43.1: maiores e 2 tons mais claras — silhueta lê-se contra o vazio.
  const n = 6 + Math.floor(rng() * 4);
  for (let i = 0; i < n; i++) {
    const x = 10 + rng() * (W - 30);
    const w0 = 8 + Math.floor(rng() * 10); // largura da base
    const len = 22 + rng() * 48;          // comprimento
    const steps = Math.max(3, Math.floor(len / 7));
    for (let s = 0; s < steps; s++) {
      const f = s / steps;
      const w = Math.max(2, Math.round(w0 * (1 - f)));
      px(ctx, x + (w0 - w) / 2, s * (len / steps), w, len / steps + 1, '#201810');
    }
    px(ctx, x, 0, 2, len * 0.5, '#2e2214'); // aresta com luz
  }
  // Pedras caídas no rodapé: montinhos com topo iluminado (mais numerosos)
  const m = 7 + Math.floor(rng() * 4);
  for (let i = 0; i < m; i++) {
    const x = 6 + rng() * (W - 22);
    const w = 12 + Math.floor(rng() * 16);
    const h = 5 + Math.floor(rng() * 6);
    const y = H - 5 - h;
    px(ctx, x, y, w, h, '#201810');
    px(ctx, x, y, w, 2, '#2e2214');          // topo com luz
    px(ctx, x + 3, y + 2, w - 6, 1, '#140d08'); // fenda
  }
}

// =============================================================================
// drawDungeonArt — função principal
// =============================================================================
export function drawDungeonArt(
  ctx: CanvasRenderingContext2D,
  d: DungeonState,
  t: number,
  W: number,
  H: number,
): void {
  // ===== 1. Fundo — caverna escura =====
  px(ctx, 0, 0, W, H, PAL.void);
  const bgRng = mulberry32(d.seed);
  for (let i = 0; i < 90; i++) {
    const sx = bgRng() * W;
    const sy = bgRng() * H;
    px(ctx, sx, sy, 2, 2, bgRng() < 0.5 ? PAL.voidSpeck : PAL.voidSpeck2);
  }
  // Pedras "soltas" no vazio (a sala desabou de tanto cavar)
  for (let i = 0; i < 26; i++) {
    const sx = bgRng() * W;
    const sy = bgRng() * H;
    px(ctx, sx, sy, 3, 2, PAL.corridorEdge);
  }
  // v0.43: enxame de vagalumes/brasas — desenhado ANTES das salas: os que
  //   caem sobre piso visitado são cobertos pelo piso opaco; os do vazio ficam.
  drawFireflies(ctx, W, H, t, d.seed);
  // v0.43.1: silhuetas da caverna (estalactites no teto, pedras no rodapé)
  drawCaveDecor(ctx, W, H, d.seed);

  const scaleX = W / 700;
  const scaleY = H / 500;
  const visible = getVisibleRoomIds(d);
  const cur = d.rooms.find((r) => r.id === d.currentRoomId) ?? d.rooms[0];

  // ===== 2. Corredores (pares visíveis) =====
  for (const room of d.rooms) {
    if (!visible.has(room.id)) continue;
    for (const connId of room.connections) {
      if (connId <= room.id) continue;
      const other = d.rooms.find((r) => r.id === connId);
      if (!other || !visible.has(connId)) continue;
      if (!other.revealed) continue; // sem pista de sala oculta
      const seenCorridor = (room.seen || room.explored || room.id === cur.id) && (other.seen || other.explored || other.id === cur.id);
      const dark = !seenCorridor;
      const x1 = room.cx * scaleX, y1 = room.cy * scaleY;
      const x2 = other.cx * scaleX, y2 = other.cy * scaleY;
      // Passagem: faixa grossa de pedra
      const w = 10 * Math.max(scaleX, 0.7);
      const steps = Math.max(4, Math.floor(Math.hypot(x2 - x1, y2 - y1) / 4));
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const mx = x1 + (x2 - x1) * f;
        const my = y1 + (y2 - y1) * f;
        // Borda escura + piso
        px(ctx, mx - w / 2, my - w / 2, w, w, dark ? PAL.wallDark : PAL.corridorEdge);
        px(ctx, mx - w / 2 + 2, my - w / 2 + 2, w - 4, w - 4, dark ? PAL.wallDark : PAL.corridorFloor);
        // Pisadas/pedras no meio do corredor
        if (!dark && i % 3 === 0) {
          px(ctx, mx - 1, my - 1, 3, 2, PAL.floorSpeck);
        }
      }
    }
  }

  // ===== 3. Salas =====
  for (const room of d.rooms) {
    if (!visible.has(room.id)) continue; // névoa: invisível
    const isCurrent = room.id === d.currentRoomId;
    if (!room.revealed && !isCurrent) continue; // oculta: não desenha

    const rx = room.x * scaleX;
    const ry = room.y * scaleY;
    const rw = room.w * scaleX;
    const rh = room.h * scaleY;
    const isExplored = room.explored;
    const isSeen = !!room.seen && !isExplored && !isCurrent; // vista mas não visitada
    const isBoss = room.id === d.bossRoomId;
    const isEntrance = room.id === d.entranceRoomId;
    const isRepopulated = !!room.repopulated && !room.cleared;
    const u = Math.min(rw, rh); // unidade de decoração

    if (isSeen) {
      // --- Sala VISTA não-visitada: silhueta escura (permanece no mapa) ---
      px(ctx, rx, ry, rw, rh, PAL.seenFloor);
      px(ctx, rx, ry, rw, 2, PAL.seenEdge);
      px(ctx, rx, ry, 2, rh, PAL.seenEdge);
      px(ctx, rx, ry + rh - 2, rw, 2, PAL.seenEdge);
      px(ctx, rx + rw - 2, ry, 2, rh, PAL.seenEdge);
      // Boss: caveira escura visível mesmo só "vista"
      if (isBoss && !room.cleared) {
        drawSkull(ctx, rx + rw / 2, ry + rh / 2, u * 0.09, t, false);
      }
      if (room.monsterSpotted && room.content === 'monster' && !room.cleared) {
        drawMonsterMark(ctx, rx, ry, rw, rh, t);
      }
      // v0.42 FIX: armadilha IDENTIFICADA mostra o marcador laranja "!" ANTES de
      //   entrar — este é o objetivo da Busca: você sabe ONDE ela está (nunca o tipo).
      if (room.content === 'trap' && !room.trapResolved && room.trapIdentified) {
        ctx.fillStyle = PAL.trapMark;
        ctx.font = `bold ${Math.round(u * 0.4)}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', rx + rw / 2, ry + rh / 2);
        const tw = u * 0.10;
        px(ctx, rx + tw, ry + rh * 0.5, tw * 0.6, 2, PAL.trapMark);
        px(ctx, rx + rw - tw * 1.6, ry + rh * 0.5, tw * 0.6, 2, PAL.trapMark);
      }
      continue;
    }

    // --- Sala visitada/atual: piso de pedra completo ---
    // Tint por conteúdo (mescla no piso)
    let base = PAL.floorA, alt = PAL.floorB, alt2 = PAL.floorC;
    if (isEntrance) { base = PAL.mossA; alt = PAL.mossB; alt2 = '#3a4a2e'; }
    else if (isBoss && !room.cleared) { base = PAL.bossA; alt = PAL.bossB; alt2 = '#4a1a1a'; }
    else if (room.content === 'treasure' && !room.cleared) { base = PAL.sandA; alt = PAL.floorB; alt2 = '#4a3e20'; }
    else if (room.content === 'guild_relic' && !room.cleared) { base = PAL.arcaneA; alt = '#241a2e'; alt2 = '#3a2a4a'; }
    else if (room.content === 'pedestal' && !room.pedestalUsed) { base = PAL.arcaneA; alt = '#241a2e'; alt2 = '#3a2a4a'; }

    drawFloor(ctx, rx, ry, rw, rh, base, alt, alt2, d.seed, room.id);
    drawWalls(ctx, rx, ry, rw, rh, PAL.wallDark);

    // Bloqueio misterioso (repovoado): borda âmbar tracejada + "?"
    if (isRepopulated) {
      ctx.save();
      ctx.strokeStyle = PAL.amber;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(Math.round(rx) + 2, Math.round(ry) + 2, Math.round(rw) - 4, Math.round(rh) - 4);
      ctx.restore();
      ctx.fillStyle = PAL.amber;
      ctx.font = `bold ${Math.round(u * 0.5)}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', rx + rw / 2, ry + rh / 2);
    }

    // Decorações (apenas salas visitadas/atuais; boss aparece mesmo só visto)
    const cx = rx + rw / 2;
    const cy = ry + rh / 2;
    if (!isRepopulated) {
      if (isBoss && !room.cleared) {
        drawSkull(ctx, cx, cy, u * 0.11, t, true);
      } else if (room.content === 'monster' && !room.cleared) {
        drawMonsterMark(ctx, rx, ry, rw, rh, t);
      } else if (room.content === 'treasure' && !room.cleared) {
        drawChest(ctx, cx, cy, u * 0.08);
      } else if (room.content === 'guild_relic' && !room.cleared) {
        drawRelicGem(ctx, cx, cy, u * 0.08, t);
      } else if (room.content === 'pedestal' && !room.pedestalUsed) {
        drawPedestal(ctx, cx, cy, u * 0.08);
      } else if (room.content === 'trap' && !room.trapResolved && room.trapIdentified) {
        // v0.42: armadilha identificada via Busca — marcador laranja (TIPO oculto)
        ctx.fillStyle = PAL.trapMark;
        ctx.font = `bold ${Math.round(u * 0.42)}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', cx, cy);
        // Tripwire pixel nos cantos da sala
        const tw = u * 0.10;
        px(ctx, rx + tw, ry + rh * 0.5, tw * 0.6, 2, PAL.trapMark);
        px(ctx, rx + rw - tw * 1.6, ry + rh * 0.5, tw * 0.6, 2, PAL.trapMark);
      } else if (isEntrance) {
        drawStairs(ctx, cx, cy, u * 0.10);
      }
    }

    // Tochas nas paredes: entrada sempre; salas visitadas têm 25% de chance (determinístico)
    const torchRng = mulberry32((d.seed ^ (room.id * 77)) >>> 0);
    if (isEntrance) {
      drawTorch(ctx, rx + 5, ry + 5, t, Math.max(scaleX, 0.8));
      drawTorch(ctx, rx + rw - 9, ry + 5, t, Math.max(scaleX, 0.8));
      drawLightPool(ctx, cx, cy, t, Math.max(scaleX, 0.8));
    } else if (isExplored && torchRng() < 0.3) {
      drawTorch(ctx, rx + 5, ry + 5, t, Math.max(scaleX, 0.7));
    }

    // Sala atual: contorno dourado pulsante
    if (isCurrent) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3);
      ctx.save();
      ctx.strokeStyle = `rgba(218, 165, 32, ${0.5 + pulse * 0.5})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(Math.round(rx) - 2, Math.round(ry) - 2, Math.round(rw) + 4, Math.round(rh) + 4);
      ctx.restore();
      // Poço de luz + jogador no centro
      drawLightPool(ctx, cx, cy, t, Math.max(scaleX, 0.9));
      drawPlayer(ctx, cx, cy, t, Math.max(scaleX, 0.8));
    }
  }

  // ===== 4. Moldura de pedra nas bordas do canvas (quadro entalhado) =====
  px(ctx, 0, 0, W, 4, PAL.wallDark);
  px(ctx, 0, H - 4, W, 4, PAL.wallDark);
  px(ctx, 0, 0, 4, H, PAL.wallDark);
  px(ctx, W - 4, 0, 4, H, PAL.wallDark);
}

// Exporta o cache-flush (chamado se um save novo carregar com a mesma seed)
export function clearDungeonArtCache(): void {
  patternCache.clear();
}
