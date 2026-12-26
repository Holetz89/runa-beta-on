'use client';
/* eslint-disable react-hooks/refs -- Arquitetura do jogo: estado mutável em useRef + forceUpdate()
   no parent (RunaRancher.tsx); leitura de refs durante o render é intencional. */

import { useState, useRef, useEffect } from 'react';
import type { GS } from '../ui';
import type { ToastType, ElementKey, DungeonState } from '../types';
import { EL, formatGold } from '../data';
import { GAME_VERSION } from '../data';
import { COMBAT_BIOMES, getBiomeForRoute, getBiomePosition, type CombatBiome } from '../combatBiomes';
import {
  getAvailableNormalRoutes,
  getAvailableElementalRoutes,
  getLegendaryRoutes,
  getRaidRoutes,
  type BattleRoute,
} from '../battleRoutes';
import { getWeekNumber } from '../quests';
import { SFX, stopHeartbeatLoop } from '../sound';
// v0.44.8: quadro da masmorra ativa na área de rotas do mapa — leitura (read-only)
// das defs da masmorra (nome/ícone/cor/desc e status do boss).
import { getDungeonTypeDef, isBossDefeated } from '../dungeonLogic';
import { getStrengths, getWeaknesses } from '../elementTypes';

// ===== Tipos locais =====

export interface MapHotspot {
  id: string;          // 'rancho' | 'cidade' | 'coliseu' | route.id
  kind: 'location' | 'route';
  x: number;           // canvas coords
  y: number;
  r: number;           // click radius
  label: string;
  emoji: string;
}

interface MapRouteEntry {
  route: BattleRoute;
  biome?: CombatBiome;     // bioma na ilha principal (ausente p/ elementais em mini-ilhas)
  x: number;               // canvas coords (com offset anti-overlap / dentro da mini-ilha)
  y: number;
  isElemental?: boolean;   // true se rota elemental (em mini-ilha no oceano)
  miniIsland?: { x: number; y: number; r: number; routeCount: number };
  levelLocked?: boolean;   // true se visível mas bloqueada por nível (mostra em vermelho)
}

// Mini-ilha no oceano, abrigando 1+ portais elementais.
export interface MiniIslandInfo {
  x: number;
  y: number;
  r: number;               // raio da mini-ilha (38 p/ 1 rota, 55 p/ 2+)
  routes: BattleRoute[];
}

// Obstáculo de terreno (para roteamento de estradas).
interface TerrainObstacle {
  x: number;
  y: number;
  r: number;           // raio "no-build"
}
interface TerrainObstacles {
  mountains: TerrainObstacle[];
  forests: TerrainObstacle[];
}
interface MountainDraw { x: number; y: number; size: number }
type TreePalette = 'normal' | 'umbra' | 'lux' | 'autumn' | 'winter' | 'spring';
interface ForestMassDraw { x: number; y: number; r: number; palette: TreePalette; seed: number }
interface TerrainDrawSpec { mountains: MountainDraw[]; forests: ForestMassDraw[] }

// Fração do raio base da ilha principal em relação a min(w, h).
// Task: ilha BEM maior para usar toda a largura da janela (840×360) e conter
// todos os locais + rotas + terreno sem ficar no oceano.
// Task: canvas agora é retangular (840×520). Ilha ocupa ~76% da altura.
// baseR = min(w,h) * 0.38 = 520 * 0.38 = 198px. Mini-ilhas em ELIPSE (rx≠ry)
// para caberem em TODAS as direções sem sair do canvas.
// ry = h/2 - 42 - 5 = 213px > baseR(198) → gap Y: 15px (sem sobreposição).
// rx = w/2 - 42 - 5 = 373px → gap X: 175px (folga horizontal).
const ISLAND_BASE_R_FRAC = 0.38;

// Task: posições ALEATÓRIAS (seeded por ranchSeed, não triângulo perfeito).
// Geradas deterministicamente por seed — cada jogador tem posições únicas.
let _locPositions: { rancho: {x:number,y:number}; cidade: {x:number,y:number}; coliseu: {x:number,y:number} } | null = null;
function getLocPositions(ranchSeed: number) {
  if (_locPositions) return _locPositions;
  const rng = mulberry32((ranchSeed || 1) ^ 0xABCDEF01);
  // 3 posições aleatórias dentro de um círculo de raio 0.25 centrado em (0.5, 0.55)
  // Garantir distância mínima entre elas (0.15)
  const positions: {x:number,y:number}[] = [];
  while (positions.length < 3) {
    const ang = rng() * Math.PI * 2;
    const dist = rng() * 0.22;
    const p = { x: 0.5 + Math.cos(ang) * dist, y: 0.55 + Math.sin(ang) * dist * 0.85 };
    let ok = true;
    for (const existing of positions) {
      if (Math.hypot(p.x - existing.x, p.y - existing.y) < 0.15) { ok = false; break; }
    }
    if (ok) positions.push(p);
  }
  _locPositions = { rancho: positions[0], cidade: positions[1], coliseu: positions[2] };
  return _locPositions;
}

// ===== RNG determinístico (mulberry32) =====
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ===== Disponibilidade de rotas para o mapa-mundi =====
// Computa a lista de rotas atualmente visíveis no mapa, com suas posições
// (x,y em canvas coords). Reutilizada tanto pelo draw quanto pelo hit-test.
//
// Task 1: rotas elementais agora vivem em MINI-ILHAS no oceano (não mais
// sobre a ilha principal). As posições são determinísticas por semana
// ("aleatório a cada rotação") e rotas elementais próximas se fundem
// numa única mini-ilha maior (com ambos os portais lado a lado).
export function getAvailableMapRoutes(gs: GS, w: number, h: number): MapRouteEntry[] {
  const week = getWeekNumber(gs.day);
  const monsterLevel = gs.monster?.level ?? 0;
  // Task: seed ESTÁVEL para posições de bioma — se monster existe, usa monster.seed;
  // senão usa gs.day. Importante: NÃO usar `?? gs.day` que pode flipar entre frames
  // se gs.monster for null/undefined em alguns frames mas não outros. Usar o mesmo
  // valor em todas as chamadas (getAvailableMapRoutes é chamado múltiplas vezes por frame).
  const ranchSeed = (gs.monster && typeof gs.monster.seed === 'number') ? gs.monster.seed : (gs.day || 1);
  const routes: BattleRoute[] = [];
  // Task: rotas normais agora são 2-3 por tier por semana (rotação semanal).
  // MESMA dificuldade dentro de cada tier — só muda nome/descrição/bioma.
  for (const r of getAvailableNormalRoutes(week)) {
    if (monsterLevel > 0 && r.minLevel > monsterLevel + 2) continue; // invisível
    routes.push(r);
  }
  // Elementais da semana (3) — Task: filtra rotas BLOQUEADAS por nível (ocultas do mapa também).
  for (const r of getAvailableElementalRoutes(week)) {
    if (monsterLevel > 0 && r.minLevel > monsterLevel + 2) continue; // invisível
    routes.push(r);
  }
  // Lendárias (Reino Esquecido) — só se alphaKills >= 5 E nível suficiente
  if ((gs.alphaKills ?? 0) >= 5) {
    for (const r of getLegendaryRoutes()) {
      if (monsterLevel > 0 && r.minLevel > monsterLevel + 2) continue;
      routes.push(r);
    }
  }
  // Raids — filtra por janela de semana (raidProgress[routeId].expiresWeek)
  const raidRoutes = getRaidRoutes();
  for (const r of raidRoutes) {
    const prog = gs.raidProgress?.[r.id];
    if (prog && week >= prog.weekOpened && week <= prog.expiresWeek) {
      routes.push(r);
    } else if (!prog) {
      // RAID nunca aberta nesta semana — não mostra no mapa por padrão.
    }
  }

  // ===== Mini-ilhas no oceano p/ rotas elementais — SISTEMA DE RAIO =====
  // Task: agora que o mapa é quadrado (840×840) e tem zoom+drag, voltamos ao sistema de RAIO.
  // Mini-ilhas distribuídas em ELIPSE ao redor da ilha principal, no oceano.
  // Task: elipse (não círculo) porque canvas é retangular (840×520).
  // rx = horizontal (maior, tem espaço), ry = vertical (menor, limitado pela altura).
  const cx = w * 0.5;
  const cy = h * 0.5;
  const mainIslandR = Math.min(w, h) * ISLAND_BASE_R_FRAC;
  // Task: raios elípticos. rx usa largura, ry usa altura. Garante que mini-ilhas
  // (raio 42px) caibam no canvas em TODAS as direções (0°-360°) com 5px de margem.
  const miniR_max = 42; // raio máximo de uma mini-ilha (2+ portais)
  const oceanRx = w / 2 - miniR_max - 5;  // raio horizontal da elipse (373px)
  const oceanRy = h / 2 - miniR_max - 5;  // raio vertical da elipse (213px)
  const elemRoutes = routes.filter((r) => r.type === 'elemental');
  const rng = mulberry32(week * 7777 + 13);
  const miniIslands: { x: number; y: number; r: number; routes: BattleRoute[] }[] = [];

  for (let i = 0; i < elemRoutes.length; i++) {
    // Distribuir em elipse, rotacionando a cada semana
    const baseAngle = week * (Math.PI / 4);
    const angleStep = (Math.PI * 2) / Math.max(3, elemRoutes.length);
    const angle = baseAngle + angleStep * i + rng() * 0.4;
    // Task: usar cos*rx e sin*ry (elipse) em vez de cos*oceanR e sin*oceanR (círculo)
    const px = cx + Math.cos(angle) * oceanRx;
    const py = cy + Math.sin(angle) * oceanRy;
    // Se cair perto de uma mini-ilha existente → funde (ilha maior c/ 2 portais).
    let merged = false;
    for (const mi of miniIslands) {
      const d = Math.hypot(mi.x - px, mi.y - py);
      if (d < 80) {
        mi.routes.push(elemRoutes[i]);
        merged = true;
        break;
      }
    }
    if (!merged) {
      miniIslands.push({ x: px, y: py, r: 0, routes: [elemRoutes[i]] });
    }
  }
  // Mini-ilhas pequenas (com zoom, podem ser ampliadas).
  for (const mi of miniIslands) {
    mi.r = mi.routes.length >= 2 ? 42 : 30;
  }

  const entries: MapRouteEntry[] = [];
  // ===== Rotas elementais: posições dentro das mini-ilhas =====
  for (const mi of miniIslands) {
    const n = mi.routes.length;
    for (let i = 0; i < n; i++) {
      const route = mi.routes[i];
      const levelLocked = monsterLevel > 0 && monsterLevel < route.minLevel;
      // 1 portal: no centro. 2+ portais: distribuídos horizontalmente (mais espaçados).
      let ox = 0;
      if (n > 1) ox = (i - (n - 1) / 2) * (mi.r * 0.85);
      entries.push({
        route,
        x: mi.x + ox,
        y: mi.y,
        isElemental: true,
        levelLocked,
        miniIsland: { x: mi.x, y: mi.y, r: mi.r, routeCount: n },
      });
    }
  }
  // ===== Rotas na ilha principal (normal/hard/extreme/raid/forgotten) =====
  // Task: rotas SEMPRE dentro da ilha — clampar posição dentro do raio da ilha.
  const islandCx = w * 0.5;
  const islandCy = h * 0.5;
  const islandR = Math.min(w, h) * ISLAND_BASE_R_FRAC * 0.78;
  for (const route of routes) {
    if (route.type === 'elemental') continue;
    const biome = getBiomeForRoute(route.id);
    if (!biome) continue;
    const routeRng = mulberry32(week * 1000 + route.id.length * 100 + biome.id.length * 10);
    // Task: coords ILHA-RELATIVAS (igual ao draw de biomas).
    const pos = getBiomePosition(biome.id, ranchSeed);
    const baseR = Math.min(w, h) * ISLAND_BASE_R_FRAC;
    const bx = islandCx + (pos.mapX - 0.5) * 2 * baseR;
    const by = islandCy + (pos.mapY - 0.5) * 2 * baseR;
    const ang = routeRng() * Math.PI * 2;
    // Task: offset maior (15-35px) para rotas não se sobreporem no mesmo bioma.
    const off = 15 + routeRng() * 20;
    let x = bx + Math.cos(ang) * off;
    let y = by + Math.sin(ang) * off;
    // Task: SEMPRE clampar para islandR (0.78*baseR) — puxa rota para dentro da ilha.
    const dist = Math.hypot(x - islandCx, y - islandCy);
    if (dist > islandR) {
      const clampAngle = Math.atan2(y - islandCy, x - islandCx);
      x = islandCx + Math.cos(clampAngle) * islandR;
      y = islandCy + Math.sin(clampAngle) * islandR;
    }
    // Task: evitar sobrepor locais (Rancho/Cidade/Coliseu) — empurrar rota para fora.
    const locs = getLocPositions(ranchSeed);
    const locPositions = [
      { x: locs.rancho.x * w, y: locs.rancho.y * h },
      { x: locs.cidade.x * w, y: locs.cidade.y * h },
      { x: locs.coliseu.x * w, y: locs.coliseu.y * h },
    ];
    for (const lp of locPositions) {
      const dToLoc = Math.hypot(x - lp.x, y - lp.y);
      if (dToLoc < 50) {
        // Empurrar para fora do local (na direção oposta)
        const pushAng = Math.atan2(y - lp.y, x - lp.x);
        x = lp.x + Math.cos(pushAng) * 55;
        y = lp.y + Math.sin(pushAng) * 55;
      }
    }
    const levelLocked = monsterLevel > 0 && monsterLevel < route.minLevel;
    entries.push({ route, biome, x, y, isElemental: false, levelLocked });
  }
  // Dois marcadores no mesmo ponto: só o de cima recebe o toque. Afasta o de baixo.
  const spots = getLocPositions(ranchSeed);
  const places = [spots.rancho, spots.cidade, spots.coliseu].map((l) => ({ x: l.x * w, y: l.y * h }));
  entries.forEach((e, i) => {
    if (e.isElemental) return;
    const free = (x: number, y: number) =>
      [...entries.slice(0, i), ...places].every((o) => Math.hypot(o.x - x, o.y - y) >= 40) &&
      Math.hypot(x - w / 2, y - h / 2) <= Math.min(w, h) * ISLAND_BASE_R_FRAC * 0.85;
    if (free(e.x, e.y)) return;
    for (let d = 40; d <= 80; d += 20) {
      for (let k = 0; k < 8; k++) {
        const x = e.x + Math.cos((k * Math.PI) / 4) * d;
        const y = e.y + Math.sin((k * Math.PI) / 4) * d;
        if (free(x, y)) { e.x = x; e.y = y; return; }
      }
    }
  });
  return entries;
}

// ===== Mini-ilhas no oceano (derivado de getAvailableMapRoutes) =====
// Agrupa rotas elementais por mini-ilha (para desenho da massa de terra).
export function getMiniIslands(gs: GS, w: number, h: number): MiniIslandInfo[] {
  const all = getAvailableMapRoutes(gs, w, h);
  const byKey = new Map<string, MiniIslandInfo>();
  for (const e of all) {
    if (!e.isElemental || !e.miniIsland) continue;
    const key = `${Math.round(e.miniIsland.x)}_${Math.round(e.miniIsland.y)}`;
    if (!byKey.has(key)) {
      byKey.set(key, {
        x: e.miniIsland.x,
        y: e.miniIsland.y,
        r: e.miniIsland.r,
        routes: [],
      });
    }
    byKey.get(key)!.routes.push(e.route);
  }
  return Array.from(byKey.values());
}

// ===== Hotspots clicáveis (locations + route points) =====
export function getMapHotspots(w: number, h: number, gs: GS): MapHotspot[] {
  const ranchSeed = gs.monster?.seed ?? gs.day;
  const locs = getLocPositions(ranchSeed);
  const spots: MapHotspot[] = [
    { id: 'rancho', kind: 'location', x: locs.rancho.x * w, y: locs.rancho.y * h, r: 24, label: 'Rancho', emoji: '🏡' },
    { id: 'cidade', kind: 'location', x: locs.cidade.x * w, y: locs.cidade.y * h, r: 24, label: 'Cidade', emoji: '🏙️' },
    { id: 'coliseu', kind: 'location', x: locs.coliseu.x * w, y: locs.coliseu.y * h, r: 24, label: 'Coliseu', emoji: '🏛️' },
  ];
  const routes = getAvailableMapRoutes(gs, w, h);
  for (const e of routes) {
    spots.push({
      id: e.route.id,
      kind: 'route',
      x: e.x,
      y: e.y,
      r: e.route.type === 'raid' ? 26 : 28,
      label: e.route.name,
      emoji: e.route.element ? emojiForElement(e.route.element) : '⭐',
    });
  }
  // v0.41: marcador de masmorra ativa (só 1 por vez, se existir e não expirada).
  if (gs.dungeon) {
    spots.push({
      id: 'dungeon',
      kind: 'route',
      x: gs.dungeon.position.x * w,
      y: gs.dungeon.position.y * h,
      r: 26,
      label: gs.dungeon.type === 'caverna' ? 'Caverna' : gs.dungeon.type === 'derrelito' ? 'Derrelito' : 'Masmorra',
      emoji: '🏰',
    });
  }
  return spots;
}

// ===== Helpers de cor =====
function hexToRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

// ===== Hash de string (FNV-1a) — semente determinística por route.id =====
function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ===== Ponto ao longo de uma curva de Bézier cúbica =====
function cubicBezierPoint(
  p0x: number, p0y: number,
  p1x: number, p1y: number,
  p2x: number, p2y: number,
  p3x: number, p3y: number,
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  const x = uuu * p0x + 3 * uu * t * p1x + 3 * u * tt * p2x + ttt * p3x;
  const y = uuu * p0y + 3 * uu * t * p1y + 3 * u * tt * p2y + ttt * p3y;
  return { x, y };
}

// ===== Traça caminho suave (Catmull-Rom → Béziers) através dos pontos. =====
// Inicia path (beginPath + moveTo). Caller faz stroke/fill depois.
function catmullRomPath(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 1) return;
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  // Pontos virtuais nas extremidades para suavizar.
  const p0 = { x: 2 * pts[0].x - pts[1].x, y: 2 * pts[0].y - pts[1].y };
  const pn = {
    x: 2 * pts[pts.length - 1].x - pts[pts.length - 2].x,
    y: 2 * pts[pts.length - 1].y - pts[pts.length - 2].y,
  };
  const ext = [p0, ...pts, pn];
  for (let i = 1; i < ext.length - 2; i++) {
    const a = ext[i - 1], b = ext[i], c = ext[i + 1], d = ext[i + 2];
    const c1x = b.x + (c.x - a.x) / 6;
    const c1y = b.y + (c.y - a.y) / 6;
    const c2x = c.x - (d.x - b.x) / 6;
    const c2y = c.y - (d.y - b.y) / 6;
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, c.x, c.y);
  }
}

