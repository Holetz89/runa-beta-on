import type { ElementKey } from '../types';
import type { RunePoint } from '../gameLogic';

type Stroke = RunePoint[];

export interface RuneGlyph {
  strokes: Stroke[]; // coordenadas de 0 a 100
  ink: string;
}

export interface CastResult {
  score: number; // 0 a 1
  mult: number;
  label: string;
}

const circle: Stroke = Array.from({ length: 41 }, (_, i) => {
  const a = (i / 40) * Math.PI * 2 - Math.PI / 2;
  return { x: 50 + Math.cos(a) * 40, y: 50 + Math.sin(a) * 40 };
});

const star: Stroke = Array.from({ length: 6 }, (_, i) => {
  const a = ((i * 2) / 5) * Math.PI * 2 - Math.PI / 2;
  return { x: 50 + Math.cos(a) * 44, y: 54 + Math.sin(a) * 44 };
});

const line = (...xy: number[]): Stroke =>
  Array.from({ length: xy.length / 2 }, (_, i) => ({ x: xy[i * 2], y: xy[i * 2 + 1] }));

// As mesmas formas que a invocação reconhece em analyzeRune: quem aprende numa usa na outra.
export const RUNE_GLYPHS: Record<ElementKey, RuneGlyph> = {
  ignis: { strokes: [line(50, 10, 90, 86, 10, 86, 50, 10)], ink: '#ff8c3a' },
  terra: { strokes: [line(12, 12, 88, 12, 88, 88, 12, 88, 12, 12)], ink: '#b3c65e' },
  aqua: { strokes: [circle], ink: '#48d1cc' },
  ventus: { strokes: [line(30, 6, 70, 24, 30, 42, 70, 60, 30, 78, 70, 94)], ink: '#cfe0ee' },
  umbra: { strokes: [star], ink: '#c08fdc' },
  lux: { strokes: [line(50, 8, 50, 92), line(8, 50, 92, 50)], ink: '#ffd75e' },
};

// ===== Glifos por magia: avançadas (Nv.10), supremas (Nv.15+) e neutras =====
const ring = (r: number, cx = 50, cy = 50): Stroke => circle.map((p) => ({ x: cx + (p.x - 50) * (r / 40), y: cy + (p.y - 50) * (r / 40) }));
const base = (el: ElementKey) => RUNE_GLYPHS[el].strokes;

// Cada nível acrescenta traços à runa do elemento; a suprema inclui os da avançada.
const EXTRA: Record<ElementKey, [Stroke[], Stroke[]]> = {
  ignis: [[line(30, 48, 70, 48, 50, 86, 30, 48)], [ring(9, 50, 60)]],
  terra: [[line(50, 12, 88, 50, 50, 88, 12, 50, 50, 12)], [line(31, 31, 69, 69), line(69, 31, 31, 69)]],
  aqua: [[line(10, 50, 30, 32, 50, 50, 70, 68, 90, 50)], [ring(10, 50, 26), ring(10, 50, 74)]],
  ventus: [[line(8, 6, 92, 6), line(8, 94, 92, 94)], [line(8, 6, 8, 94), line(92, 6, 92, 94)]],
  umbra: [[ring(46, 50, 54)], [ring(13, 50, 54)]],
  lux: [[line(20, 20, 80, 80), line(80, 20, 20, 80)], [ring(24)]],
};

const NEUTRAL_INK = '#e8e0d0';
const NEUTRAL: Record<string, Stroke[]> = {
  g_guard: [line(14, 14, 86, 14, 86, 52, 50, 90, 14, 52, 14, 14), line(50, 14, 50, 90)],
  g_focus: [line(8, 50, 50, 20, 92, 50, 50, 80, 8, 50), ring(12)],
  g_recover: [line(50, 88, 12, 48, 14, 24, 32, 14, 50, 32, 68, 14, 86, 24, 88, 48, 50, 88)],
  g_steady: [line(16, 44, 50, 14, 84, 44), line(16, 70, 50, 40, 84, 70), line(16, 92, 84, 92)],
  g_swift: [line(8, 50, 92, 50), line(62, 20, 92, 50, 62, 80), line(12, 24, 40, 50, 12, 76)],
};

// Vórtice do Ébano: braços em espiral saindo do centro (3 na Nulidade, 9 na Soma Zer0).
const vortex = (arms: number): Stroke[] =>
  Array.from({ length: arms }, (_, arm) =>
    Array.from({ length: 14 }, (_, i) => {
      const f = i / 13;
      const r = 9 + f * 37;
      const a = (arm / arms) * Math.PI * 2 - Math.PI / 2 + f * (arms > 3 ? 1.1 : 2.4);
      return { x: 50 + Math.cos(a) * r, y: 50 + Math.sin(a) * r };
    }),
  );

export interface SpellGlyph extends RuneGlyph {
  tier: 1 | 2 | 3;
}

