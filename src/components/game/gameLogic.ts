import type { Monster, Enemy, ElementKey, FormIndex, TempBuffs } from './types';
import { EL, EXCL_PAIRS, EXCL_NAMES, ELEMENT_LIST } from './data';
import { gBE, gE, bh, invertHue, mFD, fN, makeFormKey } from './monsterDraw';
import { rollRarity, applyRarityBonus, type Rarity } from './rarity';
import { generateWildName } from './names';
import { learnSkill as learnSkillForLevel } from './skills';
import { getItemDef } from './itemsData';
import { EXCL_FUSION_CHANCE, LUCKY_AMULET_FUSION_BONUS, CATALYST_ONLY_PAIRS } from './fusionConfig';

// ===== v0.44.6: pares exclusivos CATALYST-ONLY =====
// Apenas as DUAS combinações NOVAS (Chama Celeste = ignis+lux, Miragem = terra+ventus)
// não saem por sorte — o catalisador delas é o único caminho. Todos os 8 pares
// conhecidos continuam sorteáveis (12%/22%) E garantidos com catalisador.
const CATALYST_GATED_PAIRS = new Set(CATALYST_ONLY_PAIRS);

export interface RuneAnalysis {
  element: ElementKey;
  form: FormIndex;
  bp: number;
  stats: {
    maxHp: number;
    attack: number;
    defense: number;
    speed: number;
    magic: number;
  };
}

export interface RunePoint {
  x: number;
  y: number;
}

export function analyzeRune(strokes: RunePoint[][]): RuneAnalysis | null {
  const all = strokes.flat();
  if (all.length < 15) return null;
  let mX = 1e9, mY = 1e9, xX = -1e9, xY = -1e9;
  for (const pt of all) {
    mX = Math.min(mX, pt.x);
    mY = Math.min(mY, pt.y);
    xX = Math.max(xX, pt.x);
    xY = Math.max(xY, pt.y);
  }
  const w = Math.max(xX - mX, 1);
  const h = Math.max(xY - mY, 1);
  const ar = h / w;
  const sz = Math.max(w, h);
  let pL = 0;
  for (const s of strokes) {
    for (let j = 1; j < s.length; j++) {
      const dx = s[j].x - s[j - 1].x;
      const dy = s[j].y - s[j - 1].y;
      pL += Math.sqrt(dx * dx + dy * dy);
    }
  }
  const cx = pL / Math.sqrt(w * h);

  // ===== Corner detection com local maxima (v12) =====
  let sh = 0, sm = 0, cv = 0, tt = 0;
  let cxC = 0, cyC = 0;
  for (const pt of all) { cxC += pt.x; cyC += pt.y; }
  cxC /= all.length; cyC /= all.length;
  const cornerPositions: { x: number; y: number }[] = [];
  for (const s of strokes) {
    if (s.length < 10) continue;
    const lookAhead = Math.max(5, Math.floor(s.length / 10));
    for (let j = lookAhead; j < s.length - lookAhead; j++) {
      const dx1 = s[j].x - s[j - lookAhead].x;
      const dy1 = s[j].y - s[j - lookAhead].y;
      const dx2 = s[j + lookAhead].x - s[j].x;
      const dy2 = s[j + lookAhead].y - s[j].y;
      const l1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
      const l2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
      if (l1 < 8 || l2 < 8) continue;
      const dot = (dx1 * dx2 + dy1 * dy2) / (l1 * l2);
      const a = Math.acos(Math.max(-1, Math.min(1, dot)));
      const prevJ = Math.max(lookAhead, j - 1);
      const nextJ = Math.min(s.length - lookAhead - 1, j + 1);
      const dx1p = s[prevJ].x - s[prevJ - lookAhead].x, dy1p = s[prevJ].y - s[prevJ - lookAhead].y;
      const dx2p = s[prevJ + lookAhead].x - s[prevJ].x, dy2p = s[prevJ + lookAhead].y - s[prevJ].y;
      const lp1 = Math.sqrt(dx1p*dx1p+dy1p*dy1p), lp2 = Math.sqrt(dx2p*dx2p+dy2p*dy2p);
      const dx1n = s[nextJ].x - s[nextJ - lookAhead].x, dy1n = s[nextJ].y - s[nextJ - lookAhead].y;
      const dx2n = s[nextJ + lookAhead].x - s[nextJ].x, dy2n = s[nextJ + lookAhead].y - s[nextJ].y;
      const ln1 = Math.sqrt(dx1n*dx1n+dy1n*dy1n), ln2 = Math.sqrt(dx2n*dx2n+dy2n*dy2n);
      let aPrev = 0, aNext = 0;
      if (lp1 > 8 && lp2 > 8) aPrev = Math.acos(Math.max(-1, Math.min(1, (dx1p*dx2p+dy1p*dy2p)/(lp1*lp2))));
      if (ln1 > 8 && ln2 > 8) aNext = Math.acos(Math.max(-1, Math.min(1, (dx1n*dx2n+dy1n*dy2n)/(ln1*ln2))));
      if (a > 0.7 && a >= aPrev && a >= aNext) {
        sh++;
        cornerPositions.push({ x: s[j].x, y: s[j].y });
      }
      tt++;
      if (a < 0.35) sm++;
      else if (a >= 0.35 && a < 0.7) cv++;
    }
  }
  // Inter-stroke angle detection
  for (let i = 0; i < strokes.length - 1; i++) {
    const s1 = strokes[i], s2 = strokes[i + 1];
    if (s1.length < 5 || s2.length < 5) continue;
    const end1 = s1[s1.length - 1], before1 = s1[Math.max(0, s1.length - 5)];
    const start2 = s2[0], after2 = s2[Math.min(s2.length - 1, 4)];
    const dx1 = end1.x - before1.x, dy1 = end1.y - before1.y;
    const dx2 = after2.x - start2.x, dy2 = after2.y - start2.y;
    const l1 = Math.sqrt(dx1*dx1+dy1*dy1), l2 = Math.sqrt(dx2*dx2+dy2*dy2);
    if (l1 < 8 || l2 < 8) continue;
    const a = Math.acos(Math.max(-1, Math.min(1, (dx1*dx2+dy1*dy2)/(l1*l2))));
    if (a > 0.7) { sh++; cornerPositions.push({ x: end1.x, y: end1.y }); }
  }
  // Dedup nearby corners
  const dedupThreshold = sz * 0.15;
  const dedupedCorners: { x: number; y: number }[] = [];
  for (const c of cornerPositions) {
    const isDup = dedupedCorners.some(c2 => Math.sqrt((c.x-c2.x)**2+(c.y-c2.y)**2) < dedupThreshold);
    if (!isDup) dedupedCorners.push(c);
  }
  const sharpCorners = dedupedCorners.length;
  const cvRatio = tt ? cv / tt : 0;

  // ===== Direction histogram (robust to jitter) =====
  const DIR_BINS = 8;
  const dirDist = new Array(DIR_BINS).fill(0);
  let totalDirDist = 0;
  for (const s of strokes) {
    for (let j = 1; j < s.length; j++) {
      const dx = s[j].x - s[j - 1].x, dy = s[j].y - s[j - 1].y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 0.5) continue;
      let angle = Math.atan2(dy, dx);
      if (angle < 0) angle += Math.PI * 2;
      const bin = Math.floor((angle / (Math.PI * 2)) * DIR_BINS) % DIR_BINS;
      dirDist[bin] += len;
      totalDirDist += len;
    }
  }
  const dirFrac = totalDirDist > 0 ? dirDist.map(d => d / totalDirDist) : new Array(DIR_BINS).fill(0);
  const dominantDirs = dirFrac.filter(f => f > 0.08).length;
  let entropy = 0;
  for (const f of dirFrac) { if (f > 0.001) entropy -= f * Math.log2(f); }

  // ===== Fill ratio (grid 10x10) =====
  const GRID = 10;
  const cellW = w / GRID, cellH = h / GRID;
  const filled = new Set<string>();
  for (const pt of all) {
    const gx = Math.min(GRID - 1, Math.floor((pt.x - mX) / cellW));
    const gy = Math.min(GRID - 1, Math.floor((pt.y - mY) / cellH));
    filled.add(`${gx},${gy}`);
  }
  const fillRatio = filled.size / (GRID * GRID);

  // ===== Area ratio (Shoelace formula) =====
  let polygonArea = 0;
  if (all.length > 2) {
    for (const s of strokes) {
      if (s.length < 3) continue;
      let a = 0;
      for (let i = 0; i < s.length - 1; i++) {
        a += s[i].x * s[i + 1].y - s[i + 1].x * s[i].y;
      }
      a += s[s.length - 1].x * s[0].y - s[0].x * s[s.length - 1].y;
      polygonArea += Math.abs(a) / 2;
    }
  }
  const bboxArea = w * h;
  const areaRatio = bboxArea > 0 ? Math.min(1, polygonArea / bboxArea) : 0;

  // ===== Stroke closure =====
  let closedShape = false;
  if (strokes.length === 1) {
    const s = strokes[0];
    const closeDist = Math.sqrt((s[0].x - s[s.length-1].x)**2 + (s[0].y - s[s.length-1].y)**2);
    closedShape = closeDist < sz * 0.15;
  }

  const geomCenterX = mX + w / 2, geomCenterY = mY + h / 2;
  const centerDist = Math.sqrt((cxC - geomCenterX)**2 + (cyC - geomCenterY)**2) / sz;
  const symmetry = Math.max(0, 1 - centerDist * 2);

  // ===== Element detection (v13 — rebalanceado para não favorecer umbra) =====
  // PROBLEMA anterior: 4 condições levavam a umbra, tornando-o o elemento mais comum.
  // AGORA: umbra só em casos muito específicos (estrela fechada OU zigzag muito marcado).
  // Outros padrões com cantos são distribuídos entre ignis/terra/lux.
  let el: ElementKey;
  if (closedShape) {
    if (areaRatio > 0.82) {
      el = 'terra';  // quadrado (~95-100%)
    } else if (areaRatio > 0.6) {
      el = 'aqua';   // círculo (~78%)
    } else if (areaRatio < 0.35) {
      if (sharpCorners >= 6) el = 'umbra';  // estrela (muitos cantos + área baixa)
      else if (sharpCorners >= 3) el = 'ignis';  // triângulo aberto
      else el = 'aqua';
    } else {
      el = 'ignis';  // triângulo (~50%)
    }
  } else if (strokes.length >= 2 && dominantDirs <= 4 && fillRatio < 0.5) {
    el = 'lux';  // cruz, +
  } else if (fillRatio >= 0.55 && sharpCorners > 8) {
    el = 'aqua';  // espiral
  } else if (sharpCorners >= 6 && fillRatio > 0.3 && symmetry < 0.4) {
    el = 'umbra';  // scribble caótico (apenas se MUITOS cantos E baixa simetria)
  } else if (!closedShape && sharpCorners >= 5 && ar > 1.2) {
    el = 'ventus';  // zigzag vertical → ventus (antes era umbra)
  } else if (!closedShape && sharpCorners >= 5) {
    el = 'ignis';  // zigzag horizontal → ignis (antes era umbra)
  } else if (ar > 1.5) {
    el = 'ventus';
  } else if (ar < 0.65) {
    el = 'terra';
  } else if (!closedShape && sharpCorners >= 1 && strokes.length >= 2 && symmetry < 0.5 && entropy < 2.0) {
    el = 'ignis';  // L-shape estruturado (baixa entropia = não é rabisco)
  } else if (sharpCorners >= 2 && symmetry < 0.8 && entropy < 2.0) {
    el = 'ignis';  // forma com cantos estruturada (baixa entropia)
  } else if (!closedShape && sharpCorners <= 1 && ar > 1.2) {
    el = 'ventus';
  } else if (!closedShape && sharpCorners <= 1 && ar < 0.85) {
    el = 'terra';
  } else if (entropy > 2.5) {
    el = 'aqua';
  } else if (symmetry > 0.65 && fillRatio < 0.35 && sharpCorners >= 2) {
    el = 'lux';
  } else {
    // Ambíguo / rabisco aleatório: distribui igualmente entre todos os 6 elementos.
    // Esta condição agora captura rabiscos com entropy >= 2.0 que não matcharam
    // nenhum padrão claro acima — antes caíam em ignis pelas condições amplas.
    el = ELEMENT_LIST[Math.floor(Math.random() * ELEMENT_LIST.length)];
  }
  // ===== Task 1D: Revisão de Formas e Invocação =====
  // Antes: forma 3 exigia cx > 5 (praticamente impossível no canvas 320x320).
  // Agora: threshold unificado cx > 3.5; a diferença é o número de strokes.
  //   cx <= 3.5              → forma 0 (Forma 1)
  //   cx > 3.5 E strokes < 5 → forma 1 (Forma 2)
  //   cx > 3.5 E strokes >=5 → forma 2 (Forma 3 base)
  // Lendários (form=3/F4) ainda são controlados por raridade em makeMonsterFromRune.
  let form: FormIndex = 0;
  if (cx > 3.5 && strokes.length >= 5) form = 2;
  else if (cx > 3.5) form = 1;
  const bp = Math.min(cx * 2.5, 18) + Math.min(sz / 12, 14);
  // safeguard contra NaN
  const safeBp = isNaN(bp) ? 10 : bp;
  const safeSz = isNaN(sz) ? 100 : sz;
  return {
    element: el,
    form,
    bp: safeBp,
    stats: {
      maxHp: Math.floor(55 + safeBp * 2.2 + safeSz / 8),
      attack: Math.floor(10 + safeBp * 0.7 + sh * 0.6),
      defense: Math.floor(9 + safeBp * 0.5 + sm * 0.4),
      speed: Math.floor(9 + safeBp * 0.4 + (ar > 1.2 ? 6 : 0)),
      magic: Math.floor(10 + safeBp * 0.6 + cx * 0.2),
    },
  };
}

