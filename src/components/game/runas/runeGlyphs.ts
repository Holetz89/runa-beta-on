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

function compare(strokes: Stroke[], element: ElementKey) {
  const drawn = normalize(strokes);
  const glyph = normalize(RUNE_GLYPHS[element].strokes);
  const drawnCloud = drawn.flatMap((s) => resample(s, 0.04));
  const glyphCloud = glyph.flatMap((s) => resample(s, 0.04));
  const length = (list: Stroke[]) => list.reduce((sum, s) => sum + strokeLength(s), 0);
  return {
    toGlyph: drawnCloud.map((p) => nearest(p, glyphCloud)),
    toDrawn: glyphCloud.map((p) => nearest(p, drawnCloud)),
    lengthRatio: length(drawn) / length(glyph),
  };
}

export function isGlyphComplete(strokes: Stroke[], element: ElementKey): boolean {
  if (strokes.flat().length < 2) return false;
  const { toDrawn } = compare(strokes, element);
  return toDrawn.filter((d) => d < 0.13).length / toDrawn.length >= 0.88;
}

const TIERS: CastResult[] = [
  { score: 0.75, mult: 1.4, label: 'Runa perfeita' },
  { score: 0.5, mult: 1.2, label: 'Runa firme' },
  { score: 0.25, mult: 1, label: 'Runa trêmula' },
  { score: 0, mult: 0.8, label: 'Runa partida' },
];

export const PLAIN_CAST: CastResult = { score: 0, mult: 1, label: '' };

export function gradeRune(strokes: Stroke[], element: ElementKey): CastResult {
  if (strokes.flat().length < 2) return PLAIN_CAST;
  const { toGlyph, toDrawn, lengthRatio } = compare(strokes, element);
  const error = Math.max(mean(toGlyph), mean(toDrawn));
  const scribble = Math.max(0, lengthRatio - 1.5) * 0.5;
  const score = Math.max(0, Math.min(1, 1 - error / 0.13 - scribble));
  const tier = TIERS.find((t) => score >= t.score) ?? TIERS[TIERS.length - 1];
  return { ...tier, score };
}

export const glyphPath = (element: ElementKey) =>
  RUNE_GLYPHS[element].strokes.map((s) => 'M' + s.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')).join('');
