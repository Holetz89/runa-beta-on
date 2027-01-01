// ===== v0.41: Lógica de Masmorras / Derrelitos / Cavernas =====
//
// Mecânica de exploração roguelike no mapa. Estrutura antiga descoberta via
// evento de streak de combate (5% de chance). Validade de 30 dias corridos.
// Labirinto gerado por Binary Space Partitioning (BSP) com 10-20 salas
// interconectadas por corredores.
//
// Regras das salas:
//   - Máx 1 monstro por sala; às vezes vazio; às vezes tesouro.
//   - Sala mais ao fundo (mais distante da entrada) = boss.
//   - Salas ocultas: só reveladas após busca (50% chance por busca).
//   - Tesouro: até 4x itens simples, equipamentos médios, 2% catalisador de fusão.
//   - Algumas masmorras contêm Relíquias da Guilda (em sala oculta).
//
// Ao sair para descansar/curar, algumas salas podem ser repovoadas com monstros.

import { tierDrop } from './equipTiers';
import { rollAncientEssence } from './loot';
import type { DungeonState, DungeonRoom, DungeonType, RelicType, Enemy, TrapType, TrapAction } from './types';
import { generateEnemy } from './gameLogic';
import { generateItemUid, getItemDef } from './itemsData';

// ===== PRNG determinístico (mulberry32) — reuse do monsterDraw =====
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let r = Math.imul(s ^ (s >>> 15), 1 | s);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// ===== v0.44.3: Constantes de tuning movidas para dungeonConfig.ts =====
//   Ajuste TODAS as probabilidades/custos da masmorra em:
//   src/components/game/dungeonConfig.ts
import {
  DUNGEON_DURATION_DAYS,
  DUNGEON_DISCOVERY_CHANCE,
  DUNGEON_MIN_STREAK,
  DUNGEON_SEARCH_ENERGY_COST,
  DUNGEON_HIDDEN_FIND_CHANCE,
  DUNGEON_TRAP_IDENTIFY_CHANCE,
  TRAP_PREPARED_BONUS,
  TRAP_DEFEND_DAMAGE_MULT,
  TRAP_DEFEND_ENERGY_MULT,
  TRAP_DISARM_FAIL_MULT, TRAP_HP_PCT, BOSS_HP_MULT, BOSS_ATTACK_MULT, BOSS_GUARD_MULT, DUNGEON_ATTACK_MULT,
  TRAP_CURSE_HAPPINESS_MIN,
  TRAP_CURSE_HAPPINESS_SPAN,
  DUNGEON_LOOP_RATIO,
  DUNGEON_RELIC_CHANCE,
  PEDESTAL_NOTHING_CHANCE_START,
  PEDESTAL_NOTHING_CHANCE_MIN,
  PEDESTAL_NOTHING_STEP,
  PEDESTAL_MAX_FAVOR,
  DUNGEON_REPOPULATE_CHANCE,
  DARK_DUNGEON_CHANCE,
  DARK_HP_MULT,
  DARK_ATTACK_MULT,
  DARK_GUARD_MULT,
  DARK_REWARD_MULT,
} from './dungeonConfig';

// Re-exporta para manter as importações existentes funcionando.
export {
  DUNGEON_DURATION_DAYS,
  DUNGEON_DISCOVERY_CHANCE,
  DUNGEON_MIN_STREAK,
  DUNGEON_SEARCH_ENERGY_COST,
  DUNGEON_HIDDEN_FIND_CHANCE,
  DUNGEON_TRAP_IDENTIFY_CHANCE,
  TRAP_PREPARED_BONUS,
  PEDESTAL_MAX_FAVOR,
} from './dungeonConfig';

// ===== v0.42: Rework das armadilhas =====
// Busca pode IDENTIFICAR uma armadilha em sala adjacente. Identificada,
//   ela aparece no mapa com um marcador laranja (o TIPO nunca é revelado) e
//   continua ATIVA — dispara em qualquer entrada, por qualquer caminho.

// Poder da armadilha escala com o nível da masmorra (calibrado contra stats de
//   generateEnemy: level 1 ~ 9-14 de stat, level 10 ~ 20-35, level 20 ~ 40-60).
export function getTrapPower(dungeonLevel: number): number {
  return 6 + dungeonLevel * 3;
}

export interface TrapChances {
  escape: number;   // % — Velocidade
  defend: number;    // % — Defesa
  disarm: number;    // % — Mágica
}

// Calcula as chances de cada escolha contra a armadilha, a partir dos stats do
//   monstro. Armadilha IDENTIFICADA (jogador avistou a tempo): +15% em todas.
export function getTrapChances(
  room: DungeonRoom,
  dungeonLevel: number,
  stats: { speed: number; defense: number; magic: number },
): TrapChances {
  const power = getTrapPower(dungeonLevel);
  const bonus = room.trapIdentified && !room.trapResolved ? TRAP_PREPARED_BONUS : 0;
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  return {
    // Escapar: base 28% + 1.2%/ponto de Velocidade acima do poder da armadilha
    escape: clamp(28 + (stats.speed - power) * 1.2 + bonus, 8, 85),
    // Defender: base 38% + 1.0%/ponto de Defesa — a opção "segura": mesmo
    //   fracassando leva o efeito cheio, mas acertando amortece bastante
    defend: clamp(38 + (stats.defense - power) * 1.0 + bonus, 12, 90),
    // Desarmar: base 18% + 1.6%/ponto de Mágica — arriscada: falhar custa 20% a
    //   mais, mas acertar desativa a armadilha e recupera componentes (ouro)
    disarm: clamp(18 + (stats.magic - power) * 1.6 + bonus, 5, 75),
  };
}

// Tolerância de nível: ±2 além da tolerância normal de combate (que é ±1).
export function getDungeonLevel(playerLevel: number, rng: () => number): number {
  return Math.max(1, playerLevel - 2 + Math.floor(rng() * 5)); // playerLevel-2 .. playerLevel+2
}

// Tipos de masmorra com metadata visual/nome.
export const DUNGEON_TYPES: Array<{
  type: DungeonType; name: string; icon: string; color: string; emoji: string;
  desc: string;
}> = [
  { type: 'caverna', name: 'Caverna Antiga', icon: 'fa-mountain', color: '#8B6914', emoji: '🕳️',
    desc: 'Uma caverna esculpida pelo tempo, cheia de criaturas subterrâneas.' },
  { type: 'derrelito', name: 'Derrelito Esquecido', icon: 'fa-dungeon', color: '#6B5B3E', emoji: '🏚️',
    desc: 'Ruínas de uma civilização perdida, ainda guardando seus segredos.' },
  { type: 'masmorra', name: 'Masmorra Profunda', icon: 'fa-skull', color: '#4a3a5a', emoji: '🔒',
    desc: 'Uma masmorra sinistra, lar de criaturas das sombras.' },
];