const MAX_LEVEL_BY_RARITY: Record<Rarity, { base: number; range: number }> = {
  common: { base: 15, range: 6 },
  rare: { base: 20, range: 6 },
  epic: { base: 25, range: 6 },
  legendary: { base: 30, range: 11 },
};

export function maxLevelByRarity(rarity: Rarity, seed: number): number {
  const cfg = MAX_LEVEL_BY_RARITY[rarity] || MAX_LEVEL_BY_RARITY.common;
  return cfg.base + (seed % cfg.range);
}

// ===== Progresso dos Pais (para fusão com bônus por investimento) =====
// Mede o quão "avançado" um monstro está (0.0 = recém-criado, 1.0 = totalmente maximizado).
// Combina progresso de nível + progresso de stats (média dos 4 stats vs seus caps).
// Usado por fuseMonsters para dar maxLevel e caps maiores ao filho quando os pais
// foram bem desenvolvidos — recompensa o investimento em treino/level up antes de fundir.
export function computeParentProgress(m: Monster): number {
  // Progresso de nível (50% do peso)
  const levelProgress = m.maxLevel > 0 ? Math.min(1, m.level / m.maxLevel) : 0;
  // Progresso de stats (50% do peso) — média da razão stat/cap dos 4 stats
  const statRatios: number[] = [];
  const pairs: [number, number | undefined][] = [
    [m.attack, m.maxAttack],
    [m.defense, m.maxDefense],
    [m.speed, m.maxSpeed],
    [m.magic, m.maxMagic],
  ];
  for (const [val, cap] of pairs) {
    if (cap != null && cap > 0) statRatios.push(Math.min(1, val / cap));
  }
  const statProgress = statRatios.length > 0 ? statRatios.reduce((a, b) => a + b, 0) / statRatios.length : 0;
  return Math.max(0, Math.min(1, 0.5 * levelProgress + 0.5 * statProgress));
}