// ===== Cache de obstáculos de terreno (determinístico por w/h/seed). =====
const _terrainCache = new Map<string, TerrainObstacles>();

// Retorna posições (canvas coords) de montanhas e florestas, determinísticas por
// (w, h, ranchSeed). Memoizado — cada combinação só é computada uma vez.
//
// v12: ALGORITMO DE PLACEMENT MELHORADO
// - Montanhas agora formam CADEIAS (mountain ranges) em vez de picos isolados.
//   Cada cadeia segue uma linha curva (spline) com 3-5 picos ao longo dela,
//   criando a aparência realista de uma serra.
// - Florestas distribuídas por toda a ilha (não só sul), com clusterização
//   mais orgânica — algumas no norte entre as cadeias, outras no sul.
// - Distribuição menos rígida: ~70% norte / 30% sul para montanhas,
//   ~40% norte / 60% sul para florestas.
export function getTerrainObstacles(
  w: number,
  h: number,
  ranchSeed: number,
): TerrainObstacles {
  const key = `${w}x${h}x${ranchSeed}xv12`; // v12 = cadeias de montanhas + florestas espalhadas
  const cached = _terrainCache.get(key);
  if (cached) return cached;
  if (_terrainCache.size > 10) _terrainCache.clear();

  const rng = mulberry32((ranchSeed || 1) ^ 0x9e3779b9);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const baseR = Math.min(w, h) * ISLAND_BASE_R_FRAC;

  // Task: zonas de exclusão ao redor dos 3 locais (Rancho/Cidade/Coliseu).
  // Montanhas e florestas NÃO podem spawnar sobre esses locais.
  const locs = getLocPositions(ranchSeed);
  const safeZones = [
    { x: locs.rancho.x * w, y: locs.rancho.y * h, r: 50 },   // raio de exclusão 50px
    { x: locs.cidade.x * w, y: locs.cidade.y * h, r: 50 },
    { x: locs.coliseu.x * w, y: locs.coliseu.y * h, r: 50 },
  ];
  const isInSafeZone = (x: number, y: number, extraR: number = 0): boolean => {
    for (const sz of safeZones) {
      if (Math.hypot(x - sz.x, y - sz.y) < sz.r + extraR) return true;
    }
    return false;
  };

  // Helper: verifica se um ponto está dentro da ilha (raio elíptico).
  const isInsideIsland = (x: number, y: number, margin: number = 0.95): boolean => {
    const dx = (x - cx);
    const dy = (y - cy) / 0.85; // a ilha é levemente achatada verticalmente
    return Math.hypot(dx, dy) < baseR * margin;
  };

  const mountains: TerrainObstacle[] = [];
  const forests: TerrainObstacle[] = [];

  // ========================================================================
  // MONTANHAS — agora em CADEIAS (mountain ranges)
  // ========================================================================
  // Cada cadeia é definida por 2 pontos-âncora (início e fim) e os picos são
  // distribuídos ao longo de uma spline quadrática entre eles, com jitter
  // perpendicular para criar a aparência de uma serra irregular.
  // Geramos 1-2 cadeias, cada uma com 3-5 picos.

  const numRanges = 1 + Math.floor(rng() * 2); // 1-2 cadeias
  for (let r = 0; r < numRanges; r++) {
    // Ângulo-base da cadeia: predominantemente horizontal (varrendo leste-oeste)
    // com leve inclinação, mas pode ter variação.
    const baseAngle = rng() * Math.PI * 0.6 - Math.PI * 0.3; // -54° a +54°
    // Bias vertical: cadeias tendem a ficar no NORTE (70% chance) mas podem
    // aparecer no centro/sul (30%) para mistura natural.
    const verticalBias = rng() < 0.7 ? -0.25 : 0.05; // norte ou levemente sul
    // Comprimento da cadeia: 50%-75% do raio da ilha
    const rangeLength = baseR * (0.5 + rng() * 0.25);
    // Ponto central da cadeia
    const centerDist = baseR * (0.2 + rng() * 0.35);
    const centerAng = baseAngle + Math.PI / 2 + (rng() - 0.5) * 0.4;
    const rangeCx = cx + Math.cos(centerAng) * centerDist;
    const rangeCy = cy + Math.sin(centerAng) * centerDist * 0.85 + verticalBias * baseR;
    // Âncoras (início e fim da cadeia)
    const ax = rangeCx - Math.cos(baseAngle) * rangeLength / 2;
    const ay = rangeCy - Math.sin(baseAngle) * rangeLength / 2;
    const bx = rangeCx + Math.cos(baseAngle) * rangeLength / 2;
    const by = rangeCy + Math.sin(baseAngle) * rangeLength / 2;
    // Ponto de controle para spline quadrática (curvatura da cadeia)
    const ctrlOffset = (rng() - 0.5) * rangeLength * 0.3;
    const ctrlX = rangeCx + Math.sin(baseAngle) * ctrlOffset;
    const ctrlY = rangeCy - Math.cos(baseAngle) * ctrlOffset;

    // Número de picos na cadeia (3-5)
    const numPeaks = 3 + Math.floor(rng() * 3);
    for (let p = 0; p < numPeaks; p++) {
      // Posição ao longo da spline (t = 0 a 1)
      const t = (p + 0.5) / numPeaks + (rng() - 0.5) * 0.15;
      // Ponto na spline quadrática: B(t) = (1-t)²·A + 2(1-t)t·C + t²·B
      const u = 1 - t;
      const mx = u * u * ax + 2 * u * t * ctrlX + t * t * bx;
      const my = u * u * ay + 2 * u * t * ctrlY + t * t * by;
      // Jitter perpendicular (deslocamento lateral para irregularidade)
      const perpAng = baseAngle + Math.PI / 2;
      const jitter = (rng() - 0.5) * 18;
      const fx = mx + Math.cos(perpAng) * jitter;
      const fy = my + Math.sin(perpAng) * jitter;
      // Validações
      if (!isInsideIsland(fx, fy, 0.9)) continue;
      if (isInSafeZone(fx, fy, 14)) continue;
      // Tamanho: picos centrais da cadeia são maiores (efeito de pico mais alto no meio)
      const centerWeight = 1 - Math.abs(t - 0.5) * 2; // 0 nas pontas, 1 no centro
      const sz = 12 + rng() * 10 + centerWeight * 8; // 12-30, maiores no centro
      mountains.push({ x: fx, y: fy, r: sz + 14 });
    }
  }

  // Garante mínimo de 5 montanhas (fallback: picos isolados no norte)
  let fallbackTries = 0;
  while (mountains.length < 5 && fallbackTries < 30) {
    fallbackTries++;
    const ang = rng() * Math.PI - Math.PI / 2;
    const dist = rng() * baseR * 0.65;
    const mx = cx + Math.cos(ang) * dist;
    const my = cy + Math.sin(ang) * dist * 0.85;
    if (!isInsideIsland(mx, my, 0.9)) continue;
    if (isInSafeZone(mx, my, 14)) continue;
    const sz = 14 + rng() * 14;
    mountains.push({ x: mx, y: my, r: sz + 14 });
  }

  // ========================================================================
  // FLORESTAS — distribuídas por toda a ilha (não só sul)
  // ========================================================================
  // 4-6 massas de floresta, com bias sul (60%) mas algumas no norte (40%)
  // para preencher áreas entre as cadeias de montanhas.

  const numForests = 4 + Math.floor(rng() * 3); // 4-6 massas
  for (let i = 0; i < numForests; i++) {
    // 60% chance de floresta no sul, 40% no norte (mistura natural)
    const isSouthForest = rng() < 0.6;
    let ang: number;
    if (isSouthForest) {
      ang = rng() * Math.PI + Math.PI / 2; // metade sul (π/2 a 3π/2)
    } else {
      ang = rng() * Math.PI - Math.PI / 2; // metade norte (-π/2 a π/2)
    }
    const dist = rng() * baseR * 0.68;
    const fx = cx + Math.cos(ang) * dist;
    const fy = cy + Math.sin(ang) * dist * 0.85;
    if (!isInsideIsland(fx, fy, 0.92)) continue;
    if (isInSafeZone(fx, fy, 34)) continue;
    // Florestas no norte são ligeiramente menores (não competir com montanhas)
    const sizeBonus = isSouthForest ? 0 : -6;
    forests.push({ x: fx, y: fy, r: 34 + rng() * 20 + sizeBonus });
  }
  // Garante mínimo de 3 florestas
  let forestFallback = 0;
  while (forests.length < 3 && forestFallback < 20) {
    forestFallback++;
    const ang = rng() * Math.PI + Math.PI / 2;
    const dist = rng() * baseR * 0.6;
    const fx = cx + Math.cos(ang) * dist;
    const fy = cy + Math.sin(ang) * dist * 0.85;
    if (!isInsideIsland(fx, fy, 0.92)) continue;
    if (isInSafeZone(fx, fy, 34)) continue;
    forests.push({ x: fx, y: fy, r: 34 + rng() * 20 });
  }

  const result: TerrainObstacles = { mountains, forests };
  _terrainCache.set(key, result);
  return result;
}

// ===== Detalhes de desenho de terreno (massa por massa, pico por pico) =====
// Memoizado por (w, h, seed, season) para não flutuar entre frames.
const _terrainSpecCache = new Map<string, TerrainDrawSpec>();
function getTerrainDrawSpec(w: number, h: number, ranchSeed: number, seasonId: string): TerrainDrawSpec {
  const key = `${w}x${h}x${ranchSeed}x${seasonId}xv12`; // v12 = cadeias de montanhas + florestas espalhadas
  const cached = _terrainSpecCache.get(key);
  if (cached) return cached;
  if (_terrainSpecCache.size > 10) _terrainSpecCache.clear();
  const obs = getTerrainObstacles(w, h, ranchSeed);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const baseR = Math.min(w, h) * ISLAND_BASE_R_FRAC;

  const mountains: MountainDraw[] = obs.mountains.map((m) => ({
    x: m.x,
    y: m.y,
    size: (m.r - 12) * 1.5, // v0.40.7: Montanhas 1.5x (meio termo entre original e 2x)
  }));

  // Florestas como MASSAS (Task 1): 1 entrada por floresta-obstáculo,
  // com paleta baseada no bioma mais próximo + override sazonal.
  const forests: ForestMassDraw[] = [];
  for (const f of obs.forests) {
    // Acha bioma mais próximo para determinar paleta.
    let bestEnv = 'meadow';
    let bestD = Infinity;
    for (const b of COMBAT_BIOMES) {
      const d = Math.hypot(b.mapX * w - f.x, b.mapY * h - f.y);
      if (d < bestD) { bestD = d; bestEnv = b.envType; }
    }
    let palette: TreePalette = 'normal';
    if (bestEnv === 'dark') palette = 'umbra';
    else if (bestEnv === 'sky') palette = 'lux';
    // Tint sazonal override.
    if (seasonId === 'outono') palette = 'autumn';
    else if (seasonId === 'inverno') palette = 'winter';
    else if (seasonId === 'primavera' && palette !== 'umbra') palette = 'spring';
    forests.push({
      x: f.x,
      y: f.y,
      r: f.r,
      palette,
      seed: hashStr(`${Math.round(f.x)}_${Math.round(f.y)}_${ranchSeed}`),
    });
  }
  // Filtra massas que cairiam fora da ilha (centro fora do limite).
  // Task: aumentado de 0.82 para 0.88 para manter mais florestas.
  const filteredForests = forests.filter((f) => Math.hypot(f.x - cx, f.y - cy) < baseR * 0.95);
  const spec: TerrainDrawSpec = { mountains, forests: filteredForests };
  _terrainSpecCache.set(key, spec);
  return spec;
}