export function getDungeonTypeDef(type: DungeonType) {
  return DUNGEON_TYPES.find((d) => d.type === type) ?? DUNGEON_TYPES[0];
}

// ===== Relíquias da Guilda =====
// 4 tipos de relíquia, cada uma com PR/tickets diferentes.
export const RELIC_DEFS: Array<{
  type: RelicType; name: string; itemId: string; pr: number; tokens: number;
  icon: string; color: string; desc: string;
}> = [
  { type: 'longa', name: 'Relíquia Longa', itemId: 'guild_relic_longa',
    pr: 8, tokens: 3, icon: 'fa-scroll', color: '#daa520',
    desc: 'Uma relíquia alongada, coberta de runas antigas.' },
  { type: 'pequena', name: 'Relíquia Pequena', itemId: 'guild_relic_pequena',
    pr: 5, tokens: 2, icon: 'fa-gem', color: '#b388ff',
    desc: 'Uma pequena relíquia intacta.' },
  { type: 'fraturada', name: 'Relíquia Fraturada', itemId: 'guild_relic_fraturada',
    pr: 3, tokens: 1, icon: 'fa-puzzle-piece', color: '#e74c3c',
    desc: 'Uma relíquia quebrada em pedaços.' },
  { type: 'delicada', name: 'Relíquia Delicada', itemId: 'guild_relic_delicada',
    pr: 12, tokens: 5, icon: 'fa-feather', color: '#2ecc71',
    desc: 'Uma relíquia frágil e rara.' },
];

export function getRelicDef(type: RelicType) {
  return RELIC_DEFS.find((r) => r.type === type)!;
}

// ===== v0.41.5: Geração de masmorra (Physics Push + MST + Loops) =====
// Substitui o BSP antigo. Algoritmo:
// 1. Spawn aleatório de retângulos com aspect ratio controlado (sem retângulos altos)
// 2. Physics Push: empurra retângulos sobrepostos até não haver colisão
// 3. Nearest-neighbor graph (aproximação de Delaunay)
// 4. MST (Prim) garante alcançabilidade — sem caminhos "para trás" obrigatórios
// 5. Loops: ~15% das arestas não-MST como atalhos

interface RoomCandidate {
  x: number; y: number; w: number; h: number;
  cx: number; cy: number;
}

// Conecta duas salas por corredor.
function connectRooms(a: DungeonRoom, b: DungeonRoom): void {
  if (!a.connections.includes(b.id)) a.connections.push(b.id);
  if (!b.connections.includes(a.id)) b.connections.push(a.id);
}

// Physics separation: empurra retângulos sobrepostos até não haver colisão.
function separateRooms(candidates: RoomCandidate[], iterations: number): void {
  for (let iter = 0; iter < iterations; iter++) {
    let anyOverlap = false;
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        const a = candidates[i], b = candidates[j];
        const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (overlapX > 0 && overlapY > 0) {
          anyOverlap = true;
          if (overlapX < overlapY) {
            const push = overlapX / 2 + 1;
            if (a.cx < b.cx) { a.x -= push; b.x += push; } else { a.x += push; b.x -= push; }
          } else {
            const push = overlapY / 2 + 1;
            if (a.cy < b.cy) { a.y -= push; b.y += push; } else { a.y += push; b.y -= push; }
          }
          a.cx = a.x + a.w / 2; a.cy = a.y + a.h / 2;
          b.cx = b.x + b.w / 2; b.cy = b.y + b.h / 2;
        }
      }
    }
    if (!anyOverlap) break;
  }
}

// MST via Prim: garante que toda sala é alcançável a partir de qualquer outra.
// v0.44.4 FIX CRÍTICO: o Prim usava apenas as arestas nearest-neighbor (2 por
//   sala). Quando o physics push espalhava as salas em clusters, esse grafo
//   ficava DESCONEXO — o Prim conectava só o componente da sala 0 e dava
//   `break` silencioso. Resultado (reproduzido com os dados do Holetz89, dia
//   1680): 36% das dungeons tinham salas ISOLADAS (sem conexão) e 13,6% nasciam
//   com a ENTRADA isolada — o jogador entrava e via "só uma sala", com o boss
//   inalcançável (dungeon injogável). Agora, sem aresta cruzando o corte, o
//   Prim liga o componente visitado à sala não-visitada mais próxima usando o
//   GRAFO COMPLETO (distância entre centros) — a MST sempre cobre TODAS as salas.
function buildMST(rooms: DungeonRoom[], edges: Array<[number, number, number]>): Array<[number, number]> {
  const mst: Array<[number, number]> = [];
  const visited = new Set<number>([0]);
  while (visited.size < rooms.length) {
    let minEdge: [number, number, number] | null = null;
    for (const [a, b, d] of edges) {
      if (visited.has(a) && !visited.has(b)) {
        if (!minEdge || d < minEdge[2]) minEdge = [a, b, d];
      } else if (visited.has(b) && !visited.has(a)) {
        if (!minEdge || d < minEdge[2]) minEdge = [b, a, d];
      }
    }
    // v0.44.4: fallback — grafo nearest-neighbor desconexo: liga o componente
    //   visitado à sala não-visitada mais próxima (grafo completo).
    if (!minEdge) {
      let bestFrom = -1, bestTo = -1, bestDist = Infinity;
      for (const from of visited) {
        const rf = rooms.find((r) => r.id === from);
        if (!rf) continue;
        for (const r of rooms) {
          if (visited.has(r.id)) continue;
          const dist = Math.hypot(rf.cx - r.cx, rf.cy - r.cy);
          if (dist < bestDist) { bestDist = dist; bestFrom = rf.id; bestTo = r.id; }
        }
      }
      if (bestFrom === -1) break; // não há mais salas fora da árvore
      minEdge = [bestFrom, bestTo, bestDist];
    }
    mst.push([minEdge[0], minEdge[1]]);
    visited.add(minEdge[1]);
  }
  return mst;
}

// BFS para calcular distância (em salas) da entrada a cada sala.
function bfsDistances(rooms: DungeonRoom[], startId: number): Map<number, number> {
  const dist = new Map<number, number>();
  dist.set(startId, 0);
  const queue = [startId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const room = rooms.find((r) => r.id === cur);
    if (!room) continue;
    for (const next of room.connections) {
      if (!dist.has(next)) {
        dist.set(next, (dist.get(cur) || 0) + 1);
        queue.push(next);
      }
    }
  }
  return dist;
}