/** Runa de uma magia: neutras têm desenho próprio; as de elemento crescem com o nível. */
export function spellGlyph(element: ElementKey, skill?: { id: string; element: string; levelReq: number }): SpellGlyph {
  if (skill?.id === 'eb_nulidade') return { strokes: vortex(3), ink: '#cfcfda', tier: 1 };
  if (skill?.id === 'eb_soma_zero') return { strokes: vortex(9), ink: '#f4f4ff', tier: 3 };
  if (skill?.element === 'general' && NEUTRAL[skill.id]) return { strokes: NEUTRAL[skill.id], ink: NEUTRAL_INK, tier: 2 };
  const el = skill && skill.element !== 'general' ? (skill.element as ElementKey) : element;
  const tier = !skill || skill.levelReq < 10 ? 1 : skill.levelReq < 15 ? 2 : 3;
  return { strokes: [...base(el), ...EXTRA[el].slice(0, tier - 1).flat()], ink: RUNE_GLYPHS[el].ink, tier };
}

// Quanto maior o nível, menor a folga aceita no desenho.
const TOLERANCE = { 1: 0.13, 2: 0.105, 3: 0.09 } as const;

const dist = (a: RunePoint, b: RunePoint) => Math.hypot(a.x - b.x, a.y - b.y);

const strokeLength = (s: Stroke) => s.slice(1).reduce((sum, p, i) => sum + dist(s[i], p), 0);

/** Redistribui os pontos do traço em intervalos iguais. */
export function resample(stroke: Stroke, step: number): Stroke {
  if (stroke.length < 2) return stroke.slice();
  const out = [stroke[0]];
  let left = step;
  for (let i = 1; i < stroke.length; i++) {
    let from = stroke[i - 1];
    const to = stroke[i];
    let d = dist(from, to);
    while (d >= left && d > 0) {
      from = { x: from.x + ((to.x - from.x) * left) / d, y: from.y + ((to.y - from.y) * left) / d };
      out.push(from);
      d = dist(from, to);
      left = step;
    }
    left -= d;
  }
  out.push(stroke[stroke.length - 1]);
  return out;
}

/** Encaixa o desenho num quadrado de lado 1, perdoando proporção diferente da do modelo. */
function normalize(strokes: Stroke[]): Stroke[] {
  const all = strokes.flat();
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(...xs) - minX;
  const h = Math.max(...ys) - minY;
  const size = Math.max(w, h, 1);
  const sx = Math.max(w, size * 0.35);
  const sy = Math.max(h, size * 0.35);
  return strokes.map((s) =>
    s.map((p) => ({ x: (p.x - minX - w / 2) / sx + 0.5, y: (p.y - minY - h / 2) / sy + 0.5 })),
  );
}

const nearest = (p: RunePoint, cloud: Stroke) => cloud.reduce((min, q) => Math.min(min, dist(p, q)), Infinity);
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

function compare(strokes: Stroke[], target: SpellGlyph) {
  const drawn = normalize(strokes);
  const glyph = normalize(target.strokes);
  const drawnCloud = drawn.flatMap((s) => resample(s, 0.04));
  const glyphCloud = glyph.flatMap((s) => resample(s, 0.04));
  const length = (list: Stroke[]) => list.reduce((sum, s) => sum + strokeLength(s), 0);
  return {
    toGlyph: drawnCloud.map((p) => nearest(p, glyphCloud)),
    toDrawn: glyphCloud.map((p) => nearest(p, drawnCloud)),
    lengthRatio: length(drawn) / length(glyph),
    // cobertura de cada traço do modelo: nenhum pode ficar de fora
    perStroke: glyph.map((s) => {
      const pts = resample(s, 0.04);
      return pts.filter((p) => nearest(p, drawnCloud) < TOLERANCE[target.tier]).length / pts.length;
    }),
  };
}

export function isGlyphComplete(strokes: Stroke[], target: SpellGlyph): boolean {
  if (strokes.flat().length < 2) return false;
  const { toDrawn, perStroke, lengthRatio } = compare(strokes, target);
  const covered = toDrawn.filter((d) => d < TOLERANCE[target.tier]).length / toDrawn.length;
  // o comprimento impede fechar a runa enquanto ainda falta um traço pequeno
  return lengthRatio >= 0.93 && covered >= 0.9 && perStroke.every((c) => c >= 0.8);
}

const TIERS: CastResult[] = [
  { score: 0.75, mult: 1.4, label: 'Runa perfeita' },
  { score: 0.5, mult: 1.2, label: 'Runa firme' },
  { score: 0.25, mult: 1, label: 'Runa trêmula' },
  { score: 0, mult: 0.8, label: 'Runa partida' },
];

export const PLAIN_CAST: CastResult = { score: 0, mult: 1, label: '' };

export function gradeRune(strokes: Stroke[], target: SpellGlyph): CastResult {
  if (strokes.flat().length < 2) return PLAIN_CAST;
  const { toGlyph, toDrawn, lengthRatio, perStroke } = compare(strokes, target);
  const error = Math.max(mean(toGlyph), mean(toDrawn));
  const scribble = Math.max(0, lengthRatio - 1.5) * 0.5;
  // traço esquecido pesa na nota
  const missing = perStroke.filter((c) => c < 0.5).length * 0.3;
  const score = Math.max(0, Math.min(1, 1 - error / TOLERANCE[target.tier] - scribble - missing));
  const tier = TIERS.find((t) => score >= t.score) ?? TIERS[TIERS.length - 1];
  return { ...tier, score };
}

export const glyphPath = (strokes: Stroke[]) =>
  strokes.map((s) => 'M' + s.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')).join('');