// ===== Desenho de montanha (pico triangular com neve) =====
function drawMountain(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  withSnow: boolean,
): void {
  const w = size * 1.4;
  const hgt = size * 1.6;
  ctx.save();
  // Sombra de base (elipse de grounding).
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = '#1a1208';
  ctx.beginPath();
  ctx.ellipse(x + 4, y + 4, w * 0.7, hgt * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Pico: gradiente de rocha marrom-acinzentada.
  const grad = ctx.createLinearGradient(x - w, y, x + w, y);
  grad.addColorStop(0, '#6b5b4a');
  grad.addColorStop(0.6, '#4a3d30');
  grad.addColorStop(1, '#3a2f25');
  ctx.beginPath();
  ctx.moveTo(x, y - hgt);
  ctx.lineTo(x + w, y + hgt * 0.15);
  ctx.lineTo(x - w, y + hgt * 0.15);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  // Sombra na encosta direita.
  ctx.beginPath();
  ctx.moveTo(x, y - hgt);
  ctx.lineTo(x + w, y + hgt * 0.15);
  ctx.lineTo(x + w * 0.2, y + hgt * 0.15);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();
  // Neve no topo (30-40%).
  if (withSnow) {
    const snowH = hgt * 0.38;
    ctx.beginPath();
    ctx.moveTo(x, y - hgt);
    ctx.lineTo(x + snowH * 0.9, y - hgt + snowH);
    ctx.lineTo(x + snowH * 0.25, y - hgt + snowH * 0.85);
    ctx.lineTo(x - snowH * 0.25, y - hgt + snowH * 0.85);
    ctx.lineTo(x - snowH * 0.9, y - hgt + snowH);
    ctx.closePath();
    const snowGrad = ctx.createLinearGradient(x, y - hgt, x, y - hgt + snowH);
    snowGrad.addColorStop(0, '#ffffff');
    snowGrad.addColorStop(1, '#e8eef5');
    ctx.fillStyle = snowGrad;
    ctx.fill();
  }
  ctx.restore();
}

// ===== Árvore miniatura (estilo rancho, poucos detalhes) =====
// Task: substituir florestas laranjas por árvores individuais miniatura.
function drawMiniTree(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  size: number,
  palette: TreePalette,
): void {
  let trunk = '#4a3220';
  let canopy = '#3a6a2a';
  let canopyDark = '#2a4a1a';
  let canopyLight = '#4a7a34';
  if (palette === 'umbra') { canopy = '#3a2a4a'; canopyDark = '#2a1a3a'; canopyLight = '#4a3a5a'; }
  else if (palette === 'autumn') { canopy = '#c75a1a'; canopyDark = '#7a2a0a'; canopyLight = '#e07a2a'; }
  else if (palette === 'winter') { canopy = '#7a8a75'; canopyDark = '#5a6a55'; canopyLight = '#9aaa95'; }
  else if (palette === 'spring') { canopy = '#5a8a35'; canopyDark = '#3a6a25'; canopyLight = '#7a9a55'; }
  // Sombra
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(x, y + 1, size * 0.6, size * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  // Tronco
  ctx.fillStyle = trunk;
  ctx.fillRect(x - size * 0.1, y - size * 0.3, size * 0.2, size * 0.3);
  // Copa (3 círculos sobrepostos)
  ctx.fillStyle = canopyDark;
  ctx.beginPath();
  ctx.arc(x - size * 0.25, y - size * 0.5, size * 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + size * 0.25, y - size * 0.5, size * 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y - size * 0.7, size * 0.4, 0, Math.PI * 2);
  ctx.fill();
  // Highlight
  ctx.fillStyle = canopyLight;
  ctx.beginPath();
  ctx.arc(x - size * 0.15, y - size * 0.65, size * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

// ===== Desenho de MASSA de floresta (LEGADO — substituído por árvores miniatura) =====
// Task 1: florestas agora são massas grandes (3-4) em vez de clusters de
// árvores individuais. Cada massa = polígono irregular verde com gradiente
// + textura de copas (pequenos bumps escuros + highlights) + variantes
// sazonais (outono = laranja/vermelho, inverno = neve, primavera = rosas).
function drawForestMass(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  palette: TreePalette,
  seed: number,
): void {
  let canopy = '#2d4a1a';
  let canopy2 = '#1a3a12';
  let canopyEdge = '#3d5a25';
  if (palette === 'umbra') { canopy = '#2a1a3a'; canopy2 = '#1a0a2a'; canopyEdge = '#3a2a4a'; }
  else if (palette === 'lux') { canopy = '#3a6a4a'; canopy2 = '#1a4a3a'; canopyEdge = '#5a8a6a'; }
  else if (palette === 'autumn') { canopy = '#c75a1a'; canopy2 = '#7a2a0a'; canopyEdge = '#e07a2a'; }
  else if (palette === 'winter') { canopy = '#5a6a55'; canopy2 = '#3a4a35'; canopyEdge = '#8a9a85'; }
  else if (palette === 'spring') { canopy = '#3d6a25'; canopy2 = '#1a3a12'; canopyEdge = '#5a8a35'; }
  const rng = mulberry32(seed || 1);
  ctx.save();
  // Sombra de base (elipse de grounding).
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = '#0a0805';
  ctx.beginPath();
  ctx.ellipse(x + 3, y + r * 0.5, r * 0.95, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Polígono orgânico (forma irregular do blob florestal).
  const N = 14;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < N; i++) {
    const angle = (i / N) * Math.PI * 2;
    const variation = 0.82 + rng() * 0.36; // 0.82..1.18
    const rad = r * variation;
    pts.push({
      x: x + Math.cos(angle) * rad,
      y: y + Math.sin(angle) * rad * 0.78,
    });
  }
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const mx = (prev.x + curr.x) / 2;
    const my = (prev.y + curr.y) / 2;
    ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
  }
  ctx.closePath();
  const grad = ctx.createRadialGradient(x, y - r * 0.25, 2, x, y, r);
  grad.addColorStop(0, canopyEdge);
  grad.addColorStop(0.55, canopy);
  grad.addColorStop(1, canopy2);
  ctx.fillStyle = grad;
  ctx.fill();
  // Borda sutil mais escura.
  ctx.strokeStyle = hexToRgba(canopy2, 0.7);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Textura de copas: bumps (círculos) escuros + highlights sobre a massa.
  const dots = Math.floor(r * 1.4);
  for (let i = 0; i < dots; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = rng() * r * 0.82;
    const dx = x + Math.cos(ang) * dist;
    const dy = y + Math.sin(ang) * dist * 0.78;
    const sz = 2 + rng() * 3.2;
    // Sombra da copa (mais escura).
    ctx.fillStyle = hexToRgba(canopy2, 0.7);
    ctx.beginPath();
    ctx.arc(dx + 0.6, dy + 0.6, sz, 0, Math.PI * 2);
    ctx.fill();
    // Copa em si (cor média).
    ctx.fillStyle = hexToRgba(canopy, 0.85);
    ctx.beginPath();
    ctx.arc(dx, dy, sz, 0, Math.PI * 2);
    ctx.fill();
    // Highlight superior (cor de borda).
    ctx.fillStyle = hexToRgba(canopyEdge, 0.6);
    ctx.beginPath();
    ctx.arc(dx - sz * 0.3, dy - sz * 0.3, sz * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  // Variantes sazonais — sobreposição de dots coloridos.
  if (palette === 'spring') {
    // Flores rosas scattered.
    for (let i = 0; i < Math.floor(r * 0.8); i++) {
      const ang = rng() * Math.PI * 2;
      const dist = rng() * r * 0.82;
      const dx = x + Math.cos(ang) * dist;
      const dy = y + Math.sin(ang) * dist * 0.78;
      ctx.fillStyle = '#f5a8c0';
      ctx.beginPath();
      ctx.arc(dx, dy, 1.2 + rng() * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (palette === 'winter') {
    // Patches de neve no topo da massa (metade superior).
    for (let i = 0; i < Math.floor(r * 0.5); i++) {
      const ang = Math.PI + rng() * Math.PI; // top half (π..2π = acima do centro)
      const dist = rng() * r * 0.7;
      const dx = x + Math.cos(ang) * dist;
      const dy = y + Math.sin(ang) * dist * 0.78 - r * 0.2;
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.arc(dx, dy, 1.5 + rng() * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (palette === 'autumn') {
    // Variação laranja/vermelho scattered.
    const autumnColors = ['#e07a2a', '#c75a1a', '#a03010', '#f0a040'];
    for (let i = 0; i < Math.floor(r * 0.6); i++) {
      const ang = rng() * Math.PI * 2;
      const dist = rng() * r * 0.82;
      const dx = x + Math.cos(ang) * dist;
      const dy = y + Math.sin(ang) * dist * 0.78;
      ctx.fillStyle = autumnColors[Math.floor(rng() * autumnColors.length)];
      ctx.beginPath();
      ctx.arc(dx, dy, 1.5 + rng() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ===== Desenho de MINI-ILHA (no oceano, abriga portal elemental) =====
// Task 1: pequena massa de terra no oceano (praia + grama), mesmo estilo
// visual da ilha principal mas em escala reduzida. Raio 38 (1 portal) ou
// 55 (2+ portais fundidos).
function drawMiniIsland(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  seed: number,
): void {
  const rng = mulberry32(seed || 1);
  ctx.save();
  // Sombra subaquática.
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.ellipse(cx + 3, cy + r * 0.4 + 4, r * 0.95, r * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Linha do costa orgânica.
  const N = 18;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < N; i++) {
    const angle = (i / N) * Math.PI * 2;
    const variation = 0.82 + rng() * 0.36;
    const rad = r * variation;
    pts.push({
      x: cx + Math.cos(angle) * rad,
      y: cy + Math.sin(angle) * rad * 0.85,
    });
  }
  // Praia (anel arenoso).
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const mx = (prev.x + curr.x) / 2;
    const my = (prev.y + curr.y) / 2;
    ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
  }
  ctx.closePath();
  ctx.fillStyle = '#e8d8a8';
  ctx.fill();
  // Interior (grama) — versão menor (mesma forma, escalada p/ o centro).
  const innerScale = 0.78;
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const ix = cx + (p.x - cx) * innerScale;
    const iy = cy + (p.y - cy) * innerScale;
    if (i === 0) ctx.moveTo(ix, iy);
    else {
      const prev = pts[i - 1];
      const pix = cx + (prev.x - cx) * innerScale;
      const piy = cy + (prev.y - cy) * innerScale;
      const mx = (pix + ix) / 2;
      const my = (piy + iy) / 2;
      ctx.quadraticCurveTo(pix, piy, mx, my);
    }
  }
  ctx.closePath();
  const grassGrad = ctx.createRadialGradient(cx, cy - 2, 2, cx, cy, r * 0.9);
  grassGrad.addColorStop(0, '#4a7c2a');
  grassGrad.addColorStop(0.7, '#3a6420');
  grassGrad.addColorStop(1, '#2a4a18');
  ctx.fillStyle = grassGrad;
  ctx.fill();
  ctx.restore();
}

// ===== Estrada curva (terra + linha tracejada animada) =====
// Evita atravessar montanhas quando possível (empurra waypoints para fora).
// `animated` controla o marching-ants da linha tracejada central: true para
// estradas ativas de rota (animadas), false para estradas permanentes entre
// locais (ranch↔cidade, cidade↔coliseu) — estáticas, sem marching ants.
function drawCurvedRoad(
  ctx: CanvasRenderingContext2D,
  ax: number, ay: number,
  bx: number, by: number,
  seedStr: string,
  obstacles: TerrainObstacles,
  t: number,
  dashColor: string,
  baseColor: string,
  animated = true,
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len; // perpendicular
  const ny = dx / len;
  const rng = mulberry32(hashStr(seedStr));
  // Curvatura variável por seed (cada estrada tem personalidade própria).
  const curveAmt = (rng() - 0.5) * 2 * Math.min(80, len * 0.28);
  const t1 = 0.30 + rng() * 0.12;
  const t2 = 0.60 + rng() * 0.12;
  const c1x = ax + dx * t1 + nx * curveAmt;
  const c1y = ay + dy * t1 + ny * curveAmt;
  const c2x = ax + dx * t2 - nx * curveAmt * 0.6;
  const c2y = ay + dy * t2 - ny * curveAmt * 0.6;
  // Amostra N pontos ao longo da curva.
  const N = 12;
  const samples: { x: number; y: number }[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    samples.push(cubicBezierPoint(ax, ay, c1x, c1y, c2x, c2y, bx, by, u));
  }
  // Empurra samples que caem dentro de montanhas para fora (raio no-build + margem).
  const adjusted = samples.map((s) => {
    let px = s.x;
    let py = s.y;
    for (const m of obstacles.mountains) {
      const mdx = px - m.x;
      const mdy = py - m.y;
      const d = Math.hypot(mdx, mdy) || 0.001;
      if (d < m.r) {
        const ang = Math.atan2(mdy, mdx);
        px = m.x + Math.cos(ang) * (m.r + 4);
        py = m.y + Math.sin(ang) * (m.r + 4);
      }
    }
    return { x: px, y: py };
  });
  // Verifica se ainda há amostra dentro de montanha (rota totalmente bloqueada).
  // Se sim, usa a curva original — satisfaz "evitar cruzar a menos que não tenha
  // outra rota válida".
  const stillBlocked = adjusted.some((s) =>
    obstacles.mountains.some((m) => Math.hypot(s.x - m.x, s.y - m.y) < m.r * 0.9),
  );
  const pathPts = stillBlocked ? samples : adjusted;

  ctx.save();
  // Borda escura (contorno da estrada).
  ctx.strokeStyle = '#3a2a1a';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.28;
  catmullRomPath(ctx, pathPts);
  ctx.stroke();
  // Base de terra (estrada larga).
  ctx.strokeStyle = baseColor;
  ctx.lineWidth = 7;
  ctx.globalAlpha = 0.55;
  catmullRomPath(ctx, pathPts);
  ctx.stroke();
  // Linha tracejada central animada (marching ants) — desativada p/ estradas
  // permanentes (ranch↔cidade, cidade↔coliseu): traço estático.
  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = dashColor;
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 7]);
  ctx.lineDashOffset = animated ? -(t * 18) % 12 : 0;
  catmullRomPath(ctx, pathPts);
  ctx.stroke();
  ctx.restore();
}

// ===== Rota marítima mágica (linha pontilhada glowing sobre o oceano) =====
// Task 1: rotas elementais agora estão em mini-ilhas no oceano. A "estrada"
// entre o rancho e a mini-ilha é uma rota marítima mágica: glow pulsante
// na cor do elemento + pontos animados (marching dots) que viajam sobre a água.
// Não faz avoidance de montanhas (a rota passa pelo oceano).
function drawSeaRoute(
  ctx: CanvasRenderingContext2D,
  ax: number, ay: number,
  bx: number, by: number,
  seedStr: string,
  t: number,
  elColor: string,
  elColor2: string,
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const rng = mulberry32(hashStr(seedStr));
  const curveAmt = (rng() - 0.5) * 2 * Math.min(70, len * 0.22);
  const t1 = 0.30 + rng() * 0.12;
  const t2 = 0.60 + rng() * 0.12;
  const c1x = ax + dx * t1 + nx * curveAmt;
  const c1y = ay + dy * t1 + ny * curveAmt;
  const c2x = ax + dx * t2 - nx * curveAmt * 0.6;
  const c2y = ay + dy * t2 - ny * curveAmt * 0.6;
  const N = 14;
  const pathPts: { x: number; y: number }[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    pathPts.push(cubicBezierPoint(ax, ay, c1x, c1y, c2x, c2y, bx, by, u));
  }
  ctx.save();
  // Glow externo (largo, low alpha, cor do elemento).
  ctx.strokeStyle = hexToRgba(elColor, 0.18);
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  catmullRomPath(ctx, pathPts);
  ctx.stroke();
  // Glow médio (cor do elemento, mais saturado).
  ctx.strokeStyle = hexToRgba(elColor2, 0.28);
  ctx.lineWidth = 4;
  catmullRomPath(ctx, pathPts);
  ctx.stroke();
  // Pontilhado mágico animado (marching dots).
  ctx.strokeStyle = hexToRgba(elColor, 0.9);
  ctx.lineWidth = 2.5;
  ctx.setLineDash([2, 10]);
  ctx.lineDashOffset = -(t * 22) % 12;
  catmullRomPath(ctx, pathPts);
  ctx.stroke();
  // Pequenas partículas mágicas ao longo da rota (piscam com t).
  const particleCount = Math.floor(len / 40);
  for (let i = 0; i < particleCount; i++) {
    const u = (i + 0.5) / particleCount;
    const pt = cubicBezierPoint(ax, ay, c1x, c1y, c2x, c2y, bx, by, u);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3 + i * 0.7);
    ctx.fillStyle = hexToRgba(elColor2, 0.5 + pulse * 0.4);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.5 + pulse * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ===== Emblemas desenhados (sem emoji) =====
function drawHouseEmblem(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const w = r * 0.7;
  const hgt = r * 0.6;
  // Telhado.
  ctx.fillStyle = '#7a4a2a';
  ctx.beginPath();
  ctx.moveTo(x, y - hgt * 0.9);
  ctx.lineTo(x + w, y - hgt * 0.2);
  ctx.lineTo(x - w, y - hgt * 0.2);
  ctx.closePath();
  ctx.fill();
  // Corpo.
  ctx.fillStyle = '#a07a4a';
  ctx.fillRect(x - w * 0.7, y - hgt * 0.2, w * 1.4, hgt * 0.95);
  // Porta.
  ctx.fillStyle = '#3a2a1a';
  ctx.fillRect(x - w * 0.18, y + hgt * 0.15, w * 0.36, hgt * 0.6);
  // Janela.
  ctx.fillStyle = '#d4e8b0';
  ctx.fillRect(x + w * 0.25, y + hgt * 0.05, w * 0.25, hgt * 0.25);
}

function drawCastleEmblem(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const w = r * 0.55;
  const hgt = r * 0.85;
  ctx.fillStyle = '#5a7a9a';
  // Torre central (mais alta).
  ctx.fillRect(x - w * 0.4, y - hgt * 0.5, w * 0.8, hgt);
  // Torres laterais.
  ctx.fillRect(x - w * 1.3, y - hgt * 0.25, w * 0.7, hgt * 0.75);
  ctx.fillRect(x + w * 0.6, y - hgt * 0.25, w * 0.7, hgt * 0.75);
  // Ameias (blocos no topo).
  ctx.fillStyle = '#3a5a7a';
  ctx.fillRect(x - w * 0.4, y - hgt * 0.6, w * 0.18, hgt * 0.15);
  ctx.fillRect(x - w * 0.05, y - hgt * 0.6, w * 0.18, hgt * 0.15);
  ctx.fillRect(x + w * 0.22, y - hgt * 0.6, w * 0.18, hgt * 0.15);
  // Mastro + bandeira.
  ctx.fillStyle = '#e74c3c';
  ctx.fillRect(x - w * 0.02, y - hgt * 0.85, w * 0.04, hgt * 0.25);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.02, y - hgt * 0.85);
  ctx.lineTo(x + w * 0.3, y - hgt * 0.75);
  ctx.lineTo(x + w * 0.02, y - hgt * 0.65);
  ctx.closePath();
  ctx.fill();
}

function drawColiseumEmblem(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const w = r * 1.1;
  const hgt = r * 0.65;
  // Base elipsoidal.
  ctx.fillStyle = '#daa520';
  ctx.beginPath();
  ctx.ellipse(x, y + hgt * 0.3, w, hgt * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Corpo principal.
  ctx.fillStyle = '#c89020';
  ctx.fillRect(x - w, y - hgt * 0.4, w * 2, hgt * 0.7);
  // Arcos.
  ctx.fillStyle = '#0f0b07';
  for (let i = -2; i <= 2; i++) {
    const ax = x + i * w * 0.35;
    ctx.beginPath();
    ctx.ellipse(ax, y + hgt * 0.05, w * 0.12, hgt * 0.35, 0, 0, Math.PI);
    ctx.fill();
  }
  // Cornija superior.
  ctx.fillStyle = '#a07020';
  ctx.fillRect(x - w, y - hgt * 0.5, w * 2, hgt * 0.12);
}

// ===== Badge de localização circular com emblema + label =====
function drawBadgeLocation(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  color: string,
  label: string,
  kind: 'ranch' | 'city' | 'coliseum',
  t: number,
): void {
  // Task: badges transparentes (sem fundo escuro) — só emblema + label.
  const r = 14;
  ctx.save();
  // Task: badge transparente — sem fundo escuro, só halo + emblema + label.
  // Drop shadow abaixo.
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.ellipse(x + 2, y + r + 4, r * 0.8, r * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Halo estático (sem pulse).
  const glow = ctx.createRadialGradient(x, y, 4, x, y, r + 12);
  glow.addColorStop(0, hexToRgba(color, 0.45));
  glow.addColorStop(1, hexToRgba(color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r + 12, 0, Math.PI * 2);
  ctx.fill();
  // v0.40.10: fundo preto semi-transparente para dar destaque ao ícone do local.
  //   Não altera a borda (anel traçado abaixo) nem o halo de brilho acima — só
  //   preenche o interior do círculo para o ícone não se perder sobre o terreno.
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  // Anel fino (sem preenchimento escuro — transparente).
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  // Emblema (clipado dentro do círculo).
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r - 6, 0, Math.PI * 2);
  ctx.clip();
  if (kind === 'ranch') drawHouseEmblem(ctx, x, y, r);
  else if (kind === 'city') drawCastleEmblem(ctx, x, y, r);
  else drawColiseumEmblem(ctx, x, y, r);
  ctx.restore();
  // Label BENEATH com sombra p/ legibilidade.
  ctx.font = 'bold 11px Cinzel, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.fillText(label, x + 1, y + r + 9);
  ctx.fillStyle = color;
  ctx.fillText(label, x, y + r + 8);
  ctx.restore();
}

// ===== Portal dimensional elemental =====
function drawElementalPortal(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  t: number,
  el: { color: string; color2: string; name: string },
): void {
  ctx.save();
  const pulse = 1 + Math.sin(t * 3) * 0.18;
  const r = 16 * pulse;
  // Glow externo pulsante.
  const glow = ctx.createRadialGradient(x, y, 2, x, y, r + 22);
  glow.addColorStop(0, hexToRgba(el.color, 0.7));
  glow.addColorStop(0.5, hexToRgba(el.color2, 0.35));
  glow.addColorStop(1, hexToRgba(el.color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r + 22, 0, Math.PI * 2);
  ctx.fill();
  // Portal (ellipse vertical — doorway) com gradiente tipo túnel.
  const pg = ctx.createRadialGradient(x, y, 1, x, y, r);
  pg.addColorStop(0, hexToRgba(el.color2, 0.9));
  pg.addColorStop(0.5, hexToRgba(el.color, 0.5));
  pg.addColorStop(1, '#0f0b07');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.7, r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = el.color;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Espiral logarítmica girando (r = a * exp(b * theta)).
  ctx.strokeStyle = hexToRgba(el.color2, 0.85);
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  const b = 0.18;
  let first = true;
  for (let a = 0; a < Math.PI * 5; a += 0.12) {
    const rr = 1.2 * Math.exp(b * a);
    if (rr > r * 0.65) break;
    const px = x + Math.cos(a + t * 2.2) * rr;
    const py = y + Math.sin(a + t * 2.2) * rr * 1.15;
    if (first) { ctx.moveTo(px, py); first = false; }
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  // Vórtice de partículas orbitando.
  ctx.fillStyle = el.color;
  for (let i = 0; i < 7; i++) {
    const baseA = (i / 7) * Math.PI * 2;
    const orbitT = t * 2 + baseA;
    const pr = r * 0.55 + Math.sin(t * 4 + i) * 4;
    const px = x + Math.cos(orbitT) * pr;
    const py = y + Math.sin(orbitT) * pr * 1.15;
    ctx.beginPath();
    ctx.arc(px, py, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Runa central (losango).
  ctx.fillStyle = el.color2;
  ctx.beginPath();
  ctx.moveTo(x, y - 4);
  ctx.lineTo(x + 3, y);
  ctx.lineTo(x, y + 4);
  ctx.lineTo(x - 3, y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fff8dc';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();
}

// ===== Borda de pergaminho =====
function drawParchmentBorder(ctx: CanvasRenderingContext2D, w: number, h: number, ranchSeed: number): void {
  const inset = 12;
  ctx.save();
  // Frame externo (gradiente pergaminho).
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#d4b896');
  grad.addColorStop(0.5, '#a08866');
  grad.addColorStop(1, '#7a6248');
  ctx.strokeStyle = grad;
  ctx.lineWidth = inset;
  ctx.lineJoin = 'round';
  const r = 8; // raio de canto arredondado
  const x0 = inset / 2;
  const y0 = inset / 2;
  const x1 = w - inset / 2;
  const y1 = h - inset / 2;
  ctx.beginPath();
  ctx.moveTo(x0 + r, y0);
  ctx.lineTo(x1 - r, y0);
  ctx.arcTo(x1, y0, x1, y0 + r, r);
  ctx.lineTo(x1, y1 - r);
  ctx.arcTo(x1, y1, x1 - r, y1, r);
  ctx.lineTo(x0 + r, y1);
  ctx.arcTo(x0, y1, x0, y1 - r, r);
  ctx.lineTo(x0, y0 + r);
  ctx.arcTo(x0, y0, x0 + r, y0, r);
  ctx.closePath();
  ctx.stroke();
  // Borda interna escura p/ definição.
  ctx.strokeStyle = '#5a4a3a';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  const xi = inset + 1;
  ctx.moveTo(xi + r, xi);
  ctx.lineTo(w - xi - r, xi);
  ctx.arcTo(w - xi, xi, w - xi, xi + r, r);
  ctx.lineTo(w - xi, h - xi - r);
  ctx.arcTo(w - xi, h - xi, w - xi - r, h - xi, r);
  ctx.lineTo(xi + r, h - xi);
  ctx.arcTo(xi, h - xi, xi, h - xi - r, r);
  ctx.lineTo(xi, xi + r);
  ctx.arcTo(xi, xi, xi + r, xi, r);
  ctx.closePath();
  ctx.stroke();
  // Sardas (speckles) determinísticas pela seed — aspecto gasto.
  const rng = mulberry32((ranchSeed || 1) ^ 0xa5a5a5);
  ctx.fillStyle = 'rgba(60,40,20,0.35)';
  for (let i = 0; i < 60; i++) {
    const edge = Math.floor(rng() * 4);
    let px = 0, py = 0;
    if (edge === 0) { px = rng() * w; py = rng() * inset; }
    else if (edge === 1) { px = rng() * w; py = h - inset + rng() * inset; }
    else if (edge === 2) { px = rng() * inset; py = rng() * h; }
    else { px = w - inset + rng() * inset; py = rng() * h; }
    ctx.beginPath();
    ctx.arc(px, py, 0.7 + rng() * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ===== Vida marinha (baleias/golfinhos) =====
function drawOceanLife(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, ranchSeed: number): void {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const baseR = Math.min(w, h) * ISLAND_BASE_R_FRAC;
  const rng = mulberry32((ranchSeed || 1) ^ 0xdeadbeef);
  // 2 silhuetas — uma esquerda-baixo, outra direita-cima.
  const specs = [
    { x: (0.08 + rng() * 0.06) * w, y: (0.84 + rng() * 0.06) * h, base: 0, dir: 1 },
    { x: (0.88 + rng() * 0.04) * w, y: (0.12 + rng() * 0.06) * h, base: 1, dir: -1 },
  ];
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = '#081522';
  for (const s of specs) {
    const bob = Math.sin(t * 0.6 + s.base * 2) * 4;
    const swim = Math.sin(t * 0.3 + s.base) * 12;
    const x = s.x + swim * s.dir;
    const y = s.y + bob;
    // Não desenha se estiver sobre a ilha.
    if (Math.hypot(x - cx, y - cy) < baseR + 28) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s.dir * 1.2, 1.2);
    // Corpo (golfinho/baleia pequeno).
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.quadraticCurveTo(-8, -6, 4, -3);
    ctx.quadraticCurveTo(12, -1, 14, 0);
    ctx.quadraticCurveTo(12, 1, 4, 3);
    ctx.quadraticCurveTo(-8, 6, -14, 0);
    ctx.fill();
    // Cauda.
    ctx.beginPath();
    ctx.moveTo(-12, -1);
    ctx.lineTo(-18, -5);
    ctx.lineTo(-16, 0);
    ctx.lineTo(-18, 5);
    ctx.lineTo(-12, 1);
    ctx.closePath();
    ctx.fill();
    // Brilho de agua (jato de baleia — ponto claro acima do corpo).
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#7ec8e3';
    ctx.beginPath();
    ctx.arc(2, -7, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#081522';
    ctx.restore();
  }
  ctx.restore();
}

// ===== Bússola REMOVIDA (Task 1, feedback #6: "Remover bussola") =====
// A função `drawCompassRose` foi removida do mapa-mundi. Nenhuma bússola
// é desenhada — o usuário pediu para remover inteiramente.

// ===== Características específicas de cada bioma (dentro da região) =====
// Cada bioma tem objetos próprios: vulcões+lava, geleiras+lagos, trigo, etc.
function drawBiomeFeatures(
  ctx: CanvasRenderingContext2D,
  biomeId: string,
  envType: string,
  cx: number, cy: number, r: number,
  rng: () => number,
  t: number,
): void {
  // Task: aumentado — features bioma maiores (era 0.85, agora 1.0 para usar toda a região)
  const half = r * 1.0;
  switch (biomeId) {
    case 'volcano':
    case 'ember_wastes': {
      // Vulcões (cones com cratera) + rios de lava
      // 2-3 cones vulcânicos — MAIORES
      for (let i = 0; i < 3; i++) {
        const vx = cx + (rng() - 0.5) * half;
        const vy = cy + (rng() - 0.5) * half * 0.7;
        const vsz = 14 + rng() * 10; // era 8-14, agora 14-24
        // Cone (triângulo)
        ctx.fillStyle = '#3a1a0a';
        ctx.beginPath();
        ctx.moveTo(vx - vsz, vy + vsz * 0.5);
        ctx.lineTo(vx, vy - vsz);
        ctx.lineTo(vx + vsz, vy + vsz * 0.5);
        ctx.closePath();
        ctx.fill();
        // Cratera com brilho de lava
        ctx.fillStyle = `rgba(255, 80, 0, ${0.7 + Math.sin(t * 2 + i) * 0.2})`;
        ctx.beginPath();
        ctx.ellipse(vx, vy - vsz * 0.85, vsz * 0.3, vsz * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Rios de lava (linhas sinuosas)
      ctx.strokeStyle = `rgba(255, 60, 0, 0.6)`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        const sx = cx + (rng() - 0.5) * half;
        const sy = cy - half * 0.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        for (let s = 0; s < 4; s++) {
          const lx = sx + (rng() - 0.5) * 20;
          const ly = sy + s * (half * 0.25);
          ctx.lineTo(lx, ly);
        }
        ctx.stroke();
      }
      // Brasas (pontos brilhantes)
      for (let i = 0; i < 8; i++) {
        const px = cx + (rng() - 0.5) * half;
        const py = cy + (rng() - 0.5) * half;
        ctx.fillStyle = `rgba(255, 140, 0, ${0.4 + Math.sin(t * 3 + i) * 0.3})`;
        ctx.beginPath();
        ctx.arc(px, py, 1.5 + rng() * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'frozen_tundra': {
      // Geleiras (blocos de gelo azul) + lagos congelados
      // 3-4 geleiras (blocos irregulares azul-claro)
      for (let i = 0; i < 4; i++) {
        const gx = cx + (rng() - 0.5) * half;
        const gy = cy + (rng() - 0.5) * half * 0.7;
        const gsz = 6 + rng() * 5;
        ctx.fillStyle = 'rgba(200, 230, 255, 0.7)';
        ctx.beginPath();
        const pts = 5;
        for (let p = 0; p < pts; p++) {
          const a = (p / pts) * Math.PI * 2;
          const rr = gsz * (0.7 + rng() * 0.4);
          const px = gx + Math.cos(a) * rr;
          const py = gy + Math.sin(a) * rr;
          if (p === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        // highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.beginPath();
        ctx.arc(gx - gsz * 0.3, gy - gsz * 0.3, gsz * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      // Lago congelado (elipse grande azul-claro com rachaduras)
      const lx = cx + (rng() - 0.5) * half * 0.5;
      const ly = cy + half * 0.3;
      const lr = half * 0.35;
      ctx.fillStyle = 'rgba(150, 200, 240, 0.5)';
      ctx.beginPath();
      ctx.ellipse(lx, ly, lr, lr * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      // Rachaduras no gelo
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.lineWidth = 0.8;
      for (let i = 0; i < 4; i++) {
        const a = rng() * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx + Math.cos(a) * lr * 0.8, ly + Math.sin(a) * lr * 0.5);
        ctx.stroke();
      }
      break;
    }
    case 'golden_plains':
    case 'central_crossroads': {
      // Campos de trigo (linhas que balançam)
      ctx.strokeStyle = 'rgba(200, 170, 60, 0.7)';
      ctx.lineWidth = 1;
      for (let row = 0; row < 8; row++) {
        const ry = cy - half * 0.6 + row * (half * 0.18);
        for (let col = 0; col < 12; col++) {
          const cx2 = cx - half * 0.7 + col * (half * 0.13) + (rng() - 0.5) * 4;
          const sway = Math.sin(t * 1.5 + row * 0.5 + col * 0.3) * 2;
          ctx.beginPath();
          ctx.moveTo(cx2, ry + 8);
          ctx.lineTo(cx2 + sway, ry);
          ctx.stroke();
          // Espiga (ponto dourado no topo)
          ctx.fillStyle = 'rgba(230, 200, 80, 0.8)';
          ctx.beginPath();
          ctx.arc(cx2 + sway, ry - 1, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'shadowwood': {
      // Árvores retorcidas escuras + neblina
      for (let i = 0; i < 5; i++) {
        const tx = cx + (rng() - 0.5) * half;
        const ty = cy + (rng() - 0.5) * half * 0.7;
        // Tronco retorcido
        ctx.strokeStyle = '#1a0a1a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tx, ty + 8);
        ctx.quadraticCurveTo(tx + (rng() - 0.5) * 6, ty, tx + (rng() - 0.5) * 4, ty - 8);
        ctx.stroke();
        // Copa escura (3 círculos pequenos sobrepostos)
        ctx.fillStyle = '#2a1530';
        ctx.beginPath(); ctx.arc(tx - 3, ty - 10, 4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(tx + 3, ty - 10, 4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(tx, ty - 13, 5, 0, Math.PI * 2); ctx.fill();
      }
      // Neblina (patches semi-transparentes que se movem)
      for (let i = 0; i < 6; i++) {
        const fx = cx + (rng() - 0.5) * half + Math.sin(t * 0.3 + i) * 4;
        const fy = cy + (rng() - 0.5) * half * 0.8;
        ctx.fillStyle = `rgba(80, 60, 100, ${0.15 + Math.sin(t + i) * 0.05})`;
        ctx.beginPath();
        ctx.ellipse(fx, fy, 8 + rng() * 6, 4 + rng() * 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'sunken_marsh': {
      // Árvores secas + lodo (poças)
      for (let i = 0; i < 4; i++) {
        const tx = cx + (rng() - 0.5) * half;
        const ty = cy + (rng() - 0.5) * half * 0.7;
        // Tronco seco (sem copa, apenas galhos)
        ctx.strokeStyle = '#3a2a10';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx, ty + 6);
        ctx.lineTo(tx, ty - 8);
        // 2 galhos
        ctx.moveTo(tx, ty - 4);
        ctx.lineTo(tx - 4, ty - 8);
        ctx.moveTo(tx, ty - 4);
        ctx.lineTo(tx + 4, ty - 8);
        ctx.stroke();
      }
      // Poças de lodo (elipses verde-amarromadas)
      for (let i = 0; i < 5; i++) {
        const px = cx + (rng() - 0.5) * half;
        const py = cy + (rng() - 0.5) * half * 0.6;
        const pr = 4 + rng() * 5;
        ctx.fillStyle = 'rgba(60, 80, 40, 0.5)';
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        // Brilho da água parada
        ctx.fillStyle = 'rgba(120, 150, 80, 0.3)';
        ctx.beginPath();
        ctx.ellipse(px - pr * 0.2, py - pr * 0.15, pr * 0.4, pr * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'crystalline_peaks':
    case 'stormy_cliffs': {
      // Cristais cintilantes + rajadas de vento
      // 4-5 cristais (diamantes)
      for (let i = 0; i < 5; i++) {
        const x = cx + (rng() - 0.5) * half;
        const y = cy + (rng() - 0.5) * half * 0.7;
        const sz = 3 + rng() * 4;
        const shimmer = 0.5 + Math.sin(t * 2 + i) * 0.3;
        ctx.fillStyle = `rgba(200, 220, 255, ${shimmer})`;
        ctx.beginPath();
        ctx.moveTo(x, y - sz);
        ctx.lineTo(x + sz * 0.5, y);
        ctx.lineTo(x, y + sz);
        ctx.lineTo(x - sz * 0.5, y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      // Rajadas de vento (linhas curvas animadas)
      ctx.strokeStyle = 'rgba(200, 220, 240, 0.3)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        const wy = cy - half * 0.3 + i * (half * 0.25);
        const offset = Math.sin(t * 1.5 + i) * 6;
        ctx.beginPath();
        ctx.moveTo(cx - half * 0.6 + offset, wy);
        ctx.quadraticCurveTo(cx + offset * 0.5, wy - 3, cx + half * 0.6 + offset, wy);
        ctx.stroke();
      }
      break;
    }
    case 'forgotten_realm_area': {
      // Ruínas antigas (blocos de pedra) + orbs de luz/sombra
      // 3-4 blocos de ruína
      for (let i = 0; i < 4; i++) {
        const rx = cx + (rng() - 0.5) * half;
        const ry = cy + (rng() - 0.5) * half * 0.6;
        const rsz = 5 + rng() * 4;
        ctx.fillStyle = 'rgba(80, 70, 90, 0.7)';
        ctx.fillRect(rx - rsz / 2, ry - rsz / 2, rsz, rsz);
        ctx.strokeStyle = 'rgba(120, 100, 140, 0.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(rx - rsz / 2, ry - rsz / 2, rsz, rsz);
      }
      // Orbs de luz/sombra (pulsantes)
      for (let i = 0; i < 3; i++) {
        const ox = cx + (rng() - 0.5) * half * 0.7;
        const oy = cy + (rng() - 0.5) * half * 0.5;
        const pulse = 0.4 + Math.sin(t * 2 + i * 1.5) * 0.3;
        ctx.fillStyle = i % 2 === 0
          ? `rgba(255, 240, 200, ${pulse})`
          : `rgba(100, 60, 120, ${pulse})`;
        ctx.beginPath();
        ctx.arc(ox, oy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    default: {
      // Padrão: pontos texturizados genéricos
      ctx.fillStyle = 'rgba(200, 200, 180, 0.5)';
      for (let i = 0; i < 12; i++) {
        const ang = rng() * Math.PI * 2;
        const rr = rng() * r * 0.85;
        const dx = cx + Math.cos(ang) * rr;
        const dy = cy + Math.sin(ang) * rr * 0.9;
        const sz = 1.5 + rng() * 2.5;
        ctx.beginPath();
        ctx.arc(dx, dy, sz, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

// ===== Função principal de desenho do mapa-mundi =====
// Chamada a cada frame por startMapAnim em RunaRancher.tsx.

// ----------------------------------------------------------------------------
// v13: Poisson Disk Sampling (Bridson, 2007) — "Fast Poisson Disk Sampling"
// em 2D. Gera pontos distribuídos de forma que a distância entre qualquer par
// seja >= r (raio mínimo), preenchendo a região sem deixar grandes vazios.
// Muito melhor que gaussiana/clusters para distribuição natural de árvores:
// garante espaçamento uniforme sem sensação de grade ou aglomerados artificiais.
//
// Algoritmo: mantém uma grid de background (cellSize = r/√2) para acelerar
// a verificação de vizinhos. Active list de pontos candidatos; a cada iteração
// pega um ponto aleatório da active list e tenta gerar k (30) candidatos num
// anel [r, 2r] ao redor. Se algum candidato for válido (longe de todos os
// pontos vizinhos na grid), adiciona à amostra e à active list.
// ----------------------------------------------------------------------------
function poissonDiskSample(
  rng: () => number,
  region: { minX: number; maxX: number; minY: number; maxY: number },
  minDist: number,
  maxPoints: number,
  isInside: (x: number, y: number) => boolean,
  seedPoints?: { x: number; y: number }[],
): { x: number; y: number }[] {
  const result: { x: number; y: number }[] = [];
  const active: { x: number; y: number }[] = [];
  // Grid de background: cellSize = minDist / √2 (garante no máximo 1 ponto por célula).
  const cellSize = minDist / Math.SQRT2;
  const gridW = Math.ceil((region.maxX - region.minX) / cellSize);
  const gridH = Math.ceil((region.maxY - region.minY) / cellSize);
  const grid: (number | null)[][] = Array.from({ length: gridH }, () =>
    Array.from({ length: gridW }, () => null as number | null),
  );
  // Helper: converte coords do mundo para índices da grid.
  const toCell = (x: number, y: number) => ({
    gx: Math.floor((x - region.minX) / cellSize),
    gy: Math.floor((y - region.minY) / cellSize),
  });
  // Helper: verifica se um candidato é válido (distante >= minDist de todos os vizinhos na grid).
  const isValid = (x: number, y: number): boolean => {
    if (!isInside(x, y)) return false;
    const { gx, gy } = toCell(x, y);
    // Verifica as 5 células ao redor (raio = 2 células cobre distâncias até 2*minDist).
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx < 0 || nx >= gridW || ny < 0 || ny >= gridH) continue;
        const idx = grid[ny][nx];
        if (idx === null) continue;
        const p = result[idx];
        if (Math.hypot(p.x - x, p.y - y) < minDist) return false;
      }
    }
    return true;
  };
  // Helper: adiciona um ponto à amostra, grid e active list.
  const addPoint = (x: number, y: number) => {
    result.push({ x, y });
    const { gx, gy } = toCell(x, y);
    if (gx >= 0 && gx < gridW && gy >= 0 && gy < gridH) {
      grid[gy][gx] = result.length - 1;
    }
    active.push({ x, y });
  };
  // Seeds iniciais: usa seedPoints fornecidos ou gera um ponto central aleatório.
  if (seedPoints && seedPoints.length > 0) {
    for (const sp of seedPoints) {
      if (isInside(sp.x, sp.y)) addPoint(sp.x, sp.y);
    }
  } else {
    // Tenta até 30 vezes achar um seed inicial dentro da região.
    for (let i = 0; i < 30; i++) {
      const sx = region.minX + rng() * (region.maxX - region.minX);
      const sy = region.minY + rng() * (region.maxY - region.minY);
      if (isInside(sx, sy)) { addPoint(sx, sy); break; }
    }
  }
  // Loop principal do Bridson: pega ponto aleatório da active list, tenta k candidatos.
  const k = 30; // número de candidatos por iteração (Bridson recomenda 30)
  while (active.length > 0 && result.length < maxPoints) {
    const idx = Math.floor(rng() * active.length);
    const p = active[idx];
    let found = false;
    for (let i = 0; i < k; i++) {
      // Candidato num anel [minDist, 2*minDist] ao redor de p.
      const ang = rng() * Math.PI * 2;
      const rad = minDist + rng() * minDist; // [minDist, 2*minDist]
      const cx = p.x + Math.cos(ang) * rad;
      const cy = p.y + Math.sin(ang) * rad;
      if (isValid(cx, cy)) {
        addPoint(cx, cy);
        found = true;
        if (result.length >= maxPoints) break;
      }
    }
    if (!found) {
      // Remove p da active list (swap-remove para O(1)).
      active[idx] = active[active.length - 1];
      active.pop();
    }
  }
  return result;
}

// ----------------------------------------------------------------------------
// v13: Coastline Inset por NORMAL (estilo CAD offset) — substitui o "r * 0.92"
// antigo que apenas escalava a forma. O inset por normal computa a direção
// perpendicular à coastline em cada vértice e move o ponto ao longo dela por
// uma distância fixa (offset), criando uma margem de largura CONSTANTE — como
// um offset de CAD. Não parece "só escalado" porque respeita a curvatura real.
// ----------------------------------------------------------------------------
function insetCoastlineByNormal(
  points: { x: number; y: number }[],
  offset: number,
  cx: number,
  cy: number,
): { x: number; y: number }[] {
  const n = points.length;
  const inset: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];
    // Direção da aresta anterior (prev→curr) e da próxima (curr→next).
    const e1x = curr.x - prev.x;
    const e1y = curr.y - prev.y;
    const e2x = next.x - curr.x;
    const e2y = next.y - curr.y;
    // Normaliza as arestas.
    const l1 = Math.hypot(e1x, e1y) || 1;
    const l2 = Math.hypot(e2x, e2y) || 1;
    // Normal da aresta (apontando para DENTRO da ilha). Para um polígono CCW,
    // a normal interior é (-ey, ex)/len. Como a ilha é gerada em sentido horário
    // aqui (angle crescente em canvas Y-down), a normal interior é (ey, -ex)/len
    // — mas usamos uma heurística mais robusta: normal MÉDIA das duas arestas,
    // depois projeta em direção ao centro para garantir que aponta para dentro.
    const n1x = e1y / l1;
    const n1y = -e1x / l1;
    const n2x = e2y / l2;
    const n2y = -e2x / l2;
    // Normal média (miter). Se as arestas forem quase paralelas, isso é ~uma normal;
    // se houver uma quina, aponta na direção da bissetriz.
    let mx = (n1x + n2x) / 2;
    let my = (n1y + n2y) / 2;
    const ml = Math.hypot(mx, my);
    if (ml < 1e-6) { mx = n1x; my = n1y; }
    else { mx /= ml; my /= ml; }
    // Heurística: se a normal aponta para FORA (afastando do centro), inverte.
    // Vetor do centro para o ponto:
    const tox = curr.x - cx;
    const toy = curr.y - cy;
    if (mx * tox + my * toy > 0) { mx = -mx; my = -my; }
    // Aplica o offset ao longo da normal.
    inset.push({ x: curr.x + mx * offset, y: curr.y + my * offset });
  }
  return inset;
}

// ===== Destaque de bioma (nada fixo no mapa: só quando o jogador pede) =====
let highlightedBiome: string | null = null;
export function setHighlightedBiome(id: string | null): void { highlightedBiome = id; }

/** Biomas visíveis na ilha, nas coordenadas do canvas. */
function getMapBiomes(w: number, h: number, ranchSeed: number): { b: CombatBiome; x: number; y: number }[] {
  const baseR = Math.min(w, h) * ISLAND_BASE_R_FRAC;
  return COMBAT_BIOMES.map((b) => {
    const pos = getBiomePosition(b.id, ranchSeed);
    return { b, x: w / 2 + (pos.mapX - 0.5) * 2 * baseR, y: h / 2 + (pos.mapY - 0.5) * 2 * baseR };
  }).filter((e) => Math.hypot(e.x - w / 2, e.y - h / 2) <= baseR * 0.92);
}

/** Território = tudo o que está mais perto deste bioma do que dos outros. */
function biomeCell(id: string, w: number, h: number, ranchSeed: number): [number, number][] {
  const all = getMapBiomes(w, h, ranchSeed);
  const me = all.find((e) => e.b.id === id);
  if (!me) return [];
  let poly: [number, number][] = [[-w, -h], [2 * w, -h], [2 * w, 2 * h], [-w, 2 * h]];
  for (const o of all) {
    if (o === me) continue;
    // lado > 0: mais perto do outro bioma que do escolhido
    const side = ([x, y]: [number, number]) => (x - (me.x + o.x) / 2) * (o.x - me.x) + (y - (me.y + o.y) / 2) * (o.y - me.y);
    const next: [number, number][] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const sa = side(a), sb = side(b);
      if (sa <= 0) next.push(a);
      if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
        const k = sa / (sa - sb);
        next.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
      }
    });
    poly = next;
  }
  return poly;
}

function nearestBiome(x: number, y: number, w: number, h: number, ranchSeed: number): string | null {
  let best: string | null = null;
  let dist = Infinity;
  for (const e of getMapBiomes(w, h, ranchSeed)) {
    const d = Math.hypot(x - e.x, y - e.y);
    if (d < dist) { dist = d; best = e.b.id; }
  }
  return best;
}

/** Cobre o território com a cor e a textura do bioma, repetida em grade. */
function fillTerritory(ctx: CanvasRenderingContext2D, b: CombatBiome, cell: [number, number][], w: number, h: number, baseR: number, t: number): void {
  if (!cell.length) return;
  ctx.save();
  ctx.beginPath();
  cell.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = hexToRgba(b.color, 0.5);
  ctx.fill();
  const xs = cell.map((p) => p[0]), ys = cell.map((p) => p[1]);
  // Só a parte do território que cai sobre a ilha.
  const minX = Math.max(Math.min(...xs), w / 2 - baseR * 1.4), maxX = Math.min(Math.max(...xs), w / 2 + baseR * 1.4);
  const minY = Math.max(Math.min(...ys), h / 2 - baseR * 1.2), maxY = Math.min(Math.max(...ys), h / 2 + baseR * 1.2);
  const step = 40;
  for (let row = 0, y = minY + step / 3; y < maxY + step / 2; row++, y += step * 0.8) {
    for (let col = 0, x = minX + (row % 2 ? step / 2 : 0); x < maxX + step / 2; col++, x += step) {
      drawBiomeFeatures(ctx, b.id, b.envType, x, y, 24, mulberry32(row * 97 + col * 13 + b.id.length), t);
    }
  }
  ctx.restore();
}

/** Bioma sob o toque; null no mar. */
function biomeAt(x: number, y: number, w: number, h: number, ranchSeed: number): string | null {
  const baseR = Math.min(w, h) * ISLAND_BASE_R_FRAC;
  if (Math.hypot(x - w / 2, (y - h / 2) / 0.82) > baseR * 1.05) return null;
  return nearestBiome(x, y, w, h, ranchSeed);
}

export function drawWorldMap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  gs: GS,
  season: { id: string; name: string; color: string; emoji: string },
  ranchSeed: number,
): void {
  // ===== 1. Água (oceano) — REMOVIDO do drawWorldMap: agora é desenhado no RunaRancher
  //         ANTES da transformação de zoom/pan, para evitar void quando o pan move o conteúdo. =====

  // ===== 1.5. Vida marinha (baleias/golfinhos sutis) — dentro do transform =====
  drawOceanLife(ctx, w, h, t, ranchSeed);

  // ===== 2. Ilha (forma orgânica seeded) — Task 1: ilha maior (0.48) =====
  const cx = w * 0.5;
  const cy = h * 0.5;
  // Task: canvas agora é retangular (840×460). Usar min(w,h) faria ilha minúscula.
  // Usar a MENOR dimensão que acomoda a ilha: h (460) é o limitador vertical.
  // baseR = h * ISLAND_BASE_R_FRAC para a ilha usar toda a altura do canvas.
  const baseR = Math.min(w, h) * ISLAND_BASE_R_FRAC;
  const rng = mulberry32(ranchSeed || 1);
  const points: { x: number; y: number; r: number }[] = [];
  // Task: forma mais natural — mais pontos + variação maior = praias longas, atóis, reentrâncias.
  const N = 48;
  // Variação por região (algumas partes mais largas = praias, outras mais estreitas = falésias)
  const regionVariation: number[] = [];
  for (let i = 0; i < N; i++) {
    // Criar zonas de praia longa (variação alta) e zonas de costa recortada (variação baixa)
    const regionPhase = Math.sin((i / N) * Math.PI * 3 + rng() * 2) * 0.15;
    regionVariation.push(regionPhase);
  }
  for (let i = 0; i < N; i++) {
    const angle = (i / N) * Math.PI * 2;
    const baseVariation = 0.72 + rng() * 0.50; // mais variação = forma mais orgânica
    const regionBoost = regionVariation[i];
    const variation = baseVariation + regionBoost;
    const r = baseR * variation;
    points.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r * 0.82, r });
  }
  // Sombra subaquática da ilha (offset)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(points[0].x + 6, points[0].y + 8);
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    const prev = points[i - 1];
    const mx = (prev.x + p.x) / 2 + 6;
    const my = (prev.y + p.y) / 2 + 8;
    ctx.quadraticCurveTo(prev.x + 6, prev.y + 8, mx, my);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.filter = 'blur(8px)';
  ctx.fill();
  ctx.restore();
  // Praia (borda arenosa) — desenhada com a coastline ORIGINAL (preenchimento total).
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    const prev = points[i - 1];
    const mx = (prev.x + p.x) / 2;
    const my = (prev.y + p.y) / 2;
    ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
  }
  ctx.closePath();
  ctx.fillStyle = '#e8d8a8';
  ctx.fill();
  // v13: Interior (grama) — agora com INSET POR NORMAL (estilo CAD offset).
  // Em vez de escalar a forma por r*0.92 (que apenas "encolhe" radialmente e
  // deixa a margem de areia com largura variável dependendo da curvatura),
  // computamos o offset ao longo da NORMAL da coastline em cada vértice.
  // Isso cria uma margem de areia de LARGURA CONSTANTE — como um offset de CAD,
  // respeitando a curvatura real da ilha.
  // sandOffset = 14px: largura da praia (constante ao redor da ilha).
  // Aumentado de 12 para 14 para melhor visibilidade da margem uniforme.
  const sandOffset = 14;
  const grassPoints = insetCoastlineByNormal(points, sandOffset, cx, cy);
  ctx.beginPath();
  ctx.moveTo(grassPoints[0].x, grassPoints[0].y);
  for (let i = 1; i < grassPoints.length; i++) {
    const p = grassPoints[i];
    const prev = grassPoints[i - 1];
    const mx = (prev.x + p.x) / 2;
    const my = (prev.y + p.y) / 2;
    ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
  }
  ctx.closePath();
  const grassGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, baseR);
  grassGrad.addColorStop(0, '#4a7c2a');
  grassGrad.addColorStop(0.7, '#3a6420');
  grassGrad.addColorStop(1, '#2a4a18');
  ctx.fillStyle = grassGrad;
  ctx.fill();
  ctx.restore();

  // ===== 3. REGIÕES DE BIOMA — terreno natural (não nuvens/círculos) =====
  // Task: cada bioma é uma região IRREGULAR de terreno com cor própria, integrada à ilha.
  // Não são mais "blobs" circulares com gradiente — são polígonos orgânicos preenchidos
  // com a cor do bioma + textura específica (lava, lodo, neblina, trigo, etc.).
  // Clipado ao contorno da ilha para não vazar para o oceano.
  ctx.save();
  // Clipar ao contorno da ilha (para que biomas não vazem para o mar)
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    const prev = points[i - 1];
    const mx = (prev.x + p.x) / 2;
    const my = (prev.y + p.y) / 2;
    ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
  }
  ctx.closePath();
  ctx.clip();
  for (const b of COMBAT_BIOMES) {
    // Task: coords ILHA-RELATIVAS (0..1 sobre a ilha, 0.5=centro).
    // bx = cx + (mapX-0.5)*2*baseR, by = cy + (mapY-0.5)*2*baseR
    const pos = getBiomePosition(b.id, ranchSeed);
    const bx = cx + (pos.mapX - 0.5) * 2 * baseR;
    const by = cy + (pos.mapY - 0.5) * 2 * baseR;
    const distFromCenter = Math.hypot(bx - cx, by - cy);
    if (distFromCenter > baseR * 0.92) continue;
    // Task: ilha maior (0.40) permite patchR maior (0.075 = 63px) com 7.7% de margem.
    // Biomas mais visíveis sem cair no oceano.
    const patchR = Math.min(w, h) * 0.05;
    // Polígono orgânico (não círculo) — forma irregular com variação seeded
    const bRng = mulberry32(b.mapX * 1000 + b.mapY * 100 + b.id.length);
    const numPts = 14;
    ctx.beginPath();
    for (let i = 0; i < numPts; i++) {
      const ang = (i / numPts) * Math.PI * 2;
      const variation = 0.75 + bRng() * 0.35; // Task: variação menor (0.75-1.10) para não estender além da ilha
      const rr = patchR * variation;
      const px = bx + Math.cos(ang) * rr;
      const py = by + Math.sin(ang) * rr * 0.9;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    // Fill sólido com a cor do bioma (semi-transparente — mistura com a grama)
    ctx.fillStyle = hexToRgba(b.color, 0.45);
    ctx.fill();
    // Borda interna mais escura (definição de região)
    ctx.strokeStyle = hexToRgba(b.color2, 0.35);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Textura específica do bioma — características próprias
    ctx.save();
    ctx.clip(); // clipar ao polígono para textura ficar dentro
    drawBiomeFeatures(ctx, b.id, b.envType, bx, by, patchR, bRng, t);
    ctx.restore();
    // Emoji do bioma (pequeno, no centro da região)
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = hexToRgba(b.color, 0.9);
    ctx.fillText(b.emoji, bx, by);
  }
  const focus = highlightedBiome ? getMapBiomes(w, h, ranchSeed).find((e) => e.b.id === highlightedBiome) : undefined;
  if (focus) fillTerritory(ctx, focus.b, biomeCell(focus.b.id, w, h, ranchSeed), w, h, baseR, t);
  ctx.restore();
  const inFocus = (x: number, y: number) => !!focus && nearestBiome(x, y, w, h, ranchSeed) === focus.b.id;

  // ===== 3.5. Montanhas + Florestas (terrain features) — Z-ORDER por Y =====
  // Task: montanhas e florestas empilhadas de cima pra baixo (de trás pra frente).
  // As que estão mais acima (menor Y) são desenhadas PRIMEIRO (ficam atrás/abaixo
  // na camada), as mais abaixo (maior Y) por cima — sensação de profundidade.
  const isSummer = season.id === 'verao';
  const terrainSpec = getTerrainDrawSpec(w, h, ranchSeed, season.id);
  // Juntar montanhas e árvores numa lista única com tipo, ordenar por Y (menor Y primeiro).
  type TerrainItem = { y: number; draw: () => void };
  const terrainItems: TerrainItem[] = [];
  // Task: 500 árvores miniatura. Paleta baseada no bioma onde a árvore está + estação.
  // Distribuição uniforme por toda a ilha (grade + jitter).
  const seasonPalette: TreePalette = season.id === 'outono' ? 'autumn'
    : season.id === 'inverno' ? 'winter'
    : season.id === 'primavera' ? 'spring'
    : 'normal';
  // Função para determinar paleta baseada na posição (bioma mais próximo)
  const getTreePalette = (tx: number, ty: number): TreePalette => {
    // Se estação é outono/inverno/primavera, usar paleta sazonal (exceto em biomas especiais)
    if (seasonPalette !== 'normal') {
      // Verificar se está num bioma especial (vulcão = queimada, tundra = congelada)
      for (const b of COMBAT_BIOMES) {
        const bx = b.mapX * w;
        const by = b.mapY * h;
        const d = Math.hypot(bx - tx, by - ty);
        const patchR = Math.min(w, h) * 0.14;
        if (d < patchR) {
          // Dentro de um bioma — usar paleta do bioma, não a sazonal
          if (b.envType === 'volcanic') return 'autumn'; // queimadas
          if (b.envType === 'sky' && b.id === 'frozen_tundra') return 'winter'; // congeladas
          if (b.envType === 'dark') return 'umbra';
          if (b.envType === 'sky') return 'lux';
          return seasonPalette;
        }
      }
      return seasonPalette;
    }
    // Verão: paleta por bioma
    for (const b of COMBAT_BIOMES) {
      const bx = b.mapX * w;
      const by = b.mapY * h;
      const d = Math.hypot(bx - tx, by - ty);
      const patchR = Math.min(w, h) * 0.14;
      if (d < patchR) {
        if (b.envType === 'volcanic') return 'autumn';
        if (b.id === 'frozen_tundra') return 'winter';
        if (b.envType === 'dark') return 'umbra';
        if (b.envType === 'sky') return 'lux';
      }
    }
    return 'normal';
  };
  // ===== v13: Poisson Disk Sampling (Bridson 2007) para distribuição de árvores =====
  // Substitui a grade regular (v11) E a clusterização gaussiana (v12).
  // Poisson Disk garante que a distância entre qualquer par de árvores seja >= minDist,
  // preenchendo a ilha sem deixar grandes vazios nem aglomerados artificiais.
  // Resultado: distribuição natural como uma floresta real — uniforme mas irregular.
  const treeRng = mulberry32(ranchSeed * 31337);
  // Helper: verifica se um ponto está dentro da ilha usando a coastline (interpolação).
  const isInsideIslandCoast = (tx: number, ty: number, maxRatio: number): boolean => {
    const distFromCenter = Math.hypot(tx - cx, ty - cy);
    const pointAngle = Math.atan2(ty - cy, tx - cx);
    let best1 = -1, best2 = -1, bestDiff1 = Infinity, bestDiff2 = Infinity;
    for (let pi = 0; pi < points.length; pi++) {
      const pAngle = Math.atan2(points[pi].y - cy, points[pi].x - cx);
      let diff = Math.abs(pointAngle - pAngle);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff < bestDiff1) { best2 = best1; bestDiff2 = bestDiff1; best1 = pi; bestDiff1 = diff; }
      else if (diff < bestDiff2) { best2 = pi; bestDiff2 = diff; }
    }
    let islandRadiusAtAngle = baseR * 0.7;
    if (best1 >= 0 && best2 >= 0) {
      const r1 = Math.hypot(points[best1].x - cx, points[best1].y - cy);
      const r2 = Math.hypot(points[best2].x - cx, points[best2].y - cy);
      const total = bestDiff1 + bestDiff2;
      const t1 = total > 0 ? bestDiff2 / total : 0.5;
      islandRadiusAtAngle = r1 * t1 + r2 * (1 - t1);
    }
    return distFromCenter <= islandRadiusAtAngle * maxRatio;
  };
  // Região de sampling: bounding box da ilha (interior, sem praia).
  // maxRatio = 0.78 mantém árvores no interior (não na praia — as palmeiras cuidam da praia).
  const treeRegion = { minX: cx - baseR, maxX: cx + baseR, minY: cy - baseR, maxY: cy + baseR };
  // minDist = distância mínima entre árvores (12px = denso mas não sobreposto).
  // maxPoints = 600 (limite de performance — ilha grande pode ter muitas árvores).
  const minTreeDist = 16; // v0.38.1: Aumentado de 12 para 16 (árvores maiores = mais espaçadas)
  const maxTrees = 600;
  // Seeds iniciais: usa o centro das massas de floresta como seeds (densifica ali).
  const treeSeeds = terrainSpec.forests.map((f) => ({ x: f.x, y: f.y }));
  // Adiciona 3-5 seeds extras espalhadas pela ilha para iniciar o sampling em outras áreas.
  for (let s = 0; s < 4; s++) {
    const ang = treeRng() * Math.PI * 2;
    const dist = treeRng() * baseR * 0.5;
    const sx = cx + Math.cos(ang) * dist;
    const sy = cy + Math.sin(ang) * dist * 0.85;
    if (isInsideIslandCoast(sx, sy, 0.7)) treeSeeds.push({ x: sx, y: sy });
  }
  // Gera a distribuição Poisson Disk.
  const treePositions = poissonDiskSample(
    treeRng,
    treeRegion,
    minTreeDist,
    maxTrees,
    (x, y) => isInsideIslandCoast(x, y, 0.78),
    treeSeeds,
  );
  // Para cada posição gerada, cria uma árvore com tamanho e paleta variados.
  for (const pos of treePositions) {
    // Pula ~10% para variação extra (clareiras pontuais mesmo dentro do Poisson).
    if (treeRng() < 0.1) continue;
    // Tamanho varia levemente (3-6px) para não ser 100% uniforme.
    const treeSize = (3 + treeRng() * 3) * 1.5; // v0.38.1: Árvores 1.5x maiores
    const palette = getTreePalette(pos.x, pos.y);
    // No território em destaque sobra pouca árvore, para a textura aparecer.
    if (inFocus(pos.x, pos.y) && Math.round(pos.x + pos.y) % 6 !== 0) continue;
    terrainItems.push({ y: pos.y, draw: () => drawMiniTree(ctx, pos.x, pos.y, treeSize, palette) });
  }
  // Task: palmeiras na praia — mais visíveis, mais densas.
  const palmRng = mulberry32(ranchSeed * 99999);
  for (let i = 0; i < points.length; i++) {
    if (palmRng() < 0.25) continue; // 75% de chance de ter palmeira (era 55%)
    const p = points[i];
    const dx = p.x - cx;
    const dy = p.y - cy;
    // Posicionar a 90% do caminho (na praia, entre grama e areia)
    const palmX = cx + dx * 0.90;
    const palmY = cy + dy * 0.90;
    const palmSize = 4 + palmRng() * 3; // MAIORES (4-7px, era 3-5)
    terrainItems.push({ y: palmY, draw: () => drawMiniTree(ctx, palmX, palmY, palmSize, 'normal') });
  }

  for (const m of terrainSpec.mountains) {
    terrainItems.push({ y: m.y, draw: () => drawMountain(ctx, m.x, m.y, m.size, !isSummer) });
  }
  // Ordenar por Y (menor Y = mais ao norte = desenhado primeiro = fica atrás).
  terrainItems.sort((a, b) => a.y - b.y);
  for (const item of terrainItems) {
    item.draw();
  }

  // ===== 3.6. Mini-ilhas no oceano (abrigando portais elementais) =====
  // Task 1, feedback #2: cada portal elemental ganha uma mini-ilha no oceano.
  // Se 2 portais ficam próximos, fundem-se numa única mini-ilha maior.
  // Desenhada ANTES das estradas para que a rota marítima apareça por cima.
  const miniIslands = getMiniIslands(gs, w, h);
  for (let i = 0; i < miniIslands.length; i++) {
    const mi = miniIslands[i];
    drawMiniIsland(ctx, mi.x, mi.y, mi.r, (ranchSeed || 1) + i * 31 + 7);
  }

  // ===== 4. Estradas: rede de ruas — cada rota conecta ao LOCAL SEGURO mais próximo =====
  // Task: não traçar tudo para o rancho. Traçar para o local seguro (rancho/cidade/coliseu)
  // mais próximo da rota, criando uma rede de ruas interconectadas.
  const locs = getLocPositions(ranchSeed);
  const ranchX = locs.rancho.x * w;
  const ranchY = locs.rancho.y * h;
  const cityX = locs.cidade.x * w;
  const cityY = locs.cidade.y * h;
  const coliseuX = locs.coliseu.x * w;
  const coliseuY = locs.coliseu.y * h;
  // Função: encontra o local seguro mais próximo de um ponto (x, y)
  const nearestSafeSpot = (x: number, y: number): { x: number; y: number } => {
    const spots = [
      { x: ranchX, y: ranchY, d: Math.hypot(x - ranchX, y - ranchY) },
      { x: cityX, y: cityY, d: Math.hypot(x - cityX, y - cityY) },
      { x: coliseuX, y: coliseuY, d: Math.hypot(x - coliseuX, y - coliseuY) },
    ];
    spots.sort((a, b) => a.d - b.d);
    return { x: spots[0].x, y: spots[0].y };
  };
  const routes = getAvailableMapRoutes(gs, w, h);
  const routeEntryById = new Map<string, MapRouteEntry>();
  for (const e of routes) routeEntryById.set(e.route.id, e);
  const terrainObs = getTerrainObstacles(w, h, ranchSeed);
  const roadBase = '#8b7355';

  // ===== 4a. Estradas PERMANENTES entre locais (rede triangular) =====
  drawCurvedRoad(ctx, ranchX, ranchY, cityX, cityY, 'perm_ranch_city', terrainObs, t, '#c8a060', roadBase, true);
  drawCurvedRoad(ctx, cityX, cityY, coliseuX, coliseuY, 'perm_city_coliseu', terrainObs, t, '#c8a060', roadBase, true);
  drawCurvedRoad(ctx, ranchX, ranchY, coliseuX, coliseuY, 'perm_ranch_coliseu', terrainObs, t, '#c8a060', roadBase, true);

  // ===== 4b. Estradas de ROTA — cada rota conecta ao local seguro mais próximo =====
  const drawRoute = (e: MapRouteEntry) => {
    const route = e.route;
    let dashColor = '#f0c040';
    if (route.type === 'elemental' && route.element) {
      dashColor = EL[route.element].color;
    } else if (route.type === 'raid') {
      dashColor = '#b388ff';
    }
    if (route.type === 'raid') {
      // RAID → sua rota elemental contraparte → local seguro mais próximo.
      const elementalId = route.id.replace('raid_', '') + '_route';
      const elemEntry = routeEntryById.get(elementalId);
      if (elemEntry && elemEntry.isElemental && elemEntry.miniIsland) {
        const el = elemEntry.route.element ? EL[elemEntry.route.element as ElementKey] : { color: '#b388ff', color2: '#7a4ad0', name: 'raid' };
        drawSeaRoute(ctx, e.x, e.y, elemEntry.x, elemEntry.y, route.id + '_seg1', t, el.color, el.color2);
        const safe = nearestSafeSpot(elemEntry.x, elemEntry.y);
        drawSeaRoute(ctx, elemEntry.x, elemEntry.y, safe.x, safe.y, route.id + '_seg2', t, el.color, el.color2);
      } else if (elemEntry) {
        drawCurvedRoad(ctx, e.x, e.y, elemEntry.x, elemEntry.y, route.id + '_seg1', terrainObs, t, dashColor, roadBase);
        const safe = nearestSafeSpot(elemEntry.x, elemEntry.y);
        drawCurvedRoad(ctx, elemEntry.x, elemEntry.y, safe.x, safe.y, route.id + '_seg2', terrainObs, t, dashColor, roadBase);
      } else {
        const safe = nearestSafeSpot(e.x, e.y);
        drawCurvedRoad(ctx, e.x, e.y, safe.x, safe.y, route.id + '_direct', terrainObs, t, dashColor, roadBase);
      }
    } else if (e.isElemental && route.type === 'elemental' && route.element) {
      // Rota elemental em mini-ilha: rota marítima do local seguro mais próximo.
      const el = EL[route.element as ElementKey];
      const safe = nearestSafeSpot(e.x, e.y);
      drawSeaRoute(ctx, safe.x, safe.y, e.x, e.y, route.id + '_sea', t, el.color, el.color2);
    } else {
      // Normal/hard/extreme/forgotten: estrada de terra do local seguro mais próximo.
      const safe = nearestSafeSpot(e.x, e.y);
      drawCurvedRoad(ctx, e.x, e.y, safe.x, safe.y, route.id, terrainObs, t, dashColor, roadBase);
    }
  };
  routes.forEach(drawRoute);

  // Bioma em destaque: escurece o resto e redesenha só os caminhos que levam a ele.
  const cell = highlightedBiome ? biomeCell(highlightedBiome, w, h, ranchSeed) : [];
  if (cell.length) {
    const coast = new Path2D();
    points.forEach((p, i) => {
      const prev = points[(i + points.length - 1) % points.length];
      if (i === 0) coast.moveTo(p.x, p.y);
      else coast.quadraticCurveTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2);
    });
    coast.closePath();
    const land = new Path2D();
    cell.forEach(([x, y], i) => (i ? land.lineTo(x, y) : land.moveTo(x, y)));
    land.closePath();
    const sea = new Path2D(); // tudo menos a ilha
    sea.rect(-w, -h, 3 * w, 3 * h);
    sea.addPath(coast);
    const rest = new Path2D(); // tudo menos o território
    rest.rect(-w, -h, 3 * w, 3 * h);
    rest.addPath(land);
    ctx.save();
    ctx.fillStyle = 'rgba(6,10,16,0.66)';
    ctx.fill(sea, 'evenodd');
    ctx.clip(coast);
    ctx.fill(rest, 'evenodd');
    ctx.strokeStyle = getMapBiomes(w, h, ranchSeed).find((e) => e.b.id === highlightedBiome)!.b.color;
    ctx.lineWidth = 4 / Math.max(1, ctx.getTransform().a);
    ctx.stroke(land);
    ctx.restore();
    routes.filter((e) => e.biome?.id === highlightedBiome).forEach(drawRoute);
  }

  // ===== 5. Hotspots de localização (badges com emblemas) =====
  drawBadgeLocation(ctx, ranchX, ranchY, '#2ecc71', 'RANCHO', 'ranch', t);
  drawBadgeLocation(ctx, locs.cidade.x * w, locs.cidade.y * h, '#5dade2', 'CIDADE', 'city', t);
  drawBadgeLocation(ctx, locs.coliseu.x * w, locs.coliseu.y * h, '#daa520', 'COLISEU', 'coliseum', t);

  // ===== v0.41: Marcador de masmorra ativa =====
  // Portal âmbar (diferente do RAID roxo) com emoji 🏰. Pulsa para chamar atenção.
  // Só desenha se há masmorra não expirada.
  if (gs.dungeon) {
    const dx = gs.dungeon.position.x * w;
    const dy = gs.dungeon.position.y * h;
    const dpulse = 1 + Math.sin(t * 3.5 + dx * 0.01) * 0.2;
    const dr = 13 * dpulse;
    // Glow âmbar
    const dglow = ctx.createRadialGradient(dx, dy, 2, dx, dy, dr + 14);
    dglow.addColorStop(0, 'rgba(218,165,32,0.6)');
    dglow.addColorStop(1, 'rgba(218,165,32,0)');
    ctx.fillStyle = dglow;
    ctx.beginPath();
    ctx.arc(dx, dy, dr + 14, 0, Math.PI * 2);
    ctx.fill();
    // Núcleo: losango (porta/portal) âmbar com borda escura
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#3a2a10';
    ctx.fillRect(-dr, -dr, dr * 2, dr * 2);
    ctx.strokeStyle = '#daa520';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-dr, -dr, dr * 2, dr * 2);
    ctx.restore();
    // Emoji 🏰 sobre o losango
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🏰', dx, dy);
    // Label com nível "??" ou revelado
    ctx.font = 'bold 10px Cinzel, serif';
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    const dlabel = gs.dungeon.levelRevealed ? `Nv.${gs.dungeon.level}` : 'Nv.??';
    ctx.fillText(dlabel, dx + 1, dy + dr + 10);
    ctx.fillStyle = '#daa520';
    ctx.fillText(dlabel, dx, dy + dr + 9);
  }

  // ===== 6. Pontos de rota (shiny markers / portais) =====
  // Rotas bloqueadas por nível (levelLocked) são desenhadas em vermelho (tom de "Requer Nv.").
  // Rotas MUITO acima do nível (>2 níveis) já foram filtradas em getAvailableMapRoutes — invisíveis.
  for (const e of routes) {
    const route = e.route;
    const pulse = 1 + Math.sin(t * 4 + e.x * 0.01) * 0.25;
    ctx.save();
    if (e.levelLocked) {
      // ===== Marcador BLOQUEADO por nível (vermelho — tom do "Requer Nv.") =====
      // Pequeno ponto vermelho com ícone de cadeado, sem glow dourado.
      const r = 8;
      const glow = ctx.createRadialGradient(e.x, e.y, 1, e.x, e.y, r + 10);
      glow.addColorStop(0, 'rgba(231,76,60,0.7)');
      glow.addColorStop(1, 'rgba(231,76,60,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r + 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a1208';
      ctx.beginPath();
      ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e74c3c';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Ícone de cadeado 🔒
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔒', e.x, e.y);
      // Badge "Nv.X" abaixo
      ctx.font = 'bold 9px Cinzel, serif';
      ctx.fillStyle = '#e74c3c';
      ctx.fillText(`Nv.${route.minLevel}`, e.x, e.y + r + 10);
    } else if (route.type === 'raid') {
      // Estrela vermelha/roxa com caveira
      const r = 14 * pulse;
      const glow = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, r + 16);
      glow.addColorStop(0, 'rgba(179,136,255,0.7)');
      glow.addColorStop(1, 'rgba(179,136,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r + 16, 0, Math.PI * 2);
      ctx.fill();
      drawStar(ctx, e.x, e.y, r, 5, '#b388ff', '#4a2060');
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('💀', e.x, e.y);
    } else if (route.id === 'forgotten_realm') {
      // Portal dourado brilhante
      const r = 18 * pulse;
      const glow = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, r + 20);
      glow.addColorStop(0, 'rgba(240,192,64,0.85)');
      glow.addColorStop(0.5, 'rgba(212,160,23,0.4)');
      glow.addColorStop(1, 'rgba(212,160,23,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r + 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a1208';
      ctx.beginPath();
      ctx.ellipse(e.x, e.y, r * 0.6, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f0c040';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Espirais mágicas
      ctx.strokeStyle = '#fff8dc';
      ctx.lineWidth = 1.2;
      ctx.globalAlpha = 0.6 + Math.sin(t * 3) * 0.3;
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 4; a += 0.15) {
        const rr = (a / (Math.PI * 4)) * r * 0.8;
        const px = e.x + Math.cos(a + t * 2) * rr;
        const py = e.y + Math.sin(a + t * 2) * rr;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else if (route.type === 'elemental' && route.element) {
      // Portal dimensional elemental — swirl, partículas, runa central.
      const el = EL[route.element as ElementKey];
      drawElementalPortal(ctx, e.x, e.y, t, el);
      // Emoji do elemento acima p/ identificação rápida.
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(emojiForElement(route.element as ElementKey), e.x, e.y - 22);
    } else {
      // Task (revisão): bola clara brilhante + triângulos rotativos (pontas de perigo).
      // Base sempre clara/brilhante (núcleo creme + contorno dourado + halo) — fácil
      // de ver mesmo com o mapa afastado. Dificuldade indicada pelo Nº de triângulos:
      //   - normal  (1.0x): 0 triângulos (só a bola clara)
      //   - hard    (1.5x): 3 triângulos rotativos
      //   - extreme (2.0x): 5 triângulos rotativos + anel orbital tracejado
      const diff = route.difficultyMult;
      if (diff >= 2.0) {
        // EXTREME: bola clara + 5 triângulos + anel
        drawDifficultyMarker(ctx, e.x, e.y, pulse, 5, true, t);
      } else if (diff >= 1.5) {
        // HARD: bola clara + 3 triângulos
        drawDifficultyMarker(ctx, e.x, e.y, pulse, 3, false, t);
      } else {
        // NORMAL (1.0x): bola clara lisa (0 triângulos) — o "básico"
        drawDifficultyMarker(ctx, e.x, e.y, pulse, 0, false, t);
      }
    }
    ctx.restore();
  }

  // ===== 7. Vinheta sazonal sutil =====
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = season.color;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // ===== 8. Nuvens nos 4 cantos (ABAIXO da borda de pergaminho) =====
  drawCornerClouds(ctx, w, h, t);

  // ===== 8.5. Borda de pergaminho REMOVIDA do canvas — agora é UI HTML overlay. =====
  // Task: a borda bege é um elemento UI (CSS), não parte do canvas. Fica fixa durante o drag.

  // ===== 9. (REMOVIDO Task 1, feedback #6) Bússola não é mais desenhada. =====

  const tag = highlightedBiome ? getMapBiomes(w, h, ranchSeed).find((e) => e.b.id === highlightedBiome) : null;
  if (tag) {
    const text = `${tag.b.emoji} ${tag.b.name}`;
    ctx.save();
    ctx.font = 'bold 22px Cinzel, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const k = 1 / Math.max(1, ctx.getTransform().a); // desfaz o zoom do mapa
    const tw = (ctx.measureText(text).width + 24) * k;
    const x = Math.max(tw / 2 + 4, Math.min(w - tw / 2 - 4, tag.x));
    // Primeira altura que não cobre Rancho, Cidade nem Coliseu.
    const free = (cy: number) => [locs.rancho, locs.cidade, locs.coliseu].every((l) => Math.abs(l.x * w - x) > tw / 2 + 24 || Math.abs(l.y * h + 8 - cy) > 48);
    const y = [-34, 38, -72, 76].map((d) => Math.max(22, Math.min(h - 22, tag.y + d))).find(free) ?? Math.max(22, tag.y - 34);
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.fillStyle = 'rgba(14,10,8,0.9)';
    ctx.strokeStyle = tag.b.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-tw / k / 2, -18, tw / k, 36, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f4e8d0';
    ctx.fillText(text, 0, 1);
    ctx.restore();
  }
}

// ===== Nuvens decorativas nos 4 cantos (estilo mapa antigo) =====
function drawCornerClouds(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  ctx.save();
  ctx.globalAlpha = 0.5;
  const cloudColor = 'rgba(240, 235, 220, 0.7)';
  const corners = [
    { x: 0.02, y: 0.02, flipX: false, flipY: false },
    { x: 0.98, y: 0.02, flipX: true, flipY: false },
    { x: 0.02, y: 0.98, flipX: false, flipY: true },
    { x: 0.98, y: 0.98, flipX: true, flipY: true },
  ];
  for (const c of corners) {
    const cx2 = c.x * w;
    const cy2 = c.y * h;
    const dirX = c.flipX ? -1 : 1;
    const dirY = c.flipY ? -1 : 1;
    const drift = Math.sin(t * 0.3 + c.x * 10) * 3;
    ctx.fillStyle = cloudColor;
    // 5 círculos sobrepostos formando uma nuvem
    const puffs = [
      { dx: 0, dy: 0, r: 24 },
      { dx: 20, dy: 8, r: 18 },
      { dx: 35, dy: -2, r: 16 },
      { dx: 10, dy: -12, r: 20 },
      { dx: -8, dy: 6, r: 14 },
    ];
    for (const p of puffs) {
      ctx.beginPath();
      ctx.arc(cx2 + p.dx * dirX + drift, cy2 + p.dy * dirY, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Sombra inferior da nuvem
    ctx.fillStyle = 'rgba(180, 175, 160, 0.3)';
    for (const p of puffs) {
      ctx.beginPath();
      ctx.arc(cx2 + p.dx * dirX + drift, cy2 + p.dy * dirY + 3, p.r * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ===== Helpers visuais =====
function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number, r: number, points: number,
  fillColor: string, strokeColor: string,
) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.5;
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function emojiForElement(el: ElementKey): string {
  switch (el) {
    case 'ignis': return '🔥';
    case 'terra': return '⛰️';
    case 'aqua': return '💧';
    case 'ventus': return '🌬️';
    case 'umbra': return '🌙';
    case 'lux': return '✨';
    default: return '⭐';
  }
}

// ===== Marcadores de rota diferenciados por dificuldade =====
// Task (revisão): restaurar o design de "bola clara brilhante" (núcleo creme + contorno
// dourado + halo dourado) que era fácil de ver mesmo com o mapa afastado. A dificuldade
// é indicada por PEQUENOS TRIÂNGULOS ROTATIVOS ao redor da bola (estilo pontas/espinhos
// de perigo), NÃO mais por riscos retos.
//   - normal  (1.0x): bola clara brilhante (0 triângulos) — o "básico"
//   - hard    (1.5x): bola clara + 3 triângulos rotativos
//   - extreme (2.0x): bola clara + 5 triângulos rotativos + anel orbital tracejado
//   - forgotten (2.5x): portal dourado espiral (desenhado separadamente)
function drawDifficultyMarker(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  pulse: number,
  triangles: number,            // 0, 3, ou 5 (pontas rotativas de perigo)
  ring: boolean = false,       // anel orbital (extreme)
  t: number = 0,
  glowColor: string = 'rgba(240,192,64,0.85)',  // halo dourado (pode variar por tier)
): void {
  const r = 7 * pulse;
  // (1) Halo externo brilhante (restaurado do design antigo — atrai atenção)
  const glow = ctx.createRadialGradient(x, y, 1, x, y, r + 8);
  glow.addColorStop(0, glowColor);
  glow.addColorStop(1, glowColor.replace(/[\d.]+\)$/, '0)'));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r + 8, 0, Math.PI * 2);
  ctx.fill();
  // (2) Bola clara brilhante — NÚCLEO CREME (restaurado do design antigo)
  //     Este é o ponto de luz claro que chama atenção mesmo com o mapa afastado.
  ctx.fillStyle = '#fff8dc';                     // núcleo creme-luminoso
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f0c040';                   // contorno dourado
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // (3) Triângulos rotativos (pontas de perigo) ao redor da bola
  //     Substitui os "riscos" retos — triângulos dão sensação de espinhos/ameaça.
  if (triangles > 0) {
    const rotation = t * 0.9;                    // rotação lenta (rad/s)
    const spikeDist = r + 3.5;                    // distância do centro à base do triângulo
    const triSize = r * 0.6;                      // altura do triângulo
    const triColor = glowColor.replace(/[\d.]+\)$/, '0.95)');
    ctx.fillStyle = triColor;
    ctx.strokeStyle = '#f0c040';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < triangles; i++) {
      const a = (i / triangles) * Math.PI * 2 + rotation - Math.PI / 2;
      const bx = x + Math.cos(a) * spikeDist;
      const by = y + Math.sin(a) * spikeDist;
      // triângulo equilátero apontando para fora
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(a + Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);                           // base centro
      ctx.lineTo(-triSize * 0.5, triSize);        // base esquerda
      ctx.lineTo(triSize * 0.5, triSize);         // base direita (ponta externa)
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
  // (4) Anel orbital tracejado (apenas extreme) — rotação lenta
  if (ring) {
    ctx.save();
    ctx.strokeStyle = glowColor.replace(/[\d.]+\)$/, '0.6)');
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 4]);
    ctx.lineDashOffset = -(t * 10) % 7;
    ctx.beginPath();
    ctx.arc(x, y, r + 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

// ===== Props do componente React =====
export interface MapScreenProps {
  openSettings: () => void;
  screen: string;
  gsRef: React.MutableRefObject<GS>;
  mapCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  mapCanvasW: number;
  mapCanvasH: number;
  showScreen: (id: string) => void;
  setRouteSelectOpen: (open: boolean) => void;
  setSelectedRouteId: (id: string | null) => void;
  setMapRouteModalOpen: (open: boolean) => void;
  addToast: (msg: string, type?: ToastType) => void;
  currentSeason: { id: string; name: string; icon: string; color: string; emoji: string };
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<{ x: number; y: number }>;
}

export default function MapScreen({
  openSettings,
  screen,
  gsRef,
  mapCanvasRef,
  mapCanvasW,
  mapCanvasH,
  showScreen,
  setRouteSelectOpen,
  setSelectedRouteId,
  setMapRouteModalOpen,
  addToast,
  currentSeason,
  zoomRef: externalZoomRef,
  panRef: externalPanRef,
}: MapScreenProps) {
  const gs = gsRef.current;
  // ===== v0.44.8: Quadro da masmorra ativa (listagem de rotas do mapa) =====
  // Mesma condição do marcador 🏰 do canvas (getMapHotspots): gs.dungeon presente
  // = masmorra descoberta (streak de combate) e dentro da validade de 30 dias —
  // RunaRancher chama checkDungeonExpiry ao ENTRAR nas telas 'ranch'/'map', então
  // aqui a presença do estado já garante "não expirada". Dados derivados do quadro:
  // (GS de ui.tsx não tipa o campo opcional dungeon — mesmo acesso do marcador
  // v0.41 acima, com cast local para não introduzir erro de tipo novo.)
  const activeDungeon = (gs as { dungeon?: DungeonState }).dungeon;
  const dungeonTypeDef = activeDungeon ? getDungeonTypeDef(activeDungeon.type) : null;
  const dungeonDaysLeft = activeDungeon ? Math.max(0, activeDungeon.expiresDay - gs.day) : 0;
  const dungeonExplored = activeDungeon ? activeDungeon.rooms.filter((r) => r.revealed && (r.explored || r.seen)).length : 0;
  const dungeonBossDown = activeDungeon ? isBossDefeated(activeDungeon) : false;
  // ===== ZOOM + DRAG state =====
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  // ===== Task: tutorial do mapa (mostrado 1x na primeira vez) =====
  // Modal explica como funciona o mapa + ícones. Jogador espera 5s para validar.
  const [mapTutorialOpen, setMapTutorialOpen] = useState(false);
  const [biomeId, setBiomeId] = useState<string | null>(null);
  useEffect(() => {
    setHighlightedBiome(screen === 'map' ? biomeId : null);
    return () => setHighlightedBiome(null);
  }, [screen, biomeId]);
  const [tutorialWait, setTutorialWait] = useState(5);  // contador regressivo de 5s
  useEffect(() => {
    // Abre o tutorial automaticamente quando entra no mapa E ainda não viu.
    if (screen === 'map' && !gsRef.current.mapTutorialSeen) {
      setMapTutorialOpen(true);
      setTutorialWait(5);
    }
  }, [screen, gsRef]);
  // Countdown de 5s para habilitar o botão "Entendi"
  useEffect(() => {
    if (!mapTutorialOpen) return;
    if (tutorialWait <= 0) return;
    const timer = setTimeout(() => setTutorialWait((w) => Math.max(0, w - 1)), 1000);
    return () => clearTimeout(timer);
  }, [mapTutorialOpen, tutorialWait]);
  const closeMapTutorial = () => {
    gsRef.current.mapTutorialSeen = true;  // persiste: não mostra de novo
    setMapTutorialOpen(false);
    SFX.click();
  };
  const isDragging = useRef(false);
  const dragMoved = useRef(false);
  const touchJustEnded = useRef(false);  // Task: suprime click sintético após touchend (mobile)
  const dragStart = useRef({ x: 0, y: 0 });
  const panStart = useRef({ x: 0, y: 0 });
  // Task: refs para pinch-to-zoom (2 dedos) em mobile.
  const pinchDistStart = useRef(0);
  const pinchZoomStart = useRef(1);
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  zoomRef.current = zoom;
  panRef.current = pan;
  // Sync to external refs (para o animation loop em RunaRancher)
  if (externalZoomRef) externalZoomRef.current = zoom;
  if (externalPanRef) externalPanRef.current = pan;

  const clampPan = (p: { x: number; y: number }, zOverride?: number) => {
    // Task: clamp ASSIMÉTRICO em display coords.
    // Canvas agora é RETANGULAR (840×520) — width ≠ height.
    // Preciso usar canvasRect.height (não width) para os limites Y.
    const canvas = mapCanvasRef.current;
    if (!canvas || !canvas.parentElement) return { x: 0, y: 0 };
    const canvasRect = canvas.getBoundingClientRect();
    const containerRect = canvas.parentElement.getBoundingClientRect();
    if (canvasRect.width === 0 || containerRect.height === 0) return { x: 0, y: 0 };
    // Canvas display dimensions (retangular: width ≠ height)
    const canvasW = canvasRect.width;   // largura do canvas em display
    const canvasH = canvasRect.height;  // altura do canvas em display (diferente de width!)
    const containerH = containerRect.height;
    const z = zOverride ?? zoomRef.current;
    // X: simétrico. Sem zoom: canvas width = container width (sem overflow, pan=0).
    // Com zoom: conteúdo escalado > container, pan em ambas direções.
    const maxPanX = Math.max(0, (canvasW / 2) * (z - 1));
    // Y: ASSIMÉTRICO. Usa canvasH (não canvasW!) para os limites verticais.
    // maxPanY (positivo = ver topo, conteúdo desce): 0 sem zoom.
    const maxPanY = Math.max(0, (canvasH / 2) * (z - 1));
    // minPanY (negativo = ver fundo, conteúdo sobe):
    //   - Se canvasH > containerH: precisa pan negativo para ver o fundo.
    //   - Se canvasH <= containerH: canvas inteiro visível, pan=0 sem zoom.
    //   - Com zoom: containerH - (canvasH * z)
    const minPanY = Math.min(0, containerH - canvasH * z);
    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, p.x)),
      y: Math.max(minPanY, Math.min(maxPanY, p.y)),
    };
  };

  // Task: ao retornar o zoom a 100%, PRESERVAR a posição Y (não snapar ao topo).
  // Retorna o pan centralizado verticalmente (mostra o MEIO do mapa, não o topo).
  const centeredPan = (): { x: number; y: number } => {
    const canvas = mapCanvasRef.current;
    if (!canvas || !canvas.parentElement) return { x: 0, y: 0 };
    const canvasRect = canvas.getBoundingClientRect();
    const containerRect = canvas.parentElement.getBoundingClientRect();
    if (canvasRect.width === 0 || containerRect.height === 0) return { x: 0, y: 0 };
    const canvasH = canvasRect.height;  // Task: usar HEIGHT (não width) — canvas é retangular
    const containerH = containerRect.height;
    if (canvasH <= containerH) return { x: 0, y: 0 };
    return { x: 0, y: (containerH - canvasH) / 2 };
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const delta = e.deltaY > 0 ? -0.15 : 0.15;
    const newZoom = Math.max(1, Math.min(4, zoomRef.current + delta));
    setZoom(newZoom);
    // Task: PRESERVAR pan Y ao chegar em zoom 1 (clamp, não resetar a 0,0).
    // Antes, chegar a zoom 1 forçava pan=(0,0) = topo. Agora clamp mantém a
    // posição Y visível (ex: se estava no fundo, continua no fundo).
    setPan(clampPan(panRef.current, newZoom));
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Task: permitir drag mesmo no zoom 1 (precisa pan vertical para ver borda inferior).
    isDragging.current = true;
    dragMoved.current = false;
    dragStart.current = { x: e.clientX, y: e.clientY };
    panStart.current = { ...panRef.current };
  };

  const handleMouseUp = () => { isDragging.current = false; };

  const handleDrag = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isDragging.current) {
      const dx = e.clientX - dragStart.current.x;
      const dy = e.clientY - dragStart.current.y;
      // Task: marcar como "movido" se passou de um pequeno threshold (evita click fantasma após drag)
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved.current = true;
      setPan(clampPan({ x: panStart.current.x + dx, y: panStart.current.y + dy }));
    } else {
      handleCanvasMove(e);
    }
  };

  // ===== Task: handlers TOUCH para mobile (celular) =====
  // Em mobile, onMouse* são emulados com ~300ms delay e não funcionam para drag contínuo.
  // onTouch* são nativos e responsivos. Reutilizam a mesma lógica de pan/clamp.
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1) {
      // 1 dedo = drag/pan
      const t = e.touches[0];
      isDragging.current = true;
      dragMoved.current = false;
      dragStart.current = { x: t.clientX, y: t.clientY };
      panStart.current = { ...panRef.current };
    } else if (e.touches.length === 2) {
      // 2 dedos = pinch-to-zoom
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      pinchDistStart.current = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      pinchZoomStart.current = zoomRef.current;
      isDragging.current = false; // pausa o drag durante pinch
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    // Task: preventDefault evita scroll/zoom nativo do browser (embora touchAction:none já ajude).
    if (e.cancelable) e.preventDefault();
    if (e.touches.length === 1 && isDragging.current) {
      // 1 dedo = drag contínuo
      const t = e.touches[0];
      const dx = t.clientX - dragStart.current.x;
      const dy = t.clientY - dragStart.current.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved.current = true;
      setPan(clampPan({ x: panStart.current.x + dx, y: panStart.current.y + dy }));
    } else if (e.touches.length === 2 && pinchDistStart.current > 0) {
      // 2 dedos = pinch-to-zoom
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const ratio = dist / pinchDistStart.current;
      const newZoom = Math.max(1, Math.min(4, pinchZoomStart.current * ratio));
      setZoom(newZoom);
      if (newZoom === 1) setPan(clampPan(panRef.current, newZoom));
      else setPan(clampPan(panRef.current, newZoom));
    }
  };

  const seedForMap = () => {
    const g = gsRef.current;
    return g.monster && typeof g.monster.seed === 'number' ? g.monster.seed : (g.day || 1);
  };
  const pickBiome = (id: string | null) => {
    const next = id === biomeId ? null : id;
    if (next) SFX.click();
    setBiomeId(next);
  };
  const pickBiomeAt = (x: number, y: number) => pickBiome(biomeAt(x, y, mapCanvasW, mapCanvasH, seedForMap()));

  const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    // Sem isto o navegador gera um clique depois do toque, que cai no fundo do card
    // recém-aberto e o fecha na hora.
    if (e.cancelable) e.preventDefault();
    // Task: se foi um tap (sem mover), tratar como click no marcador de rota.
    if (!dragMoved.current && e.changedTouches.length === 1) {
      const t = e.changedTouches[0];
      const canvas = mapCanvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        let clickX = (t.clientX - rect.left) * scaleX;
        let clickY = (t.clientY - rect.top) * scaleY;
        const panX = panRef.current.x * scaleX;
        const panY = panRef.current.y * scaleY;
        const z = zoomRef.current || 1;
        clickX = (clickX - mapCanvasW / 2 - panX) / z + mapCanvasW / 2;
        clickY = (clickY - mapCanvasH / 2 - panY) / z + mapCanvasH / 2;
        const spots = getMapHotspots(canvas.width, canvas.height, gsRef.current);
        let best: MapHotspot | null = null;
        let bestDist = Infinity;
        for (const s of spots) {
          const dx = clickX - s.x;
          const dy = clickY - s.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          const hitR = s.r * Math.max(1, z);
          if (d <= hitR && d < bestDist) { best = s; bestDist = d; }
        }
        if (best) {
          SFX.click();
          if (best.id === 'rancho') showScreen('ranch');
          else if (best.id === 'cidade') showScreen('city');
          else if (best.id === 'coliseu') showScreen('coliseum');
          else if (best.id === 'dungeon') showScreen('dungeon');
          else { setSelectedRouteId(best.id); setMapRouteModalOpen(true); }
        } else {
          pickBiomeAt(clickX, clickY);
        }
      }
    }
    isDragging.current = false;
    pinchDistStart.current = 0;
    touchJustEnded.current = true;  // Task: suprime o click sintético do mouse que vem após touchend
    setTimeout(() => { touchJustEnded.current = false; }, 300);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isDragging.current) return; // não clicar se estava arrastando
    // Task: ignorar clique que vem logo após um drag (mouseup→click fantasma)
    if (dragMoved.current) { dragMoved.current = false; return; }
    // Task: ignorar click sintético após touchend (mobile já tratou o tap em handleTouchEnd)
    if (touchJustEnded.current) { return; }
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    // Converter coords do clique para coords do canvas (internal resolution)
    let clickX = (e.clientX - rect.left) * scaleX;
    let clickY = (e.clientY - rect.top) * scaleY;
    // Task: CORRIGIR hit-test após zoom/pan.
    // Render aplica (em coords de canvas): translate(w/2 + panX, h/2 + panY); scale(z); translate(-w/2, -h/2)
    // onde panX = pan.x * displayToCanvas (pan está em DISPLAY pixels, precisa converter).
    // Forward: cx = (wx - w/2) * z + w/2 + panX
    // Inverso: wx = (cx - w/2 - panX) / z + w/2
    const panX = panRef.current.x * scaleX;
    const panY = panRef.current.y * scaleY;
    const z = zoomRef.current || 1;
    clickX = (clickX - mapCanvasW / 2 - panX) / z + mapCanvasW / 2;
    clickY = (clickY - mapCanvasH / 2 - panY) / z + mapCanvasH / 2;
    const spots = getMapHotspots(canvas.width, canvas.height, gsRef.current);
    // Hit-test: menor hotspot mais próximo dentro do raio.
    let best: MapHotspot | null = null;
    let bestDist = Infinity;
    for (const s of spots) {
      const dx = clickX - s.x;
      const dy = clickY - s.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      // Task: ampliar raio de clique proporcional ao zoom (mais fácil clicar quando zoomed in)
      const hitR = s.r * Math.max(1, z);
      if (d <= hitR && d < bestDist) {
        best = s;
        bestDist = d;
      }
    }
    if (!best) { pickBiomeAt(clickX, clickY); return; }
    SFX.click();
    if (best.id === 'rancho') {
      showScreen('ranch');
    } else if (best.id === 'cidade') {
      showScreen('city');
    } else if (best.id === 'coliseu') {
      showScreen('coliseum');
    } else if (best.id === 'dungeon') {
      showScreen('dungeon');
    } else {
      setSelectedRouteId(best.id);
      setMapRouteModalOpen(true);
    }
  };

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isDragging.current) return;
    const canvas = mapCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    let x = (e.clientX - rect.left) * scaleX;
    let y = (e.clientY - rect.top) * scaleY;
    // Task: mesma inversão corrigida do click (pan em display pixels → canvas pixels)
    const panX = panRef.current.x * scaleX;
    const panY = panRef.current.y * scaleY;
    const z = zoomRef.current || 1;
    x = (x - mapCanvasW / 2 - panX) / z + mapCanvasW / 2;
    y = (y - mapCanvasH / 2 - panY) / z + mapCanvasH / 2;
    const spots = getMapHotspots(canvas.width, canvas.height, gsRef.current);
    let hover = false;
    for (const s of spots) {
      const dx = x - s.x;
      const dy = y - s.y;
      const hitR = s.r * Math.max(1, z);
      if (Math.sqrt(dx * dx + dy * dy) <= hitR) { hover = true; break; }
    }
    canvas.style.cursor = hover ? 'pointer' : 'grab';
  };

  return (
    <div id="screen-map" className={`rr-screen ${screen === 'map' ? 'active' : ''}`} style={{ paddingTop: 10 }}>
      {/* Top bar — dia/ouro/estação + voltar ao rancho + som */}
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
          <span className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }} title="Mapa do Mundo">
            <i className="fas fa-map-location-dot mr-1" style={{ color: 'var(--rr-a)' }}></i>
            Mapa-Mundi
          </span>
        </div>
        <div className="rr-ranch-header-btns flex items-center gap-2 flex-wrap">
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

      {/* Layout: canvas em cima + faixa de legenda embaixo + área de ações */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
        <div style={{ position: 'relative', maxHeight: '75vh', overflow: 'hidden', borderRadius: 12, border: '6px solid #c4a878', boxShadow: 'inset 0 0 20px rgba(90, 70, 40, 0.4), 0 2px 8px rgba(0,0,0,0.3)', background: 'linear-gradient(180deg, #1a3a5c 0%, #2a5a8c 50%, #1a3a5c 100%)' }}>
          <canvas
            ref={mapCanvasRef}
            className="rr-env-canvas"
            width={mapCanvasW}
            height={mapCanvasH}
            onClick={handleCanvasClick}
            onMouseMove={handleDrag}
            onMouseDown={handleMouseDown}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onWheel={handleWheel}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            style={{ cursor: 'grab', background: 'transparent', touchAction: 'none', display: 'block', width: '100%', height: 'auto' }}
          />
          {/* Controles de zoom — reset ANTES do "−" para não empurrar os botões ao aparecer/desaparecer */}
          <div style={{ position: 'absolute', bottom: 8, right: 8, display: 'flex', gap: 4, zIndex: 10 }}>
            {zoom !== 1 && (
              <button
                className="rr-btn rr-btn-sm"
                onClick={() => { setZoom(1); setPan(centeredPan()); }}
                style={{ padding: '4px 8px', fontSize: 11 }}
                title="Resetar zoom (centralizar)"
              ><i className="fas fa-arrows-to-circle"></i></button>
            )}
            <button
              className="rr-btn rr-btn-sm"
              onClick={() => { const z = Math.max(1, zoomRef.current - 0.3); setZoom(z); setPan(clampPan(panRef.current, z)); }}
              style={{ padding: '4px 10px', fontSize: 14 }}
              title="Diminuir zoom"
            >−</button>
            <span style={{ color: 'var(--rr-t)', fontSize: 11, alignSelf: 'center', minWidth: 32, textAlign: 'center' }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              className="rr-btn rr-btn-sm"
              onClick={() => { const z = Math.min(4, zoomRef.current + 0.3); setZoom(z); }}
              style={{ padding: '4px 10px', fontSize: 14 }}
              title="Aumentar zoom"
            >+</button>
          </div>
        </div>

        {/* Card do bioma em destaque */}
        {(() => {
          const b = COMBAT_BIOMES.find((x) => x.id === biomeId);
          if (!b) return null;
          const m = gsRef.current.monster;
          const strong = m ? b.elements.filter((e) => getStrengths(m.element).includes(e)) : [];
          const weak = m ? b.elements.filter((e) => getWeaknesses(m.element).includes(e)) : [];
          const count = getAvailableMapRoutes(gsRef.current, mapCanvasW, mapCanvasH).filter((r) => r.biome?.id === b.id).length;
          const names = (list: ElementKey[]) => list.map((e) => EL[e].name).join(', ');
          return (
            <div className="rr-card" style={{ padding: '8px 12px', borderColor: b.color }}>
              <div className="flex items-center justify-between gap-2">
                <span className="rr-font-cinzel text-sm font-bold truncate" style={{ color: 'var(--rr-al)' }}>{b.emoji} {b.name}</span>
                <button className="rr-btn rr-btn-sm shrink-0" style={{ padding: '2px 10px' }} onClick={() => pickBiome(null)} aria-label="Fechar bioma">
                  <i className="fas fa-xmark"></i>
                </button>
              </div>
              <div className="flex gap-3 flex-wrap text-xs mt-1">
                {b.elements.map((e) => (
                  <span key={e} style={{ color: EL[e].color }}><i className={`fas ${EL[e].icon} mr-1`}></i>{EL[e].name}</span>
                ))}
                <span style={{ color: 'var(--rr-m)' }}>{count === 0 ? 'Sem rotas aqui agora' : `${count} rota(s) esta semana`}</span>
              </div>
              {m && (
                <div className="text-xs mt-1">
                  {strong.length > 0 && <div style={{ color: '#2ecc71' }}>▲ {m.name} é forte contra {names(strong)}</div>}
                  {weak.length > 0 && <div style={{ color: '#ff6b6b' }}>▼ {m.name} é fraco contra {names(weak)}</div>}
                  {strong.length === 0 && weak.length === 0 && <div style={{ color: 'var(--rr-m)' }}>Sem vantagem ou desvantagem aqui.</div>}
                </div>
              )}
            </div>
          );
        })()}

        {/* ÁREA DE AÇÃO — botões CIDADE / RANCHO / COLISEU / ROTAS */}
        <div className="rr-map-actions">
          <button
            className="rr-btn"
            onClick={() => { SFX.click(); showScreen('ranch'); }}
            title="Ir para o Rancho"
          >
            <i className="fas fa-house-chimney mr-1"></i>Rancho
          </button>
          <button
            className="rr-btn"
            onClick={() => { SFX.click(); showScreen('city'); }}
            title="Ir para a Cidade"
          >
            <i className="fas fa-city mr-1"></i>Cidade
          </button>
          <button
            className="rr-btn"
            onClick={() => { SFX.click(); showScreen('coliseum'); }}
            title="Entrar no Coliseu"
          >
            <i className="fas fa-trophy mr-1"></i>Coliseu
          </button>
          <button
            className="rr-btn rr-btn-map"
            onClick={() => { SFX.click(); setRouteSelectOpen(true); }}
            title="Abrir seleção de rotas"
          >
            <i className="fas fa-route mr-1"></i>Rotas
          </button>
        </div>

        {/* ===== v0.44.8: Quadro da masmorra ativa (quando existente) =====
            Quadro na área de rotas do mapa, renderizado SOMENTE quando há uma
            masmorra descoberta e não expirada (mesma condição do marcador 🏰 do
            canvas em getMapHotspots: gs.dungeon presente). Identidade escura:
            borda/ícone na cor do tipo (DUNGEON_TYPES), fundo em degradê âmbar
            sombrio — combina com o marcador pulsante do canvas. Clique entra na
            masmorra pelo MESMO fluxo do marcador: showScreen('dungeon'). */}
        {activeDungeon && dungeonTypeDef && (
          <div
            role="button"
            tabIndex={0}
            aria-label={`Entrar na masmorra: ${dungeonTypeDef.name}`}
            title={`Entrar na ${dungeonTypeDef.name}`}
            onClick={() => { SFX.click(); showScreen('dungeon'); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                SFX.click();
                showScreen('dungeon');
              }
            }}
            className="rr-map-dungeon-card"
            style={{
              maxWidth: 520, margin: '0 auto', width: '100%',
              padding: '8px 12px', textAlign: 'left', cursor: 'pointer',
              background: 'linear-gradient(135deg, rgba(218,165,32,0.12), rgba(22,16,32,0.45))',
              border: `1px solid ${dungeonTypeDef.color}`,
              borderLeft: `4px solid ${dungeonTypeDef.color}`,
              borderRadius: 8,
            }}
          >
            {/* Linha 1: ícone do tipo + nome + nível (?? até revelar, como no marcador) */}
            <div className="flex items-center gap-2 w-full">
              <i className={`fas ${dungeonTypeDef.icon}`} style={{ color: dungeonTypeDef.color, fontSize: 18 }}></i>
              <span className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }}>{dungeonTypeDef.name}</span>
              <span className="text-xs" style={{ marginLeft: 'auto', color: '#daa520' }}>
                <i className="fas fa-star mr-0.5"></i>{activeDungeon.levelRevealed ? `Nv.${activeDungeon.level}` : 'Nv.??'}
              </span>
            </div>
            {/* Linha 2: descrição curta do tipo de masmorra (dungeonLogic DUNGEON_TYPES) */}
            <p className="text-xs" style={{ color: 'var(--rr-m)', textAlign: 'left', marginTop: 4 }}>{dungeonTypeDef.desc}</p>
            {/* Linha 3: metadados — validade (colapsa), salas exploradas, relíquia da guilda, boss */}
            <div className="flex gap-3 text-xs flex-wrap" style={{ marginTop: 2 }}>
              <span style={{ color: '#daa520' }}>
                <i className="fas fa-hourglass-half mr-0.5"></i>
                {dungeonDaysLeft <= 0 ? 'Colapsa hoje!' : `Colapsa em ${dungeonDaysLeft} dia(s)`}
              </span>
              <span style={{ color: 'var(--rr-m)' }}>
                <i className="fas fa-door-open mr-0.5"></i>{dungeonExplored} salas descobertas
              </span>
              {dungeonBossDown && (
                <span style={{ color: '#2ecc71' }}><i className="fas fa-skull-crossbones mr-0.5"></i>Boss derrotado</span>
              )}
            </div>
            {/* Rodapé: dica de entrada */}
            <p className="text-xs" style={{ color: 'var(--rr-m)', fontStyle: 'italic', marginTop: 4 }}>
              <i className="fas fa-location-arrow mr-1"></i>Masmorra ativa no mapa — clique para entrar.
            </p>
          </div>
        )}

        {/* Legenda de biomas — cartão compacto em 2 colunas (mais elegante que faixa cheia) */}
        <aside className="rr-map-legend" style={{
          padding: '8px 12px', background: 'var(--rr-c)', borderRadius: 8,
          border: '1px solid var(--rr-br)', fontSize: 11,
          maxWidth: 520, margin: '0 auto', width: '100%',
        }}>
          <div className="flex items-center justify-between mb-2">
            <span className="rr-font-cinzel" style={{ color: 'var(--rr-al)', fontWeight: 700, fontSize: 11, whiteSpace: 'nowrap' }}>
              <i className="fas fa-compass mr-1"></i>Biomas
            </span>
            <span style={{ color: 'var(--rr-m)', fontSize: 10, whiteSpace: 'nowrap' }}>
              <i className="fas fa-hand-pointer mr-1"></i>Toque para destacar
            </span>
          </div>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: '4px 14px',
          }}>
            {COMBAT_BIOMES.map((b) => (
              <button
                key={b.id}
                type="button"
                className="flex items-center gap-1"
                aria-pressed={biomeId === b.id}
                title={b.description}
                style={{
                  color: 'var(--rr-t)', minWidth: 0, padding: '6px 4px', borderRadius: 6, cursor: 'pointer', textAlign: 'left',
                  border: `1px solid ${biomeId === b.id ? b.color : 'transparent'}`,
                  background: biomeId === b.id ? `${b.color}30` : 'transparent',
                }}
                onClick={() => {
                  pickBiome(b.id);
                  if (biomeId !== b.id) mapCanvasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              >
                <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: b.color, border: `1px solid ${b.color2}`, flexShrink: 0 }}></span>
                <span style={{ fontSize: 11, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.emoji} {b.name}</span>
              </button>
            ))}
          </div>
        </aside>
      </div>

      {/* ===== Task: Modal tutorial do mapa-mundi (primeira vez) ===== */}
      {/* Explica como funciona o mapa + ícones + marcadores. 5s de espera para validar. */}
      {mapTutorialOpen && (
        <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 250 }}>
          <div className="rr-card anim-slide" style={{ maxWidth: 520, width: '95%', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-3">
              <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
                <i className="fas fa-map-location-dot mr-2" style={{ color: 'var(--rr-a)' }}></i>
                Mapa-Mundi
              </h3>
              <span style={{ fontSize: 10, color: 'var(--rr-m)', opacity: 0.7 }}>{GAME_VERSION}</span>
            </div>

            {/* Como funciona */}
            <div style={{ marginBottom: 12 }}>
              <h4 className="rr-font-cinzel text-sm font-bold mb-1" style={{ color: 'var(--rr-a)' }}>
                <i className="fas fa-circle-info mr-1"></i>Como funciona
              </h4>
              <ul style={{ fontSize: 12, color: 'var(--rr-t)', paddingLeft: 18, lineHeight: 1.6, listStyle: 'disc' }}>
                <li>O mapa mostra a <strong>ilha principal</strong> onde seu rancho fica, cercada de oceano.</li>
                <li><strong>Arraste</strong> para mover (1 dedo no celular) ou <strong>pinça</strong> para zoom (2 dedos).</li>
                <li>Use os botões <strong>− / +</strong> para ajustar o zoom, e <strong>⟳</strong> para centralizar.</li>
                <li>A ilha tem <strong>10 biomas</strong> com cores diferentes — cada um direciona o elemento dos inimigos.</li>
                <li><strong>Clique</strong> num marcador brilhante para ver detalhes da rota e iniciar batalha.</li>
              </ul>
            </div>

            {/* Ícones existentes */}
            <div style={{ marginBottom: 12 }}>
              <h4 className="rr-font-cinzel text-sm font-bold mb-1" style={{ color: 'var(--rr-a)' }}>
                <i className="fas fa-icons mr-1"></i>Ícones do mapa
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 11, color: 'var(--rr-t)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 16 }}>🏡</span>
                  <span><strong>Rancho</strong> — sua base (casa)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 16 }}>🏙️</span>
                  <span><strong>Cidade</strong> — loja e guilda</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 16 }}>🏛️</span>
                  <span><strong>Coliseu</strong> — torneios entre rancheiros</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 12, height: 12, borderRadius: '50%', background: '#fff8dc', border: '2px solid #f0c040', boxShadow: '0 0 6px #f0c040', display: 'inline-block' }}></span>
                  <span><strong>Bola clara</strong> — rota normal (fácil)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 14, height: 14, position: 'relative', display: 'inline-block' }}>
                    <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#fff8dc', border: '1.5px solid #f0c040' }}></span>
                    <span style={{ position: 'absolute', top: -3, left: '50%', transform: 'translateX(-50%) rotate(0deg)', width: 0, height: 0, borderLeft: '3px solid transparent', borderRight: '3px solid transparent', borderBottom: '5px solid #f0c040' }}></span>
                  </span>
                  <span><strong>Bola + 3 triângulos</strong> — rota média</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 14, height: 14, position: 'relative', display: 'inline-block' }}>
                    <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#fff8dc', border: '1.5px solid #e74c3c' }}></span>
                    <span style={{ position: 'absolute', top: -3, left: '50%', transform: 'translateX(-50%)', width: 0, height: 0, borderLeft: '3px solid transparent', borderRight: '3px solid transparent', borderBottom: '5px solid #e74c3c' }}></span>
                  </span>
                  <span><strong>Bola + 5 triângulos</strong> — rota difícil</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 14 }}>🌀</span>
                  <span><strong>Portal elemental</strong> — rota elemental</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 14 }}>💀</span>
                  <span><strong>Estrela roxa</strong> — RAID (boss)</span>
                </div>
              </div>
            </div>

            {/* Dica de biomas */}
            <div style={{ marginBottom: 12, padding: '6px 8px', background: 'var(--rr-c)', borderRadius: 6, border: '1px solid var(--rr-br)', fontSize: 11, color: 'var(--rr-m)' }}>
              <i className="fas fa-lightbulb mr-1" style={{ color: '#f0c040' }}></i>
              <strong>Dica:</strong> Cada bioma direciona o <strong>elemento</strong> dos inimigos das rotas que aparecem nele. Ex: rotas no <strong>Vulcão</strong> tendem a ter inimigos Ignis. As rotas mudam de posição toda semana!
            </div>

            {/* Botão validar — desabilitado por 5s */}
            <button
              className="rr-btn w-full"
              onClick={closeMapTutorial}
              disabled={tutorialWait > 0}
              style={tutorialWait > 0
                ? { opacity: 0.5, cursor: 'not-allowed' }
                : { borderColor: '#2ecc71', color: '#2ecc71' }}
            >
              {tutorialWait > 0 ? (
                <><i className="fas fa-clock mr-1"></i>Aguarde {tutorialWait}s...</>
              ) : (
                <><i className="fas fa-check mr-1"></i>Entendi, vamos explorar!</>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