// ===== Tesouro =====
// Tabela de drops de tesouro (itens simples podem vir até 4x).
const SIMPLE_TREASURE_ITEMS = [
  'potion_hp_small', 'potion_hp_medium', 'potion_energy', 'antidote',
  'bomb_fire', 'bomb_ice', 'fragment_ignis', 'fragment_aqua', 'fragment_terra',
  'fragment_ventus', 'essence_crystal',
];
const MEDIUM_EQUIPMENT_ITEMS = [
  'amulet_hp', 'amulet_atk', 'amulet_def', 'amulet_spd', 'amulet_mag',
  'amulet_lucky', 'amult_balanced', 'pendant_shield_basic', 'pendant_shadow_basic',
];
const FUSION_CATALYST_IDS = [
  'catalyst_inferno', 'catalyst_tempest', 'catalyst_eclipse', 'catalyst_prism',
  'catalyst_crypt', 'catalyst_abyss', 'catalyst_shadowflame',
  // v0.44.6: CATALYST-ONLY (Chama Celeste / Miragem)
  'catalyst_phoenix', 'catalyst_mirage',
];

function rollTreasure(rng: () => number, dungeonLevel: number): { gold?: number; itemId?: string; itemCount?: number } {
  // Tesouro raro: Biofruto de Sobrecarga (2%).
  if (rng() < 0.02) return { itemId: 'biofruit_overload', itemCount: 1 };
  const roll = rng();
  if (roll < 0.40) {
    // Ouro puro — escala com nível da masmorra.
    return { gold: 30 + dungeonLevel * 8 + Math.floor(rng() * 40) };
  } else if (roll < 0.70) {
    // Item simples (até 4x)
    const itemId = SIMPLE_TREASURE_ITEMS[Math.floor(rng() * SIMPLE_TREASURE_ITEMS.length)];
    const count = 1 + Math.floor(rng() * 4);
    return { itemId, itemCount: count };
  } else if (roll < 0.90) {
    // Equipamento médio
    const itemId = tierDrop(MEDIUM_EQUIPMENT_ITEMS[Math.floor(rng() * MEDIUM_EQUIPMENT_ITEMS.length)], dungeonLevel, rng);
    return { itemId, itemCount: 1 };
  } else if (roll < 0.92) {
    // Catalisador de fusão (2%)
    const itemId = FUSION_CATALYST_IDS[Math.floor(rng() * FUSION_CATALYST_IDS.length)];
    return { itemId, itemCount: 1 };
  } else {
    // Ouro + item simples (combo)
    const itemId = SIMPLE_TREASURE_ITEMS[Math.floor(rng() * SIMPLE_TREASURE_ITEMS.length)];
    return { gold: 20 + dungeonLevel * 4, itemId, itemCount: 1 + Math.floor(rng() * 2) };
  }
}

// Item escondido numa sala (achado pela Busca). Ouro e recursos básicos são
// o mais comum; o restante é raro.
export const SEARCH_ITEM_CHANCE = 0.30;
const BASIC_RESOURCES = ['fragment_ignis', 'fragment_aqua', 'fragment_terra', 'fragment_ventus', 'essence_crystal'];
const SEARCH_CONSUMABLES = ['potion_hp_small', 'potion_hp_medium', 'potion_energy', 'antidote', 'bomb_fire', 'bomb_ice'];

function rollSearchTreasure(rng: () => number, dungeonLevel: number): { gold?: number; itemId?: string; itemCount?: number } {
  const pick = (ids: string[]) => ids[Math.floor(rng() * ids.length)];
  const roll = rng();
  if (roll < 0.44) return { gold: 30 + dungeonLevel * 8 + Math.floor(rng() * 40) }; // 44%
  if (roll < 0.74) return { itemId: pick(BASIC_RESOURCES), itemCount: 1 + Math.floor(rng() * 3) }; // 30%
  if (roll < 0.79) return { itemId: 'biofruit_charge', itemCount: 1 }; // 5%
  if (roll < 0.81) return { itemId: 'biofruit_overload', itemCount: 1 }; // 2%
  if (roll < 0.86) return { itemId: rollAncientEssence(rng), itemCount: 1 }; // 5%
  if (roll < 0.98) return { itemId: pick(SEARCH_CONSUMABLES), itemCount: 1 }; // 12%
  if (roll < 0.995) return { itemId: tierDrop(pick(MEDIUM_EQUIPMENT_ITEMS), dungeonLevel, rng), itemCount: 1 }; // 1,5%
  return { itemId: pick(FUSION_CATALYST_IDS), itemCount: 1 }; // 0,5%
}

function buffEnemy(e: Enemy, hp: number, atk: number, guard: number): Enemy {
  const up = (v: number, m: number) => Math.round(v * m);
  const maxHp = up(e.maxHp, hp);
  return { ...e, maxHp, hp: maxHp, attack: up(e.attack, atk), magic: up(e.magic, atk), defense: up(e.defense, guard), speed: up(e.speed, guard) };
}

// Monstro de masmorra sombria: mais vida e golpes mais fortes.
function darkEnemy(e: Enemy): Enemy {
  const up = (v: number, m: number) => Math.round(v * m);
  const maxHp = up(e.maxHp, DARK_HP_MULT);
  return {
    ...e, maxHp, hp: maxHp,
    attack: up(e.attack, DARK_ATTACK_MULT), magic: up(e.magic, DARK_ATTACK_MULT),
    defense: up(e.defense, DARK_GUARD_MULT), speed: up(e.speed, DARK_GUARD_MULT),
  };
}

function darkLoot<T extends { gold?: number; itemId?: string; itemCount?: number }>(loot: T, dark: boolean): T {
  if (!dark) return loot;
  if (loot.gold) loot.gold = Math.round(loot.gold * DARK_REWARD_MULT);
  // Só consumíveis e materiais ganham uma unidade a mais.
  if (loot.itemId && SIMPLE_TREASURE_ITEMS.includes(loot.itemId)) loot.itemCount = (loot.itemCount || 1) + 1;
  return loot;
}