// Bônus de maxLevel por progresso dos pais: escala com a geração para permitir
// que comuns "vão mais longe" conforme fusões em cadeia.
// G2: +5 base, G3: +10, G4: +15, etc. (gen-1)*5, mas com diluição G3+ aplicada.
const PARENT_PROGRESS_MAXLEVEL_BONUS = 5;
// Bônus de cap por progresso dos pais: percentual do cap médio dos pais.
// Triplicado (45%) para recompensar significativamente o investimento.
// FIX 0809-85: Cap bônus sempre cresce em cima do cap dos pais.
// 45% do cap médio dos pais × progresso × diluição (floor 0.30).
// Cap sempre cresce: capFinal = capPais + capBonus (nunca estagna).
// Diluição G3+ com floor 0.30 controla o power creep:
//   G2: 45%×1.00=45%, G3: 45%×0.85=38%, G5: 45%×0.55=25%, G7+: 45%×0.30=13.5%
const PARENT_CAP_BONUS_PERCENT = 0.45; // 45% do cap médio dos pais

// ===== Stats base do filho (revisado) =====
// ANTES: floor((f1+f2)/1.8 + 2) * dilution ≈ 111% da média dos pais → filho
//        lvl 1 com a MESMA (ou maior) força dos pais maximizados (roubado!).
// AGORA: filho herda 45% da média dos pais, com MÍNIMO = cálculo de invocação
//        básica do próprio filho (usando sua seed). Ou seja: para cada stat,
//        filho recebe max(invocacao_basica, heranca_45%).
//        Garante que o filho NUNCA seja mais fraco que um G1 recém-invocado pela
//        própria runa dele — mas se a herança dos pais for superior (pais fortes),
//        usa o valor herdado. Diluição G3+ aplicada à herança (anti power-creep).
//        45% foi escolhido após simulação: herança aparece em G3+ (40% mal aparecia
//        em G2, 50% fazia filho de lendário maxed ficar com 78% do ATK dos pais —
//        perto do problema original). 45% = filho de lendário fica com ~70% dos pais.
export const FUSION_INHERIT_RATIO = 0.45; // 45% da média dos pais

// Calcula os stats de uma invocação básica a partir de uma seed.
// Replica o cálculo de analyzeRune (sem depender de strokes) usando a seed para
// derivar bp, sz, sh, sm, ar, cx de forma determinística. As faixas espelham o
// que analyzeRune produz de runas reais (não extremas):
//   bp  ∈ [~9, ~24]  (runa fraca ~9, média ~13, forte ~24, máx ~28)
//   sz  ∈ [~80, ~200] (tamanho do traçado)
//   sh  ∈ [0, ~15]   (quinas detectadas)
//   sm  ∈ [0, ~15]   (curvas detectadas)
//   ar  ∈ [~0.5, ~2.0] (aspect ratio)
//   cx  ∈ [~1, ~4]   (densidade do traçado)
// Usado como MÍNIMO dos stats do filho de fusão (filho nunca mais fraco que G1).
export function computeSummonBaseStats(seed: number): {
  maxHp: number; attack: number; defense: number; speed: number; magic: number;
} {
  // Deriva pseudo-aleatoriamente os parâmetros geométricos da runa a partir da seed.
  const r = (n: number) => {
    const x = Math.sin(seed * 9301 + n * 49297 + 233280);
    return x - Math.floor(x); // 0..1 determinístico por seed
  };
  // bp = min(cx*2.5, 18) + min(sz/12, 14). Faixa real ~9..28.
  const cx = 1 + r(1) * 3;           // ~1..4
  const sz = 80 + r(2) * 120;        // ~80..200
  const bp = Math.min(cx * 2.5, 18) + Math.min(sz / 12, 14);
  const tt = 20 + Math.floor(r(3) * 40);
  const sh = Math.floor(tt * r(4) * 0.4);  // ~0..16
  const sm = Math.floor(tt * r(5) * 0.4);  // ~0..16
  const ar = 0.5 + r(6) * 1.5;       // ~0.5..2.0
  // Mesma fórmula de analyzeRune:
  return {
    maxHp: Math.floor(55 + bp * 2.2 + sz / 8),
    attack: Math.floor(10 + bp * 0.7 + sh * 0.6),
    defense: Math.floor(9 + bp * 0.5 + sm * 0.4),
    speed: Math.floor(9 + bp * 0.4 + (ar > 1.2 ? 6 : 0)),
    magic: Math.floor(10 + bp * 0.6 + cx * 0.2),
  };
}

// Helper usado por fuseMonsters: recebe a diluição (G2=1.0, G3=0.85, ...) e o
// stat de invocação básica do filho, e retorna max(invocacao, heranca_45%).
export function inheritStat(
  s1: number, s2: number, summonBase: number, dilution: number,
): number {
  const avg = (s1 + s2) / 2;
  const inherited = Math.floor(avg * FUSION_INHERIT_RATIO * dilution);
  return Math.max(summonBase, inherited);
}

// Calcula o cap médio de um monstro (média dos 4 stat caps).
// Usado para escalar o bônus de cap do filho proporcionalmente ao poder dos pais.
export function getAvgCap(m: Monster): number {
  const caps = [m.maxAttack, m.maxDefense, m.maxSpeed, m.maxMagic].filter((c): c is number => c != null);
  if (caps.length === 0) return 0;
  return caps.reduce((a, b) => a + b, 0) / caps.length;
}

// ===== Task 2-a: Atribuição de variante A/B (formas 0 e 1) =====
// Determinística por seed: usa a fração áurea para distribuição 50/50 estável.
// Formas 2 (fusão) e 3 (lendária) NÃO recebem variante — retornam 'a'.
// A variante é ORTOGONAL a FormIndex: controla apenas a geometria visual (gBK sufixo).
export function assignVariant(form: FormIndex, seed: number): 'a' | 'b' {
  if (form !== 0 && form !== 1) return 'a';
  // Math.floor(seed * 0.618...) % 2: distribuição ~50/50, determinística por seed.
  return (Math.floor(seed * 0.6180339887) % 2 === 0) ? 'a' : 'b';
}

export function makeMonsterFromRune(r: RuneAnalysis, day: number, pityCounter?: number, ebano = false): Monster {
  const seed = Math.floor(Math.random() * 1_000_000);
  // raridade: sorteio puro por seed. Pity system opcional: aumenta a chance de
  // lendário após 50 invocações sem um (passado pelo caller em summonMonster).
  // Ébano nunca é Comum: sobe para Raro
  const rolled = rollRarity(seed, pityCounter);
  const rarity: Rarity = ebano && rolled === 'common' ? 'rare' : rolled;
  // nivel máximo aleatório baseado na raridade e na seed
  const maxLevel = maxLevelByRarity(rarity, seed);
  // aplica bônus de raridade aos stats
  const boosted = applyRarityBonus(r.stats, rarity);
  // stat caps baseados na seed e maxLevel
  const caps = computeStatCaps(boosted, maxLevel, seed);
  // ===== Task 1E: Shiny — 1% de chance em toda invocação =====
  const shiny = Math.random() < 0.01;
  // ===== Task 2-a: Variante A/B (determinística por seed, só formas 0 e 1) =====
  // Lendários (form=3) e a forma 2 (fusão exclusiva — não se aplica aqui pois invocação
  // cria monstros puros sem bodyElement/colorElement) ficam com variante 'a'.
  const finalForm: FormIndex = rarity === 'legendary' ? 3 : r.form;
  const variant: 'a' | 'b' = assignVariant(finalForm, seed);
  // ===== Task 2C: Skill básica Lvl 1 (automática ao invocar) =====
  // O monstro aprende a skill básica do seu elemento (ou exclusiva se híbrido).
  // Skills adicionais são aprendidas no checkLevelUp ao atingir níveis 5/10/15.
  const newMonster: Monster = {
    name: '',
    element: r.element,
    bodyElement: null,
    colorElement: null,
    fusionData: null,
    form: finalForm, // lendários usam 4ª forma (form=3)
    variant,
    level: 1,
    exp: 0,
    expNext: 33, // level 1: 1² × 8 + 25 = 33 (curva quadrática)
    hp: boosted.maxHp,
    maxHp: boosted.maxHp,
    attack: boosted.attack,
    defense: boosted.defense,
    speed: boosted.speed,
    magic: boosted.magic,
    hunger: 80,
    happiness: 70,
    energy: 90,
    defending: false,
    maxLevel,
    birthDay: day,
    activeDays: 0,
    lastPetDay: 0,
    seed,
    // Comida favorita individual — aleatória por seed (0-5 = índice em FOODS).
    favoriteFoodIdx: seed % 8,
    favoriteFoodIdx2: (Math.floor(seed / 8) % 8 === seed % 8) ? undefined : Math.floor(seed / 8) % 8,
    // Bônus de felicidade da favorita — variável por monstro (3 a 8), determinístico por seed.
    favHappyBonus: 3 + (seed % 6),
    rarity,
    maxAttack: caps.maxAttack,
    maxDefense: caps.maxDefense,
    maxSpeed: caps.maxSpeed,
    maxMagic: caps.maxMagic,
    generation: 1, // G1 = invocado (sem fusão)
    shiny,
    // Skill básica Lvl 1 — aprendida automaticamente. learnSkill retorna o ID
    // da skill básica do elemento (ou exclusiva se híbrido — não se aplica aqui
    // pois invocação cria monstros puros, sem bodyElement/colorElement).
    skills: [learnSkillForLevel(seed, { element: r.element, bodyElement: null, colorElement: null, fusionData: null, form: finalForm } as Monster, 1)].filter(Boolean) as string[],
  };
  return newMonster;
}

