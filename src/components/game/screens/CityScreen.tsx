'use client';
/* eslint-disable react-hooks/refs -- Arquitetura do jogo: estado mutável em useRef + forceUpdate()
   no parent (RunaRancher.tsx); leitura de refs durante o render é intencional. */

import { getActiveEvents } from '../seasonalEvents';
import type { GS } from '../ui';
import type { ToastType } from '../types';
import { formatGold } from '../data';
import { drawMonster } from '../monsterDraw';
import { getWeekNumber } from '../quests';
import { SFX, stopHeartbeatLoop } from '../sound';

// ===== Hotspots clicáveis na cidade =====
export interface CityHotspot {
  id: 'shop' | 'guild' | 'monster';
  x: number; y: number; r: number;
}

export function getCityHotspots(w: number, h: number): CityHotspot[] {
  // Posições precisam combinar com o desenho abaixo.
  // Layout (referência): loja aleatória na esquerda, rua lateral, LOJA principal
  // central (de frente pro monstro), GUILDA grande ao lado. Sem NPC.
  return [
    { id: 'shop', x: w * 0.44, y: h * 0.50, r: 42 },   // LOJA central (de frente pro monstro)
    { id: 'guild', x: w * 0.66, y: h * 0.46, r: 60 },  // GUILDA grande à direita da LOJA
    { id: 'monster', x: w * 0.50, y: h * 0.74, r: 48 },
  ];
}