// ===== Geração principal =====
// Cria uma nova masmorra completa (BSP + salas + conteúdo).
// seed: derivada do ranchSeed/dia para determinismo por jogador.
export function generateDungeon(
  seed: number,
  playerLevel: number,
  currentDay: number,
  type?: DungeonType,
  forceDark?: boolean,
): DungeonState {
  const rng = mulberry32((seed ^ 0x44554E47) >>> 0 || 1); // salt 'DUNG'
  const dType = type ?? DUNGEON_TYPES[Math.floor(rng() * DUNGEON_TYPES.length)].type;
  const level = getDungeonLevel(playerLevel, rng);
  const dungeonId = `dungeon_${currentDay}_${Math.floor(rng() * 9999)}`;

  const dark = forceDark ?? mulberry32((seed ^ 0x4441524B) >>> 0 || 1)() < DARK_DUNGEON_CHANCE; // salt 'DARK'

  // v0.41.5: Área do labirinto: 700x500 (renderiza escalado na tela).
  const AREA_W = 700;
  const AREA_H = 500;

  // 1. Spawn aleatório de salas com aspect ratio controlado (0.7-1.3 — sem retângulos altos)
  const ROOM_COUNT = 12 + Math.floor(rng() * 7) + (dark ? 4 : 0); // 12-18 salas (sombria: 16-22)
  const candidates: RoomCandidate[] = [];
  for (let i = 0; i < ROOM_COUNT; i++) {
    const w = 48 + Math.floor(rng() * 32); // 48-80px
    const aspect = 0.7 + rng() * 0.6;      // 0.7-1.3 (quase quadrado)
    const h = Math.floor(w * aspect);
    const x = rng() * (AREA_W - w);
    const y = rng() * (AREA_H - h);
    candidates.push({ x, y, w, h, cx: x + w / 2, cy: y + h / 2 });
  }

  // 2. Physics Push: empurra salas sobrepostas até não haver colisão.
  separateRooms(candidates, 40);

  // 3. Filtra salas dentro da área; se perdeu muitas, clampa na área.
  // v0.41.10: validação — garante no mínimo 5 salas e distribui em grid se preciso.
  let finalRooms = candidates.filter(r =>
    r.x >= 5 && r.y >= 5 && r.x + r.w <= AREA_W - 5 && r.y + r.h <= AREA_H - 5
  );
  if (finalRooms.length < 5) {
    // Fallback: clampa todas as salas na área
    finalRooms = candidates.map(r => ({
      x: Math.max(5, Math.min(AREA_W - r.w - 5, r.x)),
      y: Math.max(5, Math.min(AREA_H - r.h - 5, r.y)),
      w: r.w, h: r.h,
      cx: Math.max(5, Math.min(AREA_W - r.w - 5, r.x)) + r.w / 2,
      cy: Math.max(5, Math.min(AREA_H - r.h - 5, r.y)) + r.h / 2,
    }));
  }
  // v0.41.10: se ainda tem menos de 5 salas (deu muito errado), gera salas extras em grid
  if (finalRooms.length < 5) {
    const needed = 5 - finalRooms.length;
    for (let i = 0; i < needed; i++) {
      const w = 55, h = 50;
      const gx = 50 + (finalRooms.length % 4) * 120;
      const gy = 50 + Math.floor(finalRooms.length / 4) * 80;
      finalRooms.push({ x: gx, y: gy, w, h, cx: gx + w/2, cy: gy + h/2 });
    }
  }

  // Cria DungeonRoom objects
  const rooms: DungeonRoom[] = finalRooms.map((r, i) => ({
    id: i,
    x: r.x, y: r.y, w: r.w, h: r.h,
    cx: r.cx, cy: r.cy,
    connections: [],
    content: 'empty',
    searched: false,
    revealed: true,
    explored: false,
    cleared: false,
  }));

  // 4. Nearest-neighbor graph (aproximação de Delaunay): cada sala -> 2 vizinhos + próximos.
  const edges: Array<[number, number, number]> = [];
  for (let i = 0; i < rooms.length; i++) {
    const dists = rooms
      .map((r, j) => ({ j, d: Math.hypot(r.cx - rooms[i].cx, r.cy - rooms[i].cy) }))
      .filter(({ j }) => j !== i)
      .sort((a, b) => a.d - b.d);
    for (let k = 0; k < Math.min(2, dists.length); k++) {
      const j = dists[k].j;
      if (!edges.some(e => (e[0] === i && e[1] === j) || (e[0] === j && e[1] === i))) {
        edges.push([i, j, dists[k].d]);
      }
    }
  }

  // 5. MST (Prim) — garante alcançabilidade sem caminhos "para trás" obrigatórios.
  const mstEdges = buildMST(rooms, edges);

  // 6. Loops: adiciona ~15% das arestas não-MST como atalhos.
  const nonMst = edges.filter(([a, b]) =>
    !mstEdges.some(([ma, mb]) => (ma === a && mb === b) || (ma === b && mb === a))
  );
  for (let i = nonMst.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [nonMst[i], nonMst[j]] = [nonMst[j], nonMst[i]];
  }
  const loopCount = Math.floor(nonMst.length * DUNGEON_LOOP_RATIO);
  const finalEdges = [...mstEdges, ...nonMst.slice(0, loopCount)];

  // Adiciona conexões às salas.
  for (const [a, b] of finalEdges) {
    if (rooms[a] && rooms[b]) connectRooms(rooms[a], rooms[b]);
  }

  // Encontra a entrada (sala mais próxima do canto superior-esquerdo) e o
  // boss (sala mais distante da entrada por BFS).
  let entrance = rooms[0];
  let bestEntranceDist = Infinity;
  for (const r of rooms) {
    const d = Math.hypot(r.cx, r.cy); // distância da origem
    if (d < bestEntranceDist) { bestEntranceDist = d; entrance = r; }
  }
  const distances = bfsDistances(rooms, entrance.id);
  let bossRoom = entrance;
  let bestBossDist = -1;
  for (const [rid, d] of distances) {
    if (d > bestBossDist) { bestBossDist = d; bossRoom = rooms.find((r) => r.id === rid)!; }
  }
  // v0.41.10: validação — se entrada e boss são a mesma sala (poucas salas),
  //   força o boss para a sala mais distante geometricamente (não BFS).
  if (bossRoom.id === entrance.id && rooms.length > 1) {
    let farthest = rooms[0];
    let maxDist = -1;
    for (const r of rooms) {
      if (r.id === entrance.id) continue;
      const d = Math.hypot(r.cx - entrance.cx, r.cy - entrance.cy);
      if (d > maxDist) { maxDist = d; farthest = r; }
    }
    bossRoom = farthest;
  }

  entrance.content = 'empty';
  entrance.explored = true; // entrada começa explorada (segura)
  entrance.cleared = true;
  // v0.41.10: limpa o flag cleared do bossRoom se for diferente da entrada
  if (bossRoom.id !== entrance.id) bossRoom.cleared = false;
  bossRoom.content = 'boss';
  bossRoom.monster = buffEnemy(generateEnemy(level, 3, level + 3) as Enemy, BOSS_HP_MULT, BOSS_ATTACK_MULT, BOSS_GUARD_MULT);
  if (dark) bossRoom.monster = darkEnemy(bossRoom.monster);
  (bossRoom.monster as any).isBossMonster = true;

  // v0.41.5: Computa o caminho principal (entrada -> boss) via BFS com parents.
  //   Salas neste caminho NÃO podem ser ocultas — garante que o jogador sempre
  //   consegue chegar ao boss sem precisar revelar salas secretas.
  const mainPath = new Set<number>();
  const parents = new Map<number, number>();
  parents.set(entrance.id, -1);
  const bfsQueue = [entrance.id];
  while (bfsQueue.length > 0) {
    const cur = bfsQueue.shift()!;
    if (cur === bossRoom.id) break;
    const room = rooms.find((r) => r.id === cur);
    if (!room) continue;
    for (const next of room.connections) {
      if (!parents.has(next)) {
        parents.set(next, cur);
        bfsQueue.push(next);
      }
    }
  }
  // Reconstrói o caminho do boss até a entrada.
  let pathCur = bossRoom.id;
  while (pathCur !== -1) {
    mainPath.add(pathCur);
    pathCur = parents.get(pathCur) ?? -1;
  }

  // Decide se a masmorra tem relíquia da guilda (ver dungeonConfig.ts).
  const hasGuildRelic = rng() < DUNGEON_RELIC_CHANCE * (dark ? DARK_REWARD_MULT : 1);
  let relicType: RelicType | undefined;
  if (hasGuildRelic) {
    relicType = RELIC_DEFS[Math.floor(rng() * RELIC_DEFS.length)].type;
  }

  // Distribui conteúdo nas salas restantes.
  // v0.41.5: salas no caminho principal (mainPath) NÃO podem ser ocultas.
  const remaining = rooms.filter((r) => r.id !== entrance.id && r.id !== bossRoom.id);
  // Embaralha remaining com rng para distribuição determinística.
  for (let i = remaining.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
  }
  // Atribui: ~35% monstro, ~30% tesouro, ~20% vazio, ~15% oculta (relíquia vai numa oculta).
  // Salas no caminho principal só podem ser monster/treasure/empty (nunca hidden).
  let hiddenAssigned = false;
  for (const r of remaining) {
    const roll = rng();
    const onMainPath = mainPath.has(r.id);
    if (hasGuildRelic && !hiddenAssigned && roll < 0.12 && !onMainPath) {
      // Sala oculta com relíquia (só em ramificação lateral).
      r.content = 'guild_relic';
      r.revealed = false; // oculta até buscar
      r.relicType = relicType;
      hiddenAssigned = true;
    } else if (roll < 0.15 && !onMainPath) {
      // Sala oculta vazia ou com tesouro (só em ramificação lateral).
      r.content = 'hidden';
      r.revealed = false;
      // 50% das ocultas têm tesouro interno.
      if (rng() < 0.5) r.treasure = darkLoot(rollTreasure(rng, level), dark);
    } else if (roll < (dark ? 0.48 : 0.40)) {
      r.content = 'monster';
      r.monster = buffEnemy(generateEnemy(level, 1, level + 2) as Enemy, 1, DUNGEON_ATTACK_MULT, 1);
      if (dark) r.monster = darkEnemy(r.monster);
    } else if (roll < (dark ? 0.62 : 0.58)) {
      r.content = 'treasure';
      r.treasure = darkLoot(rollTreasure(rng, level), dark);
    } else if (roll < (dark ? 0.84 : 0.72)) {
      // v0.42: Armadilha — tipo aleatório (NUNCA revelado ao jogador). Sem
      //   "ação pré-definida": a escolha é do jogador no momento em que dispara.
      //   A sala parece vazia no mapa — a armadilha fica oculta até ser acionada
      //   (ou identificada via Busca, o que a marca com um sinal laranja).
      r.content = 'trap';
      // A maioria fere; dreno e maldição ficam como variação.
      r.trapType = (['damage', 'damage', 'damage', 'energy_drain', 'debuff'] as TrapType[])[Math.floor(rng() * 5)];
    } else if (roll < (dark ? 0.90 : 0.82)) {
      // v0.41.6: Pedestal misterioso.
      r.content = 'pedestal';
    } else {
      r.content = 'empty';
    }
  }
  // Se a relíquia não foi atribuída (nenhuma sala pegou o slot), força numa oculta.
  if (hasGuildRelic && !hiddenAssigned) {
    const hiddenRoom = remaining.find((r) => r.content === 'hidden');
    if (hiddenRoom) {
      hiddenRoom.content = 'guild_relic';
      hiddenRoom.relicType = relicType;
    } else {
      // Cria uma oculta numa sala vazia.
      const empty = remaining.find((r) => r.content === 'empty');
      if (empty) {
        empty.content = 'guild_relic';
        empty.revealed = false;
        empty.relicType = relicType;
      }
    }
  }

  // Posição no mapa-mundi: evita celeiro (direita) e rancho (esquerda).
  // Coloca num ponto aleatório na metade central-superior do mapa.
  const position = {
    x: 0.25 + rng() * 0.45,
    y: 0.20 + rng() * 0.30,
  };

  // v0.42: Salas vistas — a entrada e suas adjacentes começam "vistas" (tom escuro
  //   no mapa, permanentes — mesmo que o jogador se afaste, elas não somem).
  const dungeonState: DungeonState = {
    id: dungeonId,
    type: dType,
    discoveredDay: currentDay,
    expiresDay: currentDay + DUNGEON_DURATION_DAYS,
    level,
    dark,
    levelRevealed: false,
    rooms,
    entranceRoomId: entrance.id,
    currentRoomId: entrance.id,
    bossRoomId: bossRoom.id,
    hasGuildRelic,
    relicType,
    relicDelivered: false,
    seed,
    position,
  };
  updateSeenRooms(dungeonState);

  return dungeonState;
}