// Level up crítico parcial: dobra entre 1 e todos os status
export interface LevelUpResult {
  oldLevel: number;
  newLevel: number;
  oldStats: { maxHp: number; attack: number; defense: number; speed: number; magic: number };
  gains: { maxHp: number; attack: number; defense: number; speed: number; magic: number };
  isCrit: boolean;
  critStats: { maxHp: boolean; attack: boolean; defense: boolean; speed: boolean; magic: boolean };
  maxedOut: boolean;
  // Indica quais stats atingiram o cap após o level up (para exibir tag "CAP" no modal)
  cappedStats: { maxHp: boolean; attack: boolean; defense: boolean; speed: boolean; magic: boolean };
  // ===== Task 2C: skill aprendida ao subir para Lvl 5/10/15 =====
  // ID da skill aprendida (lookup em SKILLS para obter nome/descrição para o modal).
  // null quando o level up não desbloqueia skill (níveis diferentes de 5/10/15) ou
  // quando a skill já tinha sido aprendida (e.g., monstro legado migrado com skills).
  learnedSkill?: string | null;
  // ===== FIX 0809-83: Compressão de level up =====
  // Quando o monstro sobe múltiplos níveis de uma vez, acumula os ganhos e detalhes
  // por nível. O modal mostra 1 único resumo com TODAS as mudanças.
  levelsGained: number; // quantos níveis subiu (1 = normal, 2+ = compressed)
  // Detalhe por nível (para mostrar "Lvl 3→4: +5 HP (CRIT), Lvl 4→5: +3 ATK, ...")
  levelDetails: Array<{
    level: number; // nível que atingiu (ex: 4 = subiu para 4)
    gains: { maxHp: number; attack: number; defense: number; speed: number; magic: number };
    critStats: { maxHp: boolean; attack: boolean; defense: boolean; speed: boolean; magic: boolean };
    isCrit: boolean;
    learnedSkill?: string | null;
  }>;
}

const STAT_KEYS = ['maxHp', 'attack', 'defense', 'speed', 'magic'] as const;

// Junta um level up novo ao que ainda está na tela (ex.: modo automático).
export function mergeLevelUp(prev: LevelUpResult, next: LevelUpResult): LevelUpResult {
  const gains = { ...prev.gains };
  const critStats = { ...prev.critStats };
  const cappedStats = { ...next.cappedStats };
  for (const k of Object.keys(gains) as (keyof typeof gains)[]) {
    gains[k] += next.gains[k];
    critStats[k] = critStats[k] || next.critStats[k];
    cappedStats[k] = !!next.cappedStats?.[k] && gains[k] === 0;
  }
  return {
    ...next,
    oldLevel: prev.oldLevel,
    oldStats: prev.oldStats,
    gains, critStats, cappedStats,
    isCrit: prev.isCrit || next.isCrit,
    learnedSkill: next.learnedSkill ?? prev.learnedSkill,
    levelsGained: prev.levelsGained + next.levelsGained,
    levelDetails: [...prev.levelDetails, ...next.levelDetails],
  };
}

export function checkLevelUp(m: Monster, currentDay?: number): { triggered: boolean; result: LevelUpResult | null } {
  if (m.exp < m.expNext) return { triggered: false, result: null };
  // nível máximo: não permite passar
  if (m.level >= m.maxLevel) {
    m.exp = Math.min(m.exp, m.expNext - 1);
    return { triggered: false, result: { maxedOut: true } as unknown as { result: LevelUpResult } } as any;
  }

  // FIX 0809-83: Compressão de level up — sobe TODOS os níveis de uma vez
  // e acumula os ganhos em um único LevelUpResult com levelDetails por nível.
  const oldLevel = m.level;
  const oldStats = { maxHp: m.maxHp, attack: m.attack, defense: m.defense, speed: m.speed, magic: m.magic };

  // Acumuladores para o resultado final
  const totalGains = { maxHp: 0, attack: 0, defense: 0, speed: 0, magic: 0 };
  const anyCrit = { maxHp: false, attack: false, defense: false, speed: false, magic: false };
  let hadAnyCrit = false;
  const levelDetails: LevelUpResult['levelDetails'] = [];
  let lastLearnedSkill: string | null = null;

  // Loop: sobe níveis enquanto tem XP suficiente (e não atingiu maxLevel)
  let safetyCounter = 0; // previne loop infinito
  while (m.exp >= m.expNext && m.level < m.maxLevel && safetyCounter < 100) {
    safetyCounter++;
    const levelBeforeThis = m.level;

    // ===== 1 nível de subida =====
    m.exp -= m.expNext;
    m.level++;
    m.expNext = Math.floor(m.level * m.level * 8 + 25);

    const isCrit = Math.random() < 0.1;
    const critStats = { maxHp: false, attack: false, defense: false, speed: false, magic: false };
    if (isCrit) {
      hadAnyCrit = true;
      const numToDouble = 1 + Math.floor(Math.random() * 5);
      const shuffled = [...STAT_KEYS].sort(() => Math.random() - 0.5);
      for (let i = 0; i < numToDouble; i++) {
        (critStats as any)[shuffled[i]] = true;
        (anyCrit as any)[shuffled[i]] = true; // marca para o resumo final
      }
    }

    const levelGains = {
      maxHp: Math.floor(5 + Math.random() * 4) * (critStats.maxHp ? 2 : 1),
      attack: Math.floor(1 + Math.random() * 3) * (critStats.attack ? 2 : 1),
      defense: Math.floor(1 + Math.random() * 3) * (critStats.defense ? 2 : 1),
      speed: Math.floor(1 + Math.random() * 3) * (critStats.speed ? 2 : 1),
      magic: Math.floor(1 + Math.random() * 3) * (critStats.magic ? 2 : 1),
    };

    // Aplica ganhos
    m.maxHp += levelGains.maxHp;
    m.attack += levelGains.attack;
    m.defense += levelGains.defense;
    m.speed += levelGains.speed;
    m.magic += levelGains.magic;

    // Soma aos acumuladores totais
    totalGains.maxHp += levelGains.maxHp;
    totalGains.attack += levelGains.attack;
    totalGains.defense += levelGains.defense;
    totalGains.speed += levelGains.speed;
    totalGains.magic += levelGains.magic;

    // BUG FIX 0809-52: sincroniza origXxx se debuffado
    const md = m as any;
    if (md.origAttack != null) md.origAttack += levelGains.attack;
    if (md.origDefense != null) md.origDefense += levelGains.defense;
    if (md.origSpeed != null) md.origSpeed += levelGains.speed;

    // Aplica stat caps
    applyStatCap(m, 'attack');
    applyStatCap(m, 'defense');
    applyStatCap(m, 'speed');
    applyStatCap(m, 'magic');
    if (md.origAttack != null && m.maxAttack != null && md.origAttack > m.maxAttack) md.origAttack = m.maxAttack;
    if (md.origDefense != null && m.maxDefense != null && md.origDefense > m.maxDefense) md.origDefense = m.maxDefense;
    if (md.origSpeed != null && m.maxSpeed != null && md.origSpeed > m.maxSpeed) md.origSpeed = m.maxSpeed;

    // ===== Skill learning (Lvl 5/10/15/25) =====
    let skillLearnedThisLevel: string | null = null;
    const skillsArr = Array.isArray(m.skills) ? m.skills.slice() : [];

    if (skillsArr.length >= 5) {
      // Max skills — não aprende nova
    } else {
      // Backfill (FIX 0809-82)
      if (m.level >= 10 && skillsArr.length < 3) {
        const lvl10Id = learnSkillForLevel(m.seed, m, 10);
        if (lvl10Id && !skillsArr.includes(lvl10Id)) {
          skillsArr.push(lvl10Id);
          skillLearnedThisLevel = lvl10Id;
          lastLearnedSkill = lvl10Id;
        }
      }
      if (m.level >= 15 && skillsArr.length < 4) {
        const lvl15Id = learnSkillForLevel(m.seed, m, 15);
        if (lvl15Id && !skillsArr.includes(lvl15Id)) {
          skillsArr.push(lvl15Id);
          skillLearnedThisLevel = lvl15Id;
          lastLearnedSkill = lvl15Id;
        }
      }
      const levelForSkill = m.level === 5 ? 5 : m.level === 10 ? 10 : m.level === 15 ? 15 : m.level === 25 ? 25 : null;
      if (levelForSkill === 5 || levelForSkill === 10 || levelForSkill === 15 || levelForSkill === 25) {
        const newSkillId = learnSkillForLevel(m.seed, m, levelForSkill);
        if (newSkillId && !skillsArr.includes(newSkillId)) {
          skillsArr.push(newSkillId);
          skillLearnedThisLevel = newSkillId;
          lastLearnedSkill = newSkillId;
        }
      }
    }
    // Ébano: Soma Zer0 no Nv.20
    if (m.ebano && m.level >= 20 && !skillsArr.includes('eb_soma_zero')) {
      skillsArr.push('eb_soma_zero');
      skillLearnedThisLevel = 'eb_soma_zero';
      lastLearnedSkill = 'eb_soma_zero';
    }
    m.skills = skillsArr;

    // Registra detalhe deste nível
    levelDetails.push({
      level: m.level,
      gains: levelGains,
      critStats: { ...critStats },
      isCrit,
      learnedSkill: skillLearnedThisLevel,
    });
  }

  // HP totalmente restaurado no level up — mas respeita o cap curável
  m.hp = m.maxHp;
  if (currentDay != null) clampHpToCurable(m, currentDay);

  // Stats capped (computado no final, após todos os level ups)
  const cappedStats = {
    maxHp: false,
    attack: m.maxAttack != null && m.attack >= m.maxAttack,
    defense: m.maxDefense != null && m.defense >= m.maxDefense,
    speed: m.maxSpeed != null && m.speed >= m.maxSpeed,
    magic: m.maxMagic != null && m.magic >= m.maxMagic,
  };

  const levelsGained = m.level - oldLevel;

  return {
    triggered: true,
    result: {
      oldLevel,
      newLevel: m.level,
      oldStats,
      gains: totalGains,
      isCrit: hadAnyCrit,
      critStats: anyCrit,
      maxedOut: false,
      cappedStats,
      learnedSkill: lastLearnedSkill,
      levelsGained,
      levelDetails,
    },
  };
}

