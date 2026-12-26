// ===== Biomas de Combate — Runa Rancher (Task 2-b: World Map prep) =====
// Define os biomas (regioes) do mapa-mundi da ilha onde o rancho esta situado.
// Cada bioma e uma regiao distinta onde rotas de combate especificas aparecem.
//
// Este arquivo e PURAMENTE DE DADOS (sem React, sem canvas). Apenas tipos +
// constantes + funcoes helper. Sera consumido pelo futuro modulo "Mapa-Mundi"
// para renderizar marcadores geograficos e associar rotas a regioes.
//
// Convencoes:
// - mapX/mapY sao coordenadas relativas (0..1) sobre a ilha. O rancho fica
//   conceitualmente no centro (~0.5, ~0.6); biomas evitar sobrepor essa area.
// - envType espelha o mapa `EM` (data.ts): volcanic, desert, ocean, sky, dark,
//   meadow — ou string livre para regioes especiais (ex: 'tundra').
// - routeIds referenciam IDs em battleRoutes.ts (BATTLE_ROUTES).
// - icon sao classes FontAwesome (sem o prefixo 'fas' — apenas 'fa-...').

import type { ElementKey } from './types';

// ===== Tipos =====

// IDs de todos os biomas definidos. Adicionar novos biomas aqui tambem.
export type BiomeId =
  | 'volcano'
  | 'crystalline_peaks'
  | 'sunken_marsh'
  | 'shadowwood'
  | 'golden_plains'
  | 'frozen_tundra'
  | 'forgotten_realm_area'
  | 'central_crossroads'
  | 'stormy_cliffs'
  | 'ember_wastes';

// Interface de um bioma de combate. Define uma regiao do mapa-mundi onde
// rotas de combate especificas aparecem, com elementos nativos e visual proprio.
export interface CombatBiome {
  id: BiomeId;
  name: string;           // Nome de exibicao (PT-BR)
  icon: string;           // Classe FontAwesome (ex: 'fa-mountain')
  color: string;         // Cor primaria (hex)
  color2: string;        // Cor secundaria (hex)
  description: string;    // Texto curto de sabor
  elements: ElementKey[]; // Elementos nativos deste bioma (1-2)
  envType: string;        // Tipo de cenario (espelha EM onde possivel)
  // Posicao no mapa (coordenadas relativas 0..1 sobre a ilha)
  mapX: number;            // posicao horizontal (0 = esquerda, 1 = direita)
  mapY: number;            // posicao vertical (0 = topo, 1 = base)
  // Rotas que aparecem neste bioma (routeIds de battleRoutes.ts)
  routeIds: string[];
  // Sabor visual para o marcador do mapa
  emoji: string;           // emoji representativo do bioma
}