// ===== Utilitários de estado =====

// Verifica/expira a masmorra (chamado ao avançar dia).
export function checkDungeonExpiry(dungeon: DungeonState | undefined, currentDay: number): DungeonState | undefined {
  if (!dungeon) return undefined;
  if (currentDay > dungeon.expiresDay) {
    return undefined; // expirou — some do mapa (progresso mantido em save histórico)
  }
  return dungeon;
}

// Sala atual.
export function getCurrentRoom(d: DungeonState): DungeonRoom {
  return d.rooms.find((r) => r.id === d.currentRoomId) ?? d.rooms[0];
}

// Salas adjacentes (conectadas à atual) — para o jogador se mover.
export function getAdjacentRooms(d: DungeonState): DungeonRoom[] {
  const cur = getCurrentRoom(d);
  return cur.connections
    .map((id) => d.rooms.find((r) => r.id === id))
    .filter((r): r is DungeonRoom => !!r);
}

// Move para uma sala adjacente. Retorna a nova sala ou null se não conectada.
export function moveToRoom(d: DungeonState, roomId: number): DungeonRoom | null {
  const cur = getCurrentRoom(d);
  if (!cur.connections.includes(roomId)) return null;
  d.currentRoomId = roomId;
  const room = d.rooms.find((r) => r.id === roomId);
  if (room) {
    room.explored = true;
    room.seen = true; // v0.42: visitada — permanentemente vista
    // Salas ocultas não reveladas não são "exploradas" (não clareiam no mapa).
    if (room.content === 'hidden' || room.content === 'guild_relic') {
      if (!room.revealed) room.explored = false;
    }
  }
  // v0.42: a nova sala e suas adjacentes tornam-se "vistas" (persistem no mapa).
  updateSeenRooms(d);
  return room ?? null;
}