// Inimigo: escala com streak (batalha contínua)
// routeMaxLevel (opcional): limita o nível do inimigo ao teto da rota (balanced routes)
export function generateEnemy(playerLevel: number, streak: number, routeMaxLevel?: number): Enemy {
  let baseLv = Math.max(1, playerLevel - 2 + Math.floor(Math.random() * 4));
  if (routeMaxLevel) baseLv = Math.min(baseLv, routeMaxLevel);
  baseLv = Math.max(1, baseLv + Math.floor(streak / 2));
  const eEl = ELEMENT_LIST[Math.floor(Math.random() * ELEMENT_LIST.length)];
  // Variedade: forma 0 (60%), forma 1 (30%), forma 2 (10%) — streak alto aumenta chance de forma 2
  let eForm: FormIndex;
  const formRoll = Math.random();
  if (streak >= 3 && formRoll > 0.75) eForm = 2;
  else if (formRoll > 0.6) eForm = formRoll > 0.9 ? 2 : 1;
  else eForm = 0;
  const eName = generateWildName(eEl, eForm === 2);
  // ALFA (forma 2): formScale 1.55 (+55%) — mini-boss desafiador
  // FIX 0809-79: reduzido de 1.75 para 1.55 — ALFAs estavam muito tanky (627 HP Lvl 10 vs player 229 HP)
  const formScale = eForm === 2 ? 1.55 : eForm === 1 ? 1.12 : 1.0;
  // Escala suavizada: 0.08/nível (era 0.15) + streak 0.04 (era 0.06).
  // Reduz o crescimento exponencial que causava inimigos 4x+ mais fortes que o player.
  const scale = (1 + (baseLv - 1) * 0.08 + streak * 0.04) * formScale;
  // ===== Task 2-a: Variante A/B para inimigos (determinística por seed) =====
  // Inimigos das formas 0 e 1 também recebem variante — visualmente consistente com
  // os monstros do jogador. Usa seed aleatória (inimigos são gerados aleatoriamente).
  const enemySeed = Math.floor(Math.random() * 1_000_000);
  const eVariant: 'a' | 'b' = assignVariant(eForm, enemySeed);
  const enemy: Enemy = {
    name: eName,
    element: eEl,
    bodyElement: null,
    colorElement: null,
    fusionData: null,
    form: eForm,
    variant: eVariant,
    level: baseLv,
    // Stats base: aumento moderado (~20-25% vs original). Equilibrado para lvl1 vs lvl1.
    maxHp: Math.floor((100 + Math.random() * 25) * scale),
    attack: Math.floor((18 + Math.random() * 6) * scale),
    defense: Math.floor((12 + Math.random() * 4) * scale),
    speed: Math.floor((12 + Math.random() * 5) * scale),
    magic: Math.floor((18 + Math.random() * 6) * scale),
    hp: 0,
    defending: false,
  };
  enemy.hp = enemy.maxHp;
  return enemy;
}

// Custo de energia por ação de batalha (mais cansativo)
export const BATTLE_START_ENERGY = 14;
export const BATTLE_STREAK_ENERGY = 6; // batalhas seguidas e masmorra
export const BATTLE_ACTION_ENERGY = 2; // por turno de ação
// Task 2B: BATTLE_PER_WIN_ENERGY (bônus de +8 energia por vitória) removido.
// Era dead code — declarado e importado em ui.tsx e RunaRancher.tsx, mas nunca
// aplicado. Substituído pelo evento de rota "Surto de Adrenalina" (+14 energia,
// chance baixa), que adiciona variação e emoção ao invés de bônus garantido.