// ===== Constantes: Biomas =====
// 10 biomas cobrindo todos os 6 elementos + regioes neutras/centrais.
// Cobertura garantida:
//  - 6 elementos: ignis (volcano, ember_wastes), terra (sunken_marsh,
//    golden_plains, ember_wastes, central_crossroads), aqua (sunken_marsh,
//    frozen_tundra, stormy_cliffs), ventus (crystalline_peaks, frozen_tundra,
//    stormy_cliffs), umbra (shadowwood, forgotten_realm_area), lux
//    (crystalline_peaks, forgotten_realm_area, central_crossroads).
//  - 6 rotas elementais: ignis_route (volcano), aqua_route (sunken_marsh),
//    terra_route (sunken_marsh), umbra_route (shadowwood), lux_route
//    (crystalline_peaks), ventus_route (crystalline_peaks + stormy_cliffs).
//  - 6 raids: raid_ignis (volcano), raid_aqua (frozen_tundra), raid_terra
//    (ember_wastes), raid_umbra (shadowwood), raid_lux (forgotten_realm_area),
//    raid_ventus (stormy_cliffs).
//  - normal/hard/extreme/forgotten_realm: normal (golden_plains,
//    central_crossroads), hard (golden_plains, ember_wastes), extreme
//    (frozen_tundra), forgotten_realm (forgotten_realm_area).
//
// Distribuicao geografica (mapX, mapY):
//  - volcano          (0.18, 0.15)  — topo-esquerda (vulcao)
//  - crystalline_peaks(0.75, 0.18)  — topo-direita (picos)
//  - frozen_tundra    (0.55, 0.08)  — norte (topo-centro)
//  - shadowwood       (0.10, 0.45)  — esquerda (floresta)
//  - ember_wastes     (0.32, 0.32)  — centro-superior-esquerdo
//  - golden_plains    (0.42, 0.40)  — centro-esquerda (planicies)
//  - central_crossroads(0.50,0.55)  — centro (perto do rancho ~0.5,0.6)
//  - stormy_cliffs    (0.82, 0.50)  — direita (costa)
//  - sunken_marsh     (0.20, 0.72)  — base-esquerda (terras baixas)
//  - forgotten_realm_area(0.88,0.85)— base-direita (remoto)
export const COMBAT_BIOMES: CombatBiome[] = [
  {
    id: 'volcano',
    name: 'Vulcão Primordial',
    icon: 'fa-fire',
    color: '#e74c3c',
    color2: '#ff6b35',
    description:
      'Crateras ativas onde lava escorre e cinzas obscurecem o ceu. Lar ancestral dos monstros Ignis.',
    elements: ['ignis', 'terra', 'umbra'],
    envType: 'volcanic',
    mapX: 0.18,
    mapY: 0.15,
    routeIds: ['ignis_route', 'raid_ignis', 'normal_ridge', 'hard_caverns'],
    emoji: '🌋',
  },
  {
    id: 'crystalline_peaks',
    name: 'Picos Cristalinos',
    icon: 'fa-mountain',
    color: '#daa520',
    color2: '#ddeeff',
    description:
      'Montanhas cortadas por ventos raros e luz pristina. Cristais cintilam nas encostas mais altas.',
    elements: ['lux', 'ventus', 'aqua'],
    envType: 'sky',
    mapX: 0.75,
    mapY: 0.18,
    routeIds: ['lux_route', 'ventus_route', 'normal_meadow', 'extreme_void'],
    emoji: '⛰️',
  },
  {
    id: 'sunken_marsh',
    name: 'Pântano Submerso',
    icon: 'fa-water',
    color: '#20b2aa',
    color2: '#6b8e23',
    description:
      'Terras baixas alagadas onde agua e lama se misturam. Plantas ancestrais brotam do solo encharcado.',
    elements: ['aqua', 'terra', 'umbra'],
    envType: 'ocean',
    mapX: 0.20,
    mapY: 0.72,
    routeIds: ['aqua_route', 'terra_route', 'normal_shore'],
    emoji: '🌊',
  },
  {
    id: 'shadowwood',
    name: 'Mata das Sombras',
    icon: 'fa-tree',
    color: '#6b3a7d',
    color2: '#4a2060',
    description:
      'Floresta densa onde a luz raramente penetra. Sussurros ecoam entre troncos retorcidos e sombras vivas.',
    elements: ['umbra', 'ignis', 'terra'],
    envType: 'dark',
    mapX: 0.10,
    mapY: 0.45,
    routeIds: ['umbra_route', 'raid_umbra', 'normal_grove'],
    emoji: '🌲',
  },
  {
    id: 'golden_plains',
    name: 'Planícies Douradas',
    icon: 'fa-wheat-awn',
    color: '#d4a017',
    color2: '#8b6914',
    description:
      'Vastos campos de trigo selvagem que ondulam ao vento. Regiao central de treinamento para iniciantes.',
    elements: ['terra', 'lux', 'ventus'],
    envType: 'meadow',
    mapX: 0.42,
    mapY: 0.40,
    routeIds: ['normal', 'hard'],
    emoji: '🌾',
  },
  {
    id: 'frozen_tundra',
    name: 'Tundra Congelada',
    icon: 'fa-snowflake',
    color: '#a3d8f4',
    color2: '#8899aa',
    description:
      'Planalto gelado no extremo norte da ilha. Ventos cortantes e gelo eterno testam os mais resistentes.',
    elements: ['aqua', 'ventus', 'lux'],
    envType: 'sky',
    mapX: 0.55,
    mapY: 0.08,
    routeIds: ['extreme', 'raid_aqua', 'extreme_void'],
    emoji: '❄️',
  },
  {
    id: 'forgotten_realm_area',
    name: 'Reino Esquecido',
    icon: 'fa-skull',
    color: '#4a2060',
    color2: '#daa520',
    description:
      'Ruinas ancestrais na borda remota da ilha. Onde luz e sombra se entrelacam em equilibrio instavel.',
    elements: ['umbra', 'lux', 'ignis'],
    envType: 'dark',
    mapX: 0.88,
    mapY: 0.85,
    routeIds: ['forgotten_realm', 'raid_lux', 'extreme_void'],
    emoji: '💀',
  },
  {
    id: 'central_crossroads',
    name: 'Encruzilhada Central',
    icon: 'fa-signpost',
    color: '#8b6914',
    color2: '#daa520',
    description:
      'Cruzeiro de caminhos ao redor do rancho. Por aqui passam viajantes de todos os elementos da ilha.',
    elements: ['terra', 'lux', 'aqua'],
    envType: 'meadow',
    mapX: 0.50,
    mapY: 0.55,
    routeIds: ['normal', 'normal_meadow'],
    emoji: '🧭',
  },
  {
    id: 'stormy_cliffs',
    name: 'Penhascos Tempestuosos',
    icon: 'fa-cloud-bolt',
    color: '#8899aa',
    color2: '#008b8b',
    description:
      'Costa oriental batida por tempestades perpetuas. Ventos uivam e ondas quebram contra os penhascos.',
    elements: ['ventus', 'aqua', 'ignis'],
    envType: 'sky',
    mapX: 0.82,
    mapY: 0.50,
    routeIds: ['ventus_route', 'raid_ventus', 'normal_shore', 'hard_ruins'],
    emoji: '⛈️',
  },
  {
    id: 'ember_wastes',
    name: 'Ermos de Brasa',
    icon: 'fa-meteor',
    color: '#ff4500',
    color2: '#8b6914',
    description:
      'Terras esturricadas entre o vulcao e as planicies. Brasas vagam sob terra rachada e crateras adormecidas.',
    elements: ['ignis', 'terra', 'umbra'],
    envType: 'volcanic',
    mapX: 0.32,
    mapY: 0.32,
    routeIds: ['raid_terra', 'hard', 'hard_ruins'],
    emoji: '☄️',
  },
];