// v0.42: Salas vistas mas não visitadas — marca a sala atual e suas adjacentes.
//   Uma vez vista, a sala PERMANECE no mapa com tom escuro, mesmo quando o
//   jogador se afasta (regra aprovada: não some ao se afastar dela).
export function updateSeenRooms(d: DungeonState): void {
  const cur = getCurrentRoom(d);
  cur.seen = true;
  for (const connId of cur.connections) {
    const r = d.rooms.find((rr) => rr.id === connId);
    if (r && r.revealed) r.seen = true; // salas ocultas não-reveladas continuam invisíveis
  }
}

// Buscar na sala atual: consome energia.
// v0.41.6: CADA BUSCA encontra NO MÁXIMO UMA coisa — revela uma sala oculta,
//   OU identifica uma armadilha adjacente, OU encontra um tesouro (se a sala
//   ainda não foi esgotada). Não pode encontrar múltiplas coisas.
export interface SearchResult {
  foundHidden: boolean;        // revelou uma sala oculta adjacente
  foundTrap: boolean;          // v0.42: identificou uma armadilha adjacente (tipo continua oculto)
  foundLoot: boolean;          // encontrou ouro/item
  gold?: number;
  itemId?: string;
  itemCount?: number;
  nothing: boolean;            // não encontrou nada
}

export function searchRoom(d: DungeonState, rng: () => number): SearchResult {
  const cur = getCurrentRoom(d);
  cur.searched = true;
  const result: SearchResult = { foundHidden: false, foundTrap: false, foundLoot: false, nothing: false };
  // Prioridade 1: tentar revelar sala oculta adjacente (50% se houver).
  const hiddenAdj = cur.connections
    .map((id) => d.rooms.find((r) => r.id === id))
    .filter((r): r is DungeonRoom => !!r && !r.revealed && (r.content === 'hidden' || r.content === 'guild_relic'));
  if (hiddenAdj.length > 0 && rng() < DUNGEON_HIDDEN_FIND_CHANCE) {
    const target = hiddenAdj[Math.floor(rng() * hiddenAdj.length)];
    target.revealed = true;
    target.seen = true; // v0.42: revelada = vista (persiste no mapa)
    result.foundHidden = true;
    return result; // SÓ UMA coisa por busca
  }
  // Prioridade 2: identificar armadilha numa sala adjacente (40% se houver).
  //   O TIPO não é revelado — só a localização (marcador laranja no mapa).
  //   Identificada, a armadilha está ATIVA: dispara em qualquer entrada, por
  //   qualquer caminho — dar a volta não salva o jogador.
  const trapAdj = cur.connections
    .map((id) => d.rooms.find((r) => r.id === id))
    .filter((r): r is DungeonRoom => !!r && r.revealed && r.content === 'trap' && !r.trapResolved && !r.trapIdentified);
  if (trapAdj.length > 0 && rng() < DUNGEON_TRAP_IDENTIFY_CHANCE) {
    const target = trapAdj[Math.floor(rng() * trapAdj.length)];
    target.trapIdentified = true;
    target.seen = true;
    result.foundTrap = true;
    return result; // SÓ UMA coisa por busca
  }
  // Prioridade 3: tesouro. A sala é sorteada UMA vez (30% de ter algo);
  //   insistir na busca não muda o resultado.
  if (!cur.searchedOut) {
    cur.searchedOut = true;
    if (rng() < SEARCH_ITEM_CHANCE) {
      const t = darkLoot(rollSearchTreasure(rng, d.level), !!d.dark);
      result.foundLoot = true;
      result.gold = t.gold;
      result.itemId = t.itemId;
      result.itemCount = t.itemCount;
      return result;
    }
  }
  // Nada encontrado.
  result.nothing = true;
  return result;
}

// Recolhe o tesouro de uma sala (chamado ao entrar numa treasure room ou após busca).
export function collectTreasure(room: DungeonRoom): { gold?: number; itemId?: string; itemCount?: number } | null {
  if (room.content !== 'treasure' || room.cleared) return null;
  if (!room.treasure) return null;
  room.cleared = true;
  return room.treasure;
}

// v0.41.6: Reset à entrada — ao sair da masmorra, sempre volta para a entrada.
// Isto força o jogador a re-percorrer as salas onde houve respawn de monstros.
export function resetToEntrance(d: DungeonState): void {
  d.currentRoomId = d.entranceRoomId;
}

// v0.41.6: Verifica se a sala atual tem uma sala oculta adjacente (para o modal
// "sala inquietante" — o jogador sente que há algo escondido por perto).
export function hasAdjacentHidden(d: DungeonState): boolean {
  const cur = getCurrentRoom(d);
  return cur.connections.some(id => {
    const r = d.rooms.find(rr => rr.id === id);
    return r && !r.revealed && (r.content === 'hidden' || r.content === 'guild_relic');
  });
}