// Fusão: sempre reinicia no nível 1, herda status dos pais
export function fuseMonsters(f1: Monster, f2: Monster, day: number, catalyst?: { fusionResult?: string } | null, luckyBonus: boolean = false): Monster {
  const e1 = gBE(f1);
  const e2 = gBE(f2);
  const pairKey = [e1, e2].sort().join('+');
  const isExclPair = !!EXCL_PAIRS[pairKey];
  // ===== v0.44.6 (regras corrigidas): chance + catalisador =====
  // 1. TODO par exclusivo conhecido é sorteável (12%, ou 22% com Amuleto da
  //    Sorte em um dos pais — interação oculta, amuleto não consumido).
  // 2. O catalisador casa com o par sendo fundido → GARANTE a exclusiva (100%).
  // 3. Pares CATALYST-ONLY (Chama Celeste ignis+lux, Miragem terra+ventus) são novos
  //    e NÃO saem por sorte (0%) — apenas o catalisador deles força a forma.
  const catalystKey = [e1, e2].sort().join('_');
  const hasCatalyst = !!catalyst?.fusionResult && catalyst.fusionResult === catalystKey;
  const isCatalystGated = CATALYST_GATED_PAIRS.has(catalystKey);
  // v0.17.3 EASTER EGG (ativo v0.44.5): Amuleto da Sorte em um dos pais dá +10%
  // ABSOLUTOS na chance por sorte. Interação oculta por design (sem hints) e o
  // amuleto NÃO é consumido. Só afeta pares sorteáveis (sem catalisador).
  const exclChance = EXCL_FUSION_CHANCE + (luckyBonus ? LUCKY_AMULET_FUSION_BONUS : 0);
  const isExcl = isExclPair && (hasCatalyst || (!isCatalystGated && Math.random() < exclChance));
  const fd = mFD(e1, e2);
  if (isExcl) {
    // usa chave sortida para casar com EXCL_NAMES (independente da ordem F1/F2)
    const [a, b] = [e1, e2].sort();
    fd.name = EXCL_NAMES[a + '_' + b] || fd.name;
  }
  const seed = Math.floor(Math.random() * 1_000_000);
  // Raridade da fusão: herda a maior raridade dos pais, com 25% chance de upgrade
  const order: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
  const safeRarityIdx = (r: Rarity | undefined): number => {
    const idx = order.indexOf((r || 'common') as Rarity);
    return idx >= 0 ? idx : 0; // fallback para common (0) se raridade inválida
  };
  const idx1 = safeRarityIdx(f1.rarity);
  const idx2 = safeRarityIdx(f2.rarity);
  const highestIdx = Math.max(idx1, idx2);
  let fusionRarity: Rarity = order[highestIdx];
  // 25% chance de upgrade (se não for já lendária)
  if (fusionRarity !== 'legendary' && Math.random() < 0.25) {
    fusionRarity = order[Math.min(order.length - 1, highestIdx + 1)];
  }
  // ===== Progresso dos pais: mede o quanto cada pai foi investido (level + stats vs caps) =====
  // 0.0 = recém-criado, 1.0 = totalmente maximizado (level max + todos stats no cap).
  // Recompensa fusão de monstros bem desenvolvidos: filho recebe maxLevel e caps maiores,
  // INDEPENDENTE da raridade. A diluição G3+ ainda evita power creep infinito.
  const parentProgress = (computeParentProgress(f1) + computeParentProgress(f2)) / 2;
  // Geração do resultado: G2 = primeira fusão (G1+G1), G3 = fundido de G2, etc.
  const gen = Math.max(f1.generation || 1, f2.generation || 1) + 1;
  // FIX 0809-87: Diluição Opção A — 0.10/gen, floor 0.30
  // Controla tanto o ganho de CAP quanto a herança de stats.
  // G2: 100%, G3: 90%, G4: 80%, G5: 70%, G6: 60%, G7: 50%, G8: 40%, G9+: 30% (floor)
  const dilution = gen >= 3 ? Math.max(0.30, 1 - (gen - 2) * 0.10) : 1.0;
  // maxLevel do filho: base por raridade + bônus por progresso × geração.
  // O bônus de maxLevel ESCALA com a geração para permitir que comuns "vão mais longe":
  //   G2: floor(progress * 5 * 1.0)  = +5  (15→20, igual a raro)
  //   G3: floor(progress * 5 * 1.85) = +9  (15→24)
  //   G4: floor(progress * 5 * 2.70) = +13 (15→28, igual a épico)
  //   G5: floor(progress * 5 * 3.55) = +17 (15→32)
  // A diluição G3+ reduz o ganho incremental (não acumula infinito), mas sempre cresce.
  // Sem isso, maxLevel satura em 20 para comuns independente da geração.
  const baseMaxLevel = maxLevelByRarity(fusionRarity, seed);
  const generationMultiplier = 1 + (gen - 1) * 0.85 * dilution; // G2=1.0, G3=1.85, G4=2.70(diluted), ...
  const maxLevelBonus = Math.floor(parentProgress * PARENT_PROGRESS_MAXLEVEL_BONUS * generationMultiplier);
  const maxLevel = baseMaxLevel + maxLevelBonus;
  // ===== Stats base do filho (revisado) =====
  // Para cada stat: filho recebe max(invocacao_basica, heranca_45%).
  // - invocacao_basica = cálculo determinístico pela seed do filho (igual a um G1
  //   invocado pela runa dele). Garante filho nunca mais fraco que G1.
  // - heranca_45% = 45% da média dos pais × diluição (G3+ reduz para anti power-creep).
  // Se os pais forem fortes, a herança supera a invocação e o filho herda os 45%.
  // Se os pais forem fracos, o filho fica com a invocação básica (mínimo garantido).
  const summonBase = computeSummonBaseStats(seed);
  const baseStats = {
    maxHp: inheritStat(f1.maxHp, f2.maxHp, summonBase.maxHp, dilution),
    attack: inheritStat(f1.attack, f2.attack, summonBase.attack, dilution),
    defense: inheritStat(f1.defense, f2.defense, summonBase.defense, dilution),
    speed: inheritStat(f1.speed, f2.speed, summonBase.speed, dilution),
    magic: inheritStat(f1.magic, f2.magic, summonBase.magic, dilution),
  };
  // aplica bônus de raridade
  const boosted = applyRarityBonus(baseStats, fusionRarity);
  // stat caps baseados na seed e maxLevel (incluindo o bônus por progresso dos pais)
  const caps = computeStatCaps(boosted, maxLevel, seed);
  // ===== FIX 0809-85+97: Cap SEMPRE cresce em cima do pai MAIS FORTE =====
  // capBonus = capMédioPais × 45% × progresso × diluição (bônus sobre a média)
  // cap final = max(capFilhoCalculado, MAIOR_cap_pais + capBonus)
  // O limite mínimo é o cap do pai mais forte + bônus (nunca abaixo do pai mais forte)
  const avgParentCap = (getAvgCap(f1) + getAvgCap(f2)) / 2;
  const capBonus = Math.floor(avgParentCap * parentProgress * PARENT_CAP_BONUS_PERCENT * dilution);
  // Maior cap dos pais (por stat individual) — o filho nunca fica abaixo disso + bônus
  const parentMaxCap = {
    attack: Math.max(f1.maxAttack || 0, f2.maxAttack || 0),
    defense: Math.max(f1.maxDefense || 0, f2.maxDefense || 0),
    speed: Math.max(f1.maxSpeed || 0, f2.maxSpeed || 0),
    magic: Math.max(f1.maxMagic || 0, f2.maxMagic || 0),
  };
  // Cap final = max(cap calculado do filho, maior_cap_pais + bônus)
  const maxAttack = Math.max(caps.maxAttack, parentMaxCap.attack + capBonus);
  const maxDefense = Math.max(caps.maxDefense, parentMaxCap.defense + capBonus);
  const maxSpeed = Math.max(caps.maxSpeed, parentMaxCap.speed + capBonus);
  const maxMagic = Math.max(caps.maxMagic, parentMaxCap.magic + capBonus);
  // ===== Task 1D: Forma progressiva na fusão =====
  // Regras (conforme INSTRUCOES_IMPLEMENTACAO seção 9):
  //   - Par exclusivo (isExcl): form = 2 (Exclusiva 1). Mantém comportamento antigo.
  //   - Mesma forma E forma < 3 (não-máxima): avança 1 forma (F1+F1→F2, F2+F2→F3).
  //   - Mesma forma E forma == 2 (F3 base) E raridade lendária: avança para F4 (form=3).
  //   - Mesma forma E forma == 2 E raridade != lendária: NÃO avança (mantém form=2).
  //   - Mesma forma E forma == 3 (F4, máxima): não avança (form=3).
  //   - Formas diferentes: usa a MAIOR das duas (comportamento antigo).
  // Observação: FormIndex = 0|1|2|3 (forma 2 = "Forma 3" base ou Exclusiva 1;
  //   forma 3 = "Forma 4" Lendária).
  let form: FormIndex;
  if (isExcl) {
    form = 2; // Exclusiva 1
  } else if (f1.form === f2.form) {
    const f = f1.form;
    if (f < 2) {
      form = (f + 1) as FormIndex; // F1+F1→F2, F2+F2→F3
    } else if (f === 2 && fusionRarity === 'legendary') {
      form = 3; // F3+F3 lendária → F4
    } else {
      form = f; // F3+F3 não-lendária (fica F3) ou F4+F4 (já máxima, fica F4)
    }
  } else {
    form = Math.max(f1.form, f2.form) as FormIndex; // formas diferentes → maior
  }
  // ===== Task 1E: Shiny — 1% de chance em toda fusão =====
  const shiny = Math.random() < 0.01;
  // ===== Cor do filho =====
  // Pai cromático passa a cor que se vê nele; os outros passam a cor do elemento do corpo.
  // Se o próprio filho nascer cromático, parte das cores normais (senão a inversão se anularia).
  // Exclusivas ficam de fora (têm desenho e cores próprios).
  if (!isExcl) {
    const tones = (p: Monster, el: ElementKey) => {
      if (shiny || !p.shiny) return EL[el];
      const seen = gE(p);
      return { color: invertHue(seen.color), color2: invertHue(seen.color2), color3: invertHue(seen.color3) };
    };
    const c1 = tones(f1, e1);
    const c2 = tones(f2, e2);
    Object.assign(fd, { color: bh(c1.color, c2.color, 0.5), color2: bh(c1.color2, c2.color2, 0.5), color3: bh(c1.color3, c2.color3, 0.5) });
    // Brincadeira: 10% de o filho nascer com o corpo do primeiro pai e a cor inteira do segundo.
    if (c1.color !== c2.color && Math.random() < 0.1) {
      Object.assign(fd, { color: c2.color, color2: c2.color2, color3: c2.color3, swapped: true });
    }
  }
  // ===== Task 2-a: Variante do filho (herdada dos pais) =====
  // Se o resultado for forma 0 ou 1, herda variante do pai 1 (50%) ou pai 2 (50%).
  // Se o resultado for forma 2 (fusão exclusiva) ou 3 (lendária), fica 'a' (sem variante).
  const childVariant: 'a' | 'b' = (form !== 0 && form !== 1)
    ? 'a'
    : (Math.random() < 0.5 ? (f1.variant || 'a') : (f2.variant || 'a'));
  // ===== Task 2C: Skill básica Lvl 1 (automática ao fundir) =====
  // Para híbridos exclusivos (form=2 com bodyElement && colorElement), learnSkill
  // retorna a skill básica exclusiva própria. Para híbridos normais, retorna a
  // skill básica do bodyElement. Skills adicionais em checkLevelUp (5/10/15).
  const basicSkillId = learnSkillForLevel(seed, {
    element: e1,
    bodyElement: e1,
    colorElement: e2,
    fusionData: fd,
    form,
    // v0.44.5: a skill básica exclusiva só é herdada em fusões exclusivas REAIS —
    // híbridos comuns de par exclusivo (progressão de forma) recebem skill normal.
    isExclusiveFusion: isExcl,
  } as Monster, 1);
  const newMonster: Monster = {
    name: fN(f1.name, f2.name),
    element: e1,
    bodyElement: e1,
    colorElement: e2,
    fusionData: fd,
    form,
    variant: childVariant,
    level: 1, // sempre reinicia no nível 1
    exp: 0,
    expNext: 33, // level 1: 1² × 8 + 25 = 33 (curva quadrática)
    maxHp: boosted.maxHp,
    attack: boosted.attack,
    defense: boosted.defense,
    speed: boosted.speed,
    magic: boosted.magic,
    hp: 0,
    hunger: 80,
    happiness: 70,
    energy: 90,
    defending: false,
    maxLevel,
    birthDay: day,
    activeDays: 0,
    lastPetDay: 0,
    seed,
    // Comida favorita individual — aleatória por seed (0-5 = índice em FOODS).
    favoriteFoodIdx: seed % 8,
    favoriteFoodIdx2: (Math.floor(seed / 8) % 8 === seed % 8) ? undefined : Math.floor(seed / 8) % 8,
    // Bônus de felicidade da favorita — variável por monstro (3 a 8), determinístico por seed.
    favHappyBonus: 3 + (seed % 6),
    rarity: fusionRarity,
    maxAttack,
    maxDefense,
    maxSpeed,
    maxMagic,
    generation: gen, // G2+ = fundido de G(n-1)
    shiny,
    // ===== v0.44.5: flag de fusão exclusiva REAL =====
    // Sempre setada em novas fusões (true/false). Render/skills/galeria usam ela
    // para decidir arte+nome exclusivos — fecha o furo da progressão de formas
    // (F3+F3 de par exclusivo não "parece" exclusivo sem ter sorteado/catalisado).
    // Saves antigos (flag indefinida) preservam a aparência legada.
    isExclusiveFusion: isExcl,
    // Skill básica Lvl 1 — aprendida automaticamente.
    skills: basicSkillId ? [basicSkillId] : [],
  };
  newMonster.hp = newMonster.maxHp;
  return newMonster;
}