// ===== RNG determinística (mulberry32) =====
function mulberry32(seed: number): () => number {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// ===== Cache de paralelepípedos por dimensão de canvas =====
interface StoneSpec {
  pts: [number, number][]; // 4 cantos: TL, TR, BR, BL
  shade: string;
  hasMoss: boolean;
  mossX: number;
  mossY: number;
}
const stoneCache = new Map<string, StoneSpec[]>();

function getStones(w: number, h: number): StoneSpec[] {
  const key = `${w}x${h}`;
  const cached = stoneCache.get(key);
  if (cached) return cached;
  const rng = mulberry32(0xC117 ^ (w * 4099) ^ (h * 7919));
  const stones: StoneSpec[] = [];
  const cx = w * 0.5;
  const shades = ['#6a5a40', '#7a6a4a', '#5a4a30', '#8a7a5a', '#6a5238', '#7a6240', '#665438'];

  // ===== RUA DOS FUNDOS (background) — estreita, ENTRE LOJA e prédios da esquerda =====
  // Task: mesma perspectiva da rua da frente — ambas convergem para o MESMO ponto de fuga.
  // Ponto de fuga: vpX=w*0.50, vpY=h*0.32 (acima do horizonte). A rua dos fundos vai
  // do horizonte (h*0.40) até a transição (h*0.62), a rua da frente da transição até a base.
  // Ambas usam o mesmo vpX/vpY → continuidade de ângulo.
  const vpX = w * 0.50;        // ponto de fuga X (centro da tela)
  const vpY = h * 0.32;        // ponto de fuga Y (acima do horizonte)
  const backTopY = h * 0.40;
  const backBotY = h * 0.62;
  // Larguras calculadas pela perspectiva do ponto de fuga:
  // largura(y) = vpW * (y - vpY) / (h - vpY), onde vpW é a largura no fundo da tela (h).
  const streetBotW_full = w * 1.4;  // largura total na base (h) — além das bordas
  const lerp = (y: number) => streetBotW_full * (y - vpY) / (h - vpY);
  const backTopW = lerp(backTopY);   // largura no horizonte (estreita)
  const backBotW = lerp(backBotY);   // largura na transição (média)
  const backCx = vpX;                // centro = ponto de fuga (continuidade!)
  const backRows = 10;
  for (let i = 0; i < backRows; i++) {
    const f0 = i / backRows;
    const f1 = (i + 1) / backRows;
    const y0 = backTopY + (backBotY - backTopY) * f0;
    const y1 = backTopY + (backBotY - backTopY) * f1;
    const w0 = backTopW + (backBotW - backTopW) * f0;
    const w1 = backTopW + (backBotW - backTopW) * f1;
    const cols = Math.max(3, Math.floor(4 + i * 0.8));
    const cellW0 = w0 / cols;
    const cellW1 = w1 / cols;
    for (let c = 0; c < cols; c++) {
      const cf0 = c / cols;
      const cf1 = (c + 1) / cols;
      const jx0 = (rng() - 0.5) * cellW0 * 0.20;
      const jx1 = (rng() - 0.5) * cellW0 * 0.20;
      const jx2 = (rng() - 0.5) * cellW1 * 0.20;
      const jx3 = (rng() - 0.5) * cellW1 * 0.20;
      const gap = 0.4;
      const x0tl = backCx - w0 / 2 + w0 * cf0 + jx0 + gap;
      const x0tr = backCx - w0 / 2 + w0 * cf1 + jx1 - gap;
      const x1br = backCx - w1 / 2 + w1 * cf1 + jx2 - gap;
      const x1bl = backCx - w1 / 2 + w1 * cf0 + jx3 + gap;
      const pyTop0 = y0 + gap * 0.35;
      const pyTop1 = y0 + gap * 0.35;
      const pyBot = y1 - gap * 0.35;
      stones.push({
        pts: [[x0tl, pyTop0], [x0tr, pyTop1], [x1br, pyBot], [x1bl, pyBot]],
        shade: shades[Math.floor(rng() * shades.length)],
        hasMoss: false, mossX: 0, mossY: 0,
      });
    }
  }

  // ===== RUA DA FRENTE (foreground) — faixa horizontal larga (sem gaps laterais) =====
  // Task: a rua da frente NÃO afunila como um trapézio — é uma FAIXA HORIZONTAL
  // quase reta que atravessa a tela, dando a sensação de uma rua que cruza horizontalmente.
  // Topo e base têm largura similar (full width), sem gaps triangulares nas laterais.
  const frontTopY = h * 0.62;
  const frontBotY = h;
  const frontTopW = w * 1.2;           // topo já é largo (sem afunilar muito)
  const frontBotW = w * 1.4;           // base ligeiramente mais larga (perspectiva sutil)
  const frontRows = 16;
  for (let i = 0; i < frontRows; i++) {
    const f0 = i / frontRows;
    const f1 = (i + 1) / frontRows;
    const y0 = frontTopY + (frontBotY - frontTopY) * f0;
    const y1 = frontTopY + (frontBotY - frontTopY) * f1;
    const w0 = frontTopW + (frontBotW - frontTopW) * f0;
    const w1 = frontTopW + (frontBotW - frontTopW) * f1;
    const cols = Math.max(8, Math.floor(14 + i * 2.5));
    const cellW0 = w0 / cols;
    const cellW1 = w1 / cols;
    for (let c = 0; c < cols; c++) {
      const cf0 = c / cols;
      const cf1 = (c + 1) / cols;
      const jx0 = (rng() - 0.5) * cellW0 * 0.20;
      const jx1 = (rng() - 0.5) * cellW0 * 0.20;
      const jx2 = (rng() - 0.5) * cellW1 * 0.20;
      const jx3 = (rng() - 0.5) * cellW1 * 0.20;
      const jyTop0 = (rng() - 0.5) * (y1 - y0) * 0.28;
      const jyTop1 = (rng() - 0.5) * (y1 - y0) * 0.28;
      const gap = i < frontRows * 0.5 ? 0.4 : 0.7;
      const x0tl = cx - w0 / 2 + w0 * cf0 + jx0 + gap;
      const x0tr = cx - w0 / 2 + w0 * cf1 + jx1 - gap;
      const x1br = cx - w1 / 2 + w1 * cf1 + jx2 - gap;
      const x1bl = cx - w1 / 2 + w1 * cf0 + jx3 + gap;
      const pyTop0 = y0 + jyTop0 + gap * 0.35;
      const pyTop1 = y0 + jyTop1 + gap * 0.35;
      const pyBot = y1 - gap * 0.35;
      stones.push({
        pts: [[x0tl, pyTop0], [x0tr, pyTop1], [x1br, pyBot], [x1bl, pyBot]],
        shade: shades[Math.floor(rng() * shades.length)],
        hasMoss: false, mossX: 0, mossY: 0,
      });
    }
  }

  if (stoneCache.size > 8) stoneCache.clear();
  stoneCache.set(key, stones);
  return stones;
}

// ===== Função principal de desenho da cidade =====
// Chamada a cada frame por startCityAnim em RunaRancher.tsx.
export function drawCity(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  gs: GS,
  season: { id: string; name: string; color: string; emoji: string },
): void {
  const horizonY = h * 0.40; // movido para 0.40 (era 0.50) — prédios agora assentam no chão
  const isNight = gs.day % 8 < 2 || gs.day % 8 > 6;

  // ===== 1. Céu (gradiente + tinta sazonal) =====
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.65);
  if (season.id === 'inverno') {
    sky.addColorStop(0, '#7a9bbf');
    sky.addColorStop(1, '#c8d4e0');
  } else if (season.id === 'outono') {
    sky.addColorStop(0, '#9c5a2c');
    sky.addColorStop(1, '#d4a017');
  } else if (season.id === 'primavera') {
    sky.addColorStop(0, '#8ec5e8');
    sky.addColorStop(1, '#d8e8d0');
  } else {
    // verao — pôr-do-sol peach/salmão (Task 2: referência de cidade ao entardecer)
    sky.addColorStop(0, '#e89878');
    sky.addColorStop(0.55, '#f0b890');
    sky.addColorStop(1, '#f8d8b0');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.65);

  // Sol / Lua (depende do horário do dia do jogo)
  if (isNight) {
    ctx.save();
    ctx.fillStyle = '#f0f0d8';
    ctx.shadowColor = 'rgba(255,255,220,0.6)';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(w * 0.85, h * 0.18, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff8dc';
    for (let i = 0; i < 12; i++) {
      const sx = (i * 73) % w;
      const sy = (i * 41) % Math.floor(h * 0.4);
      const tw = 0.5 + Math.sin(t * 2 + i) * 0.5;
      ctx.globalAlpha = tw * 0.8;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else {
    ctx.save();
    ctx.fillStyle = '#fff4c8';
    ctx.shadowColor = 'rgba(255,200,80,0.8)';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(w * 0.85, h * 0.18, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ===== 2. Silhuetas de prédios distantes (perspectiva atmosférica) =====
  drawDistantBuildings(ctx, w, h, horizonY);

  // ===== 2.5. FOG ATMOSFÉRICO — SÓ no background (atrás dos prédios principais) =====
  // Task: fog cobre APENAS o horizonte/prédios distantes. NÃO cobre loja/guilda/primeiro plano.
  // Aplicado ANTES dos prédios principais para que estes fiquem nítidos por cima.
  const fogTint = season.id === 'inverno' ? '195, 205, 225'
    : season.id === 'outono' ? '210, 180, 140'
    : season.id === 'primavera' ? '200, 215, 200'
    : '205, 188, 170'; // verao (warm peach haze)
  const fogBg = ctx.createLinearGradient(0, 0, 0, horizonY + h * 0.05);
  fogBg.addColorStop(0, `rgba(${fogTint}, 0.10)`);       // topo do céu: muito leve
  fogBg.addColorStop(0.75, `rgba(${fogTint}, 0.35)`);     // perto do horizonte: médio
  fogBg.addColorStop(1, `rgba(${fogTint}, 0.50)`);        // linha do horizonte: pesado
  ctx.save();
  ctx.fillStyle = fogBg;
  ctx.fillRect(0, 0, w, horizonY + h * 0.05);
  ctx.restore();

  // ===== 3. Plano de chão (horizonte → base, largura total) =====
  // Resolve o bug "cidade flutuando no ar": agora há terra até o horizonte.
  const ground = ctx.createLinearGradient(0, horizonY, 0, h);
  ground.addColorStop(0, '#3a3a20'); // terra escura no horizonte (contraste com céu)
  ground.addColorStop(0.18, '#3a3a20');
  ground.addColorStop(0.55, '#2a2818');
  ground.addColorStop(1, '#1a1208');
  ctx.fillStyle = ground;
  ctx.fillRect(0, horizonY, w, h - horizonY);
  // Faixa de névoa suave na linha do horizonte (sem corte duro céu→chão)
  const haze = ctx.createLinearGradient(0, horizonY - 8, 0, horizonY + 18);
  haze.addColorStop(0, 'rgba(180, 168, 140, 0)');
  haze.addColorStop(0.5, 'rgba(180, 168, 140, 0.45)');
  haze.addColorStop(1, 'rgba(180, 168, 140, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, horizonY - 8, w, 26);

  // ===== 4. (REMOVIDO Task 2) Praça/fonte central removida — os prédios maiores
  //         agora ocupam a parte central da cidade. Silhuetas distantes
  //         (seção 2) ainda fornecem profundidade atmosférica.

  // ===== 4.5. (MOVIDO para seção 13) Sebe inferior — desenhada DEPOIS da rua. =====

  // ===== 5. Rua em DUAS PARTES contínuas (fundo afunila, frente é faixa horizontal) =====
  // Task: rua dos fundos afunila (perspectiva), rua da frente é FAIXA HORIZONTAL larga
  // (sem gaps laterais). As duas se conectam no ponto de transição sem gap.
  const vpX = w * 0.50;
  const vpY = h * 0.32;
  const streetBotW_full = w * 1.4;
  const lerp = (y: number) => streetBotW_full * (y - vpY) / (h - vpY);
  // RUA DOS FUNDOS: horizonte → transição (afunila)
  const backTopY = h * 0.40;
  const backBotY = h * 0.62;
  const backTopW = lerp(backTopY);
  const backBotW = lerp(backBotY);
  ctx.save();
  ctx.fillStyle = '#2a2010';
  ctx.beginPath();
  ctx.moveTo(vpX - backTopW / 2, backTopY);
  ctx.lineTo(vpX + backTopW / 2, backTopY);
  ctx.lineTo(vpX + backBotW / 2, backBotY);
  ctx.lineTo(vpX - backBotW / 2, backBotY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // RUA DA FRENTE: transição → base (faixa horizontal larga, sem gaps laterais)
  const frontTopY = h * 0.62;
  const frontBotY = h;
  const frontTopW_fill = w * 1.2;  // topo da frente = largo (faixa horizontal)
  const frontBotW_fill = w * 1.4;  // base = ainda mais larga
  ctx.save();
  ctx.fillStyle = '#2a2010';
  ctx.beginPath();
  ctx.moveTo(vpX - frontTopW_fill / 2, frontTopY);
  ctx.lineTo(vpX + frontTopW_fill / 2, frontTopY);
  ctx.lineTo(vpX + frontBotW_fill / 2, frontBotY);
  ctx.lineTo(vpX - frontBotW_fill / 2, frontBotY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Pedras (cacheadas por dimensão — pequenas, irregulares, coloridas)
  // Task: musgo removido — folhas verdes no chão só poluem. Sem decoração no calçamento.
  const stones = getStones(w, h);
  for (const s of stones) {
    ctx.fillStyle = s.shade;
    ctx.beginPath();
    ctx.moveTo(s.pts[0][0], s.pts[0][1]);
    for (let k = 1; k < s.pts.length; k++) ctx.lineTo(s.pts[k][0], s.pts[k][1]);
    ctx.closePath();
    ctx.fill();
  }

  // ===== 5.5. ENTRADA CENTRAL (caminho de pedras do jogador ao centro) =====
  // Task: uma faixa de pedras mais claras/destacadas indo do monstro (frente, w*0.50)
  // até o centro (entre loja e guilda), criando uma "entrada" visual central.
  // Largura média, com pedras um pouco mais claras que o restante do calçamento.
  ctx.save();
  const entryTopY = h * 0.62;
  const entryBotY = h * 0.95;
  const entryTopW = w * 0.10;   // estreita no topo (entre prédios)
  const entryBotW = w * 0.22;   // mais larga na frente (onde o monstro está)
  const entryCx = w * 0.50;
  // Faixa de pedras mais claras (destaque visual)
  const entryShades = ['#9a8a6a', '#8a7a5a', '#a09878'];
  const entryRows = 8;
  for (let i = 0; i < entryRows; i++) {
    const f = i / entryRows;
    const py = entryBotY + (entryTopY - entryBotY) * f;
    const ew = entryBotW + (entryTopW - entryBotW) * f;
    const stoneH = 3 + (1 - f) * 4;
    const cols = Math.max(2, Math.floor(3 + (1 - f) * 3));
    const cw = ew / cols;
    for (let c = 0; c < cols; c++) {
      const ex = entryCx - ew / 2 + cw * (c + 0.5);
      ctx.fillStyle = entryShades[(i + c) % entryShades.length];
      ctx.fillRect(ex - cw * 0.35, py, cw * 0.7, stoneH);
    }
  }
  ctx.restore();

  // ===== 6. (REMOVIDO) Rua lateral/beco — REMOVIDO COMPLETAMENTE. =====
  // Task: usuário pediu remoção 5x. O beco não existe mais. O calçamento principal
  // (seção 5) cobre toda a área central de forma unificada.

  // ===== 7. Postes de iluminação (com poço de luz no chão à noite) =====
  const lampPositions: Array<[number, number]> = [
    [w * 0.16, h * 0.62],
    [w * 0.50, h * 0.66],
    [w * 0.86, h * 0.62],
  ];
  for (const [lx, ly] of lampPositions) {
    // Poço de luz no chão (radial âmbar, baixa alpha)
    if (isNight) {
      const pool = ctx.createRadialGradient(lx, ly + 4, 0, lx, ly + 4, 60);
      pool.addColorStop(0, 'rgba(255, 200, 90, 0.38)');
      pool.addColorStop(0.5, 'rgba(255, 180, 70, 0.15)');
      pool.addColorStop(1, 'rgba(255, 180, 70, 0)');
      ctx.save();
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.ellipse(lx, ly + 4, 52, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Poste (ferro forjado)
    ctx.save();
    ctx.strokeStyle = '#2a2010';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx, ly - 50);
    ctx.stroke();
    // braço curvo do lampião
    ctx.beginPath();
    ctx.moveTo(lx, ly - 50);
    ctx.quadraticCurveTo(lx + 6, ly - 56, lx + 8, ly - 54);
    ctx.stroke();
    // lampião (caixinha)
    ctx.fillStyle = '#2a2010';
    ctx.fillRect(lx + 4, ly - 58, 8, 8);
    ctx.fillStyle = isNight ? '#fff8dc' : '#888';
    if (isNight) {
      ctx.shadowColor = '#ffd870';
      ctx.shadowBlur = 18;
    }
    ctx.fillRect(lx + 5, ly - 57, 6, 6);
    ctx.restore();
  }

  // ===== 8.3. Prédio extra na borda esquerda (centrado FORA da tela, ATRÁS do 1º) =====
  // Task: desenhado ANTES da loja de esquina para que seu L-shape (parede lateral)
  // fique ATRÁS da loja — não na frente da porta dela (fisicamente impossível).
  // Centro em w*-0.02 (borda esquerda), largura w*0.20 → ~metade visível.
  drawBuildingShadow(ctx, w * -0.02, h * 0.66, w * 0.20, h * 0.52, isNight);
  drawCornerBuilding(ctx, w * -0.02, h * 0.66, w * 0.20, h * 0.52, isNight);

  // ===== 8. Loja aleatória na esquerda (NA FRENTE do prédio de borda) + sua sombra =====
  drawBuildingShadow(ctx, w * 0.13, h * 0.66, w * 0.14, h * 0.50, isNight);
  drawCornerBuilding(ctx, w * 0.13, h * 0.66, w * 0.14, h * 0.50, isNight);

  // ===== 8.5. (MOVIDO para 10.4) Barris — desenhados DEPOIS da guilda para não ficar oculto. =====

  // ===== 9. Edifício da LOJA principal (CENTRO) + sua sombra =====
  drawBuildingShadow(ctx, w * 0.42, h * 0.62, w * 0.14, h * 0.42, isNight);
  drawShopBuilding(ctx, w * 0.42, h * 0.62, w * 0.14, h * 0.42, isNight);

  // ===== 10. Edifício da GUILDA (BEM maior, ao lado da LOJA) + sua sombra =====
  // Task: guilda AUMENTADA (w 0.22→0.26, h 0.52→0.58).
  drawBuildingShadow(ctx, w * 0.66, h * 0.66, w * 0.26, h * 0.58, isNight);
  drawGuildBuilding(ctx, w * 0.66, h * 0.66, w * 0.26, h * 0.58, isNight);

  // ===== 10.3. Prédio extra na borda direita (centrado FORA da tela, ATRÁS da guilda) =====
  drawBuildingShadow(ctx, w * 1.02, h * 0.66, w * 0.20, h * 0.52, isNight);
  drawCornerBuilding(ctx, w * 1.02, h * 0.66, w * 0.20, h * 0.52, isNight);

  // ===== 10.4. Barris/caixotes ao lado da GUILDA (DEPOIS dos prédios, não ocultos) =====
  // Task: coisas da loja — barris ao lado da guilda (w*0.66), entre guilda e loja.
  // Alinhados com a base da porta da guilda (h*0.66 = baseY da guilda).
  drawProps(ctx, w * 0.58, h * 0.66, 'left');

  // ===== 10.5. Banco direito (LADO EXTERNO da árvore direita w*0.78) =====
  // Task: bancos nos lados externos das árvores.
  drawProps(ctx, w * 0.88, h * 0.84, 'right');

  // ===== 10.6. Banco esquerdo (LADO EXTERNO da árvore esquerda w*0.28) =====
  // Task: banco à esquerda da árvore esquerda.
  drawProps(ctx, w * 0.14, h * 0.84, 'right');

  // ===== 11. Decoração sazonal (flores, folhas, neve, vaga-lumes) =====
  drawSeasonalDecor(ctx, w, h, t, season.id);

  // (REMOVIDO Task 2, feedback #1) NPC lojista e NPCs ambientais removidos.
  // A cidade agora não tem nenhum personagem humano — apenas o monstro do
  // jogador anda pela rua.

  // NOTA: O FOG ATMOSFÉRICO foi movido para a seção 2.5 (antes dos prédios),
  // para cobrir APENAS o background distante — não a loja/guilda em primeiro plano.

  // ===== 12. Monstro — MOVIDO para o final (seção 16) para ficar na camada mais acima =====
  // Task: antes o monstro era desenhado aqui (seção 12), mas árvores, hedge (MOSS/arbustos)
  // e overlays cobriam ele. Agora desenhado APÓS tudo para ser a camada topmost.
  // (bloco removido daqui)

  // ===== 12.5. Árvores redondas em primeiro plano (lollipop trees) =====
  // Task: árvore frontal MAIOR (canopyR 26→40) em relação ao monstro.
  // Árvores nas laterais da rua dos fundos (menores, ao fundo).
  // Desenhadas APÓS o monstro para ficarem no muito-primeiro-plano (foreground).
  // Árvores laterais menores (rua dos fundos) — nas bordas:
  drawForegroundTree(ctx, w * 0.06, h * 0.66, 16, season.id, t);
  drawForegroundTree(ctx, w * 0.94, h * 0.66, 16, season.id, t);
  // Árvores frontais GRANDES — afastadas dos bancos e props:
  // Task: árvore esquerda em w*0.28, direita em w*0.78. Bancos em w*0.16 e w*0.62.
  // Canteiros em w*0.48 e w*0.58 (centro, entre os bancos).
  drawForegroundTree(ctx, w * 0.28, h * 0.88, 44, season.id, t);
  drawForegroundTree(ctx, w * 0.78, h * 0.88, 44, season.id, t);
  // Canteiros de flores — no fim da hedge (cantos inferiores)
  // Task: canteiros nas bordas inferiores, onde a hedge termina.
  drawFlowerBed(ctx, w * 0.08, h * 0.96, 34, season.id);
  drawFlowerBed(ctx, w * 0.92, h * 0.96, 34, season.id);

  // ===== 13. Sebe inferior COM GAP largo (passagem da rua ao centro) =====
  // Task: hedge desenhada DEPOIS da rua. Gap largo (w*0.60) = largura da rua na base.
  // A hedge aparece apenas nos cantos inferior-esquerdo e inferior-direito.
  drawBottomHedgeWithGap(ctx, w, h, season.id, w * 0.50, w * 0.60);

  // ===== 14. Overlay "golden hour" (luz quente peach do pôr-do-sol) =====
  // Mais quente e mais pronunciado (Task 2: referência de cidade ao entardecer).
  const gold = ctx.createLinearGradient(0, 0, 0, h);
  gold.addColorStop(0, 'rgba(255, 175, 110, 0.16)'); // peach no topo do céu
  gold.addColorStop(0.40, 'rgba(255, 160, 90, 0.22)'); // salmão mid-céu
  gold.addColorStop(0.62, 'rgba(245, 145, 75, 0.18)'); // brilho do horizonte
  gold.addColorStop(1, 'rgba(180, 90, 40, 0)'); // fade no chão
  ctx.save();
  ctx.fillStyle = gold;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // ===== 15. Tinta sazonal sutil (overlay) =====
  ctx.save();
  ctx.globalAlpha = 0.10;
  ctx.fillStyle = season.color;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // ===== 16. Monstro — CAMADA TOPMOST (acima de tudo: árvores, hedge/MOSS, overlays) =====
  // Task: monstro desenhado por ÚLTIMO para nunca ser coberto por arbustos/moss/hedge.
  // Antes estava na seção 12 e ficava coberto pelos arbustos baixos da hedge (linhas 1682+).
  if (gs.monster) {
    const mx = w * 0.50;
    const my = h * 0.74;
    drawMonster(ctx, gs.monster, mx, my, 0.55, t, { happy: true });
  }
}

// ===== Prédios distantes — 3 camadas de parallax (densidade urbana) =====
// Far (mais hazed), Mid (médio), Near (menos hazed, atrás dos prédios principais).
// Preenchem toda a largura do horizonte — sem "laterais vazias/abandonadas".
function drawDistantBuildings(
  ctx: CanvasRenderingContext2D,
  w: number, h: number, horizonY: number,
) {
  ctx.save();
  const rng = mulberry32(0xD171 ^ (Math.floor(w * 0.1)) ^ (Math.floor(h)));

  // === Camada 1: FAR background (mais distante, mais hazed) ===
  // ~14 silhuetas minúsculas preenchendo toda a largura do horizonte.
  ctx.fillStyle = 'rgba(95, 88, 108, 0.32)';
  let cursor = w * 0.02;
  while (cursor < w * 0.98) {
    const bw = w * (0.035 + rng() * 0.04);
    const bh = h * (0.025 + rng() * 0.04);
    const bx = cursor;
    const by = horizonY - bh;
    ctx.fillRect(bx, by, bw, bh);
    // telhado triangular
    ctx.beginPath();
    ctx.moveTo(bx - 1, by);
    ctx.lineTo(bx + bw / 2, by - bh * 0.45);
    ctx.lineTo(bx + bw + 1, by);
    ctx.closePath();
    ctx.fill();
    cursor += bw + w * (0.003 + rng() * 0.012);
  }
  // Agulha gótica (torre alta) — centro-direita, na camada far
  const spireX = w * 0.58;
  const spireBaseY = horizonY;
  const spireH = h * 0.16;
  ctx.fillStyle = 'rgba(80, 74, 92, 0.4)';
  ctx.beginPath();
  ctx.moveTo(spireX - 7, spireBaseY);
  ctx.lineTo(spireX, spireBaseY - spireH);
  ctx.lineTo(spireX + 7, spireBaseY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(80, 74, 92, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(spireX, spireBaseY - spireH);
  ctx.lineTo(spireX, spireBaseY - spireH - 9);
  ctx.moveTo(spireX - 4, spireBaseY - spireH - 5);
  ctx.lineTo(spireX + 4, spireBaseY - spireH - 5);
  ctx.stroke();

  // === Camada 2: MID background (menos hazed, preenche lacunas) ===
  // ~9 silhuetas médias, distribuídas atrás dos prédios principais.
  ctx.fillStyle = 'rgba(72, 66, 84, 0.55)';
  const midPositions = [0.04, 0.10, 0.20, 0.30, 0.38, 0.50, 0.56, 0.74, 0.82, 0.90, 0.96];
  for (let i = 0; i < midPositions.length; i++) {
    const bx = w * midPositions[i];
    const bw = w * (0.05 + rng() * 0.04);
    const bh = h * (0.05 + rng() * 0.05);
    const by = horizonY - bh + h * 0.005; // ligeiramente abaixo do far
    ctx.fillRect(bx, by, bw, bh);
    ctx.beginPath();
    ctx.moveTo(bx - 1, by);
    ctx.lineTo(bx + bw / 2, by - bh * 0.4);
    ctx.lineTo(bx + bw + 1, by);
    ctx.closePath();
    ctx.fill();
    // 1 janelinha iluminada (ponto amarelo) em algumas
    if (rng() < 0.4) {
      ctx.fillStyle = 'rgba(255, 210, 120, 0.5)';
      ctx.fillRect(bx + bw * 0.3, by + bh * 0.2, 2, 2);
      ctx.fillStyle = 'rgba(72, 66, 84, 0.55)';
    }
  }

  // === Camada 3: NEAR background (pouco hazed, atrás dos prédios principais) ===
  // ~5 silhuetas maiores que espreitam por trás da guilda/loja.
  ctx.fillStyle = 'rgba(58, 54, 68, 0.72)';
  const nearPositions = [
    { x: 0.08, w: 0.07, h: 0.08 },
    { x: 0.52, w: 0.06, h: 0.09 },
    { x: 0.78, w: 0.08, h: 0.10 },
    { x: 0.88, w: 0.05, h: 0.07 },
  ];
  for (const p of nearPositions) {
    const bx = w * p.x;
    const bw = w * p.w;
    const bh = h * p.h;
    const by = horizonY - bh + h * 0.01;
    ctx.fillRect(bx, by, bw, bh);
    ctx.beginPath();
    ctx.moveTo(bx - 2, by);
    ctx.lineTo(bx + bw / 2, by - bh * 0.35);
    ctx.lineTo(bx + bw + 2, by);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ===== Sombra projetada por um prédio no chão (luz do sol à direita) =====
// Sombra longa e suave estendendo-se à esquerda da base do prédio.
function drawBuildingShadow(
  ctx: CanvasRenderingContext2D,
  cx: number, baseY: number, bw: number, bh: number,
  isNight: boolean,
) {
  ctx.save();
  // Sombra estende à esquerda (sol à direita) — comprimento ~70% da altura
  const shadowLen = bh * 0.70;
  const shadowAlpha = isNight ? 0.38 : 0.55;
  const shadowTint = isNight ? '40, 45, 75' : '8, 6, 3';
  ctx.fillStyle = `rgba(${shadowTint}, ${shadowAlpha})`;
  // Polígono da sombra: base do prédio (toda a largura) → estende à esquerda-baixo
  ctx.beginPath();
  ctx.moveTo(cx + bw * 0.5, baseY);
  ctx.lineTo(cx - bw * 0.5, baseY);
  ctx.lineTo(cx - bw * 0.5 - shadowLen, baseY + 14);
  ctx.lineTo(cx + bw * 0.5 - shadowLen * 0.4, baseY + 14);
  ctx.closePath();
  ctx.fill();
  // Borda suave (gradient fade na borda esquerda da sombra)
  const fadeGrad = ctx.createLinearGradient(cx - bw * 0.5 - shadowLen, baseY, cx - bw * 0.5, baseY);
  fadeGrad.addColorStop(0, `rgba(${shadowTint}, 0)`);
  fadeGrad.addColorStop(1, `rgba(${shadowTint}, ${shadowAlpha * 0.5})`);
  ctx.fillStyle = fadeGrad;
  ctx.beginPath();
  ctx.moveTo(cx - bw * 0.5, baseY);
  ctx.lineTo(cx - bw * 0.5 - shadowLen, baseY + 14);
  ctx.lineTo(cx - bw * 0.5 - shadowLen + 20, baseY + 14);
  ctx.lineTo(cx - bw * 0.5, baseY + 14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ===== Prédio de esquina à esquerda (Task 2, feedback #6) =====
// Timber-frame multi-andar alto — o topo se estende para além do canvas
// (referência: prédio esquerdo da imagem de referência). Sem interação
// (apenas cenário ambiental).
function drawCornerBuilding(
  ctx: CanvasRenderingContext2D,
  cx: number, baseY: number,
  bw: number, bh: number,
  isNight: boolean,
) {
  const x = cx - bw / 2;
  const y = baseY - bh; // pode ser negativo — topo além do canvas
  // Sombra suave (grounding no chão)
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.50)';
  ctx.filter = 'blur(10px)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 3, bw * 0.66, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Faixa de grama/terra na base (mais estreita para não cobrir o beco)
  ctx.save();
  ctx.fillStyle = '#2a3a1a';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 6, bw * 0.66, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // === Corpo: reboco creme + vigas escuras (enxaimel multi-andar) ===
  ctx.fillStyle = '#d8c898';
  ctx.fillRect(x, y, bw, bh);
  ctx.strokeStyle = '#3a2410';
  ctx.fillStyle = '#3a2410';
  ctx.lineWidth = 2.5;
  // moldura externa (clampada para não desenhar acima do canvas)
  ctx.strokeRect(x + 1, Math.max(1, y + 1), bw - 2, bh - 2);
  // 3 andares (2 horizontais interiores)
  ctx.lineWidth = 2;
  for (let i = 1; i < 3; i++) {
    const yy = y + (bh / 3) * i;
    if (yy < 0) continue;
    ctx.beginPath();
    ctx.moveTo(x, yy);
    ctx.lineTo(x + bw, yy);
    ctx.stroke();
  }
  // vertical meio
  ctx.beginPath();
  ctx.moveTo(x + bw / 2, Math.max(0, y));
  ctx.lineTo(x + bw / 2, baseY);
  ctx.stroke();
  // diagonais em X em cada andar (clampadas ao canvas)
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 3; i++) {
    const yy0 = y + (bh / 3) * i;
    const yy1 = y + (bh / 3) * (i + 1);
    if (yy1 < 0) continue;
    const yTopClip = Math.max(yy0, 0);
    ctx.beginPath();
    ctx.moveTo(x + 2, yTopClip + 2);
    ctx.lineTo(x + bw - 2, yy1 - 2);
    ctx.moveTo(x + bw - 2, yTopClip + 2);
    ctx.lineTo(x + 2, yy1 - 2);
    ctx.stroke();
  }

  // === Janelas em cada andar (3 fileiras) ===
  const winW = bw * 0.20;
  const winH = (bh / 3) * 0.40;
  ctx.save();
  if (isNight) {
    ctx.shadowColor = '#ffd870';
    ctx.shadowBlur = 10;
  }
  for (let i = 0; i < 3; i++) {
    const winY = y + (bh / 3) * i + (bh / 3) * 0.25;
    if (winY < 0) continue;
    ctx.fillStyle = isNight ? '#ffd88a' : '#aee0f0';
    ctx.fillRect(x + bw * 0.13, winY, winW, winH);
    ctx.fillRect(x + bw * 0.67, winY, winW, winH);
  }
  ctx.restore();
  ctx.strokeStyle = '#3a2010';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 3; i++) {
    const winY = y + (bh / 3) * i + (bh / 3) * 0.25;
    if (winY < 0) continue;
    ctx.strokeRect(x + bw * 0.13, winY, winW, winH);
    ctx.strokeRect(x + bw * 0.67, winY, winW, winH);
  }

  // === FAKE 3D: parede lateral DIREITA (plano separado, mais escura) ===
  // Task: forma L — paralelogramo à direita simulando parede lateral visível.
  const cDepth = bw * 0.18;
  ctx.fillStyle = '#9a8a68';
  ctx.beginPath();
  ctx.moveTo(x + bw, Math.max(0, y));
  ctx.lineTo(x + bw + cDepth, Math.max(0, y - cDepth * 0.3));
  ctx.lineTo(x + bw + cDepth, baseY - cDepth * 0.3);
  ctx.lineTo(x + bw, baseY);
  ctx.closePath();
  ctx.fill();
  // viga vertical na lateral (continua o enxaimel)
  ctx.strokeStyle = '#3a2410';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + bw, y + bh * 0.5);
  ctx.lineTo(x + bw + cDepth, y + bh * 0.5 - cDepth * 0.3);
  ctx.stroke();
  // 1 janela na lateral (à noite brilha)
  const sideWinY = y + bh * 0.4;
  if (sideWinY > 0) {
    ctx.fillStyle = isNight ? '#ffd88a' : '#aee0f0';
    ctx.fillRect(x + bw + cDepth * 0.3, Math.max(0, sideWinY), cDepth * 0.4, winH);
    ctx.strokeStyle = '#3a2010';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + bw + cDepth * 0.3, Math.max(0, sideWinY), cDepth * 0.4, winH);
  }

  // === Telhado (triangular com L-shape 3D) ===
  // Task: telhado também com parede lateral 3D (forma L).
  const roofH = bh * 0.22;
  const roofPeakX = cx;
  const roofPeakY = y - roofH;
  // Telhado frontal (triângulo)
  ctx.fillStyle = '#6a3a1a';
  ctx.beginPath();
  ctx.moveTo(x - 6, y);
  ctx.lineTo(roofPeakX, roofPeakY);
  ctx.lineTo(x + bw + 6, y);
  ctx.closePath();
  ctx.fill();
  // Telhado lateral direito (triângulo 3D — plano inclinado)
  ctx.fillStyle = '#4a2a14';
  ctx.beginPath();
  ctx.moveTo(x + bw + 6, y);                       // frente-base-dir
  ctx.lineTo(roofPeakX, roofPeakY);                 // pico
  ctx.lineTo(roofPeakX + cDepth, roofPeakY - cDepth * 0.3); // pico-lateral (recua)
  ctx.lineTo(x + bw + 6 + cDepth, y - cDepth * 0.3); // base-dir-lateral
  ctx.closePath();
  ctx.fill();
  // Linhas horizontais no telhado (telhas) — CLIPADAS ao triângulo (não flutuam no ar)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x - 6, y);
  ctx.lineTo(roofPeakX, roofPeakY);
  ctx.lineTo(x + bw + 6, y);
  ctx.closePath();
  ctx.clip();
  ctx.strokeStyle = 'rgba(40, 16, 8, 0.5)';
  ctx.lineWidth = 0.8;
  for (let i = 1; i < 3; i++) {
    const f = i / 3;
    const yy = y - roofH * f;
    ctx.beginPath();
    ctx.moveTo(x - 8, yy);
    ctx.lineTo(x + bw + 8, yy);
    ctx.stroke();
  }
  ctx.restore();

  // === Porta no rés-do-chão ===
  const doorW = bw * 0.28;
  const doorH = (bh / 3) * 0.55;
  const doorX = cx - doorW / 2;
  const doorY = baseY - doorH;
  ctx.fillStyle = '#3a2010';
  ctx.fillRect(doorX, doorY, doorW, doorH);
  ctx.strokeStyle = '#1a0a04';
  ctx.lineWidth = 1;
  ctx.strokeRect(doorX, doorY, doorW, doorH);
  // maçaneta
  ctx.fillStyle = '#f0c040';
  ctx.beginPath();
  ctx.arc(doorX + doorW * 0.85, doorY + doorH * 0.55, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

// ===== Loja (enxaimel + telhas de terracota + janelas quentes) =====
// Task 2, feedback #5: removidos parâmetros `t` (tempo) e `glow` (pulso amarelo).
// A loja agora não tem mais contorno amarelo pulsante — apenas o brilho estático
// quente das janelas à noite.
function drawShopBuilding(
  ctx: CanvasRenderingContext2D,
  cx: number, baseY: number,
  bw: number, bh: number,
  isNight: boolean,
) {
  const x = cx - bw / 2;
  const y = baseY - bh;
  // Sombra suave (grounding no chão) — ellipse larga e escura na base
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.filter = 'blur(10px)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 3, bw * 0.72, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Faixa de grama/terra na base (ancoragem visual do prédio)
  ctx.save();
  ctx.fillStyle = '#2a3a1a';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 6, bw * 0.78, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // === Piso inferior: alvenaria de pedra ===
  const lowerH = bh * 0.45;
  ctx.fillStyle = '#7a6a52';
  ctx.fillRect(x, y + bh - lowerH, bw, lowerH);
  // === Piso inferior: alvenaria de pedra ===
  ctx.fillStyle = '#7a6a52';
  ctx.fillRect(x, y + bh - lowerH, bw, lowerH);
  // Linhas de argamassa (blocos)
  ctx.strokeStyle = 'rgba(40, 28, 16, 0.6)';
  ctx.lineWidth = 1;
  const blockRows = 4;
  const blockCols = 5;
  for (let r = 0; r <= blockRows; r++) {
    const yy = y + bh - lowerH + (lowerH / blockRows) * r;
    ctx.beginPath();
    ctx.moveTo(x, yy);
    ctx.lineTo(x + bw, yy);
    ctx.stroke();
  }
  for (let c = 0; c <= blockCols; c++) {
    const xx = x + (bw / blockCols) * c;
    const offset = (c % 2) * (lowerH / blockRows / 2);
    ctx.beginPath();
    ctx.moveTo(xx, y + bh - lowerH + offset);
    ctx.lineTo(xx, y + bh - offset);
    ctx.stroke();
  }

  // === FAKE 3D: parede lateral DIREITA do piso inferior (pedra escura) ===
  const sDepth = bw * 0.22;
  ctx.fillStyle = '#4a4030';
  ctx.beginPath();
  ctx.moveTo(x + bw, y + bh - lowerH);
  ctx.lineTo(x + bw + sDepth, y + bh - lowerH - sDepth * 0.3);
  ctx.lineTo(x + bw + sDepth, baseY - sDepth * 0.3);
  ctx.lineTo(x + bw, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 14, 8, 0.5)';
  ctx.lineWidth = 0.8;
  for (let r = 1; r < blockRows; r++) {
    const yy = y + bh - lowerH + (lowerH / blockRows) * r;
    ctx.beginPath();
    ctx.moveTo(x + bw, yy);
    ctx.lineTo(x + bw + sDepth, yy - sDepth * 0.3);
    ctx.stroke();
  }

  // === Piso superior: enxaimel (timber-frame) ===
  const upperY = y;
  const upperH = bh * 0.55;
  // reboco creme
  ctx.fillStyle = '#d4c4a0';
  ctx.fillRect(x, upperY, bw, upperH);
  // vigas escuras (cross-hatch)
  ctx.strokeStyle = '#3a2410';
  ctx.fillStyle = '#3a2410';
  ctx.lineWidth = 2.5;
  // moldura externa
  ctx.strokeRect(x + 1, upperY + 1, bw - 2, upperH - 2);
  // vertical meio
  ctx.beginPath();
  ctx.moveTo(x + bw / 2, upperY);
  ctx.lineTo(x + bw / 2, upperY + upperH);
  ctx.stroke();
  // horizontal meio
  ctx.beginPath();
  ctx.moveTo(x, upperY + upperH * 0.5);
  ctx.lineTo(x + bw, upperY + upperH * 0.5);
  ctx.stroke();
  // diagonais (X nos 4 quadrantes)
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 2, upperY + 2);
  ctx.lineTo(x + bw / 2 - 2, upperY + upperH * 0.5 - 2);
  ctx.moveTo(x + bw - 2, upperY + 2);
  ctx.lineTo(x + bw / 2 + 2, upperY + upperH * 0.5 - 2);
  ctx.moveTo(x + 2, upperY + upperH - 2);
  ctx.lineTo(x + bw / 2 - 2, upperY + upperH * 0.5 + 2);
  ctx.moveTo(x + bw - 2, upperY + upperH - 2);
  ctx.lineTo(x + bw / 2 + 2, upperY + upperH * 0.5 + 2);
  ctx.stroke();

  // === FAKE 3D: parede lateral DIREITA do piso superior (enxaimel escuro) ===
  ctx.fillStyle = '#9a8a68';
  ctx.beginPath();
  ctx.moveTo(x + bw, upperY);
  ctx.lineTo(x + bw + sDepth, upperY - sDepth * 0.3);
  ctx.lineTo(x + bw + sDepth, upperY + upperH - sDepth * 0.3);
  ctx.lineTo(x + bw, upperY + upperH);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#3a2410';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + bw, upperY + upperH * 0.5);
  ctx.lineTo(x + bw + sDepth, upperY + upperH * 0.5 - sDepth * 0.3);
  ctx.stroke();

  // === Telhado (telhas de terracota com linhas + L-shape 3D) ===
  const roofPeakY = upperY - bh * 0.22;
  // Telhado frontal (triângulo)
  ctx.fillStyle = '#9c3a1a';
  ctx.beginPath();
  ctx.moveTo(x - 8, upperY);
  ctx.lineTo(cx, roofPeakY);
  ctx.lineTo(x + bw + 8, upperY);
  ctx.closePath();
  ctx.fill();
  // Telhado lateral direito (plano 3D — forma L)
  ctx.fillStyle = '#6c2a14';
  ctx.beginPath();
  ctx.moveTo(x + bw + 8, upperY);
  ctx.lineTo(cx, roofPeakY);
  ctx.lineTo(cx + sDepth, roofPeakY - sDepth * 0.3);
  ctx.lineTo(x + bw + 8 + sDepth, upperY - sDepth * 0.3);
  ctx.closePath();
  ctx.fill();
  // Linhas horizontais no telhado (telhas)
  // Linhas horizontais no telhado (telhas) — CLIPADAS ao triângulo (não flutuam no ar)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x - 8, upperY);
  ctx.lineTo(cx, roofPeakY);
  ctx.lineTo(x + bw + 8, upperY);
  ctx.closePath();
  ctx.clip();
  ctx.strokeStyle = 'rgba(60, 18, 8, 0.55)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const yy = upperY - (bh * 0.22) * (i / 4) + 2;
    ctx.beginPath();
    ctx.moveTo(x - 10, yy);
    ctx.lineTo(x + bw + 10, yy);
    ctx.stroke();
  }
  ctx.restore();

  // === Janelas com brilho quente (à noite) ===
  const winW = bw * 0.18;
  const winH = upperH * 0.35;
  const winY = upperY + upperH * 0.18;
  ctx.save();
  if (isNight) {
    ctx.shadowColor = '#ffd870';
    ctx.shadowBlur = 12;
  }
  ctx.fillStyle = isNight ? '#ffd88a' : '#aee0f0';
  ctx.fillRect(x + bw * 0.10, winY, winW, winH);
  ctx.fillRect(x + bw * 0.72, winY, winW, winH);
  ctx.restore();
  // moldura + 4 painéis
  ctx.strokeStyle = '#3a2010';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + bw * 0.10, winY, winW, winH);
  ctx.strokeRect(x + bw * 0.72, winY, winW, winH);
  ctx.beginPath();
  ctx.moveTo(x + bw * 0.10 + winW / 2, winY);
  ctx.lineTo(x + bw * 0.10 + winW / 2, winY + winH);
  ctx.moveTo(x + bw * 0.72 + winW / 2, winY);
  ctx.lineTo(x + bw * 0.72 + winW / 2, winY + winH);
  ctx.moveTo(x + bw * 0.10, winY + winH / 2);
  ctx.lineTo(x + bw * 0.10 + winW, winY + winH / 2);
  ctx.moveTo(x + bw * 0.72, winY + winH / 2);
  ctx.lineTo(x + bw * 0.72 + winW, winY + winH / 2);
  ctx.stroke();

  // === Porta (madeira escura com vidro em cima) ===
  const doorW = bw * 0.28;
  const doorH = lowerH * 0.85;
  const doorX = cx - doorW / 2;
  const doorY = y + bh - doorH;
  ctx.fillStyle = '#3a2010';
  ctx.fillRect(doorX, doorY, doorW, doorH);
  ctx.save();
  if (isNight) {
    ctx.shadowColor = '#ffd870';
    ctx.shadowBlur = 10;
  }
  ctx.fillStyle = isNight ? '#ffd88a' : '#aee0f0';
  ctx.fillRect(doorX + 2, doorY + 2, doorW - 4, doorH * 0.30);
  ctx.restore();
  ctx.strokeStyle = '#1a0a04';
  ctx.lineWidth = 1;
  ctx.strokeRect(doorX, doorY, doorW, doorH);
  ctx.fillStyle = '#f0c040';
  ctx.beginPath();
  ctx.arc(doorX + doorW * 0.85, doorY + doorH * 0.70, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // === Toldo listrado ===
  const awningY = upperY + upperH * 0.78;
  const awningH = bh * 0.06;
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(x - 2, awningY, bw + 4, awningH);
  ctx.fillStyle = '#f0c040';
  for (let i = 0; i < bw + 4; i += 10) {
    if ((Math.floor(i / 10)) % 2 === 0) {
      ctx.fillRect(x - 2 + i, awningY, 5, awningH);
    }
  }
  // ondas do toldo (borda inferior)
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  for (let i = 0; i <= bw + 4; i += 8) {
    if (i === 0) ctx.moveTo(x - 2 + i, awningY + awningH);
    else ctx.arc(x - 2 + i, awningY + awningH + 2, 4, Math.PI, Math.PI * 2, false);
  }
  ctx.fill();

  // === Placa "LOJA" ===
  ctx.fillStyle = '#0f0b07';
  ctx.fillRect(cx - 28, y + upperH * 0.04, 56, 14);
  ctx.strokeStyle = '#f0c040';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - 28, y + upperH * 0.04, 56, 14);
  ctx.fillStyle = '#f0c040';
  ctx.font = 'bold 11px Cinzel, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LOJA', cx, y + upperH * 0.04 + 7);
}

// ===== Guilda (alvenaria pesada + porta arqueada + banner roxo + ABERTA) =====
function drawGuildBuilding(
  ctx: CanvasRenderingContext2D,
  cx: number, baseY: number,
  bw: number, bh: number,
  isNight: boolean,
) {
  const x = cx - bw / 2;
  const y = baseY - bh;
  // Sombra suave (grounding no chão) — ellipse larga e escura na base
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.filter = 'blur(10px)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 3, bw * 0.72, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Faixa de grama/terra na base (ancoragem visual do prédio)
  ctx.save();
  ctx.fillStyle = '#2a3a1a';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 6, bw * 0.78, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // === Corpo: alvenaria de pedra (blocos grandes) ===
  ctx.fillStyle = '#6a6a5a';
  ctx.fillRect(x, y, bw, bh);
  ctx.strokeStyle = 'rgba(40, 40, 32, 0.7)';
  ctx.lineWidth = 1;
  const blockRows = 6;
  const blockCols = 4;
  for (let r = 0; r <= blockRows; r++) {
    const yy = y + (bh / blockRows) * r;
    ctx.beginPath();
    ctx.moveTo(x, yy);
    ctx.lineTo(x + bw, yy);
    ctx.stroke();
  }
  for (let r = 0; r < blockRows; r++) {
    const offset = (r % 2) * (bw / blockCols / 2);
    for (let c = 0; c <= blockCols; c++) {
      const xx = x + (bw / blockCols) * c + offset;
      ctx.beginPath();
      ctx.moveTo(xx, y + (bh / blockRows) * r);
      ctx.lineTo(xx, y + (bh / blockRows) * (r + 1));
      ctx.stroke();
    }
  }

  // === FAKE 3D: parede lateral DIREITA (plano separado, pedra escura) ===
  const gDepth = bw * 0.18;
  ctx.fillStyle = '#3a3a32';
  ctx.beginPath();
  ctx.moveTo(x + bw, y);
  ctx.lineTo(x + bw + gDepth, y - gDepth * 0.3);
  ctx.lineTo(x + bw + gDepth, baseY - gDepth * 0.3);
  ctx.lineTo(x + bw, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 15, 12, 0.6)';
  ctx.lineWidth = 0.8;
  for (let r = 1; r < blockRows; r++) {
    const yy = y + (bh / blockRows) * r;
    ctx.beginPath();
    ctx.moveTo(x + bw, yy);
    ctx.lineTo(x + bw + gDepth, yy - gDepth * 0.3);
    ctx.stroke();
  }

  // === Telhado (telhas + L-shape 3D) ===
  const gRoofPeakY = y - bh * 0.20;
  // Telhado frontal
  ctx.fillStyle = '#3a3228';
  ctx.beginPath();
  ctx.moveTo(x - 8, y);
  ctx.lineTo(cx, gRoofPeakY);
  ctx.lineTo(x + bw + 8, y);
  ctx.closePath();
  ctx.fill();
  // Telhado lateral direito (plano 3D — forma L)
  ctx.fillStyle = '#2a241c';
  ctx.beginPath();
  ctx.moveTo(x + bw + 8, y);
  ctx.lineTo(cx, gRoofPeakY);
  ctx.lineTo(cx + gDepth, gRoofPeakY - gDepth * 0.3);
  ctx.lineTo(x + bw + 8 + gDepth, y - gDepth * 0.3);
  ctx.closePath();
  ctx.fill();
  // Linhas horizontais no telhado — CLIPADAS ao triângulo (não flutuam no ar)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x - 8, y);
  ctx.lineTo(cx, gRoofPeakY);
  ctx.lineTo(x + bw + 8, y);
  ctx.closePath();
  ctx.clip();
  ctx.strokeStyle = 'rgba(20, 16, 12, 0.55)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    const yy = y - (bh * 0.20) * (i / 3) + 2;
    ctx.beginPath();
    ctx.moveTo(x - 10, yy);
    ctx.lineTo(x + bw + 10, yy);
    ctx.stroke();
  }
  ctx.restore();

  // === Banner roxo com borda dourada (pendurado no telhado) ===
  const banX = cx - 12;
  const banY = y + 4;
  const banW = 24;
  const banH = bh * 0.30;
  ctx.fillStyle = '#5a3a8a';
  ctx.beginPath();
  ctx.moveTo(banX, banY);
  ctx.lineTo(banX + banW, banY);
  ctx.lineTo(banX + banW, banY + banH - 4);
  ctx.lineTo(banX + banW / 2, banY + banH);
  ctx.lineTo(banX, banY + banH - 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#daa520';
  ctx.lineWidth = 1;
  ctx.stroke();
  // emblema no banner (losango dourado)
  ctx.fillStyle = '#daa520';
  ctx.beginPath();
  ctx.moveTo(banX + banW / 2, banY + 6);
  ctx.lineTo(banX + banW - 5, banY + banH / 2 - 2);
  ctx.lineTo(banX + banW / 2, banY + banH - 10);
  ctx.lineTo(banX + 5, banY + banH / 2 - 2);
  ctx.closePath();
  ctx.fill();

  // === Porta arqueada (madeira) ===
  const doorW = bw * 0.42;
  const doorH = bh * 0.42;
  const doorX = cx - doorW / 2;
  const doorY = y + bh - doorH;
  ctx.fillStyle = '#2a2010';
  ctx.beginPath();
  ctx.moveTo(doorX, doorY + doorH);
  ctx.lineTo(doorX, doorY + doorW / 2);
  ctx.arc(doorX + doorW / 2, doorY + doorW / 2, doorW / 2, Math.PI, 0, false);
  ctx.lineTo(doorX + doorW, doorY + doorH);
  ctx.closePath();
  ctx.fill();
  // v0.39: Removidas as tábuas em X (barricada) — davam impressão de fechado.
  //   A guilda está ABERTA (há um cartaz "ABERTA" acima da porta).
  // Pranchas horizontais da porta (decoração de madeira, não barricada)
  ctx.strokeStyle = '#3a2810';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    const yy = doorY + (doorH / 3) * (i + 0.5);
    ctx.beginPath();
    ctx.moveTo(doorX + 3, yy);
    ctx.lineTo(doorX + doorW - 3, yy);
    ctx.stroke();
  }

  // === Janelas com brilho ===
  const winW = bw * 0.14;
  const winH = bh * 0.16;
  const winY = y + bh * 0.18;
  ctx.save();
  if (isNight) {
    ctx.shadowColor = '#ffd870';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#ffd88a';
  } else {
    ctx.fillStyle = '#aee0f0';
  }
  ctx.fillRect(x + bw * 0.08, winY, winW, winH);
  ctx.fillRect(x + bw * 0.78, winY, winW, winH);
  ctx.restore();
  ctx.strokeStyle = '#1a1410';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + bw * 0.08, winY, winW, winH);
  ctx.strokeRect(x + bw * 0.78, winY, winW, winH);

  // === Placa "GUILDA" ===
  ctx.fillStyle = '#0f0b07';
  ctx.fillRect(cx - 34, y + bh * 0.04, 68, 16);
  ctx.strokeStyle = '#b388ff';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - 34, y + bh * 0.04, 68, 16);
  ctx.fillStyle = '#b388ff';
  ctx.font = 'bold 11px Cinzel, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GUILDA', cx, y + bh * 0.04 + 8);

  // === Cartaz "ABERTA" (verde dourado — guilda reabriu) ===
  ctx.save();
  const signW = doorW * 0.8;
  const signX = doorX + doorW * 0.1;
  ctx.fillStyle = '#1e6b3c';
  ctx.fillRect(signX, doorY - 14, signW, 12);
  // brilho dourado no topo
  const gradSign = ctx.createLinearGradient(signX, doorY - 14, signX, doorY - 2);
  gradSign.addColorStop(0, 'rgba(218, 165, 32, 0.6)');
  gradSign.addColorStop(1, 'rgba(218, 165, 32, 0)');
  ctx.fillStyle = gradSign;
  ctx.fillRect(signX, doorY - 14, signW, 12);
  ctx.strokeStyle = '#daa520';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(signX, doorY - 14, signW, 12);
  ctx.fillStyle = '#fff8dc';
  ctx.font = 'bold 8px Cinzel, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ABERTA', doorX + doorW / 2, doorY - 8);
  ctx.restore();
}

// (REMOVIDO Task 2, feedback #1) Função drawShopkeeperNPC excluída — a cidade
// não tem mais nenhum NPC humano (nem lojista, nem transeuntes ambientais).

// ===== Decoração sazonal (partículas + flores/abóboras/neve/vaga-lumes) =====
function drawSeasonalDecor(
  ctx: CanvasRenderingContext2D,
  w: number, h: number, t: number,
  seasonId: string,
) {
  ctx.save();
  if (seasonId === 'primavera') {
    // Pétalas caindo (12 partículas com sway) — AR apenas, sem no chão.
    const petalColors = ['#ff69b4', '#ffd700', '#ff5a7a', '#9b59b6'];
    for (let i = 0; i < 12; i++) {
      const driftX = Math.sin(t * 0.6 + i * 1.3) * 20;
      const fx = ((i * 67 + t * 18) % (w + 60)) - 30 + driftX;
      const fy = ((i * 41 + t * 22) % (h + 30));
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = petalColors[i % petalColors.length];
      ctx.beginPath();
      ctx.ellipse(fx, fy, 3, 2, t + i, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Task: flores no chão removidas — folhas/decoração no calçamento SÓ no outono.
  } else if (seasonId === 'outono') {
    // Folhas caindo (12 partículas com sway)
    const leafColors = ['#d2691e', '#8b4513', '#daa520', '#a04020'];
    for (let i = 0; i < 12; i++) {
      const driftX = Math.sin(t * 0.7 + i * 1.1) * 30;
      const fx = ((i * 73 + t * 25) % (w + 60)) - 30 + driftX;
      const fy = ((i * 41 + t * 18) % (h + 30));
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = leafColors[i % leafColors.length];
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(t + i);
      ctx.beginPath();
      ctx.ellipse(0, 0, 4, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // Abóboras perto da loja (foreground)
    for (let i = 0; i < 3; i++) {
      const px = w * 0.18 + i * 16;
      const py = h * 0.88;
      ctx.fillStyle = '#d2691e';
      ctx.beginPath();
      ctx.ellipse(px, py, 8, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a2010';
      ctx.fillRect(px - 1, py - 10, 2, 4);
      // rugas da abóbora
      ctx.strokeStyle = 'rgba(120, 60, 20, 0.6)';
      ctx.lineWidth = 0.7;
      for (let s = -1; s <= 1; s++) {
        ctx.beginPath();
        ctx.moveTo(px + s * 3, py - 5);
        ctx.lineTo(px + s * 3, py + 4);
        ctx.stroke();
      }
    }
  } else if (seasonId === 'inverno') {
    // Neve caindo (14 partículas com sway)
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 14; i++) {
      const driftX = Math.sin(t * 0.5 + i) * 18;
      const fx = ((i * 53 + t * 12) % (w + 30)) - 15 + driftX;
      const fy = ((i * 41 + t * 30) % (h + 20));
      ctx.globalAlpha = 0.6 + Math.sin(t * 2 + i) * 0.3;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Neve acumulada no topo das pedras
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(0, h * 0.55, w, 3);
  } else {
    // verao — vaga-lumes (fireflies) com blink
    for (let i = 0; i < 12; i++) {
      const driftX = Math.sin(t * 0.4 + i * 1.7) * 20;
      const driftY = Math.cos(t * 0.3 + i * 0.7) * 8;
      const fx = (i * 73) % w + driftX;
      const fy = h * 0.30 + (i * 41) % (h * 0.45) + driftY;
      const blink = 0.4 + Math.abs(Math.sin(t * 1.5 + i * 2)) * 0.6;
      ctx.save();
      ctx.fillStyle = `rgba(255, 230, 90, ${blink})`;
      ctx.shadowColor = 'rgba(255, 220, 80, 0.9)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // sombras de árvores no chão
    ctx.fillStyle = '#2a4a18';
    for (let i = 0; i < 4; i++) {
      const tx = w * (0.05 + i * 0.25);
      const ty = h * 0.6;
      ctx.beginPath();
      ctx.ellipse(tx, ty, 16, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ===== Props (crates, barris, banco, vasos) preenchendo espaços mortos =====
// Pequenos objetos não-interativos para dar densidade urbana às laterais.
function drawProps(
  ctx: CanvasRenderingContext2D,
  cx: number, baseY: number, side: 'left' | 'right',
) {
  ctx.save();
  // Sombra suave no chão
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.filter = 'blur(4px)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 4, 28, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (side === 'left') {
    // 2 caixotes empilhados + 1 barril
    ctx.fillStyle = '#6a4a28';
    ctx.fillRect(cx - 18, baseY - 18, 16, 18); // caixote 1
    ctx.fillRect(cx - 20, baseY - 14, 16, 18); // sombra interna
    ctx.strokeStyle = '#3a2410';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - 18, baseY - 18, 16, 18);
    ctx.beginPath(); // tábua horizontal
    ctx.moveTo(cx - 18, baseY - 9); ctx.lineTo(cx - 2, baseY - 9);
    ctx.stroke();
    ctx.fillStyle = '#5a3a20';
    ctx.fillRect(cx - 14, baseY - 32, 14, 16); // caixote 2 (empilhado)
    ctx.strokeStyle = '#3a2410';
    ctx.strokeRect(cx - 14, baseY - 32, 14, 16);
    ctx.beginPath();
    ctx.moveTo(cx - 14, baseY - 24); ctx.lineTo(cx, baseY - 24);
    ctx.stroke();
    // Barril
    ctx.fillStyle = '#7a4a28';
    ctx.beginPath();
    ctx.ellipse(cx + 8, baseY - 14, 11, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a2410';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // arcos do barril
    ctx.beginPath();
    ctx.moveTo(cx + 8 - 10, baseY - 18); ctx.lineTo(cx + 8 + 10, baseY - 18);
    ctx.moveTo(cx + 8 - 11, baseY - 14); ctx.lineTo(cx + 8 + 11, baseY - 14);
    ctx.moveTo(cx + 8 - 10, baseY - 10); ctx.lineTo(cx + 8 + 10, baseY - 10);
    ctx.stroke();
  } else {
    // Banco de praça MAIOR (acomoda 3-4 pessoas) + encosto + 2 vasos de flores
    // Task: banco era minúsculo (28px). Agora é 80px de largura, com encosto.
    const benchW = 80;
    const benchH = 8;
    const benchX = cx - benchW / 2;
    // Sombra do banco
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 3, benchW * 0.6, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Pernas (2 grossas)
    ctx.fillStyle = '#4a3018';
    ctx.fillRect(benchX + 6, baseY - benchH, 5, 12);
    ctx.fillRect(benchX + benchW - 11, baseY - benchH, 5, 12);
    // Assento (tábua larga)
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(benchX, baseY - benchH, benchW, benchH);
    ctx.strokeStyle = '#3a2410';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(benchX, baseY - benchH, benchW, benchH);
    // Encosto (3 ripas verticais + tábua horizontal no topo)
    const backY = baseY - benchH - 16;
    ctx.fillStyle = '#6a4a28';
    ctx.fillRect(benchX + 2, backY, benchW - 4, 4); // tábua horizontal do encosto
    ctx.strokeStyle = '#3a2410';
    ctx.strokeRect(benchX + 2, backY, benchW - 4, 4);
    // 3 ripas verticais do encosto
    for (const rx of [benchX + 8, benchX + benchW / 2 - 2, benchX + benchW - 12]) {
      ctx.fillStyle = '#5a3a20';
      ctx.fillRect(rx, backY + 4, 4, 16);
      ctx.strokeStyle = '#3a2410';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(rx, backY + 4, 4, 16);
    }
    // 2 vasos com flores nas pontas do banco
    for (const vx of [benchX - 8, benchX + benchW + 4]) {
      ctx.fillStyle = '#8a5a30';
      ctx.beginPath();
      ctx.moveTo(vx - 7, baseY - 2);
      ctx.lineTo(vx + 7, baseY - 2);
      ctx.lineTo(vx + 5, baseY - 14);
      ctx.lineTo(vx - 5, baseY - 14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#3a2410';
      ctx.lineWidth = 1;
      ctx.stroke();
      // flores no vaso (3 pontinhos coloridos)
      const fcolors = ['#ff8aa8', '#ffd0e0', '#daa520'];
      ctx.fillStyle = fcolors[Math.abs(Math.floor(vx)) % 3];
      ctx.beginPath(); ctx.arc(vx - 2, baseY - 15, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = fcolors[(Math.abs(Math.floor(vx)) + 1) % 3];
      ctx.beginPath(); ctx.arc(vx + 2, baseY - 16, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = fcolors[(Math.abs(Math.floor(vx)) + 2) % 3];
      ctx.beginPath(); ctx.arc(vx, baseY - 13, 2, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// ===== Árvore em primeiro plano — árvore bem cuidada (estilo rancho) =====
// Tronco cilíndrico com gradiente + copa de 3 círculos sobrepostos bem proporcionados.
// Paleta sazonal: verde normal, laranja/outono, cinza/inverno, rosa/primavera.
function drawForegroundTree(
  ctx: CanvasRenderingContext2D,
  cx: number, baseY: number, canopyR: number,
  seasonId: string, t: number,
) {
  const sway = Math.sin(t * 0.8 + cx * 0.01) * 1.5;
  // Sombra no chão
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.filter = 'blur(6px)';
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 3, canopyR * 0.65, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Tronco — cilíndrico com gradiente (não retângulo plano)
  const trunkW = canopyR * 0.22;
  const trunkH = canopyR * 1.0;
  const trunkX = cx - trunkW / 2;
  const trunkY = baseY - trunkH;
  const trunkGrad = ctx.createLinearGradient(trunkX, 0, trunkX + trunkW, 0);
  trunkGrad.addColorStop(0, '#3a2410');
  trunkGrad.addColorStop(0.4, '#5a3a20');
  trunkGrad.addColorStop(0.7, '#4a3018');
  trunkGrad.addColorStop(1, '#2a1808');
  ctx.fillStyle = trunkGrad;
  ctx.fillRect(trunkX, trunkY, trunkW, trunkH);
  // Borda do tronco (sutil, não retângulo visível)
  ctx.strokeStyle = 'rgba(20,10,0,0.4)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(trunkX, trunkY);
  ctx.lineTo(trunkX, trunkY + trunkH);
  ctx.moveTo(trunkX + trunkW, trunkY);
  ctx.lineTo(trunkX + trunkW, trunkY + trunkH);
  ctx.stroke();
  // Linhas de textura do tronco (verticais sutis)
  ctx.strokeStyle = 'rgba(30,18,4,0.3)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(trunkX + trunkW * 0.3, trunkY + 2);
  ctx.lineTo(trunkX + trunkW * 0.3, trunkY + trunkH - 2);
  ctx.moveTo(trunkX + trunkW * 0.7, trunkY + 2);
  ctx.lineTo(trunkX + trunkW * 0.7, trunkY + trunkH - 2);
  ctx.stroke();
  // Copa — 3 círculos sobrepostos bem proporcionados (natural, bonito)
  const canopyY = baseY - trunkH - canopyR * 0.2;
  let canopyColor = '#3a6a2a';
  let canopyDark = '#2a4a1a';
  let canopyLight = '#5a8a3a';
  if (seasonId === 'outono') { canopyColor = '#c75a1a'; canopyDark = '#8a3a0a'; canopyLight = '#e07a2a'; }
  else if (seasonId === 'inverno') { canopyColor = '#8a9a85'; canopyDark = '#6a7a65'; canopyLight = '#aaba95'; }
  else if (seasonId === 'primavera') { canopyColor = '#4a7a25'; canopyDark = '#3a5a15'; canopyLight = '#6a9a45'; }
  // Copa: esquerda + direita + topo (sobrepostos, formando copa natural)
  ctx.fillStyle = canopyDark;
  ctx.beginPath();
  ctx.arc(cx + sway - canopyR * 0.35, canopyY, canopyR * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + sway + canopyR * 0.35, canopyY, canopyR * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = canopyColor;
  ctx.beginPath();
  ctx.arc(cx + sway, canopyY - canopyR * 0.35, canopyR * 0.6, 0, Math.PI * 2);
  ctx.fill();
  // Highlight (luz vinda de cima-esquerda)
  ctx.fillStyle = canopyLight;
  ctx.beginPath();
  ctx.arc(cx + sway - canopyR * 0.25, canopyY - canopyR * 0.4, canopyR * 0.3, 0, Math.PI * 2);
  ctx.fill();
  // Sombra na copa (canto inf-dir)
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.beginPath();
  ctx.arc(cx + sway + canopyR * 0.3, canopyY + canopyR * 0.25, canopyR * 0.4, 0, Math.PI * 2);
  ctx.fill();
  // Acentos sazonais
  if (seasonId === 'primavera') {
    const flowerColors = ['#ff8aa8', '#ffd0e0', '#fff8dc'];
    const fRng = mulberry32(Math.floor(cx));
    for (let i = 0; i < 10; i++) {
      const a = fRng() * Math.PI * 2;
      const r = fRng() * canopyR * 0.75;
      ctx.fillStyle = flowerColors[i % flowerColors.length];
      ctx.beginPath();
      ctx.arc(cx + sway + Math.cos(a) * r, canopyY - canopyR * 0.2 + Math.sin(a) * r * 0.7, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (seasonId === 'outono') {
    ctx.fillStyle = '#e08030';
    const fRng = mulberry32(Math.floor(cx) + 7);
    for (let i = 0; i < 8; i++) {
      const a = fRng() * Math.PI * 2;
      const r = fRng() * canopyR * 0.8;
      ctx.beginPath();
      ctx.arc(cx + sway + Math.cos(a) * r, canopyY - canopyR * 0.2 + Math.sin(a) * r * 0.7, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ===== Canteiro de flores coloridas (Task 3: referência — flower beds) =====
// Pequeno retângulo de terra com flores coloridas (pixel-art-ish).
function drawFlowerBed(
  ctx: CanvasRenderingContext2D,
  cx: number, baseY: number, bedW: number,
  seasonId: string,
) {
  // Terra
  ctx.fillStyle = '#3a2818';
  ctx.fillRect(cx - bedW / 2, baseY - 6, bedW, 8);
  ctx.strokeStyle = '#2a1808';
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - bedW / 2, baseY - 6, bedW, 8);
  // Flores — cores variadas (ou pedrinhas brancas no inverno)
  const colors = seasonId === 'inverno'
    ? ['#e8eef5', '#d8e0e8', '#c0c8d0']
    : seasonId === 'outono'
      ? ['#d2691e', '#daa520', '#c0392b']
      : seasonId === 'primavera'
        ? ['#ff8aa8', '#ffd0e0', '#fff8dc', '#b07090']
        : ['#ff8aa8', '#ffd0e0', '#daa520', '#fff8dc']; // verao
  const rng = mulberry32(Math.floor(cx * 13 + bedW));
  const count = Math.floor(bedW / 7);
  for (let i = 0; i < count; i++) {
    const fx = cx - bedW / 2 + 4 + (i / count) * (bedW - 8) + (rng() - 0.5) * 3;
    const fy = baseY - 4 - rng() * 3;
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
    ctx.fill();
    // centro amarelo
    ctx.fillStyle = '#fff4c8';
    ctx.beginPath();
    ctx.arc(fx, fy, 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ===== Sebe inferior COM GAP central (passagem do jogador ao centro) =====
// Igual ao drawBottomHedge, mas com uma ABERTURA no centro (gap) onde o jogador está,
// criando uma passagem visual que conecta o jogador ao centro da praça.
function drawBottomHedgeWithGap(
  ctx: CanvasRenderingContext2D,
  w: number, h: number, seasonId: string,
  gapCx: number, gapW: number,
) {
  const hedgeH = 28;
  const hedgeY = h - hedgeH;
  const gapLeft = gapCx - gapW / 2;
  const gapRight = gapCx + gapW / 2;
  // Faixa verde-escura (foreground hedge/grass) — duas partes (esquerda + direita do gap)
  const hedge = ctx.createLinearGradient(0, hedgeY, 0, h);
  hedge.addColorStop(0, '#3a4a28');
  hedge.addColorStop(1, '#2a3a1a');
  ctx.fillStyle = hedge;
  ctx.fillRect(0, hedgeY, gapLeft, hedgeH);        // esquerda do gap
  ctx.fillRect(gapRight, hedgeY, w - gapRight, hedgeH); // direita do gap
  // Topo irregular da sebe (tufozinhos verdes) — pular o gap
  ctx.fillStyle = '#3a4a28';
  for (let i = 0; i < w; i += 5) {
    if (i > gapLeft - 4 && i < gapRight + 4) continue; // pular gap
    const bob = Math.sin(i * 0.4) * 2 + Math.cos(i * 0.13) * 1.5;
    ctx.beginPath();
    ctx.arc(i + 2.5, hedgeY + bob, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Borda do gap — tufozinhos mais altos nas pontas (framing da passagem)
  ctx.fillStyle = '#4a6a2a';
  for (const ex of [gapLeft - 2, gapRight + 2]) {
    ctx.beginPath();
    ctx.arc(ex, hedgeY - 2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5a7a34';
    ctx.beginPath();
    ctx.arc(ex - 2, hedgeY - 4, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a6a2a';
  }
  // 10 arbustos maiores — pular os que caem no gap
  const bushRng = mulberry32(0xB05C);
  for (let i = 0; i < 10; i++) {
    const bx = (i + 0.5) * (w / 10) + (bushRng() - 0.5) * 24;
    if (bx > gapLeft - 10 && bx < gapRight + 10) continue; // pular gap
    const by = hedgeY + 8 + bushRng() * 12;
    const r = 7 + bushRng() * 5;
    ctx.fillStyle = '#4a6a2a';
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5a7a34';
    ctx.beginPath();
    ctx.arc(bx - r * 0.35, by - r * 0.35, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Arbustos baixos junto à base dos prédios
  ctx.fillStyle = '#4a6a2a';
  const baseBushY = h * 0.685;
  for (let i = 0; i < 5; i++) {
    const bx = w * (0.50 + i * 0.045);
    const by = baseBushY + (i % 2) * 2;
    ctx.beginPath();
    ctx.ellipse(bx, by, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 3; i++) {
    const bx = w * (0.32 + i * 0.04);
    const by = baseBushY + (i % 2) * 2;
    ctx.beginPath();
    ctx.ellipse(bx, by, 7, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Acentos sazonais — pular gap
  const drawSeasonal = (fx: number, fy: number, r: number, color: string) => {
    if (fx > gapLeft - 4 && fx < gapRight + 4) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(fx, fy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  if (seasonId === 'primavera') {
    const flowerColors = ['#ff8aa8', '#ffd0e0', '#fff8dc'];
    for (let i = 0; i < 18; i++) {
      const fx = (i * 47 + 13) % w;
      const fy = hedgeY + 4 + (i * 13) % 16;
      drawSeasonal(fx, fy, 1.6, flowerColors[i % flowerColors.length]);
    }
  } else if (seasonId === 'outono') {
    const berryColors = ['#c0392b', '#d2691e', '#daa520'];
    for (let i = 0; i < 16; i++) {
      const fx = (i * 53 + 17) % w;
      const fy = hedgeY + 6 + (i * 11) % 14;
      drawSeasonal(fx, fy, 1.4, berryColors[i % berryColors.length]);
    }
  } else if (seasonId === 'inverno') {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(0, hedgeY - 1, gapLeft, 3);
    ctx.fillRect(gapRight, hedgeY - 1, w - gapRight, 3);
    for (let i = 0; i < w; i += 8) {
      if (i > gapLeft - 4 && i < gapRight + 4) continue;
      ctx.beginPath();
      ctx.arc(i + 4, hedgeY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#f0c040';
    for (let i = 0; i < 14; i++) {
      const fx = (i * 61 + 7) % w;
      const fy = hedgeY + 6 + (i * 17) % 12;
      drawSeasonal(fx, fy, 1.4, '#f0c040');
    }
  }
}

// ===== Props do componente React =====
export interface CityScreenProps {
  openSettings: () => void;
  screen: string;
  gsRef: React.MutableRefObject<GS>;
  cityCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  cityCanvasW: number;
  cityCanvasH: number;
  showScreen: (id: string) => void;
  setShopOpen: (open: boolean) => void;
  setGuildOpen: (open: boolean) => void;
  addToast: (msg: string, type?: ToastType) => void;
  currentSeason: { id: string; name: string; icon: string; color: string; emoji: string };
}

export default function CityScreen({
  openSettings,
  screen,
  gsRef,
  cityCanvasRef,
  cityCanvasW,
  cityCanvasH,
  showScreen,
  setShopOpen,
  setGuildOpen,
  addToast,
  currentSeason,
}: CityScreenProps) {
  const gs = gsRef.current;
  // (Task 2, feedback #1) Estado do balão do NPC + triggerNpcGreet removidos —
  // a cidade não tem mais NPC lojista. A loja abre diretamente sem cumprimento.

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = cityCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const spots = getCityHotspots(canvas.width, canvas.height);
    for (const s of spots) {
      const dx = x - s.x;
      const dy = y - s.y;
      if (Math.sqrt(dx * dx + dy * dy) <= s.r) {
        SFX.click();
        if (s.id === 'shop') {
          setShopOpen(true);
        } else if (s.id === 'guild') {
          setGuildOpen(true);
        } else if (s.id === 'monster') {
          // carinho
          SFX.pet();
          addToast('🥰 Seu monstro adorou o passeio!', 'success');
        }
        return;
      }
    }
  };

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = cityCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const spots = getCityHotspots(canvas.width, canvas.height);
    let hover = false;
    for (const s of spots) {
      const dx = x - s.x;
      const dy = y - s.y;
      if (Math.sqrt(dx * dx + dy * dy) <= s.r) { hover = true; break; }
    }
    canvas.style.cursor = hover ? 'pointer' : 'default';
  };

  return (
    <div id="screen-city" className={`rr-screen ${screen === 'city' ? 'active' : ''}`} style={{ paddingTop: 10 }}>
      {/* Top bar */}
      <div className="rr-ranch-header w-full flex justify-between items-center mb-2 px-1 flex-wrap gap-2">
        <div className="rr-ranch-header-info flex items-center gap-2 flex-wrap">
          <span
            className="rr-time-of-day-compact"
            style={{ cursor: 'pointer', userSelect: 'none' }}
            onClick={() => showScreen('ranch')}
            title={`Dia ${gs.day} — ${currentSeason.emoji} ${currentSeason.name}`}
          >
            <i className={`fas ${gs.day % 8 < 2 || gs.day % 8 > 6 ? 'fa-moon' : 'fa-sun'}`} style={{ color: 'var(--rr-a)' }}></i>
            <span className="rr-tod-compact-day">D<span>{gs.day}</span></span>
            <span className="rr-tod-compact-sep">·</span>
            <span className="rr-tod-compact-week" style={{ color: currentSeason.color }} title={currentSeason.name}>
              {currentSeason.emoji} {currentSeason.id === 'verao' ? 'VER' : currentSeason.id === 'outono' ? 'OUT' : currentSeason.id === 'inverno' ? 'INV' : 'PRI'}
            </span>
          </span>
          <span className="rr-gold-display rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }} title="Ouro">
            <i className="fas fa-coins mr-1" style={{ color: 'var(--rr-a)' }}></i>
            <span>{formatGold(gs.gold)}</span>
          </span>
          <span className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }} title="Cidade">
            <i className="fas fa-city mr-1" style={{ color: 'var(--rr-a)' }}></i>
            Cidade
          </span>
        </div>
        <div className="rr-ranch-header-btns flex items-center gap-2 flex-wrap">
          <button
            className="rr-top-btn"
            onClick={() => { SFX.click(); showScreen('map'); }}
            title="Abrir Mapa"
            aria-label="Abrir Mapa"
          >
            <i className="fas fa-map"></i>
          </button>
          <button
            className="rr-top-btn"
            onClick={() => { SFX.click(); showScreen('ranch'); }}
            title="Voltar ao Rancho"
            aria-label="Voltar ao Rancho"
          >
            <i className="fas fa-house-chimney"></i>
          </button>
          <button
            className="rr-top-btn rr-top-btn-settings"
            onClick={() => { SFX.click(); openSettings(); }}
            title="Configurações"
            aria-label="Configurações"
          >
            <i className="fas fa-gear"></i>
          </button>
        </div>
      </div>

      {/* Canvas da rua (Task 2: sem balão NPC — NPC removido) */}
      <div style={{ position: 'relative', width: '100%' }}>
        <canvas
          ref={cityCanvasRef}
          className="rr-env-canvas"
          width={cityCanvasW}
          height={cityCanvasH}
          onClick={handleCanvasClick}
          onMouseMove={handleCanvasMove}
          style={{ cursor: 'pointer' }}
        />
      </div>

      {/* Evento sazonal ativo (toque abre a loja, onde ficam os itens) */}
      {getActiveEvents(gs.day).map((ev) => {
        const left = ev.daysRemaining(gs.day);
        return (
          <button key={ev.id} className="rr-event-card" style={{ borderColor: ev.color }} onClick={() => { SFX.click(); setShopOpen(true); }}>
            <i className={`fas ${ev.icon}`} style={{ color: ev.color }} aria-hidden="true"></i>
            <span className="rr-event-text">
              <strong className="rr-font-cinzel" style={{ color: ev.color }}>{ev.name}</strong>
              <span>{ev.description}</span>
              {left > 0 && <em>{left === 1 ? 'Último dia' : `Faltam ${left} dias`}</em>}
            </span>
          </button>
        );
      })}

      {/* Barra de botões de ação rápida */}
      <div className="rr-city-btn-bar flex flex-wrap gap-2 mt-2 justify-center">
        <button
          className="rr-btn"
          onClick={() => { SFX.click(); setShopOpen(true); }}
          title="Entrar na Loja"
        >
          <i className="fas fa-store mr-1"></i>Loja
        </button>
        <button
          className="rr-btn"
          onClick={() => { SFX.click(); setGuildOpen(true); }}
          title="Entrar na Guilda"
        >
          <i className="fas fa-shield-halved mr-1"></i>Guilda
        </button>
        <button
          className="rr-btn rr-btn-map"
          onClick={() => { SFX.click(); showScreen('map'); }}
          title="Abrir Mapa-Mundi"
        >
          <i className="fas fa-map mr-1"></i>Mapa
        </button>
      </div>

      {/* Acessibilidade: semana atual (info discreta) */}
      <p className="text-xs mt-2 text-center" style={{ color: 'var(--rr-m)', fontSize: 10 }}>
        <i className="fas fa-calendar-week mr-1"></i>
        Semana {getWeekNumber(gs.day) + 1} · {currentSeason.emoji} {currentSeason.name}
      </p>
    </div>
  );
}