// v0.42: Resolve uma armadilha — ESCAPAR (Velocidade), DEFENDER ou DESARMAR
//   (Mágica). Escapar/Desarmar são rolagens via getTrapChances (stats do monstro
//   vs poder da armadilha). O TIPO da armadilha NUNCA é revelado antes da escolha.
//   A armadilha é one-shot — após qualquer resolução, está desativada.
//   • Escapar (acerto): nenhum efeito. (erro): efeito cheio.
//   • Defender: SEM rolagem — sempre ocorre. Reduz à METADE (50%) o dano à vida
//     e à energia. NUNCA nega maldições: efeitos nocivos entram integralmente.
//   • Desarmar (acerto): nenhum efeito + armadilha desativada + componentes (ouro).
//   • Desarmar (erro): efeito cheio ×1.2 (a armadilha "morde" quem mexe nela).
export interface TrapResult {
  type: TrapType;
  action: TrapAction;
  success: boolean;        // escapou/defendeu/desarmou com sucesso
  identified: boolean;     // v0.42: armadilha foi identificada antes (bônus aplicado)
  chance: number;          // % usada na rolagem
  damage?: number;         // dano ao HP (se aplicável)
  energyDrain?: number;    // dano à energia
  happinessLoss?: number;   // v0.42: maldição apavora o monstro (felicidade -)
  debuff?: string;         // tipo de maldição aplicada (flavor)
  salvagedGold?: number;   // v0.42: ouro recuperado ao desarmar (componentes)
  message: string;
}

export function resolveTrap(
  room: DungeonRoom,
  action: TrapAction,
  rng: () => number,
  dungeonLevel: number,
  stats: { speed: number; defense: number; magic: number; maxHp?: number },
): TrapResult {
  const trapType = room.trapType ?? 'damage';
  const identified = !!room.trapIdentified && !room.trapResolved;
  const chances = getTrapChances(room, dungeonLevel, stats);
  const chance = action === 'escape' ? chances.escape : action === 'defend' ? chances.defend : chances.disarm;
  room.trapResolved = true; // one-shot: dispara e quebra, independente do resultado
  room.cleared = true;
  // v0.41.7: dano e dreno reduzidos (dreno 15-25, não escalado por nível).
  const baseDamage = Math.max(8 + Math.floor(dungeonLevel * 1.5), Math.round((stats.maxHp ?? 0) * TRAP_HP_PCT));
  const baseEnergy = 15 + Math.floor(rng() * 11); // 15-25 (fixo, não escala)
  // ===== DEFENDER: não é uma rolagem — o monstro SEMPRE defende. =====
  // Amortece dano à vida e à energia pela METADE (50%). Maldições nunca são
  // negadas: debuff e perda de felicidade são recebidos integralmente.
  if (action === 'defend') {
    if (trapType === 'damage') {
      const dmg = Math.max(1, Math.floor(baseDamage * TRAP_DEFEND_DAMAGE_MULT));
      return { type: trapType, action, success: false, identified, chance, damage: dmg,
        message: `Você defendeu o golpe! A armadilha causou apenas ${dmg} de dano.` };
    }
    if (trapType === 'energy_drain') {
      const drain = Math.max(1, Math.floor(baseEnergy * TRAP_DEFEND_ENERGY_MULT));
      return { type: trapType, action, success: false, identified, chance, energyDrain: drain,
        message: `Você resistiu ao impacto! A armadilha drenou apenas ${drain} de energia.` };
    }
    // Maldição: a defesa NÃO a detém — efeito integral.
    const curses = ['burn', 'stun', 'slow', 'blind'];
    const debuff = curses[Math.floor(rng() * curses.length)];
    const happinessLoss = TRAP_CURSE_HAPPINESS_MIN + Math.floor(rng() * TRAP_CURSE_HAPPINESS_SPAN);
    return { type: trapType, action, success: false, identified, chance, debuff, happinessLoss,
      message: `Sua defesa não detém a maldição! Seu monstro ficou apavorado (felicidade -${happinessLoss}).` };
  }

  const roll = rng() * 100; // chance em %
  const success = roll < chance;

  if (action === 'escape' && success) {
    return {
      type: trapType, action, success: true, identified, chance,
      message: 'Você escapou da armadilha por pouco!',
    };
  }
  if (action === 'disarm' && success) {
    // Desarmar: armadilha desativada + componentes recuperados (ouro modesto).
    const salvagedGold = 5 + Math.floor(dungeonLevel * 2) + Math.floor(rng() * 6);
    return {
      type: trapType, action, success: true, identified, chance, salvagedGold,
      message: `Você desarmou a armadilha com precisão! Recuperou componentes (+${salvagedGold} ouro).`,
    };
  }

  // Falhou (ou ação não coberta acima): sofre o efeito.
  // Desarmar malfeito: a armadilha morde mais forte (×1.2).
  const extra = action === 'disarm' ? TRAP_DISARM_FAIL_MULT : 1.0;
  const failPrefix = action === 'escape'
    ? 'Você não conseguiu escapar! '
    : 'A armadilha disparou enquanto você mexia nela! ';
  if (trapType === 'damage') {
    const dmg = Math.floor(baseDamage * extra);
    return { type: trapType, action, success: false, identified, chance, damage: dmg,
      message: `${failPrefix}A armadilha causou ${dmg} de dano!` };
  } else if (trapType === 'energy_drain') {
    const drain = Math.min(25, Math.floor(baseEnergy * extra));
    return { type: trapType, action, success: false, identified, chance, energyDrain: drain,
      message: `${failPrefix}A armadilha drenou ${drain} de energia!` };
  } else {
    // Maldição: apavora o monstro — perda REAL de felicidade (integra os sistemas
    //   existentes; fora de combate não há debuff de batalha persistente).
    const curses = ['burn', 'stun', 'slow', 'blind'];
    const debuff = curses[Math.floor(rng() * curses.length)];
    const happinessLoss = TRAP_CURSE_HAPPINESS_MIN + Math.floor(rng() * TRAP_CURSE_HAPPINESS_SPAN); // 15-30
    return { type: trapType, action, success: false, identified, chance, debuff, happinessLoss,
      message: `${failPrefix}A armadilha liberou uma maldição! Seu monstro ficou apavorado (felicidade -${happinessLoss}).` };
  }
}

// v0.41.7: Pedestal misterioso — oferenda de gold para um Deus esquecido.
//   Chance de "nada" começa em 60% e DIMINUI conforme o jogador faz oferendas
//   sequenciais (contador favorCount no save). A cada oferenda, favorCount++
//   e a chance de nada cai até o mínimo de 30%. Quando favorCount atinge o
//   limite (10), o deus está completamente satisfeito — ao entrar na sala do
//   pedestal, um modal informa "Você se sente protegido nessa sala".
//   Cura é em % de vida máxima (30-100%), não valor fixo.
export interface PedestalResult {
  outcome: 'buff' | 'heal' | 'energy' | 'nothing' | 'ebano';
  stat?: 'attack' | 'defense' | 'speed' | 'magic';
  amount?: number;       // para buff/energy
  healPct?: number;      // para heal: % do HP máximo (30-100)
  message: string;
}

// PEDESTAL_MAX_FAVOR vem de dungeonConfig.ts (re-exportado acima).