// ===== Funcoes helper =====

// Retorna o bioma pelo seu id, ou undefined se nao existir.
export function getBiomeById(id: BiomeId): CombatBiome | undefined {
  return COMBAT_BIOMES.find((b) => b.id === id);
}

// Retorna o PRIMEIRO bioma que contem a rota informada, ou undefined se nenhuma
// rota com esse id aparecer em qualquer bioma.
// Nota: se uma mesma rota aparecer em mais de um bioma (ex: 'normal' em
// golden_plains e central_crossroads; 'hard' em golden_plains e ember_wastes;
// 'ventus_route' em crystalline_peaks e stormy_cliffs), apenas o primeiro
// bioma encontrado na ordem do array COMBAT_BIOMES e retornado.
export function getBiomeForRoute(routeId: string): CombatBiome | undefined {
  return COMBAT_BIOMES.find((b) => b.routeIds.includes(routeId));
}

// Retorna TODOS os biomas onde o elemento informado e nativo (aparece em
// `elements`). Retorna array vazio se nenhum bioma tiver esse elemento.
export function getBiomeForElement(el: ElementKey): CombatBiome[] {
  return COMBAT_BIOMES.filter((b) => b.elements.includes(el));
}

// Retorna todos os biomas definidos (copia do array exportado).
// Utility para consumidores que preferem chamar uma funcao em vez de importar
// a constante diretamente (facilita mock/testes no futuro).
export function getAllBiomes(): CombatBiome[] {
  return COMBAT_BIOMES;
}

// ===== Layout de biomas: grade com jitter por seed (posições únicas por jogador) =====
// Task: antes, posições (mapX/mapY) eram hardcoded em COMBAT_BIOMES — mesmas para
// todos os jogadores, e algumas caíam fora da ilha ou se sobrepunham (só 8 visíveis).
// Agora geramos posições em grade 4×3 (12 células para 10 biomas) com jitter por seed,
// garantindo: (1) todos os 10 visíveis dentro da ilha, (2) sem sobreposição,
// (3) posições únicas por jogador (seed = ranchSeed).
//
// Coordenadas retornadas são ilha-relativas (0..1), onde (0.5, 0.5) = centro da ilha.
// O MapScreen converte para canvas coords via: bx = cx + (mapX - 0.5) * 2 * baseR.

// PRNG determinístico simples (mulberry32) — mesma família usada no resto do jogo.
function _mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Cache de layouts por seed (evita recalcular a cada frame).
const _layoutCache = new Map<number, Record<string, { mapX: number; mapY: number }>>();