// Recusa por tristeza: retorna true se o monstro se recusou
export function rollSadRefusal(m: Monster): boolean {
  if (m.happiness < 20) {
    return Math.random() < 0.5;
  }
  if (m.happiness < 60) {
    return Math.random() < 0.15;
  }
  return false;
}

// Idade do monstro em dias ATIVOS.
// Usa o contador activeDays se disponível (só incrementa quando o monstro está ativo,
// não no CRYO). Fallback para birthDay em saves legados sem activeDays.
// FIX CRYO: se o monstro está congelado (frozenDay setado), a idade legada
// é congelada no frozenDay (não currentDay) — evita envelhecimento no CRYO.
export function monsterAge(m: Monster, currentDay: number): number {
  if (m.activeDays != null) return m.activeDays;
  // Legacy fallback: se congelado, usa frozenDay em vez de currentDay
  const effectiveDay = m.frozenDay != null ? m.frozenDay : currentDay;
  return Math.max(0, effectiveDay - m.birthDay);
}

// ===== Sistema de Idade / Envelhecimento =====
// Idade máxima = maxLevel * 4 dias (monstros de maxLevel 25 vivem 100 dias, 60 → 240 dias)
export function monsterMaxAge(maxLevel: number): number {
  return Math.max(1, maxLevel * 4);
}

// Meia-vida: 75% da vida máxima (após esse ponto, HP curável começa a decair)
export function monsterHalfLife(maxLevel: number): number {
  return Math.floor(monsterMaxAge(maxLevel) * 0.75);
}

// Início do ápice (30% da vida máxima) — fase em que o monstro treina melhor
export function monsterApexStart(maxLevel: number): number {
  return Math.floor(monsterMaxAge(maxLevel) * 0.3);
}

// Fim do ápice (50% da vida máxima)
export function monsterApexEnd(maxLevel: number): number {
  return Math.floor(monsterMaxAge(maxLevel) * 0.5);
}

// Retorna true se o monstro está no ápice (entre 30% e 50% da vida)
export function isInApex(m: Monster, currentDay: number): boolean {
  const age = monsterAge(m, currentDay);
  return age >= monsterApexStart(m.maxLevel) && age < monsterApexEnd(m.maxLevel);
}

// Razão de HP curável: 1.0 antes da meia-vida, depois decai linearmente até 0.0 na idade máxima.
// Representa a "barra cinza" — HP que não pode mais ser curado.
// Usa effectiveAge para que monstros congelados no CRYO não envelheçam.
export function getCurableHpRatio(m: Monster, currentDay: number): number {
  const age = effectiveAge(m, currentDay);
  const halfLife = monsterHalfLife(m.maxLevel);
  const maxAge = monsterMaxAge(m.maxLevel);
  if (age < halfLife) return 1.0;
  if (age >= maxAge) return 0.0;
  // decai linearmente de 1.0 (na halfLife) até 0.0 (no maxAge)
  const t = (age - halfLife) / Math.max(1, maxAge - halfLife);
  return Math.max(0, Math.min(1, 1 - t));
}

// Helper: idade "efetiva" do monstro, considerando o tempo congelado no CRYO.
// effectiveAge: com o sistema activeDays, idade já respeita CRYO naturalmente
// (monstros no freezer não passam por applyDailyEffects, então activeDays não incrementa).
// Mantida para compatibilidade — delega para monsterAge.
export function effectiveAge(m: Monster, currentDay: number): number {
  return monsterAge(m, currentDay);
}