// Calcula a chance de "nada" baseada no favor atual (valores em dungeonConfig.ts).
export function getPedestalNothingChance(favorCount: number): number {
  return Math.max(PEDESTAL_NOTHING_CHANCE_MIN, PEDESTAL_NOTHING_CHANCE_START - favorCount * PEDESTAL_NOTHING_STEP);
}

export function activatePedestal(room: DungeonRoom, rng: () => number, dungeonLevel: number, offerGold: number, favorCount: number, ebanoChance = 0): { result: PedestalResult; newFavor: number } {
  room.pedestalUsed = true;
  room.cleared = true;
  // Oferta maior não muda a chance agora: aumenta o apreço (50→+1, 100→+2, 200→+4).
  const newFavor = Math.min(PEDESTAL_MAX_FAVOR, favorCount + Math.max(1, Math.floor(offerGold / 50)));
  const nothingChance = getPedestalNothingChance(favorCount); // usa favor ANTES do incremento
  // Visco ébano: bênção rara que marca o rancheiro (não o monstro).
  if (ebanoChance > 0 && rng() < ebanoChance) {
    return {
      result: { outcome: 'ebano', message: 'Um visco ébano pinga sobre sua mão; sua consistência é pesada e constringente. Parece ter deixado uma marca em sua mão.' },
      newFavor,
    };
  }
  const roll = rng();
  if (roll < nothingChance) {
    return {
      result: { outcome: 'nothing', message: 'O pedestal permanece silencioso. Nada responde à sua oferenda.' },
      newFavor,
    };
  }
  // O deus ouviu — distribui entre buff/heal/energy (proporcional ao restante).
  const remaining = 1 - nothingChance;
  const healChance = remaining * 0.40;
  const energyChance = remaining * 0.30;
  const subRoll = rng();
  if (subRoll < healChance) {
    // Cura em % do HP máximo (30-100%)
    const healPct = 30 + Math.floor(rng() * 71); // 30-100%
    return {
      result: { outcome: 'heal', healPct, message: `Uma luz curativa emana do pedestal: restaurou ${healPct}% do HP máximo!` },
      newFavor,
    };
  } else if (subRoll < healChance + energyChance) {
    const amount = 15 + Math.floor(rng() * 16); // 15-30 energia
    return {
      result: { outcome: 'energy', amount, message: `Energia flui do pedestal: +${amount} energia!` },
      newFavor,
    };
  } else {
    const stats: Array<'attack' | 'defense' | 'speed' | 'magic'> = ['attack', 'defense', 'speed', 'magic'];
    const stat = stats[Math.floor(rng() * 4)];
    const amount = 2 + Math.floor(rng() * 4); // 2-5 (sutil)
    return {
      result: { outcome: 'buff', stat, amount, message: `O pedestal brilha e abençoa seu monstro: +${amount} ${{ attack: 'ATK', defense: 'DEF', speed: 'SPD', magic: 'MAG' }[stat]}!` },
      newFavor,
    };
  }
}

// Repovoa algumas salas ao sair da masmorra (para descansar/curar).
// v0.41.1: salas repovoadas ficam "bloqueadas" — o jogador sabe o caminho (sala
//   explorada) mas não sabe o que bloqueia (mostra "?" no mapa). Só descobre ao
//   entrar que é um monstro. Isso impede pular pela sala sem enfrentar o bloqueio.
// ~30% das salas com monstro derrotado ganham um novo monstro.
export function repopulateRooms(d: DungeonState, rng: () => number): void {
  for (const r of d.rooms) {
    if (r.content === 'monster' && r.cleared && rng() < DUNGEON_REPOPULATE_CHANCE) {
      r.monster = buffEnemy(generateEnemy(d.level, 1, d.level + 2) as Enemy, 1, DUNGEON_ATTACK_MULT, 1);
      if (d.dark) r.monster = darkEnemy(r.monster);
      r.cleared = false;
      r.explored = true;        // continua explorada (clareia no mapa)
      r.repopulated = true;     // marca como bloqueio misterioso (mostra "?")
    }
  }
}

// v0.41.1: Névoa de guerra — retorna o conjunto de salas visíveis a partir da
// posição atual do jogador. Regras:
//   - Sala atual: sempre visível (destacada)
//   - Salas adjacentes (conectadas por corredor): visíveis (escuras se inexploradas)
//   - Salas já exploradas: sempre visíveis (o jogador lembra do caminho)
//   - v0.42: Salas VISTAS (adjacentes em algum momento) também permanecem visíveis
//     com o tom escuro — NÃO somem quando o jogador se afasta (regra aprovada).
//   - Salas inexploradas NÃO-vistas: INVISÍVEIS (não desenham nem o corredor)
export function getVisibleRoomIds(d: DungeonState): Set<number> {
  const visible = new Set<number>();
  const cur = getCurrentRoom(d);
  visible.add(cur.id); // sala atual
  for (const connId of cur.connections) {
    visible.add(connId); // salas adjacentes
  }
  for (const r of d.rooms) {
    if (r.explored || r.seen) visible.add(r.id); // exploradas ou vistas (lembradas)
  }
  return visible;
}

// Marca a sala atual como derrotada (após vencer combate) e revela o nível da masmorra.
export function clearCurrentRoom(d: DungeonState): void {
  const cur = getCurrentRoom(d);
  cur.cleared = true;
  cur.monster = undefined; // monstro derrotado
  if (!d.levelRevealed) d.levelRevealed = true; // primeiro combate revela o nível
}

// Verifica se o boss foi derrotado (masmorra completa).
export function isBossDefeated(d: DungeonState): boolean {
  const boss = d.rooms.find((r) => r.id === d.bossRoomId);
  return !!boss?.cleared;
}

// Gera um inimigo para uma sala específica (para iniciar combate).
export function getRoomEnemy(d: DungeonState, roomId: number): Enemy | null {
  const room = d.rooms.find((r) => r.id === roomId);
  if (!room || !room.monster) return null;
  return room.monster;
}

// Adiciona item ao inventário (padrão do guildLogic.ts).
export function addItemToInventory(
  inv: { stackable: Record<string, number>; equipments: Array<{ uid: string; itemId: string }>; learnedRecipes: string[] } | undefined,
  itemId: string,
): void {
  if (!inv) return;
  const def = getItemDef(itemId);
  if (!def) return;
  if (def.category === 'equipment' || def.category === 'fusion_catalyst' || def.category === 'special') {
    inv.equipments.push({ uid: generateItemUid(), itemId });
  } else {
    inv.stackable[itemId] = (inv.stackable[itemId] || 0) + 1;
  }
}