// Gera e retorna um mapa biomeId → {mapX, mapY} para o seed informado.
// Task: distribuição RADIAL em 2 camadas (6 direções hexagonais × 2 anéis).
// Mais natural e orgânica que grade cartesiana — sem alinhamento visual.
// Camada externa: 6 biomas a r2=150px do centro (6 direções, 60° entre cada).
// Camada interna: 4 biomas a r1=75px do centro (4 das 6 direções).
// Total: 10 biomas em 10 das 12 posições radiais. Shuffle por seed = único por jogador.
export function getBiomeLayout(seed: number): Record<string, { mapX: number; mapY: number }> {
  if (_layoutCache.has(seed)) return _layoutCache.get(seed)!;
  const rng = _mulberry32(seed || 1);
  // Raios das 2 camadas (em coords ilha-relativas 0..1, 0.5=centro).
  // baseR = min(w,h) * 0.38. r2 e r1 em fração de baseR:
  // r2 = 150px / (0.38*520) = 0.759 → mapX = 0.5 + 0.759*cos(ang)*0.5
  // Simplificando: pos = 0.5 + (raio_frac) * cos(ang), onde raio_frac = raio_px / (2*baseR_px)
  const r2_frac = 0.38;  // camada externa: 38% do raio da ilha a partir do centro
  const r1_frac = 0.19;  // camada interna: 19% do raio da ilha
  // 6 direções hexagonais (60° entre cada), com offset aleatório por seed
  const angleOffset = rng() * Math.PI;  // rotação aleatória do layout
  const directions: number[] = [];
  for (let i = 0; i < 6; i++) {
    directions.push(angleOffset + (i * Math.PI / 3));
  }
  // 12 posições: 6 externas (r2) + 6 internas (r1)
  const positions: { mapX: number; mapY: number }[] = [];
  for (const ang of directions) {
    positions.push({
      mapX: 0.5 + r2_frac * Math.cos(ang),
      mapY: 0.5 + r2_frac * Math.sin(ang) * 0.85,  // *0.85 = levemente achatado (ilha é mais larga que alta)
    });
  }
  for (const ang of directions) {
    // Jitter pequeno na camada interna para não ficar perfeitamente alinhada com a externa
    const jitter = (rng() - 0.5) * 0.15;
    positions.push({
      mapX: 0.5 + r1_frac * Math.cos(ang + jitter),
      mapY: 0.5 + r1_frac * Math.sin(ang + jitter) * 0.85,
    });
  }
  // Fisher-Yates shuffle das 12 posições
  for (let i = positions.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [positions[i], positions[j]] = [positions[j], positions[i]];
  }
  // Atribui as 10 primeiras posições aos 10 biomas
  const layout: Record<string, { mapX: number; mapY: number }> = {};
  COMBAT_BIOMES.forEach((biome, i) => {
    layout[biome.id] = positions[i];
  });
  _layoutCache.set(seed, layout);
  return layout;
}

// Retorna a posição (mapX, mapY) de um bioma específico para o seed informado.
// Fallback para a posição hardcoded se o layout não tiver o bioma (segurança).
export function getBiomePosition(biomeId: string, seed: number): { mapX: number; mapY: number } {
  const layout = getBiomeLayout(seed);
  if (layout[biomeId]) return layout[biomeId];
  const biome = getBiomeById(biomeId as BiomeId);
  return { mapX: biome?.mapX ?? 0.5, mapY: biome?.mapY ?? 0.5 };
}

// ===== Efeitos de bioma nos monstros das rotas =====
// Task: biomas DIRECIONAM o elemento dos inimigos das rotas NÃO-elementais
// (normal/hard/extreme). Sem efeito em stats ou recompensas (não desequilibra).
// Cada bioma tem 3 elementos por afinidade: o(s) primário(s) + secundários.
// Inimigos de rotas não-elementais tendem a ser desses 3 elementos (peso 3x vs 1x).
// Rotas elementais continuam forçando seu elemento (ignoram o viés).

// Retorna os pesos de viés de elemento para inimigos do bioma.
// v0.40.7: Elementos nativos do bioma recebem peso 5; demais peso 1.
// (antes era 3 — muito sutil, biomas não eram perceptíveis nas rotas)
// Retorna null se o bioma não existir.
export function getBiomeElementBias(
  biomeId: BiomeId | string | undefined,
): Partial<Record<ElementKey, number>> | null {
  if (!biomeId) return null;
  const biome = getBiomeById(biomeId as BiomeId);
  if (!biome) return null;
  const ALL: ElementKey[] = ['ignis', 'aqua', 'terra', 'ventus', 'umbra', 'lux'];
  const bias: Partial<Record<ElementKey, number>> = {};
  for (const el of ALL) {
    bias[el] = biome.elements.includes(el) ? 5 : 1;
  }
  return bias;
}

// Rola um elemento usando o viés do bioma (para rotas não-elementais).
// Retorna null se bias for null.
export function rollBiomeBiasedElement(
  bias: Partial<Record<ElementKey, number>> | null,
): ElementKey | null {
  if (!bias) return null;
  const ALL: ElementKey[] = ['ignis', 'aqua', 'terra', 'ventus', 'umbra', 'lux'];
  let total = 0;
  for (const el of ALL) total += bias[el] ?? 1;
  let roll = Math.random() * total;
  for (const el of ALL) {
    roll -= (bias[el] ?? 1);
    if (roll <= 0) return el;
  }
  return ALL[0];
}