// Helper: HP máximo curável (em valor absoluto) no dia atual.
// Mínimo de 1 — mesmo monstros muito idosos sempre podem curar pelo menos 1 HP.
export function getCurableHpMax(m: Monster, currentDay: number): number {
  return Math.max(1, Math.floor(m.maxHp * getCurableHpRatio(m, currentDay)));
}

// Helper: aplica o cap de HP curável ao HP atual (chamar após cura ou avanço de dia).
// HP nunca cai abaixo de 1 pelo clamp (mínimo vital).
export function clampHpToCurable(m: Monster, currentDay: number): void {
  const cap = getCurableHpMax(m, currentDay);
  if (m.hp > cap) m.hp = cap;
  if (m.hp < 1) m.hp = 1;
}

// ===== Stat Caps =====
// Define os limites máximos de cada stat com base na seed e no maxLevel.
// Caps crescem com o maxLevel para permitir progression sensata via treino.
export function computeStatCaps(
  baseStats: { attack: number; defense: number; speed: number; magic: number },
  maxLevel: number,
  seed: number,
): { maxAttack: number; maxDefense: number; maxSpeed: number; maxMagic: number } {
  // Cap base = stat inicial + (maxLevel * 2.3..2.5) + variação de seed (0..7)
  const varSeed = (n: number) => (seed >> (n % 16)) & 0x7; // 0..7
  return {
    maxAttack: Math.floor(baseStats.attack + maxLevel * 2.5 + varSeed(1)),
    maxDefense: Math.floor(baseStats.defense + maxLevel * 2.3 + varSeed(2)),
    maxSpeed: Math.floor(baseStats.speed + maxLevel * 2.4 + varSeed(3)),
    maxMagic: Math.floor(baseStats.magic + maxLevel * 2.5 + varSeed(4)),
  };
}

// Aplica os caps a um stat (mutação in-place). Retorna o valor final.
export function applyStatCap(m: Monster, stat: 'attack' | 'defense' | 'speed' | 'magic'): number {
  const capMap = { attack: m.maxAttack, defense: m.maxDefense, speed: m.maxSpeed, magic: m.maxMagic };
  const cap = capMap[stat];
  if (cap != null && m[stat] > cap) m[stat] = cap;
  return m[stat];
}

// ===== Buffs Temporários Duradouros (camada pós-cap) =====
// Stats temporários que somam DEPOIS do cap, permitindo que monstros no nível máximo
// (com stats já no cap) ganhem força extra. Não passam por applyStatCap.
// Sem cap de buff temporário — o limite é controlado pelo número de tônicos/elixires
// que podem ser comprados (2 elixires/semana + 12 tônicos/monstro).
export const MAX_TEMP_BUFF_PER_STAT = 999; // sem cap efetivo
// Limite de tônicos: 3 por semana (não por monstro — resetado semanalmente).
export const MAX_TONICS_PER_WEEK = 3;

// Atalhos para uso em fórmulas de batalha
// v0.34.2: Agora incluem bônus de equipamento (amuleto equipado).
// FIX CRÍTICO: antes estes bônus existiam nos itens mas NUNCA eram aplicados.
// O equippedItemDefId é persistido (antes era runtime-only _equippedItemDefId).
export function getEquipBonus(m: Monster, stat: 'attack' | 'defense' | 'speed' | 'magic'): number {
  const itemId = (m as any).equippedItemDefId as string | undefined;
  if (!itemId) return 0;
  const def = getItemDef(itemId);
  if (!def?.statBonus) return 0;
  if (stat === 'attack') return def.statBonus.atkBonus || 0;
  if (stat === 'defense') return def.statBonus.defBonus || 0;
  if (stat === 'speed') return def.statBonus.speedBonus || 0;
  return def.statBonus.magicBonus || 0;
}
export function getEffAttack(m: Monster): number { return m.attack + (m.tempBuffs?.attack || 0) + getEquipBonus(m, 'attack'); }
export function getEffDefense(m: Monster): number { return m.defense + (m.tempBuffs?.defense || 0) + getEquipBonus(m, 'defense'); }
export function getEffSpeed(m: Monster): number { return m.speed + (m.tempBuffs?.speed || 0) + getEquipBonus(m, 'speed'); }
export function getEffMagic(m: Monster): number { return m.magic + (m.tempBuffs?.magic || 0) + getEquipBonus(m, 'magic'); }

// Adiciona um buff temporário a um stat, respeitando o teto de MAX_TEMP_BUFF_PER_STAT.
// Tônicos duram 1 semana (7 dias): define tempBuffExpires = currentDay + 7.
// Se já houver buffs ativos, estende a expiração para o novo teto.
// Retorna o valor efetivamente adicionado (pode ser menor que `amount` se atingir o teto).
export function addTempBuff(m: Monster, stat: keyof TempBuffs, amount: number, currentDay = 0): number {
  if (!m.tempBuffs) m.tempBuffs = {};
  const current = m.tempBuffs[stat] || 0;
  const newTotal = Math.min(MAX_TEMP_BUFF_PER_STAT, current + Math.max(0, amount));
  const added = newTotal - current;
  m.tempBuffs[stat] = newTotal;
  // Estende expiração para currentDay + 7 (sempre renova ao adicionar novo tônico)
  m.tempBuffExpires = currentDay + 7;
  return added;
}

// Verifica e expira buffs temporários se passou do dia de validade.
// Retorna true se algum buff foi expirado (para feedback ao jogador).
export function expireTempBuffs(m: Monster, currentDay: number): boolean {
  if (!m.tempBuffs) return false;
  if (m.tempBuffExpires == null || currentDay < m.tempBuffExpires) return false;
  // Expirou: limpa todos os buffs
  m.tempBuffs = undefined;
  m.tempBuffExpires = undefined;
  return true;
}

export function addToGallery(m: Monster, gallery: Set<string>): boolean {
  const key = makeFormKey(m);
  if (gallery.has(key)) return false;
  gallery.add(key);
  return true;
}

// ===== Custo de Fusão (Anti-abuso) =====
// Estima o custo em ouro de fundir dois monstros.
// Fatores:
//   - Raridade do resultado estimado (herda maior + 25% chance de upgrade)
//   - Nível do monstro mais forte (bônus de 50 ouros a cada 10 níveis)
// Nota: Par exclusivo NÃO tem custo extra (depende de chance para acontecer — não penaliza o jogador).
export function estimateFusionCost(f1: Monster, f2: Monster): {
  cost: number;
  estRarity: Rarity;
  isExclPair: boolean;
  levelBonus: number;
  exclBonus: number;
  baseCost: number;
} {
  const e1 = gBE(f1);
  const e2 = gBE(f2);
  const pairKey = [e1, e2].sort().join('+');
  const isExclPair = !!EXCL_PAIRS[pairKey];

  // Estima raridade do resultado: herda maior raridade dos pais (sem a chance de upgrade,
  // que é aleatória — o custo deve ser determinístico e baseado nos pais, não no resultado).
  const order: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
  const idx1 = order.indexOf((f1.rarity || 'common') as Rarity);
  const idx2 = order.indexOf((f2.rarity || 'common') as Rarity);
  const estRarity = order[Math.max(idx1, idx2)];

  // Custo base pela maior raridade dos PAIS (não do resultado — evita oscilação)
  const rarityCosts: Record<Rarity, number> = { common: 50, rare: 100, epic: 200, legendary: 400 };
  const baseCost = rarityCosts[estRarity] || 50;

  // Bônus de 50 ouros a cada 10 níveis do monstro mais forte
  const maxLevel = Math.max(f1.level, f2.level);
  const levelBonus = Math.floor(maxLevel / 10) * 50;

  // Bônus extra de par exclusivo REMOVIDO — depende de chance, não penaliza o jogador.
  const exclBonus = 0;

  const cost = baseCost + levelBonus + exclBonus;

  return { cost, estRarity, isExclPair, levelBonus, exclBonus, baseCost };
}
