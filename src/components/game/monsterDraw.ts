import type { Monster, Enemy, ElementInfo, FusionData, FormIndex, ElementKey } from './types';
import { EL, EM, FN, EXCL_NAMES, EXCL_PAIRS, FUS_NAMES } from './data';

// Utilidade: mistura de cores
export function bh(c1: string, c2: string, t: number): string {
  function p(s: string): [number, number, number] {
    return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
  }
  const a = p(c1);
  const b = p(c2);
  return (
    '#' +
    a
      .map((v, i) =>
        Math.max(0, Math.min(255, Math.round(v + (b[i] - v) * t)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export function gE(m: { element: ElementKey; fusionData: FusionData | null }): ElementInfo | FusionData {
  return m.fusionData || EL[m.element];
}

// ===== Task 1E: Shiny =====
// Inverte APENAS o hue no espaço HSL — preserva saturação e luminosidade.
// Substitui a antiga inversão RGB (255-r) que quebrava tons claros/escuros.
// Exemplos: #FF4500 (Ignis, laranja) → #00B4FF (azul-ciano, mesmo tom de luz).
function invertHue(hex: string): string {
  if (!hex || hex.length < 7) return hex;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  h = (h + 0.5) % 1;
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1/6) return p + (q - p) * 6 * t;
    if (t < 0.5) return q;
    if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
    return p;
  };
  let nr, ng, nb;
  if (s === 0) { nr = ng = nb = l; }
  else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    nr = hue2rgb(p, q, h + 1/3);
    ng = hue2rgb(p, q, h);
    nb = hue2rgb(p, q, h - 1/3);
  }
  return '#' + Math.round(nr * 255).toString(16).padStart(2, '0') + Math.round(ng * 255).toString(16).padStart(2, '0') + Math.round(nb * 255).toString(16).padStart(2, '0');
}

export function gBE(m: { bodyElement: ElementKey | null; element: ElementKey }): ElementKey {
  return m.bodyElement || m.element;
}

export function gBK(m: Monster | Enemy): string {
  if (isExclFx(m)) {
    // ordena para garantir consistência (Fogo+Umbra == Umbra+Fogo)
    const [a, b] = [m.bodyElement, m.colorElement].sort();
    const fxKey = 'fx_' + a + '_' + b;
    // Só retorna a chave de fusão exclusiva se a forma existir no catálogo BS.
    // Caso contrário, cai pro fallback "<element>_<form>" para que o monstro
    // não fique invisível (drawFallbackShape é desenhado quando BS[key] falta).
    if (BS[fxKey]) return fxKey;
    // Fallback para fusão sem BS exclusivo: usa a chave base (sem variante).
    return (m.bodyElement || m.element) + '_' + (m.form || 0);
  }
  // ===== Task 2-a: Variantes A/B para formas 0 e 1 =====
  // Formas 2 (fusão) e 3 (lendária) NÃO têm variante — chave simples "<element>_<form>".
  // Formas 0 e 1 recebem sufixo 'a' (default) ou 'b' (variante visual distinta).
  const variantSuffix = (m.form === 0 || m.form === 1) ? (m.variant === 'b' ? 'b' : 'a') : '';
  return (m.bodyElement || m.element) + '_' + (m.form || 0) + variantSuffix;
}

export function gET(m: { bodyElement: ElementKey | null; element: ElementKey }): string {
  return EM[gBE(m)] || 'meadow';
}

// ===== v0.44.5: fusão exclusiva REAL =====
// O furo da progressão (F3+F3 de par exclusivo → forma 3 base) fazia TODO híbrido
// com forma 2 “parecer” exclusivo. Agora a flag isExclusiveFusion decide arte/nome/
// registro. Saves antigos (flag indefinida) mantêm o comportamento legado — a
// aparência dos monstros existentes NÃO muda.
function isExclFx(m: Monster | Enemy): boolean {
  if (m.form !== 2 || !m.bodyElement || !m.colorElement) return false;
  return m.isExclusiveFusion === undefined ? true : m.isExclusiveFusion === true;
}

export function gFN(m: Monster | Enemy): string {
  const b = gBE(m);
  if (isExclFx(m)) {
    // ordena para casar com EXCL_NAMES (que usa chaves sortidas alfabeticamente)
    const [a, b2] = [m.bodyElement, m.colorElement].sort();
    const k = a + '_' + b2;
    const exclKey = a + '+' + b2;
    // Só usa nome exclusivo se o par FOR exclusivo de verdade
    if (EXCL_PAIRS[exclKey]) return EXCL_NAMES[k] || EXCL_NAMES[b2 + '_' + a] || 'Hibrido Exclusivo';
    // Par não-exclusivo: usa nome da fusão (fusionData.name) ou nome genérico
    if (m.fusionData) return m.fusionData.name;
    return 'Hibrido';
  }
  // v0.44.5: híbrido COMUM de forma 2 (progressão, flag false) usa o nome da
  // fusão — não o nome da forma pura do bodyElement (evita um híbrido
  // Fogo+Sombra comum se chamar "Inferno"). Formas 0/1 mantêm comportamento legado.
  if (m.form === 2 && m.bodyElement && m.colorElement && m.fusionData) {
    return m.fusionData.name;
  }
  const arr = FN[b];
  return arr ? arr[m.form as 0 | 1 | 2] || arr[0] : '';
}

export function mFD(
  e1: ElementKey,
  e2: ElementKey,
): { name: string; icon: string; color: string; color2: string; color3: string; isFusion: boolean } {
  const a = EL[e1];
  const b = EL[e2];
  const k = [e1, e2].sort().join('+');
  return {
    name: FUS_NAMES[k] || a.name + '-' + b.name,
    icon: a.icon,
    color: bh(a.color, b.color, 0.5),
    color2: bh(a.color2, b.color2, 0.5),
    color3: bh(a.color3, b.color3, 0.5),
    isFusion: true,
  };
}

export function fN(n1: string, n2: string): string {
  return n1.slice(0, Math.max(2, Math.ceil(n1.length / 2))) + n2.slice(n2.length - Math.max(2, Math.floor(n2.length / 2)));
}

// Retângulo arredondado
export function rR(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

type DrawFn = (c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) => void;

// Catálogo de formas de corpo.
// Cada elemento base agora tem 3 formas (_0, _1, _2).
// Formas exclusivas de fusão mantêm o prefixo fx_.
export const BS: Record<string, DrawFn> = {
  /* ===== IGNIS ===== */
  ignis_0(c, e, s, t) {
    const g = c.createRadialGradient(0, 0, 5 * s, 0, 0, 45 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.5, e.color2);
    g.addColorStop(1, e.color);
    c.shadowColor = e.color;
    c.shadowBlur = 18 * s;
    c.beginPath();
    c.moveTo(0, -48 * s);
    c.quadraticCurveTo(38 * s, -15 * s, 32 * s, 22 * s);
    c.quadraticCurveTo(25 * s, 40 * s, 0, 44 * s);
    c.quadraticCurveTo(-25 * s, 40 * s, -32 * s, 22 * s);
    c.quadraticCurveTo(-38 * s, -15 * s, 0, -48 * s);
    c.fillStyle = g;
    c.fill();
    for (let i = -2; i <= 2; i++) {
      const f = (15 + Math.sin(t * 5 + i * 2) * 6) * s;
      c.beginPath();
      c.moveTo(i * 8 * s - 4 * s, -45 * s);
      c.quadraticCurveTo(i * 8 * s, -45 * s - f, i * 8 * s + 4 * s, -45 * s);
      c.fillStyle = e.color3;
      c.globalAlpha = 0.7;
      c.fill();
      c.globalAlpha = 1;
    }
  },
  ignis_1(c, e, s, t) {
    const g = c.createRadialGradient(0, 0, 3 * s, 0, 0, 30 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(1, e.color);
    c.shadowColor = e.color;
    c.shadowBlur = 20 * s;
    c.beginPath();
    c.ellipse(0, 0, 22 * s, 16 * s, 0, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    for (let d = -1; d <= 1; d += 2) {
      c.beginPath();
      c.moveTo(d * 18 * s, -3 * s);
      c.quadraticCurveTo(d * 42 * s, -32 * s + Math.sin(t * 4 + d * 6) * s, d * 52 * s, -12 * s + Math.sin(t * 3 + d * 4) * s);
      c.quadraticCurveTo(d * 40 * s, 5 * s, d * 18 * s, 8 * s);
      c.fillStyle = e.color2;
      c.globalAlpha = 0.85;
      c.fill();
      c.globalAlpha = 1;
    }
  },
  // Nova 3a forma: Ignis Piroclasto — núcleo vulcânico com anéis de lava
  ignis_2(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 26 * s;
    // base rochosa
    const g0 = c.createRadialGradient(0, 10 * s, 5 * s, 0, 10 * s, 42 * s);
    g0.addColorStop(0, '#3a1a0a');
    g0.addColorStop(1, '#1a0a04');
    c.beginPath();
    c.ellipse(0, 18 * s, 40 * s, 22 * s, 0, 0, Math.PI * 2);
    c.fillStyle = g0;
    c.fill();
    // cratera com lava
    const g = c.createRadialGradient(0, -8 * s, 3 * s, 0, -8 * s, 28 * s);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.3, e.color3);
    g.addColorStop(0.7, e.color);
    g.addColorStop(1, e.color2);
    c.beginPath();
    c.ellipse(0, -8 * s, 22 * s, 14 * s, 0, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    // erupções
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + t * 0.6;
      const r = 24 * s;
      const fx = Math.cos(ang) * r;
      const fy = -8 * s + Math.sin(ang) * r * 0.6;
      const h = (14 + Math.sin(t * 4 + i) * 6) * s;
      c.beginPath();
      c.moveTo(fx - 3 * s, fy);
      c.quadraticCurveTo(fx, fy - h, fx + 3 * s, fy);
      c.fillStyle = e.color3;
      c.globalAlpha = 0.7;
      c.fill();
      c.globalAlpha = 1;
    }
    // anéis de brasas
    for (let i = 0; i < 3; i++) {
      const rr = (12 + i * 8 + Math.sin(t * 2 + i) * 2) * s;
      c.beginPath();
      c.ellipse(0, -8 * s, rr, rr * 0.5, 0, 0, Math.PI * 2);
      c.strokeStyle = e.color;
      c.lineWidth = 1.5 * s;
      c.globalAlpha = 0.4 - i * 0.1;
      c.stroke();
      c.globalAlpha = 1;
    }
  },

  /* ===== TERRA ===== */
  terra_0(c, e, s) {
    const g = c.createRadialGradient(-5 * s, -5 * s, 5 * s, 0, 0, 45 * s);
    g.addColorStop(0, e.color2);
    g.addColorStop(1, e.color);
    c.shadowColor = e.color;
    c.shadowBlur = 10 * s;
    rR(c, -38 * s, -32 * s, 76 * s, 68 * s, 18 * s);
    c.fillStyle = g;
    c.fill();
    c.globalAlpha = 0.3;
    for (let i = 0; i < 8; i++) {
      c.beginPath();
      c.arc(Math.sin(i * 3.7) * 25 * s, Math.cos(i * 2.3) * 20 * s, 3 * s, 0, Math.PI * 2);
      c.fillStyle = e.color3;
      c.fill();
    }
    c.globalAlpha = 1;
    c.fillStyle = e.color3;
    c.beginPath();
    c.moveTo(-15 * s, -32 * s);
    c.lineTo(-20 * s, -48 * s);
    c.lineTo(-10 * s, -34 * s);
    c.fill();
    c.beginPath();
    c.moveTo(15 * s, -32 * s);
    c.lineTo(20 * s, -48 * s);
    c.lineTo(10 * s, -34 * s);
    c.fill();
  },
  terra_1(c, e, s) {
    c.shadowColor = e.color;
    c.shadowBlur = 10 * s;
    const g = c.createLinearGradient(0, -50 * s, 0, 45 * s);
    g.addColorStop(0, e.color2);
    g.addColorStop(1, e.color);
    rR(c, -14 * s, -48 * s, 28 * s, 22 * s, 6 * s);
    c.fillStyle = g;
    c.fill();
    rR(c, -28 * s, -28 * s, 56 * s, 42 * s, 8 * s);
    c.fill();
    rR(c, -40 * s, -22 * s, 14 * s, 32 * s, 5 * s);
    c.fill();
    rR(c, 26 * s, -22 * s, 14 * s, 32 * s, 5 * s);
    c.fill();
    rR(c, -22 * s, 14 * s, 16 * s, 22 * s, 5 * s);
    c.fill();
    rR(c, 6 * s, 14 * s, 16 * s, 22 * s, 5 * s);
    c.fill();
  },
  // Nova 3a forma: Terra Monolito — obelisco cristalino gigante
  terra_2(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 16 * s;
    const g = c.createLinearGradient(0, -55 * s, 0, 40 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.5, e.color2);
    g.addColorStop(1, e.color);
    // corpo principal - losango vertical
    c.beginPath();
    c.moveTo(0, -55 * s);
    c.lineTo(28 * s, -15 * s);
    c.lineTo(20 * s, 35 * s);
    c.lineTo(-20 * s, 35 * s);
    c.lineTo(-28 * s, -15 * s);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // facetas
    c.strokeStyle = e.color3;
    c.lineWidth = 1.5 * s;
    c.globalAlpha = 0.6;
    c.beginPath();
    c.moveTo(0, -55 * s);
    c.lineTo(0, 35 * s);
    c.moveTo(-28 * s, -15 * s);
    c.lineTo(28 * s, -15 * s);
    c.stroke();
    c.globalAlpha = 1;
    // fragmentos flutuantes
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + t * 0.4;
      const fx = Math.cos(ang) * (38 + Math.sin(t * 2 + i) * 4) * s;
      const fy = Math.sin(ang) * (28 + Math.sin(t * 2 + i) * 4) * s - 10 * s;
      c.beginPath();
      c.moveTo(fx, fy - 6 * s);
      c.lineTo(fx + 5 * s, fy);
      c.lineTo(fx, fy + 6 * s);
      c.lineTo(fx - 5 * s, fy);
      c.closePath();
      c.fillStyle = e.color3;
      c.globalAlpha = 0.7;
      c.fill();
      c.globalAlpha = 1;
    }
  },

  /* ===== AQUA ===== */
  aqua_0(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 16 * s;
    const g = c.createRadialGradient(0, 0, 5 * s, 0, 0, 42 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.6, e.color2);
    g.addColorStop(1, e.color);
    c.beginPath();
    for (let a = 0; a < Math.PI * 2; a += 0.05) {
      const r = (35 + Math.sin(a * 3 + t * 2) * 6 + Math.sin(a * 5 - t) * 3) * s;
      if (a === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.fillStyle = g;
    c.fill();
    for (let i = -1; i <= 1; i += 2) {
      c.beginPath();
      c.moveTo(i * 20 * s, 30 * s);
      c.quadraticCurveTo(i * 30 * s + Math.sin(t * 3) * 8 * s, 50 * s, i * 15 * s + Math.sin(t * 2 + i) * 10 * s, 55 * s);
      c.strokeStyle = e.color2;
      c.lineWidth = 4 * s;
      c.lineCap = 'round';
      c.stroke();
    }
  },
  aqua_1(c, e, s, t) {
    // Serpente Marinha: cobra aquática imponente com corpo ondulante, escamas, cabeça triangular e presas
    c.shadowColor = e.color;
    c.shadowBlur = 16 * s;
    // === Corpo: serpente ondulante com espessura variável ===
    c.lineWidth = 14 * s;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    // gradiente do corpo
    const bodyG = c.createLinearGradient(-45 * s, 0, 45 * s, 10 * s);
    bodyG.addColorStop(0, e.color2);
    bodyG.addColorStop(0.3, e.color3);
    bodyG.addColorStop(0.6, e.color2);
    bodyG.addColorStop(1, e.color);
    c.strokeStyle = bodyG;
    c.beginPath();
    c.moveTo(-48 * s, 5 * s + Math.sin(t * 2) * 4 * s);
    c.bezierCurveTo(-30 * s, -25 * s + Math.sin(t * 2.5) * 6 * s, -10 * s, 30 * s + Math.sin(t * 2 + 1) * 6 * s, 10 * s, -5 * s + Math.sin(t * 2 + 2) * 5 * s);
    c.bezierCurveTo(25 * s, -25 * s, 40 * s, 5 * s + Math.sin(t * 2 + 3) * 4 * s, 50 * s, 12 * s);
    c.stroke();
    // === Escamas ao longo do corpo ===
    c.shadowBlur = 0;
    c.fillStyle = e.color;
    c.globalAlpha = 0.4;
    for (let i = 0; i < 8; i++) {
      const p = i / 8;
      const sx = (-45 + p * 95) * s;
      const sy = (5 + Math.sin(t * 2 + p * 3) * 8 + (p - 0.5) * 10) * s;
      c.beginPath();
      c.ellipse(sx, sy, 4 * s, 2 * s, Math.sin(t + i) * 0.3, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    // === Cabeça triangular de cobra ===
    const hx = -48 * s;
    const hy = 5 * s + Math.sin(t * 2) * 4 * s;
    c.shadowColor = e.color;
    c.shadowBlur = 12 * s;
    const headG = c.createRadialGradient(hx - 3 * s, hy - 3 * s, 2 * s, hx, hy, 14 * s);
    headG.addColorStop(0, e.color3);
    headG.addColorStop(0.5, e.color2);
    headG.addColorStop(1, e.color);
    // formato triangular de cobra
    c.beginPath();
    c.moveTo(hx - 12 * s, hy + Math.sin(t * 3) * 2 * s);
    c.quadraticCurveTo(hx + 3 * s, hy - 12 * s, hx + 8 * s, hy);
    c.quadraticCurveTo(hx + 3 * s, hy + 12 * s, hx - 12 * s, hy + Math.sin(t * 3) * 2 * s);
    c.closePath();
    c.fillStyle = headG;
    c.fill();
    // === Olhos de serpente (amarelos com pupila vertical) ===
    c.shadowColor = '#ffdd00';
    c.shadowBlur = 6 * s;
    for (const ox of [-5, 2]) {
      c.beginPath();
      c.ellipse(hx + ox * s, hy - 3 * s, 3 * s, 2.5 * s, 0, 0, Math.PI * 2);
      c.fillStyle = '#ffdd00';
      c.fill();
      // pupila vertical
      c.beginPath();
      c.ellipse(hx + ox * s, hy - 3 * s, 0.8 * s, 2 * s, 0, 0, Math.PI * 2);
      c.fillStyle = '#001100';
      c.fill();
    }
    // === Presas ===
    c.shadowBlur = 0;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.5 * s;
    c.lineCap = 'round';
    for (const fx of [-3, 2]) {
      c.beginPath();
      c.moveTo(hx + fx * s, hy + 3 * s);
      c.lineTo(hx + (fx - 1) * s, hy + 8 * s);
      c.stroke();
    }
    // === Língua bífida ===
    c.strokeStyle = '#ff3333';
    c.lineWidth = 1.5 * s;
    const tongueOut = Math.sin(t * 4) > 0.3;
    if (tongueOut) {
      const tx = hx - 14 * s;
      c.beginPath();
      c.moveTo(tx, hy);
      c.lineTo(tx - 6 * s, hy);
      c.moveTo(tx - 6 * s, hy);
      c.lineTo(tx - 9 * s, hy - 2 * s);
      c.moveTo(tx - 6 * s, hy);
      c.lineTo(tx - 9 * s, hy + 2 * s);
      c.stroke();
    }
    // === Brilho no corpo (reflexo aquático) ===
    c.shadowBlur = 0;
    c.globalAlpha = 0.3;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3 * s;
    c.beginPath();
    c.moveTo(-40 * s, 0 * s + Math.sin(t * 2) * 3 * s);
    c.bezierCurveTo(-25 * s, -20 * s + Math.sin(t * 2.5) * 5 * s, -5 * s, 25 * s + Math.sin(t * 2 + 1) * 5 * s, 15 * s, -10 * s + Math.sin(t * 2 + 2) * 4 * s);
    c.stroke();
    c.globalAlpha = 1;
  },
  // Nova 3a forma: Aqua Abismo — núcleo profundo com tentáculos
  aqua_2(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 20 * s;
    // tentáculos
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      c.beginPath();
      c.moveTo(Math.cos(ang) * 18 * s, Math.sin(ang) * 18 * s);
      const tx = Math.cos(ang) * 42 * s + Math.sin(t * 2 + i) * 8 * s;
      const ty = Math.sin(ang) * 42 * s + Math.cos(t * 2 + i) * 8 * s;
      c.quadraticCurveTo(Math.cos(ang) * 30 * s + Math.sin(t * 3 + i) * 6 * s, Math.sin(ang) * 30 * s, tx, ty);
      c.strokeStyle = e.color2;
      c.lineWidth = 6 * s;
      c.lineCap = 'round';
      c.globalAlpha = 0.7;
      c.stroke();
      c.globalAlpha = 1;
    }
    // núcleo
    const g = c.createRadialGradient(0, 0, 3 * s, 0, 0, 24 * s);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.4, e.color3);
    g.addColorStop(1, e.color);
    c.beginPath();
    c.arc(0, 0, 22 * s + Math.sin(t * 3) * 2 * s, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    // brilho interno
    c.beginPath();
    c.arc(-5 * s, -5 * s, 6 * s, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.fill();
  },

  /* ===== VENTUS ===== */
  ventus_0(c, e, s, t) {
    const g = c.createLinearGradient(-50 * s, 0, 50 * s, 0);
    g.addColorStop(0, e.color);
    g.addColorStop(0.5, e.color3);
    g.addColorStop(1, e.color);
    c.shadowColor = e.color;
    c.shadowBlur = 14 * s;
    c.beginPath();
    c.ellipse(0, 0, 48 * s, 24 * s, 0, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    c.globalAlpha = 0.4;
    for (let i = -2; i <= 2; i++) {
      c.beginPath();
      c.moveTo(-55 * s, i * 8 * s);
      c.quadraticCurveTo(-20 * s, i * 8 * s + Math.sin(t * 4 + i) * 6 * s, 55 * s, i * 8 * s);
      c.strokeStyle = e.color3;
      c.lineWidth = 2 * s;
      c.stroke();
    }
    c.globalAlpha = 1;
  },
  ventus_1(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 16 * s;
    const g = c.createLinearGradient(0, -45 * s, 0, 40 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.5, e.color2);
    g.addColorStop(1, e.color);
    c.beginPath();
    c.moveTo(0, -45 * s);
    c.bezierCurveTo(25 * s, -20 * s, 30 * s, 10 * s, 35 * s + Math.sin(t * 3) * 4 * s, 38 * s);
    c.lineTo(-35 * s - Math.sin(t * 3) * 4 * s, 38 * s);
    c.bezierCurveTo(-30 * s, 10 * s, -25 * s, -20 * s, 0, -45 * s);
    c.fillStyle = g;
    c.fill();
    c.globalAlpha = 0.4;
    c.strokeStyle = e.color3;
    c.lineWidth = 2 * s;
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      for (let j = 0; j < 20; j++) {
        const p = j / 20;
        const r = (5 + p * 25) * s;
        const angle = t * 3 + (i * Math.PI * 2) / 5 + p * 4;
        if (j === 0) c.moveTo(Math.cos(angle) * r * 0.6, -40 * s + p * 75 * s);
        else c.lineTo(Math.cos(angle) * r * 0.6, -40 * s + p * 75 * s);
      }
      c.stroke();
    }
    c.globalAlpha = 1;
  },
  // Nova 3a forma: Ventus Furacão — olho do furacão
  ventus_2(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 22 * s;
    // espirais
    c.save();
    c.rotate(t * 0.8);
    for (let arm = 0; arm < 3; arm++) {
      c.beginPath();
      const startAng = (arm / 3) * Math.PI * 2;
      for (let p = 0; p <= 1; p += 0.02) {
        const r = (8 + p * 42) * s;
        const ang = startAng + p * Math.PI * 2.5;
        const x = Math.cos(ang) * r;
        const y = Math.sin(ang) * r;
        if (p === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.strokeStyle = arm % 2 === 0 ? e.color : e.color2;
      c.lineWidth = 5 * s;
      c.lineCap = 'round';
      c.globalAlpha = 0.85;
      c.stroke();
      c.globalAlpha = 1;
    }
    c.restore();
    // olho central
    const g = c.createRadialGradient(0, 0, 2 * s, 0, 0, 14 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(1, e.color);
    c.beginPath();
    c.arc(0, 0, 10 * s, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
  },

  /* ===== UMBRA ===== */
  umbra_0(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 22 * s;
    const g = c.createRadialGradient(0, 0, 5 * s, 0, 0, 45 * s);
    g.addColorStop(0, e.color2);
    g.addColorStop(1, e.color3);
    c.beginPath();
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 - Math.PI / 2;
      const r = (i % 2 === 0 ? 42 + Math.sin(t * 4 + i) * 4 : 22) * s;
      if (i === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.fillStyle = g;
    c.fill();
    c.shadowColor = '#ff0000';
    c.shadowBlur = 8 * s;
    const oxArr = [-12, 12];
    for (const ox of oxArr) {
      c.beginPath();
      c.arc(ox * s, -5 * s, 4 * s, 0, Math.PI * 2);
      c.fillStyle = '#ff3333';
      c.fill();
    }
    c.shadowBlur = 0;
  },
  umbra_1(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 20 * s;
    const g = c.createLinearGradient(0, -50 * s, 0, 45 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.5, e.color2);
    g.addColorStop(1, e.color);
    c.beginPath();
    c.arc(0, -25 * s, 20 * s, Math.PI, 0);
    c.lineTo(20 * s, -2 * s);
    c.lineTo(-20 * s, -2 * s);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    c.beginPath();
    c.moveTo(-20 * s, -2 * s);
    c.quadraticCurveTo(-28 * s + Math.sin(t * 1.5) * 6 * s, 20 * s, -24 * s + Math.sin(t + 1) * 7 * s, 42 * s);
    c.quadraticCurveTo(Math.sin(t + 3) * 4 * s, 45 * s, 24 * s + Math.sin(t + 5) * 7 * s, 42 * s);
    c.quadraticCurveTo(28 * s + Math.sin(t + 6) * 6 * s, 20 * s, 20 * s, -2 * s);
    c.fillStyle = g;
    c.fill();
    c.shadowColor = '#ff0000';
    c.shadowBlur = 12 * s;
    const oxArr = [-8, 8];
    for (const ox of oxArr) {
      c.beginPath();
      c.arc(ox * s, -22 * s, 3.5 * s, 0, Math.PI * 2);
      c.fillStyle = '#ff2222';
      c.fill();
    }
    c.shadowBlur = 0;
  },
  // Nova 3a forma: Umbra Pesadelo — múltiplas cabeças espectrais
  umbra_2(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 24 * s;
    const g = c.createRadialGradient(0, 0, 5 * s, 0, 0, 50 * s);
    g.addColorStop(0, e.color2);
    g.addColorStop(0.6, e.color3);
    g.addColorStop(1, 'rgba(20,5,30,0.2)');
    c.beginPath();
    for (let a = 0; a < Math.PI * 2; a += 0.04) {
      const r = (40 + Math.sin(a * 6 + t * 2) * 8 + Math.cos(a * 3 - t) * 5) * s;
      if (a === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // três cabeças menores
    const heads = [
      { x: -18 * s, y: -10 * s },
      { x: 0, y: -22 * s },
      { x: 18 * s, y: -10 * s },
    ];
    for (const h of heads) {
      c.beginPath();
      c.arc(h.x, h.y, 8 * s, 0, Math.PI * 2);
      c.fillStyle = e.color3;
      c.globalAlpha = 0.8;
      c.fill();
      c.globalAlpha = 1;
      c.shadowColor = '#ff0000';
      c.shadowBlur = 8 * s;
      c.beginPath();
      c.arc(h.x, h.y, 2.5 * s, 0, Math.PI * 2);
      c.fillStyle = '#ff3333';
      c.fill();
      c.shadowColor = e.color;
      c.shadowBlur = 24 * s;
    }
    c.shadowBlur = 0;
  },

  /* ===== LUX ===== */
  lux_0(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 28 * s;
    const g = c.createRadialGradient(0, 0, 5 * s, 0, 0, 38 * s);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.3, e.color3);
    g.addColorStop(0.7, e.color);
    g.addColorStop(1, e.color2);
    c.beginPath();
    c.arc(0, 0, 36 * s, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    c.globalAlpha = 0.3;
    for (let i = 0; i < 8; i++) {
      c.beginPath();
      c.moveTo(Math.cos((i / 8) * Math.PI * 2 + t * 0.5) * 38 * s, Math.sin((i / 8) * Math.PI * 2 + t * 0.5) * 38 * s);
      c.lineTo(Math.cos((i / 8) * Math.PI * 2 + t * 0.5) * 55 * s, Math.sin((i / 8) * Math.PI * 2 + t * 0.5) * 55 * s);
      c.strokeStyle = e.color;
      c.lineWidth = 3 * s;
      c.stroke();
    }
    c.globalAlpha = 1;
  },
  lux_1(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 25 * s;
    const g = c.createRadialGradient(0, 0, 5 * s, 0, 0, 42 * s);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.3, e.color3);
    g.addColorStop(0.7, e.color);
    g.addColorStop(1, e.color2);
    c.save();
    c.rotate(t * 0.3);
    c.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const r = (i % 2 === 0 ? 42 : 20) * s;
      if (i === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.fillStyle = g;
    c.fill();
    c.globalAlpha = 0.4;
    c.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2 + Math.PI / 6;
      const r = (i % 2 === 0 ? 25 : 12) * s;
      if (i === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.fillStyle = '#fff';
    c.fill();
    c.globalAlpha = 1;
    c.restore();
  },
  // Nova 3a forma: Lux Constelação — estrelas conectadas em rede
  lux_2(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 30 * s;
    // pontos da constelação
    const pts: { x: number; y: number; r: number }[] = [];
    const layout = [
      { x: 0, y: -38, r: 8 },
      { x: -28, y: -10, r: 6 },
      { x: 28, y: -10, r: 6 },
      { x: -18, y: 22, r: 7 },
      { x: 18, y: 22, r: 7 },
      { x: 0, y: 8, r: 5 },
    ];
    for (const p of layout) {
      pts.push({ x: p.x * s, y: p.y * s + Math.sin(t * 2 + p.x) * 3 * s, r: p.r * s });
    }
    // linhas
    c.strokeStyle = e.color3;
    c.lineWidth = 1.5 * s;
    c.globalAlpha = 0.7;
    const links = [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 4],
      [3, 5],
      [4, 5],
      [1, 5],
      [2, 5],
    ];
    for (const [a, b] of links) {
      c.beginPath();
      c.moveTo(pts[a].x, pts[a].y);
      c.lineTo(pts[b].x, pts[b].y);
      c.stroke();
    }
    c.globalAlpha = 1;
    // estrelas
    for (const p of pts) {
      const g = c.createRadialGradient(p.x, p.y, 1 * s, p.x, p.y, p.r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.4, e.color3);
      g.addColorStop(1, e.color);
      c.beginPath();
      c.arc(p.x, p.y, p.r + Math.sin(t * 3 + p.x) * 1.5 * s, 0, Math.PI * 2);
      c.fillStyle = g;
      c.fill();
    }
  },

  /* ===== 4AS FORMAS — EXCLUSIVAS PARA RARIDADE LENDÁRIA ===== */
  // Formas imponentes, maiores e mais elaboradas que as base

  ignis_3(c, e, s, t) {
    // Fênix Imperial — forma LENDÁRIA do elemento Ignis.
    // Visualmente distinta de ignis_1/2 por:
    //  • porte MAIOR (asas largas em 2 camadas, cauda longa em 3 camadas)
    //  • COROA RÍGIDA dourada com 5 pontas e gemas brancas (símbolo "imperial")
    //  • AURA RADIANTE pulsante maior que as demais formas
    //  • BRASAS ASCENDENTES animadas (faíscas subindo do corpo)
    //  • núcleo WHITE-HOT (#ffffff) → e.color3 → e.color2 → e.color
    // Cores de fogo sempre via e.color/e.color2/e.color3 (shiny-safe).

    // 1) AURA RADIANTE PULSANTE — maior que as outras formas (ignis_1: shadowBlur 20)
    const auraPulse = 1 + Math.sin(t * 1.5) * 0.12;
    const auraR = 58 * s * auraPulse;
    const auraG = c.createRadialGradient(0, 0, 8 * s, 0, 0, auraR);
    auraG.addColorStop(0, e.color3);
    auraG.addColorStop(0.35, e.color2);
    auraG.addColorStop(0.7, e.color);
    auraG.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalAlpha = 0.5;
    c.fillStyle = auraG;
    c.beginPath();
    c.arc(0, 0, auraR, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;

    c.shadowColor = e.color2;
    c.shadowBlur = 40 * s;

    // 2) ASAS — 2 camadas (silhueta imponente, ~62*s de envergadura vs 52 de ignis_1)
    for (let side = -1; side <= 1; side += 2) {
      c.save();
      c.scale(side, 1);
      // 2a) camada externa — 7 penas longas (white-hot → palette fire)
      const wingG = c.createLinearGradient(0, -28 * s, 62 * s, 14 * s);
      wingG.addColorStop(0, '#ffffff');
      wingG.addColorStop(0.15, e.color3);
      wingG.addColorStop(0.5, e.color2);
      wingG.addColorStop(1, e.color);
      c.fillStyle = wingG;
      for (let f = 0; f < 7; f++) {
        const fr2 = (42 + f * 5 + Math.sin(t * 2 + f) * 4) * s;
        c.beginPath();
        c.moveTo(0, -22 * s + f * 5 * s);
        c.quadraticCurveTo(
          fr2 * 0.55, -26 * s + f * 6 * s + Math.sin(t * 3 + f) * 5 * s,
          fr2, -6 * s + f * 9 * s + Math.sin(t * 2 + f) * 6 * s,
        );
        c.quadraticCurveTo(fr2 * 0.55, 2 * s + f * 5 * s, 0, 6 * s + f * 5 * s);
        c.fill();
      }
      // 2b) camada interna — 4 penas curtas brilhantes (e.color3)
      c.fillStyle = e.color3;
      c.globalAlpha = 0.7;
      for (let f = 0; f < 4; f++) {
        const fr2 = (24 + f * 4) * s;
        c.beginPath();
        c.moveTo(0, -14 * s + f * 5 * s);
        c.quadraticCurveTo(fr2 * 0.5, -14 * s + f * 5 * s, fr2, -2 * s + f * 7 * s);
        c.quadraticCurveTo(fr2 * 0.5, 4 * s + f * 4 * s, 0, 4 * s + f * 5 * s);
        c.fill();
      }
      c.globalAlpha = 1;
      c.restore();
    }

    // 2c) SEGUNDO PAR DE ASAS MENORES acima (4 asas total = imperial/phoenix)
    for (let side = -1; side <= 1; side += 2) {
      c.save();
      c.scale(side, 1);
      const wingG2 = c.createLinearGradient(0, -38 * s, 44 * s, -10 * s);
      wingG2.addColorStop(0, '#ffffff');
      wingG2.addColorStop(0.2, e.color3);
      wingG2.addColorStop(0.6, e.color2);
      wingG2.addColorStop(1, e.color);
      c.fillStyle = wingG2;
      c.globalAlpha = 0.8;
      for (let f = 0; f < 5; f++) {
        const fr3 = (30 + f * 4 + Math.sin(t * 2.5 + f) * 3) * s;
        c.beginPath();
        c.moveTo(0, -34 * s + f * 4 * s);
        c.quadraticCurveTo(
          fr3 * 0.5, -36 * s + f * 5 * s + Math.sin(t * 3 + f) * 4 * s,
          fr3, -22 * s + f * 7 * s + Math.sin(t * 2 + f) * 5 * s,
        );
        c.quadraticCurveTo(fr3 * 0.5, -18 * s + f * 4 * s, 0, -14 * s + f * 4 * s);
        c.fill();
      }
      c.globalAlpha = 1;
      c.restore();
    }

    // 3) CORPO — núcleo flamejante com white-hot center
    const g = c.createRadialGradient(0, -8 * s, 4 * s, 0, 0, 32 * s);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.12, e.color3);
    g.addColorStop(0.35, e.color2);
    g.addColorStop(0.7, e.color);
    g.addColorStop(1, e.color);
    c.beginPath();
    c.ellipse(0, 0, 20 * s, 30 * s, 0, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();

    // 4) COROA RÍGIDA DOURADA — símbolo "Imperial" (faixa + 5 pontas + gemas)
    //    Substitui a "coroa flamejante" original por uma coroa real rígida,
    //    distinta das formas ignis_1/2 (que não têm coroa).
    c.shadowColor = e.color3;
    c.shadowBlur = 18 * s;
    const cy = -28 * s;   // base da coroa (topo do corpo/cabeça)
    const ch = 14 * s;     // altura típica das pontas
    const hw = 22 * s;     // meia-largura da coroa
    // faixa horizontal (banda) da coroa — gold gradient
    const cg = c.createLinearGradient(0, cy, 0, cy + ch * 0.5);
    cg.addColorStop(0, '#ffffff');
    cg.addColorStop(0.5, e.color3);
    cg.addColorStop(1, e.color2);
    c.fillStyle = cg;
    c.beginPath();
    c.moveTo(-hw, cy);
    c.lineTo(hw, cy);
    c.lineTo(hw * 0.85, cy + ch * 0.5);
    c.lineTo(-hw * 0.85, cy + ch * 0.5);
    c.closePath();
    c.fill();
    // 5 pontas em zigzag imperial (3 altas no centro, 2 baixas nas laterais)
    const spikes = [
      { x: -hw,        h: ch * 0.7 },
      { x: -hw * 0.5,  h: ch * 1.3 },
      { x: 0,          h: ch * 1.6 },
      { x: hw * 0.5,   h: ch * 1.3 },
      { x: hw,         h: ch * 0.7 },
    ];
    for (const sp of spikes) {
      c.beginPath();
      c.moveTo(sp.x - 4 * s, cy);
      c.lineTo(sp.x, cy - sp.h);
      c.lineTo(sp.x + 4 * s, cy);
      c.closePath();
      c.fillStyle = cg;
      c.fill();
    }
    // gema central pulsante (white-hot, maior que as demais)
    const gemPulse = 1 + Math.sin(t * 4) * 0.3;
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(0, cy - ch * 1.6 - 3 * s, 3 * s * gemPulse, 0, Math.PI * 2);
    c.fill();
    // 4 gemas brancas menores nas outras pontas
    for (const sp of [spikes[0], spikes[1], spikes[3], spikes[4]]) {
      c.beginPath();
      c.arc(sp.x, cy - sp.h - 1 * s, 1.5 * s, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
    }

    // 4b) CRISTA DE FOGO IMPERIAL — 3 chamas eretas acima da coroa (distintivo visual)
    c.shadowColor = e.color3;
    c.shadowBlur = 12 * s;
    const crestBaseY = cy - ch * 1.6 - 4 * s;
    for (let i = -1; i <= 1; i++) {
      const fh = (9 + Math.sin(t * 5 + i * 1.5) * 4) * s;
      const cx = i * 5 * s;
      c.beginPath();
      c.moveTo(cx - 2.5 * s, crestBaseY);
      c.quadraticCurveTo(cx, crestBaseY - fh, cx + 2.5 * s, crestBaseY);
      const crg = c.createLinearGradient(0, crestBaseY, 0, crestBaseY - fh);
      crg.addColorStop(0, e.color2);
      crg.addColorStop(0.5, e.color3);
      crg.addColorStop(1, '#ffffff');
      c.fillStyle = crg;
      c.globalAlpha = 0.9;
      c.fill();
    }
    c.globalAlpha = 1;

    // 5) OLHOS FLAMEJANTES DUPLOS — BIG (4.5px) & HIGH-CONTRAST, pulsing glow.
    //    White sclera + e.color iris + dark pupil + highlight. Shiny-safe (white/black hardcoded).
    const eyePulse = 1 + Math.sin(t * 2) * 0.2;
    c.shadowColor = e.color3;
    c.shadowBlur = (12 + Math.sin(t * 2) * 5) * s;
    for (const ox of [-8, 8]) {
      // white sclera (bigger & brighter)
      c.beginPath();
      c.arc(ox * s, -14 * s, 4.5 * s * eyePulse, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
      // iris (e.color — darker than color3, high contrast against white)
      c.beginPath();
      c.arc(ox * s, -14 * s, 2.5 * s, 0, Math.PI * 2);
      c.fillStyle = e.color;
      c.fill();
      // pupil (pure black, always visible)
      c.beginPath();
      c.arc(ox * s, -14 * s, 1.2 * s, 0, Math.PI * 2);
      c.fillStyle = '#000000';
      c.fill();
      // shine highlight
      c.beginPath();
      c.arc((ox - 1.5) * s, -15.5 * s, 1 * s, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
    }

    // 6) CAUDA LONGA — 5 penas em 3 camadas (white-hot core + mid + shadow)
    //    Mais longa e em mais camadas que ignis_1/2 (que não têm cauda estruturada).
    c.shadowColor = e.color;
    c.shadowBlur = 14 * s;
    for (let i = 0; i < 5; i++) {
      const tx = (i - 2) * 7 * s;
      const th = (34 + Math.sin(t * 3 + i) * 10) * s;
      const baseY = 24 * s;
      // 6a) camada externa (sombra de fogo, e.color → transparente)
      c.beginPath();
      c.moveTo(tx - 5 * s, baseY);
      c.quadraticCurveTo(tx, baseY + th + 6 * s, tx + 5 * s, baseY);
      const tg0 = c.createLinearGradient(0, baseY, 0, baseY + th + 6 * s);
      tg0.addColorStop(0, e.color);
      tg0.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = tg0;
      c.globalAlpha = 0.5;
      c.fill();
      // 6b) camada média (e.color2 → e.color → transparente)
      c.beginPath();
      c.moveTo(tx - 3 * s, baseY);
      c.quadraticCurveTo(tx, baseY + th, tx + 3 * s, baseY);
      const tg = c.createLinearGradient(0, baseY, 0, baseY + th);
      tg.addColorStop(0, e.color2);
      tg.addColorStop(0.5, e.color);
      tg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = tg;
      c.globalAlpha = 0.85;
      c.fill();
      // 6c) núcleo brilhante (white-hot core, branco → e.color3 → transparente)
      c.beginPath();
      c.moveTo(tx - 1.5 * s, baseY);
      c.quadraticCurveTo(tx, baseY + th * 0.6, tx + 1.5 * s, baseY);
      const tg2 = c.createLinearGradient(0, baseY, 0, baseY + th * 0.6);
      tg2.addColorStop(0, '#ffffff');
      tg2.addColorStop(0.4, e.color3);
      tg2.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = tg2;
      c.globalAlpha = 0.9;
      c.fill();
    }
    c.globalAlpha = 1;

    // 7) BRASAS ASCENDENTES — faíscas animadas subindo do corpo (animação distinta)
    //    Emula brasas vivas: cada partícula tem ciclo de vida de 4s, sobe
    //    ~62*s unidades, diminui e some. Mistura de branco e e.color3.
    c.shadowColor = e.color3;
    c.shadowBlur = 6 * s;
    for (let i = 0; i < 14; i++) {
      const seed = i * 7.31;
      const cycle = 4; // segundos por subida
      const lifeT = (t * 0.8 + seed) % cycle;
      const lifeNorm = lifeT / cycle;     // 0..1
      const baseX = (((seed * 13) % 80) - 40) * s; // -40..40
      const driftX = Math.sin(t * 1.5 + i) * 6 * s;
      const px = baseX + driftX;
      const py = (12 * s) - lifeNorm * 62 * s; // sobe de +12 a -50
      const sz = (1.6 + Math.sin(t * 6 + i) * 0.7) * s * (1 - lifeNorm * 0.4);
      if (sz > 0.3 * s) {
        c.globalAlpha = (1 - lifeNorm) * 0.9;
        c.fillStyle = i % 3 === 0 ? '#ffffff' : e.color3;
        c.beginPath();
        c.arc(px, py, sz, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },

  terra_3(c, e, s, t) {
    // Colosso de Cristal — CRISTAL PURO, angular e pontiagudo (não redondo).
    // Silhueta com MÚLTIPLAS PONTAS cristalinas, cristais saindo de todo o corpo,
    // veios de luz internos, e OLHOS-CRISTAL GLOWING de alto contraste.
    c.shadowColor = e.color3;
    c.shadowBlur = 32 * s;
    // corpo — CRISTAL ANGULAR com PONTAS (não arredondado)
    const g = c.createLinearGradient(0, -60 * s, 0, 45 * s);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.1, e.color3);
    g.addColorStop(0.35, e.color2);
    g.addColorStop(0.7, e.color);
    g.addColorStop(1, e.color);
    // torso com MÚLTIPLAS PONTAS (cristal fracturado, não golem arredondado)
    c.beginPath();
    c.moveTo(0, -58 * s);               // ponta do topo da cabeça
    c.lineTo(-14 * s, -45 * s);         // orelha cristal esq
    c.lineTo(-26 * s, -52 * s);         // PONTA cristal esq (saliente)
    c.lineTo(-34 * s, -38 * s);         // templo esq
    c.lineTo(-50 * s, -34 * s);         // PONTA ombro esq (cristal saliente)
    c.lineTo(-44 * s, -18 * s);         // costado esq
    c.lineTo(-52 * s, 2 * s);           // PONTA quadril esq
    c.lineTo(-36 * s, 14 * s);          // coxa esq
    c.lineTo(-40 * s, 30 * s);          // PONTA joelho esq
    c.lineTo(-16 * s, 38 * s);          // pé esq
    c.lineTo(-10 * s, 44 * s);          // PONTA pé esq
    c.lineTo(10 * s, 44 * s);           // PONTA pé dir
    c.lineTo(16 * s, 38 * s);           // pé dir
    c.lineTo(40 * s, 30 * s);           // PONTA joelho dir
    c.lineTo(36 * s, 14 * s);           // coxa dir
    c.lineTo(52 * s, 2 * s);            // PONTA quadril dir
    c.lineTo(44 * s, -18 * s);          // costado dir
    c.lineTo(50 * s, -34 * s);          // PONTA ombro dir
    c.lineTo(34 * s, -38 * s);          // templo dir
    c.lineTo(26 * s, -52 * s);          // PONTA cristal dir
    c.lineTo(14 * s, -45 * s);          // orelha cristal dir
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // FACETAS DO CRISTAL — linhas brancas translúcidas dividindo o corpo em prismas
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.2 * s;
    c.globalAlpha = 0.55;
    const facets = [
      { x1: 0, y1: -58, x2: 0, y2: 44 },
      { x1: -26, y1: -52, x2: -16, y2: 38 },
      { x1: 26, y1: -52, x2: 16, y2: 38 },
      { x1: -50, y1: -34, x2: -36, y2: 14 },
      { x1: 50, y1: -34, x2: 36, y2: 14 },
      { x1: -34, y1: -38, x2: -40, y2: 30 },
      { x1: 34, y1: -38, x2: 40, y2: 30 },
      { x1: 0, y1: -58, x2: -26, y2: -52 },
      { x1: 0, y1: -58, x2: 26, y2: -52 },
    ];
    for (const f of facets) {
      c.beginPath();
      c.moveTo(f.x1 * s, f.y1 * s);
      c.lineTo(f.x2 * s, f.y2 * s);
      c.stroke();
    }
    c.globalAlpha = 1;
    // VEIOS DE LUZ internos (geode veins) — brilho pulsante
    c.shadowColor = e.color3;
    c.shadowBlur = 8 * s;
    c.strokeStyle = e.color3;
    c.lineWidth = 1.6 * s;
    c.globalAlpha = 0.7 + Math.sin(t * 1.5) * 0.2;
    const veins = [
      { x: -18, y: -38, dx: -0.4, dy: 0.85, len: 32 },
      { x: 18, y: -38, dx: 0.4, dy: 0.85, len: 32 },
      { x: 0, y: -28, dx: 0, dy: 1, len: 30 },
      { x: -12, y: -8, dx: -0.5, dy: 0.65, len: 24 },
      { x: 12, y: -8, dx: 0.5, dy: 0.65, len: 24 },
    ];
    for (const v of veins) {
      c.beginPath();
      c.moveTo(v.x * s, v.y * s);
      const segs = 4;
      for (let i = 1; i <= segs; i++) {
        const p = i / segs;
        const jx = Math.sin(i * 2.3 + v.x) * 3;
        const jy = Math.cos(i * 1.7 + v.y) * 2;
        const nx = v.x + v.dx * v.len * p + jx;
        const ny = v.y + v.dy * v.len * p + jy;
        c.lineTo(nx * s, ny * s);
      }
      c.stroke();
    }
    c.globalAlpha = 1;
    // CRISTAIS gigantes nos ombros — prismas translúcidos brilhantes (MAIORES, pontiagudos)
    c.shadowColor = e.color3;
    c.shadowBlur = 22 * s;
    for (const side of [-1, 1]) {
      // cristal principal do ombro (triângulo longo pontiagudo)
      c.beginPath();
      c.moveTo(side * 40 * s, -30 * s);
      c.lineTo(side * (60 + Math.sin(t * 0.5) * 3) * s, -68 * s);
      c.lineTo(side * 36 * s, -14 * s);
      c.closePath();
      const cg = c.createLinearGradient(side * 36 * s, -14 * s, side * 60 * s, -68 * s);
      cg.addColorStop(0, e.color);
      cg.addColorStop(0.3, e.color2);
      cg.addColorStop(0.6, e.color3);
      cg.addColorStop(1, '#ffffff');
      c.fillStyle = cg;
      c.globalAlpha = 0.9;
      c.fill();
      // CRISTAIS SECUNDÁRIOS saindo do cristal principal (mais pontas)
      c.beginPath();
      c.moveTo(side * 50 * s, -48 * s);
      c.lineTo(side * (66 + Math.sin(t * 0.7) * 2) * s, -58 * s);
      c.lineTo(side * 48 * s, -38 * s);
      c.closePath();
      c.fillStyle = e.color3;
      c.globalAlpha = 0.7;
      c.fill();
      c.globalAlpha = 0.9;
      // faceta do cristal do ombro (linha branca)
      c.strokeStyle = '#ffffff';
      c.lineWidth = 0.8 * s;
      c.globalAlpha = 0.6;
      c.beginPath();
      c.moveTo(side * 40 * s, -30 * s);
      c.lineTo(side * 50 * s, -48 * s);
      c.stroke();
      c.globalAlpha = 0.9;
    }
    // CRISTAIS extras nas costas (pontas saindo do corpo)
    c.shadowBlur = 12 * s;
    for (let i = 0; i < 4; i++) {
      const cy3 = -30 + i * 16;
      const csize = 8 - i * 1;
      c.beginPath();
      c.moveTo(-44 * s, cy3 * s);
      c.lineTo(-(44 + csize) * s, (cy3 - csize) * s);
      c.lineTo(-40 * s, (cy3 + 4) * s);
      c.closePath();
      c.fillStyle = e.color3;
      c.globalAlpha = 0.6;
      c.fill();
      c.beginPath();
      c.moveTo(44 * s, cy3 * s);
      c.lineTo((44 + csize) * s, (cy3 - csize) * s);
      c.lineTo(40 * s, (cy3 + 4) * s);
      c.closePath();
      c.fill();
    }
    c.globalAlpha = 1;
    // núcleo geodo brilhante no peito (cristalino, pontiagudo — não circular)
    c.shadowColor = e.color3;
    c.shadowBlur = 24 * s;
    const geoG = c.createRadialGradient(0, 8 * s, 2 * s, 0, 8 * s, 18 * s);
    geoG.addColorStop(0, '#ffffff');
    geoG.addColorStop(0.25, e.color3);
    geoG.addColorStop(0.55, e.color2);
    geoG.addColorStop(0.85, e.color);
    geoG.addColorStop(1, e.color);
    // núcleo em forma de CRISTAL (losango pontiagudo, não círculo)
    const geoPulse = 1 + Math.sin(t * 2) * 0.12;
    c.beginPath();
    c.moveTo(0, (8 - 16 * geoPulse) * s);
    c.lineTo((14 * geoPulse) * s, 8 * s);
    c.lineTo(0, (8 + 16 * geoPulse) * s);
    c.lineTo(-(14 * geoPulse) * s, 8 * s);
    c.closePath();
    c.fillStyle = geoG;
    c.fill();
    // OLHOS-CRISTAL GLOWING — BIG (6px), white center + e.color3 halo + dark pupil.
    const eyePulse = 1 + Math.sin(t * 2) * 0.18;
    c.shadowColor = e.color3;
    c.shadowBlur = (14 + Math.sin(t * 2) * 4) * s;
    for (const ox of [-14, 14]) {
      const ey = -38 * s;
      const eg = c.createRadialGradient(ox * s, ey, 1 * s, ox * s, ey, 9 * s);
      eg.addColorStop(0, '#ffffff');
      eg.addColorStop(0.35, e.color3);
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      c.beginPath();
      c.arc(ox * s, ey, 9 * s * eyePulse, 0, Math.PI * 2);
      c.fillStyle = eg;
      c.fill();
      c.beginPath();
      c.arc(ox * s, ey, 6 * s, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
      c.beginPath();
      c.arc(ox * s, ey, 3.5 * s, 0, Math.PI * 2);
      c.fillStyle = e.color3;
      c.fill();
      c.beginPath();
      c.arc(ox * s, ey, 1.8 * s, 0, Math.PI * 2);
      c.fillStyle = '#000000';
      c.fill();
      c.beginPath();
      c.arc((ox - 1.8) * s, -39.8 * s, 1.2 * s, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
    }
    c.shadowBlur = 0;
  },

  aqua_3(c, e, s, t) {
    // Kraken Abissal — lula colossal com DOIS olhos bioluminescentes (um GIGANTE central
    // de 14px pulsante + um MENOR acima dele), tentáculos mais agitados e manto pulsante.
    c.shadowColor = e.color;
    c.shadowBlur = 30 * s;
    // 8 tentáculos longos ondulantes — movimento MAIS forte (amplitude 0.5 → 0.7) e longos (35 → 38)
    for (let i = 0; i < 8; i++) {
      const baseA = (i / 8) * Math.PI * 2 + t * 0.3;
      c.beginPath();
      c.moveTo(0, 10 * s);
      const segs = 6;
      for (let j = 1; j <= segs; j++) {
        const p = j / segs;
        const a = baseA + Math.sin(t * 2.5 + i + p * 3) * 0.7;   // amplitude maior
        const r = (15 + p * 38) * s;                              // tentáculos mais longos
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * 0.6 + 15 * s + p * 12 * s;
        c.lineTo(x, y);
      }
      c.lineWidth = (8 - i * 0.5) * s;
      c.lineCap = 'round';
      const tg = c.createLinearGradient(0, 10 * s, 0, 55 * s);
      tg.addColorStop(0, e.color3);
      tg.addColorStop(0.5, e.color);
      tg.addColorStop(1, e.color);
      c.strokeStyle = tg;
      c.globalAlpha = 0.85;
      c.stroke();
    }
    c.globalAlpha = 1;
    // manto — cabeça bulbosa MAIOR
    const g = c.createRadialGradient(-6 * s, -22 * s, 5 * s, 0, -5 * s, 38 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.3, e.color3);
    g.addColorStop(0.6, e.color);
    g.addColorStop(0.85, e.color);
    g.addColorStop(1, e.color);
    c.beginPath();
    c.ellipse(0, -12 * s, 30 * s, 34 * s, 0, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    // ventosas bioluminescentes no manto (MAIS brilhantes, pulsantes)
    c.shadowColor = e.color3;
    c.shadowBlur = 8 * s;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + t * 0.5;
      const r = 20 * s;
      c.beginPath();
      c.arc(Math.cos(a) * r, -12 * s + Math.sin(a) * r * 0.7, (2.5 + Math.sin(t * 3 + i) * 0.8) * s, 0, Math.PI * 2);
      c.fillStyle = e.color3;
      c.globalAlpha = 0.8;
      c.fill();
    }
    c.globalAlpha = 1;
    // OLHO GIGANTE bioluminescente central — MAIOR (14px vs 12px) e pulsante
    const eyePulse = 1 + Math.sin(t * 2) * 0.12;
    c.shadowColor = e.color3;
    c.shadowBlur = (18 + Math.sin(t * 2) * 6) * s;
    const eyeG = c.createRadialGradient(0, -18 * s, 2 * s, 0, -18 * s, 16 * s);
    eyeG.addColorStop(0, '#ffffff');
    eyeG.addColorStop(0.2, e.color3);
    eyeG.addColorStop(0.5, e.color3);
    eyeG.addColorStop(0.8, e.color2);
    eyeG.addColorStop(1, e.color);
    c.beginPath();
    c.arc(0, -18 * s, 14 * s * eyePulse, 0, Math.PI * 2);
    c.fillStyle = eyeG;
    c.fill();
    // anel interno branco bioluminescente (alto contraste)
    c.beginPath();
    c.arc(0, -18 * s, 9 * s, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.globalAlpha = 0.35;
    c.fill();
    c.globalAlpha = 1;
    // pupila vertical (como lula) — pure dark, high contrast
    c.beginPath();
    c.ellipse(0, -18 * s, 2.2 * s, 9 * s, 0, 0, Math.PI * 2);
    c.fillStyle = '#000011';
    c.fill();
    // brilho principal
    c.beginPath();
    c.arc(-3.5 * s, -21 * s, 2.2 * s, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    // SEGUNDO OLHO menor acima do principal (kraken de dois olhos = mais ameaçador)
    c.shadowColor = e.color3;
    c.shadowBlur = (10 + Math.sin(t * 2 + 1) * 3) * s;
    const eye2Pulse = 1 + Math.sin(t * 2.5 + 1) * 0.15;
    const e2y = -38 * s;
    const e2g = c.createRadialGradient(0, e2y, 1 * s, 0, e2y, 6 * s);
    e2g.addColorStop(0, '#ffffff');
    e2g.addColorStop(0.3, e.color3);
    e2g.addColorStop(1, 'rgba(0,0,0,0)');
    c.beginPath();
    c.arc(0, e2y, 5 * s * eye2Pulse, 0, Math.PI * 2);
    c.fillStyle = e2g;
    c.fill();
    // white core
    c.beginPath();
    c.arc(0, e2y, 3.5 * s, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    // pupil (vertical slit)
    c.beginPath();
    c.ellipse(0, e2y, 1 * s, 2.5 * s, 0, 0, Math.PI * 2);
    c.fillStyle = '#000011';
    c.fill();
    // highlight
    c.beginPath();
    c.arc(-1 * s, -40 * s, 0.8 * s, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    c.shadowBlur = 0;
  },

  ventus_3(c, e, s, t) {
    // Tufão Celestial — furacão colossal com OLHO-DO-FURACÃO GIGANTE (15px, era 10px)
    // e mais definido (anel externo + anel interno branco + pupila preta pura),
    // RELÂMPAGOS ocasionais em zigzag nos braços, e 5 braços espirais (era 4).
    c.shadowColor = e.color2;
    c.shadowBlur = 32 * s;
    // anéis concêntricos girando em direções opostas
    c.save();
    c.rotate(t * 0.5);
    for (let ring = 0; ring < 3; ring++) {
      const ringR = (18 + ring * 13) * s;
      const armCount = 4 - ring;
      c.beginPath();
      for (let a = 0; a <= Math.PI * 2; a += 0.03) {
        const wave = Math.sin(a * armCount + t * (2 + ring)) * (5 + ring * 2) * s;
        const r = ringR + wave;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * 0.55;
        if (a === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.closePath();
      const rg = c.createRadialGradient(0, 0, ringR * 0.5, 0, 0, ringR);
      rg.addColorStop(0, e.color3);
      rg.addColorStop(0.5, e.color2);
      rg.addColorStop(1, e.color);
      c.fillStyle = rg;
      c.globalAlpha = 0.3 + ring * 0.15;
      c.fill();
    }
    c.globalAlpha = 1;
    c.restore();
    // espirais de vento — 5 braços dramáticos (era 4), espiral mais longa e larga
    c.save();
    c.rotate(-t * 0.8);
    for (let arm = 0; arm < 5; arm++) {
      c.save();
      c.rotate((arm / 5) * Math.PI * 2);
      c.beginPath();
      for (let p = 0; p <= 1; p += 0.03) {
        const angle = p * Math.PI * 2.0;            // espiral mais longa (1.8 → 2.0)
        const r = (6 + p * 46) * s;                  // raio maior (42 → 46)
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r * 0.5;
        if (p === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.lineWidth = 4.5 * s;
      c.lineCap = 'round';
      const armG = c.createLinearGradient(0, 0, 46 * s, 0);
      armG.addColorStop(0, '#ffffff');
      armG.addColorStop(0.3, e.color3);
      armG.addColorStop(0.7, e.color);
      armG.addColorStop(1, 'rgba(100,120,150,0.2)');
      c.strokeStyle = armG;
      c.globalAlpha = 0.65;
      c.stroke();
      // RELÂMPAGO ocasional no braço (flash branco em zigzag) — surge quando onda atinge pico
      const flashTrigger = Math.sin(t * 4 + arm * 1.3);
      if (flashTrigger > 0.7) {
        c.shadowColor = '#ffffff';
        c.shadowBlur = 12 * s;
        c.strokeStyle = '#ffffff';
        c.lineWidth = 2 * s;
        c.globalAlpha = ((flashTrigger - 0.7) / 0.3) * 0.9;
        c.beginPath();
        c.moveTo(0, 0);
        for (let q = 0.1; q <= 0.8; q += 0.15) {
          const ang = q * Math.PI * 2.0;
          const rr = (6 + q * 46) * s;
          const jx = Math.sin(q * 30 + arm) * 4 * s;
          const jy = Math.cos(q * 27 + arm) * 4 * s;
          const lx = Math.cos(ang) * rr + jx;
          const ly = Math.sin(ang) * rr * 0.5 + jy;
          c.lineTo(lx, ly);
        }
        c.stroke();
        c.globalAlpha = 1;
        c.shadowColor = e.color2;
        c.shadowBlur = 32 * s;
      }
      c.restore();
    }
    c.globalAlpha = 1;
    c.restore();
    // OLHO DO FURACÃO — central, GIGANTE (15px, era 10px), MAIS DEFINIDO com anéis
    const eyePulse = 1 + Math.sin(t * 2) * 0.1;
    c.shadowColor = '#ffffff';
    c.shadowBlur = (22 + Math.sin(t * 2) * 6) * s;
    // anel externo de tempestade (mais escuro, define a borda do olho)
    c.beginPath();
    c.arc(0, 0, 17 * s * eyePulse, 0, Math.PI * 2);
    c.fillStyle = e.color;
    c.globalAlpha = 0.7;
    c.fill();
    c.globalAlpha = 1;
    // globo do olho (white-hot, alto contraste)
    const eyeG = c.createRadialGradient(0, 0, 2 * s, 0, 0, 15 * s);
    eyeG.addColorStop(0, '#ffffff');
    eyeG.addColorStop(0.4, e.color3);
    eyeG.addColorStop(0.7, e.color2);
    eyeG.addColorStop(1, e.color);
    c.beginPath();
    c.arc(0, 0, 15 * s, 0, Math.PI * 2);
    c.fillStyle = eyeG;
    c.fill();
    // anel interno branco (alto contraste — destaca o olho do fundo)
    c.beginPath();
    c.arc(0, 0, 10 * s, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.globalAlpha = 0.4;
    c.fill();
    c.globalAlpha = 1;
    // pupila — anel azul-escuro + núcleo PRETO PURO (high contrast)
    c.beginPath();
    c.arc(0, 0, 6 * s, 0, Math.PI * 2);
    c.fillStyle = '#001a33';
    c.fill();
    c.beginPath();
    c.arc(0, 0, 4 * s, 0, Math.PI * 2);
    c.fillStyle = '#000000';
    c.fill();
    // highlight
    c.beginPath();
    c.arc(-2.5 * s, -2.5 * s, 2 * s, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    // partículas de vento
    c.shadowBlur = 0;
    for (let i = 0; i < 12; i++) {
      const a = t * 1.5 + (i / 12) * Math.PI * 2;
      const r = (42 + Math.sin(t * 2 + i) * 8) * s;
      c.beginPath();
      c.arc(Math.cos(a) * r, Math.sin(a) * r * 0.5, 1.5 * s, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.globalAlpha = 0.45;
      c.fill();
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },

  umbra_3(c, e, s, t) {
    // Devorador de Almas — entidade sombria com 3 cabeças espectrais (central MAIOR).
    // OLHOS VERMELHOS hardcoded #ff3333 — IDENTIDADE do monstro (NÃO usa e.color,
    // pois vermelho puro não é afetado por hue inversion do shiny). Glow pulsante.
    // GOTEJAMENTO de sombra (partículas caindo) + chifres sombrios nas cabeças.
    c.shadowColor = e.color;
    c.shadowBlur = 30 * s;
    // corpo principal — massa sombria amorfa e pulsante
    const g = c.createRadialGradient(0, 0, 5 * s, 0, 0, 48 * s);
    g.addColorStop(0, e.color2);
    g.addColorStop(0.3, e.color);
    g.addColorStop(0.6, e.color3);
    g.addColorStop(0.85, e.color3);
    g.addColorStop(1, '#000000');
    c.beginPath();
    for (let a = 0; a < Math.PI * 2; a += 0.03) {
      const r = (40 + Math.sin(a * 5 + t * 1.5) * 10 + Math.cos(a * 3 - t) * 6) * s;
      if (a === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // 3 cabeças espectrais — centro MAIOR (r=13) e mais alta; laterais menores (r=9)
    const heads = [
      { x: -22, y: -22, r: 9 },   // lateral esquerda
      { x: 0,   y: -36, r: 13 },  // centro — MAIOR, principal
      { x: 22,  y: -22, r: 9 },   // lateral direita
    ];
    for (let hi = 0; hi < heads.length; hi++) {
      const h = heads[hi];
      const hy = h.y * s + Math.sin(t * 2 + h.x) * 3 * s;
      // reset shadow para crânio (olhos podem ter mudado na iteração anterior)
      c.shadowColor = e.color2;
      c.shadowBlur = 12 * s;
      // crânio espectral — formato angular (mais ameaçador que círculo perfeito)
      c.beginPath();
      c.moveTo((h.x - h.r) * s, hy + h.r * 0.3 * s);
      c.quadraticCurveTo((h.x - h.r) * s, hy - h.r * s, h.x * s, hy - h.r * s);
      c.quadraticCurveTo((h.x + h.r) * s, hy - h.r * s, (h.x + h.r) * s, hy + h.r * 0.3 * s);
      c.quadraticCurveTo((h.x + h.r * 0.7) * s, hy + h.r * 0.9 * s, (h.x - h.r * 0.7) * s, hy + h.r * 0.9 * s);
      c.closePath();
      const hg = c.createRadialGradient(h.x * s, hy - h.r * 0.3 * s, 2 * s, h.x * s, hy, h.r * s);
      hg.addColorStop(0, e.color2);
      hg.addColorStop(0.5, e.color);
      hg.addColorStop(1, e.color3);
      c.fillStyle = hg;
      c.fill();
      // CHIFRES sombrios — 2 por cabeça, centro tem chifres maiores
      const hornLen = hi === 1 ? h.r * 1.0 : h.r * 0.7;
      for (let hs = -1; hs <= 1; hs += 2) {
        c.beginPath();
        c.moveTo((h.x + hs * h.r * 0.3) * s, hy - h.r * 0.8 * s);
        c.lineTo((h.x + hs * h.r * 0.6) * s, hy - h.r * 0.8 * s - hornLen * s);
        c.lineTo((h.x + hs * h.r * 0.8) * s, hy - h.r * 0.5 * s);
        c.closePath();
        c.fillStyle = e.color3;
        c.globalAlpha = 0.85;
        c.fill();
        c.globalAlpha = 1;
      }
      // OLHOS VERMELHOS hardcoded #ff3333 — IDENTIDADE do monstro.
      // Pulsante com Math.sin(t*3). Mais brilhante que o original (era 2.5px e.color).
      // Cabeça central tem olhos maiores (3.5px) que laterais (2.8px).
      const eyeR = hi === 1 ? 3.5 : 2.8;
      const eyeGap = hi === 1 ? 4 : 3.2;
      const eyePulse = 1 + Math.sin(t * 3 + hi) * 0.25;
      c.shadowColor = '#ff0000';
      c.shadowBlur = (10 + Math.sin(t * 3 + hi) * 4) * s;
      for (const ox of [-eyeGap, eyeGap]) {
        // halo vermelho (radial — branco→vermelho→transparente)
        const eg = c.createRadialGradient((h.x + ox) * s, hy - h.r * 0.2 * s, 0.5 * s, (h.x + ox) * s, hy - h.r * 0.2 * s, eyeR * 2 * s);
        eg.addColorStop(0, '#ffffff');
        eg.addColorStop(0.3, '#ff3333');
        eg.addColorStop(1, 'rgba(0,0,0,0)');
        c.beginPath();
        c.arc((h.x + ox) * s, hy - h.r * 0.2 * s, eyeR * 2 * s * eyePulse, 0, Math.PI * 2);
        c.fillStyle = eg;
        c.fill();
        // núcleo vermelho (sempre visível — pure red)
        c.beginPath();
        c.arc((h.x + ox) * s, hy - h.r * 0.2 * s, eyeR * s, 0, Math.PI * 2);
        c.fillStyle = '#ff3333';
        c.fill();
        // inner hot core (mais brilhante)
        c.beginPath();
        c.arc((h.x + ox) * s, hy - h.r * 0.2 * s, eyeR * 0.5 * s, 0, Math.PI * 2);
        c.fillStyle = '#ff8888';
        c.fill();
      }
    }
    // GOTEJAMENTO DE SOMBRA — partículas escorrendo do corpo (efeito "pingante")
    c.shadowColor = e.color3;
    c.shadowBlur = 4 * s;
    c.fillStyle = e.color3;
    for (let i = 0; i < 8; i++) {
      const seed = i * 3.17;
      const cycle = 2.5;     // segundos por gota
      const lifeT = (t * 0.8 + seed) % cycle;
      const lifeNorm = lifeT / cycle;
      const startX = (((seed * 19) % 60) - 30) * s;
      const px = startX + Math.sin(t + i) * 2 * s;
      const py = 10 * s + lifeNorm * 40 * s;     // cai de +10 a +50
      const sz = (2 + Math.sin(t * 5 + i) * 0.5) * s * (1 - lifeNorm * 0.3);
      if (sz > 0.4 * s) {
        c.globalAlpha = (1 - lifeNorm) * 0.7;
        c.beginPath();
        c.arc(px, py, sz, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.globalAlpha = 1;
    // tentáculos de sombra saindo do corpo
    c.strokeStyle = e.color3;
    c.lineWidth = 3 * s;
    c.lineCap = 'round';
    c.globalAlpha = 0.6;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + t * 0.3;
      const r0 = 35 * s;
      c.beginPath();
      c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      for (let j = 1; j <= 4; j++) {
        const p = j / 4;
        const r = r0 + p * 20 * s;
        const wa = a + Math.sin(t * 2 + i + p * 3) * 0.4;
        c.lineTo(Math.cos(wa) * r, Math.sin(wa) * r);
      }
      c.stroke();
    }
    c.globalAlpha = 1;
    // núcleo de almas — espiral roxa no centro
    c.shadowColor = e.color2;
    c.shadowBlur = 15 * s;
    for (let i = 0; i < 8; i++) {
      const a = t * 0.8 + (i / 8) * Math.PI * 2;
      const r = 8 * s;
      c.beginPath();
      c.arc(Math.cos(a) * r, Math.sin(a) * r, 2 * s, 0, Math.PI * 2);
      c.fillStyle = e.color2;
      c.globalAlpha = 0.7;
      c.fill();
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },

  lux_3(c, e, s, t) {
    // Seraph Solar — anjo celestial de 4 ASAS (seraphim) com halo radiante GIGANTE
    // (24×8 ellipse + 12 raios), olhos de luz BRANCA PURA com brilho DOURADO (e.color2),
    // e raios de luz emanando do corpo. Mais angelic/grand presence.
    c.shadowColor = e.color2;
    c.shadowBlur = 38 * s;
    // HALO radiante girando — MAIOR (24×8 vs 18×6) e com MAIS raios (12 vs 8)
    c.save();
    c.rotate(t * 0.3);
    c.strokeStyle = e.color2;
    c.lineWidth = 3 * s;
    c.globalAlpha = 0.85;
    c.beginPath();
    c.ellipse(0, -44 * s, 24 * s, 8 * s, 0, 0, Math.PI * 2);
    c.stroke();
    // raios do halo (12 — era 8, alternados longos/curtos)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rayLen = (i % 2 === 0 ? 9 : 6) * s;
      c.beginPath();
      c.moveTo(Math.cos(a) * 24 * s, -44 * s + Math.sin(a) * 8 * s);
      c.lineTo(Math.cos(a) * (24 + rayLen) * s, -44 * s + Math.sin(a) * (8 + rayLen * 0.4) * s);
      c.stroke();
    }
    c.globalAlpha = 1;
    c.restore();
    // RAIOS DE LUZ emanando do corpo (8 direções, girando lentamente, pulsantes)
    c.save();
    c.rotate(t * 0.2);
    c.strokeStyle = e.color2;
    c.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pulse = 0.5 + Math.sin(t * 2 + i) * 0.3;
      c.globalAlpha = pulse * 0.4;
      c.lineWidth = (1.5 + Math.sin(t + i) * 0.5) * s;
      const r1 = 28 * s;
      const r2 = 55 * s;
      c.beginPath();
      c.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      c.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      c.stroke();
    }
    c.globalAlpha = 1;
    c.restore();
    // ASAS PRINCIPAIS de luz — 6 penas por asa (maiores, inferiores)
    for (let side = -1; side <= 1; side += 2) {
      c.save();
      c.scale(side, 1);
      for (let f = 0; f < 6; f++) {
        const fr = (22 + f * 5 + Math.sin(t * 2 + f) * 3) * s;
        c.beginPath();
        c.moveTo(0, -20 * s + f * 6 * s);
        c.quadraticCurveTo(fr * 0.5, -25 * s + f * 7 * s + Math.sin(t * 3 + f) * 3 * s, fr, -5 * s + f * 8 * s);
        c.quadraticCurveTo(fr * 0.5, 0 + f * 5 * s, 0, 5 * s + f * 5 * s);
        const wg = c.createLinearGradient(0, -20 * s, fr, 0);
        wg.addColorStop(0, '#ffffff');
        wg.addColorStop(0.3, e.color3);
        wg.addColorStop(0.6, e.color2);
        wg.addColorStop(1, 'rgba(218,165,32,0.3)');
        c.fillStyle = wg;
        c.globalAlpha = 0.75;
        c.fill();
      }
      c.globalAlpha = 1;
      c.restore();
    }
    // SEGUNDO PAR DE ASAS MENORES acima (seraphim = 4 asas)
    for (let side = -1; side <= 1; side += 2) {
      c.save();
      c.scale(side, 1);
      for (let f = 0; f < 4; f++) {
        const fr = (14 + f * 4 + Math.sin(t * 2.5 + f + 2) * 2) * s;
        c.beginPath();
        c.moveTo(0, -32 * s + f * 5 * s);
        c.quadraticCurveTo(fr * 0.5, -34 * s + f * 5 * s + Math.sin(t * 3.5 + f) * 2 * s, fr, -22 * s + f * 7 * s);
        c.quadraticCurveTo(fr * 0.5, -18 * s + f * 4 * s, 0, -16 * s + f * 5 * s);
        const wg = c.createLinearGradient(0, -32 * s, fr, -16 * s);
        wg.addColorStop(0, '#ffffff');
        wg.addColorStop(0.4, e.color3);
        wg.addColorStop(1, 'rgba(255,255,255,0.2)');
        c.fillStyle = wg;
        c.globalAlpha = 0.6;
        c.fill();
      }
      c.globalAlpha = 1;
      c.restore();
    }
    // corpo — núcleo de luz pura (ligeiramente maior)
    const g = c.createRadialGradient(0, -8 * s, 3 * s, 0, -3 * s, 28 * s);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.2, e.color3);
    g.addColorStop(0.5, e.color2);
    g.addColorStop(0.8, e.color);
    g.addColorStop(1, e.color);
    c.beginPath();
    c.ellipse(0, -8 * s, 18 * s, 28 * s, 0, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    // OLHOS de luz BRANCA PURA com brilho DOURADO — BIG (5px) e pulsantes.
    // Pure white (#ffffff) + golden glow (e.color2). White hardcoded (shiny-safe).
    const eyePulse = 1 + Math.sin(t * 2) * 0.18;
    c.shadowColor = e.color2;
    c.shadowBlur = (15 + Math.sin(t * 2) * 5) * s;
    for (const ox of [-6, 6]) {
      // golden glow halo (e.color2 radial)
      const eg = c.createRadialGradient(ox * s, -18 * s, 1 * s, ox * s, -18 * s, 8 * s);
      eg.addColorStop(0, '#ffffff');
      eg.addColorStop(0.4, e.color2);
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      c.beginPath();
      c.arc(ox * s, -18 * s, 8 * s * eyePulse, 0, Math.PI * 2);
      c.fillStyle = eg;
      c.fill();
      // white core (pure white, always visible)
      c.beginPath();
      c.arc(ox * s, -18 * s, 5 * s, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
      // golden iris ring (e.color2)
      c.beginPath();
      c.arc(ox * s, -18 * s, 3 * s, 0, Math.PI * 2);
      c.fillStyle = e.color2;
      c.fill();
      // bright white pupil (pure white center)
      c.beginPath();
      c.arc(ox * s, -18 * s, 1.5 * s, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
      // sparkle highlight
      c.beginPath();
      c.arc((ox - 1.5) * s, -19.5 * s, 1 * s, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
    }
    // partículas de luz descendentes (MAIS — 12 vs 10, alternadas brancas/douradas)
    c.shadowBlur = 0;
    for (let i = 0; i < 12; i++) {
      const px = (-27 + i * 5) * s;
      const py = (10 + Math.sin(t * 1.5 + i) * 22 + i * 3) * s;
      c.beginPath();
      c.arc(px, py % 55 * s, 1.5 * s, 0, Math.PI * 2);
      c.fillStyle = i % 2 === 0 ? '#ffffff' : e.color2;
      c.globalAlpha = 0.55;
      c.fill();
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },

  /* ===== FORMAS EXCLUSIVAS DE FUSÃO ===== */
  fx_ignis_umbra(c, e, s, t) {
    // Chama Sombria: entidade flamejante com núcleo sombrio pulsante e chamas fantasmais
    c.shadowColor = '#aa0000';
    c.shadowBlur = 30 * s;
    // corpo principal: silhueta fantasmagórica com fogo interior
    const g = c.createRadialGradient(0, -5 * s, 3 * s, 0, -5 * s, 42 * s);
    g.addColorStop(0, '#ff6600');
    g.addColorStop(0.2, '#ff2200');
    g.addColorStop(0.5, '#6b1a1a');
    g.addColorStop(0.8, '#2a0a2a');
    g.addColorStop(1, '#1a0510');
    c.beginPath();
    // forma de fantasma: topo arredondado, ondulações laterais, cauda
    c.moveTo(0, -45 * s);
    c.bezierCurveTo(25 * s, -42 * s, 35 * s, -25 * s, 32 * s, -5 * s);
    // ondulações laterais (chamas)
    for (let i = 0; i < 4; i++) {
      const y = -5 * s + i * 10 * s;
      const dir = i % 2 === 0 ? 1 : -1;
      c.quadraticCurveTo((35 + Math.sin(t * 3 + i) * 8) * s * dir, y, (28 - i * 3) * s * dir, y + 8 * s);
    }
    c.lineTo(15 * s, 35 * s);
    // cauda fantasmagórica ondulante
    c.quadraticCurveTo(10 * s + Math.sin(t * 2) * 6 * s, 45 * s, 0, 40 * s);
    c.quadraticCurveTo(-10 * s + Math.sin(t * 2 + 1) * 6 * s, 45 * s, -15 * s, 35 * s);
    // espelhar
    c.lineTo(-28 * s, 5 * s);
    for (let i = 3; i >= 0; i--) {
      const y = -5 * s + i * 10 * s;
      const dir = i % 2 === 0 ? -1 : 1;
      c.quadraticCurveTo((35 + Math.sin(t * 3 + i + 2) * 8) * s * dir, y, -32 * s, -5 * s);
    }
    c.bezierCurveTo(-35 * s, -25 * s, -25 * s, -42 * s, 0, -45 * s);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // núcleo sombrio pulsante no peito
    const coreG = c.createRadialGradient(0, 5 * s, 2 * s, 0, 5 * s, 15 * s);
    coreG.addColorStop(0, '#000000');
    coreG.addColorStop(0.5, '#330011');
    coreG.addColorStop(1, 'rgba(102,0,0,0)');
    c.beginPath();
    c.arc(0, 5 * s, (12 + Math.sin(t * 4) * 3) * s, 0, Math.PI * 2);
    c.fillStyle = coreG;
    c.fill();
    // chamas fantasmas subindo da cabeça
    for (let i = -2; i <= 2; i++) {
      const fh = (20 + Math.sin(t * 5 + i * 2) * 8) * s;
      c.beginPath();
      c.moveTo(i * 8 * s - 3 * s, -42 * s);
      c.quadraticCurveTo(i * 8 * s, -42 * s - fh, i * 8 * s + 3 * s, -42 * s);
      const fg = c.createLinearGradient(0, -42 * s, 0, -42 * s - fh);
      fg.addColorStop(0, '#ff6600');
      fg.addColorStop(0.5, '#ff2200');
      fg.addColorStop(1, 'rgba(102,0,51,0.3)');
      c.fillStyle = fg;
      c.globalAlpha = 0.7;
      c.fill();
      c.globalAlpha = 1;
    }
    // olhos flamejantes duplos (vermelho e roxo — fusão de ignis+umbra)
    c.shadowColor = '#ff0000';
    c.shadowBlur = 12 * s;
    c.beginPath();
    c.arc(-10 * s, -20 * s, 4 * s, 0, Math.PI * 2);
    c.fillStyle = '#ff3300';
    c.fill();
    c.beginPath();
    c.arc(10 * s, -20 * s, 4 * s, 0, Math.PI * 2);
    c.fillStyle = '#9900cc';
    c.fill();
    // brilho dos olhos
    c.beginPath();
    c.arc(-10 * s, -21 * s, 1.5 * s, 0, Math.PI * 2);
    c.fillStyle = '#ffaa00';
    c.fill();
    c.beginPath();
    c.arc(10 * s, -21 * s, 1.5 * s, 0, Math.PI * 2);
    c.fillStyle = '#cc66ff';
    c.fill();
    c.shadowBlur = 0;
  },
  fx_terra_aqua(c, e, s, t) {
    // Lama Viva — PILHA DE LAMA EMPILHADA (muito diferente do Monolito cristalino).
    // 3 blobs de lama empilhados (base larga, meio, topo), braços pseudopodos
    // nas laterais, boca escorrendo, olhos fundos. Visual de criatura amonoadal.
    c.shadowColor = e.color2;
    c.shadowBlur = 16 * s;

    // === BRAÇOS PSEUDOPODOS nas laterais (estendem e contraem) ===
    c.strokeStyle = e.color2;
    c.lineWidth = 8 * s;
    c.lineCap = 'round';
    c.globalAlpha = 0.85;
    // braço esquerdo — ondula
    const armExtL = (Math.sin(t * 1.5) + 1) * 6 * s;
    c.beginPath();
    c.moveTo(-22 * s, 0);
    c.quadraticCurveTo(-38 * s - armExtL, -8 * s, -44 * s - armExtL, 12 * s + Math.sin(t * 2) * 4 * s);
    c.stroke();
    // braço direito — ondula
    const armExtR = (Math.sin(t * 1.5 + Math.PI) + 1) * 6 * s;
    c.beginPath();
    c.moveTo(22 * s, 0);
    c.quadraticCurveTo(38 * s + armExtR, -8 * s, 44 * s + armExtR, 12 * s + Math.sin(t * 2 + 1) * 4 * s);
    c.stroke();
    c.globalAlpha = 1;

    // === 3 BLOBS DE LAMA EMPILHADOS (base > meio > topo) ===
    // Base — blob largo e achatado (lama se espalha no chão)
    const gBase = c.createRadialGradient(-8 * s, 26 * s, 6 * s, 0, 30 * s, 36 * s);
    gBase.addColorStop(0, e.color3);
    gBase.addColorStop(0.4, e.color2);
    gBase.addColorStop(1, e.color);
    c.fillStyle = gBase;
    c.beginPath();
    c.ellipse(0, 30 * s, 36 * s, 14 * s + Math.sin(t * 1.2) * 1.5 * s, 0, 0, Math.PI * 2);
    c.fill();
    // gotejamento da base
    c.fillStyle = e.color2;
    c.globalAlpha = 0.7;
    for (let i = 0; i < 3; i++) {
      const dx2 = (-20 + i * 20) * s;
      const drip = (Math.sin(t * 1 + i * 2) + 1) * 6 * s;
      c.beginPath();
      c.ellipse(dx2, 38 * s + drip, 3 * s, 5 * s, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;

    // Meio — blob médio (corpo principal)
    const gMid = c.createRadialGradient(-5 * s, 0, 5 * s, 0, 2 * s, 30 * s);
    gMid.addColorStop(0, e.color3);
    gMid.addColorStop(0.4, e.color2);
    gMid.addColorStop(1, e.color);
    c.fillStyle = gMid;
    c.beginPath();
    c.ellipse(0, 0, 28 * s, 24 * s + Math.sin(t * 1.5) * 2 * s, 0, 0, Math.PI * 2);
    c.fill();

    // Topo — blob menor (cabeça)
    const gTop = c.createRadialGradient(-3 * s, -24 * s, 4 * s, 0, -22 * s, 20 * s);
    gTop.addColorStop(0, e.color3);
    gTop.addColorStop(0.5, e.color2);
    gTop.addColorStop(1, e.color);
    c.fillStyle = gTop;
    c.beginPath();
    c.ellipse(0, -22 * s, 20 * s, 16 * s + Math.sin(t * 1.8) * 1.5 * s, 0, 0, Math.PI * 2);
    c.fill();

    // === BOLHAS de ar subindo na lama (diferente do Monolito) ===
    c.globalAlpha = 0.5;
    for (let i = 0; i < 5; i++) {
      const rise = ((t * 8 + i * 12) % 40);
      const bx = (Math.sin(i * 2.3) * 14) * s;
      const by = (20 - rise) * s;
      if (by > -30 * s) {
        const bsize = (1 + Math.sin(t * 2 + i) * 0.5) * s;
        c.beginPath();
        c.arc(bx, by, bsize, 0, Math.PI * 2);
        c.fillStyle = e.color3;
        c.fill();
        c.beginPath();
        c.arc(bx - 0.4 * s, by - 0.4 * s, bsize * 0.4, 0, Math.PI * 2);
        c.fillStyle = '#ffffff';
        c.fill();
      }
    }
    c.globalAlpha = 1;

    // === PEDRAS encrustadas (penas de lama grudadas) ===
    c.shadowBlur = 0;
    const stones = [
      { x: -14, y: 6, r: 4 },
      { x: 12, y: 2, r: 3.5 },
      { x: -4, y: 14, r: 3 },
      { x: 16, y: 18, r: 3 },
    ];
    for (const st of stones) {
      const sg = c.createRadialGradient(st.x * s - 1.5 * s, st.y * s - 1.5 * s, 0.5 * s, st.x * s, st.y * s, st.r * s);
      sg.addColorStop(0, e.color3);
      sg.addColorStop(0.5, e.color2);
      sg.addColorStop(1, e.color);
      c.beginPath();
      c.arc(st.x * s, st.y * s, st.r * s, 0, Math.PI * 2);
      c.fillStyle = sg;
      c.fill();
    }

    // === OLHOS fundos (cavidades na lama, não globos) ===
    c.shadowColor = '#000000';
    c.shadowBlur = 6 * s;
    for (const ox of [-8, 8]) {
      // cavidade (buraco escuro na lama)
      c.beginPath();
      c.ellipse(ox * s, -26 * s, 6 * s, 5 * s, 0, 0, Math.PI * 2);
      c.fillStyle = '#0a0a0a';
      c.fill();
      // brilho de água dentro da cavidade
      c.shadowColor = e.color3;
      c.shadowBlur = 8 * s;
      c.beginPath();
      c.arc(ox * s, -26 * s, 3 * s, 0, Math.PI * 2);
      c.fillStyle = e.color3;
      c.globalAlpha = 0.7;
      c.fill();
      c.globalAlpha = 1;
      // pupila
      c.beginPath();
      c.arc(ox * s, -26 * s, 1.5 * s, 0, Math.PI * 2);
      c.fillStyle = '#000000';
      c.fill();
      // brilho
      c.beginPath();
      c.arc(ox * s - 1 * s, -27 * s, 0.8 * s, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
    }

    // === BOCA escorrendo (diferente do Monolito — cristal não tem boca) ===
    c.shadowBlur = 0;
    c.strokeStyle = '#0a0a0a';
    c.lineWidth = 2 * s;
    c.beginPath();
    c.moveTo(-6 * s, -12 * s);
    c.quadraticCurveTo(0, -10 * s + Math.sin(t * 1.5) * 1.5 * s, 6 * s, -12 * s);
    c.stroke();
    // gota de baba escorrendo da boca
    const drool = (Math.sin(t * 0.8) + 1) * 4 * s;
    c.fillStyle = e.color3;
    c.globalAlpha = 0.6;
    c.beginPath();
    c.ellipse(0, -8 * s + drool, 1.5 * s, 3 * s, 0, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },
  fx_ignis_ventus(c, e, s, t) {
    // Inferno: ciclone de chamas giratório com núcleo incandescente
    c.shadowColor = '#ff6600';
    c.shadowBlur = 30 * s;
    // === Vórtice principal: espiral de fogo girando ===
    c.save();
    c.translate(0, 0);
    c.rotate(t * 0.8);
    for (let arm = 0; arm < 3; arm++) {
      c.save();
      c.rotate((arm / 3) * Math.PI * 2);
      c.beginPath();
      for (let p = 0; p <= 1; p += 0.04) {
        const angle = p * Math.PI * 2.2;
        const r = (8 + p * 38) * s;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r * 0.55 - 5 * s;
        if (p === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      // largura da espiral diminui no topo
      c.lineWidth = (6 + arm * 2) * s;
      c.lineCap = 'round';
      const armG = c.createLinearGradient(0, -40 * s, 0, 20 * s);
      armG.addColorStop(0, '#ffdd00');
      armG.addColorStop(0.3, '#ff8800');
      armG.addColorStop(0.6, '#ff3300');
      armG.addColorStop(1, '#660000');
      c.strokeStyle = armG;
      c.globalAlpha = 0.7;
      c.stroke();
      c.restore();
    }
    c.globalAlpha = 1;
    c.restore();
    // === Núcleo incandescente ===
    c.shadowColor = '#ffffff';
    c.shadowBlur = 20 * s;
    const coreG = c.createRadialGradient(0, -5 * s, 2 * s, 0, -5 * s, 18 * s);
    coreG.addColorStop(0, '#ffffff');
    coreG.addColorStop(0.2, '#ffdd00');
    coreG.addColorStop(0.5, '#ff6600');
    coreG.addColorStop(0.8, '#cc2200');
    coreG.addColorStop(1, 'rgba(102,0,0,0)');
    c.beginPath();
    c.arc(0, -5 * s, (14 + Math.sin(t * 4) * 3) * s, 0, Math.PI * 2);
    c.fillStyle = coreG;
    c.fill();
    // === Olhos flamejantes no núcleo ===
    c.shadowColor = '#ff0000';
    c.shadowBlur = 10 * s;
    for (const ox of [-6, 6]) {
      c.beginPath();
      c.ellipse(ox * s, -8 * s, 3 * s, 4 * s, 0, 0, Math.PI * 2);
      c.fillStyle = '#ffeb00';
      c.fill();
      c.beginPath();
      c.arc(ox * s, -8 * s, 1.5 * s, 0, Math.PI * 2);
      c.fillStyle = '#ff3300';
      c.fill();
    }
    // === Faíscas voando ===
    c.shadowBlur = 6 * s;
    c.shadowColor = '#ffaa00';
    for (let i = 0; i < 8; i++) {
      const a = t * 1.5 + (i / 8) * Math.PI * 2;
      const r = (30 + Math.sin(t * 3 + i) * 12) * s;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r * 0.6 - 5 * s;
      c.beginPath();
      c.arc(px, py, (1.5 + Math.sin(t * 5 + i) * 1) * s, 0, Math.PI * 2);
      c.fillStyle = i % 2 === 0 ? '#ffdd00' : '#ff6600';
      c.globalAlpha = 0.6 + Math.sin(t * 2 + i) * 0.3;
      c.fill();
    }
    c.globalAlpha = 1;
    // === Base: redemoinho de brasas ===
    c.shadowBlur = 0;
    c.globalAlpha = 0.4;
    for (let i = 0; i < 6; i++) {
      const a = -t * 1.2 + (i / 6) * Math.PI * 2;
      const r = (15 + i * 3) * s;
      c.beginPath();
      c.ellipse(Math.cos(a) * r, Math.sin(a) * r * 0.3 + 30 * s, 2 * s, 1 * s, a, 0, Math.PI * 2);
      c.fillStyle = '#cc4400';
      c.fill();
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },
  fx_lux_umbra(c, e, s, t) {
    // Eclipse — ENTIDADE IMONENTE de dualidade absoluta.
    // Metade LUZ radiante (branco/dourado puro, brilhante) vs metade SOMBRA devoradora
    // (preto absoluto, com tentáculos de escuridão). Máximo contraste.
    // Coroa solar flamejante + abismo sombrio + olhos duais gigantes.
    c.shadowColor = '#a855f7';
    c.shadowBlur = 35 * s;

    // === DISCO PRINCIPAL — círculo COMPLETO (não semicírculo) dividido ===
    c.save();
    c.beginPath();
    c.arc(0, 0, 44 * s, 0, Math.PI * 2);
    c.clip();

    // metade esquerda — LUZ PURA (branco cegante → dourado → âmbar)
    const gL = c.createRadialGradient(-20 * s, -10 * s, 2 * s, -20 * s, -10 * s, 42 * s);
    gL.addColorStop(0, '#ffffff');
    gL.addColorStop(0.15, '#fffae0');
    gL.addColorStop(0.35, '#ffd700');
    gL.addColorStop(0.6, '#daa520');
    gL.addColorStop(0.85, '#8b6914');
    gL.addColorStop(1, '#4a3a0a');
    c.fillStyle = gL;
    c.fillRect(-46 * s, -46 * s, 46 * s, 92 * s);

    // raios de luz INTENSOS na metade esquerda (mais, mais brilhantes)
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2 * s;
    c.shadowColor = '#ffd700';
    c.shadowBlur = 8 * s;
    c.globalAlpha = 0.7;
    for (let i = 0; i < 8; i++) {
      const a = Math.PI + (i / 7) * Math.PI;
      c.beginPath();
      c.moveTo(Math.cos(a) * 12 * s, Math.sin(a) * 12 * s);
      c.lineTo(Math.cos(a) * 42 * s, Math.sin(a) * 42 * s);
      c.stroke();
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;

    // metade direita — SOMBRA ABSOLUTA (preto profundo, void)
    const gR = c.createRadialGradient(20 * s, -10 * s, 2 * s, 20 * s, -10 * s, 42 * s);
    gR.addColorStop(0, '#1a0020');
    gR.addColorStop(0.25, '#0a0010');
    gR.addColorStop(0.5, '#050008');
    gR.addColorStop(0.8, '#000000');
    gR.addColorStop(1, '#000000');
    c.fillStyle = gR;
    c.fillRect(0, -46 * s, 46 * s, 92 * s);

    // (tentáculos removidos a pedido do usuário)

    // olhos fantasmas na sombra (pequenos, vermelhos, sinistros)
    c.shadowColor = '#ff0000';
    c.shadowBlur = 5 * s;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.3 + (i / 3) * Math.PI * 0.4;
      const r = 28 * s;
      const gx = Math.cos(a) * r;
      const gy = Math.sin(a) * r - 5 * s;
      c.beginPath();
      c.arc(gx, gy, 1.5 * s, 0, Math.PI * 2);
      c.fillStyle = '#ff2222';
      c.globalAlpha = 0.5 + Math.sin(t * 3 + i) * 0.3;
      c.fill();
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;

    c.restore(); // fim do clip do disco

    // === FENDA DO ECLIPSE — linha divisória central GROSSA com energia ===
    const gSplit = c.createLinearGradient(0, -44 * s, 0, 44 * s);
    gSplit.addColorStop(0, '#ffffff');
    gSplit.addColorStop(0.3, '#a855f7');
    gSplit.addColorStop(0.6, '#ff00ff');
    gSplit.addColorStop(1, '#2a0a3a');
    c.strokeStyle = gSplit;
    c.lineWidth = 4 * s;
    c.shadowColor = '#a855f7';
    c.shadowBlur = 20 * s;
    c.beginPath();
    c.moveTo(0, -43 * s);
    c.lineTo(0, 43 * s);
    c.stroke();
    // pulso de energia na fenda
    const pulseY = ((t * 30) % 86 - 43) * s;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2 * s;
    c.shadowBlur = 15 * s;
    c.globalAlpha = 0.8;
    c.beginPath();
    c.moveTo(0, pulseY - 8 * s);
    c.lineTo(0, pulseY + 8 * s);
    c.stroke();
    c.globalAlpha = 1;

    // === COROA SOLAR FLAMEJANTE (maior, mais raios, mais imponente) ===
    c.shadowColor = '#ffd700';
    c.shadowBlur = 18 * s;
    for (let i = 0; i < 14; i++) {
      const a = Math.PI + (i / 13) * Math.PI;
      const r1 = 44 * s;
      const r2 = (58 + Math.sin(t * 3 + i) * 6) * s;
      c.beginPath();
      c.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      c.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      c.strokeStyle = i % 2 === 0 ? '#ffd700' : '#fff8dc';
      c.lineWidth = 2.5 * s;
      c.globalAlpha = 0.7 + Math.sin(t * 2 + i) * 0.2;
      c.stroke();
    }
    c.globalAlpha = 1;

    // === CHIFRES de sombra saindo do topo (imponente, demoníaco) ===
    c.shadowColor = '#4a006a';
    c.shadowBlur = 10 * s;
    c.fillStyle = '#0a0010';
    // chifre esquerdo
    c.beginPath();
    c.moveTo(-18 * s, -38 * s);
    c.lineTo(-30 * s, -62 * s);
    c.lineTo(-12 * s, -44 * s);
    c.closePath();
    c.fill();
    // chifre direito (maior)
    c.beginPath();
    c.moveTo(18 * s, -38 * s);
    c.lineTo(34 * s, -68 * s);
    c.lineTo(12 * s, -44 * s);
    c.closePath();
    c.fill();
    // brilho roxo nos chifres
    c.strokeStyle = '#6a00aa';
    c.lineWidth = 1.5 * s;
    c.globalAlpha = 0.5;
    c.beginPath(); c.moveTo(-18 * s, -38 * s); c.lineTo(-30 * s, -62 * s); c.stroke();
    c.beginPath(); c.moveTo(18 * s, -38 * s); c.lineTo(34 * s, -68 * s); c.stroke();
    c.globalAlpha = 1;

    // === OLHOS DUAIS GIGANTES (maiores, mais contraste) ===
    const eyePulse = 1 + Math.sin(t * 2) * 0.15;
    // olho esquerdo — LUZ (dourado brilhante GIGANTE)
    c.shadowColor = '#ffd700';
    c.shadowBlur = 14 * s;
    c.beginPath();
    c.ellipse(-14 * s, -8 * s, 8 * s * eyePulse, 6 * s * eyePulse, 0, 0, Math.PI * 2);
    c.fillStyle = '#fff8dc';
    c.fill();
    c.beginPath();
    c.arc(-14 * s, -8 * s, 4 * s, 0, Math.PI * 2);
    c.fillStyle = '#ffd700';
    c.fill();
    c.beginPath();
    c.arc(-14 * s, -8 * s, 2 * s, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    c.beginPath();
    c.arc(-14 * s, -8 * s, 1 * s, 0, Math.PI * 2);
    c.fillStyle = '#daa520';
    c.fill();

    // olho direito — SOMBRA (vermelho profundo GIGANTE)
    c.shadowColor = '#ff0000';
    c.shadowBlur = 12 * s;
    c.beginPath();
    c.ellipse(14 * s, -8 * s, 8 * s * eyePulse, 6 * s * eyePulse, 0, 0, Math.PI * 2);
    c.fillStyle = '#1a0010';
    c.fill();
    c.beginPath();
    c.arc(14 * s, -8 * s, 4 * s, 0, Math.PI * 2);
    c.fillStyle = '#ff3333';
    c.fill();
    c.beginPath();
    c.arc(14 * s, -8 * s, 2 * s, 0, Math.PI * 2);
    c.fillStyle = '#ff6666';
    c.fill();
    c.beginPath();
    c.arc(14 * s, -8 * s, 1 * s, 0, Math.PI * 2);
    c.fillStyle = '#ffaaaa';
    c.fill();

    // === Partículas de eclipse girando (MAIS, maior contraste) ===
    c.shadowBlur = 0;
    for (let i = 0; i < 10; i++) {
      const a = t * 0.6 + (i / 10) * Math.PI * 2;
      const r = 52 * s;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r * 0.7 - 5 * s;
      c.beginPath();
      c.arc(px, py, 2.5 * s, 0, Math.PI * 2);
      // luz à esquerda, sombra à direita
      c.fillStyle = px < 0 ? '#ffd700' : '#9900cc';
      c.globalAlpha = 0.6 + Math.sin(t * 2 + i) * 0.3;
      c.fill();
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },
  fx_aqua_ventus(c, e, s, t) {
    // Tempestade: nuvem tempestuosa com raios, chuva e olho do furacão
    c.shadowColor = '#4a8aba';
    c.shadowBlur = 22 * s;
    // === Corpo: nuvem cumulonimbus ===
    const g = c.createRadialGradient(-5 * s, -15 * s, 8 * s, 0, 5 * s, 40 * s);
    g.addColorStop(0, '#ddeeff');
    g.addColorStop(0.25, '#aaccdd');
    g.addColorStop(0.5, '#6699bb');
    g.addColorStop(0.75, '#336688');
    g.addColorStop(1, '#1a3a5a');
    c.beginPath();
    // topo — cumulonimbus frizado
    c.moveTo(-35 * s, 0);
    c.quadraticCurveTo(-40 * s, -20 * s, -25 * s, -35 * s);
    c.quadraticCurveTo(-15 * s, -45 * s + Math.sin(t * 1.5) * 3 * s, 0, -42 * s);
    c.quadraticCurveTo(15 * s, -45 * s + Math.sin(t * 1.5 + 1) * 3 * s, 25 * s, -35 * s);
    c.quadraticCurveTo(40 * s, -20 * s, 35 * s, 0);
    // base — ondulação de nuvem
    for (let i = 0; i < 4; i++) {
      const x0 = 35 * s - i * 18 * s;
      c.quadraticCurveTo(x0 - 9 * s, 8 * s + Math.sin(t + i) * 3 * s, x0 - 18 * s, 0);
    }
    c.lineTo(-35 * s, 0);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // === Textura de nuvem — protuberâncias ===
    c.globalAlpha = 0.5;
    const bumps = [
      { x: -20, y: -25, r: 10 },
      { x: 0, y: -32, r: 12 },
      { x: 18, y: -22, r: 9 },
      { x: -10, y: -15, r: 7 },
    ];
    for (const b of bumps) {
      c.beginPath();
      c.arc(b.x * s, b.y * s + Math.sin(t * 1.2 + b.x) * 2 * s, b.r * s, 0, Math.PI * 2);
      const bg = c.createRadialGradient(b.x * s - 3 * s, b.y * s - 3 * s, 1 * s, b.x * s, b.y * s, b.r * s);
      bg.addColorStop(0, '#ddeeff');
      bg.addColorStop(0.5, '#7799bb');
      bg.addColorStop(1, '#336688');
      c.fillStyle = bg;
      c.fill();
    }
    c.globalAlpha = 1;
    // === Raios cortando a nuvem ===
    c.shadowColor = '#ffff00';
    c.shadowBlur = 12 * s;
    c.strokeStyle = '#ffff66';
    c.lineWidth = 2 * s;
    c.globalAlpha = 0.7 + Math.sin(t * 8) * 0.3;
    // raio esquerdo
    c.beginPath();
    let lx = -15 * s, ly = 5 * s;
    c.moveTo(lx, ly);
    for (let i = 0; i < 4; i++) {
      lx += (Math.random() - 0.5) * 8 * s;
      ly += 8 * s;
      c.lineTo(lx, ly);
    }
    c.stroke();
    // raio direito
    c.beginPath();
    lx = 12 * s; ly = 5 * s;
    c.moveTo(lx, ly);
    for (let i = 0; i < 4; i++) {
      lx += (Math.random() - 0.5) * 8 * s;
      ly += 8 * s;
      c.lineTo(lx, ly);
    }
    c.stroke();
    c.globalAlpha = 1;
    // === Olho do furacão — GIGANTE no centro da nuvem (aumentado a pedido) ===
    c.shadowColor = '#00ffff';
    c.shadowBlur = 18 * s;
    const eyeG = c.createRadialGradient(0, -10 * s, 2 * s, 0, -10 * s, 12 * s);
    eyeG.addColorStop(0, '#ffffff');
    eyeG.addColorStop(0.25, '#aaffff');
    eyeG.addColorStop(0.6, '#0088cc');
    eyeG.addColorStop(1, '#003355');
    c.beginPath();
    c.ellipse(0, -10 * s, 10 * s, 8 * s, 0, 0, Math.PI * 2);
    c.fillStyle = eyeG;
    c.fill();
    // anel externo (maior definição)
    c.strokeStyle = '#aaffff';
    c.lineWidth = 1.5 * s;
    c.globalAlpha = 0.6;
    c.beginPath();
    c.ellipse(0, -10 * s, 10 * s, 8 * s, 0, 0, Math.PI * 2);
    c.stroke();
    c.globalAlpha = 1;
    // pupila
    c.beginPath();
    c.arc(0, -10 * s, 4 * s, 0, Math.PI * 2);
    c.fillStyle = '#001a33';
    c.fill();
    // brilho
    c.beginPath();
    c.arc(-2.5 * s, -12 * s, 1.8 * s, 0, Math.PI * 2);
    c.fillStyle = '#aaffff';
    c.fill();
    // === Chuva caindo ===
    c.shadowBlur = 0;
    c.globalAlpha = 0.4;
    c.strokeStyle = '#6699bb';
    c.lineWidth = 1 * s;
    for (let i = 0; i < 10; i++) {
      const rx = (-30 + i * 6.5) * s;
      const ry0 = 5 * s;
      const ry1 = 30 * s + Math.sin(t * 3 + i) * 5 * s;
      c.beginPath();
      c.moveTo(rx, ry0);
      c.lineTo(rx - 1 * s, ry1);
      c.stroke();
    }
    c.globalAlpha = 1;
  },
  fx_terra_umbra(c, e, s, t) {
    // Cripta: tumba antiga de pedra com runas sombrias, crânios flutuantes e fenda para o vazio
    c.shadowColor = '#3a2a4a';
    c.shadowBlur = 25 * s;
    // === Estrutura: tumba de pedra angular ===
    const g = c.createLinearGradient(0, -45 * s, 0, 40 * s);
    g.addColorStop(0, '#5a4a6a');
    g.addColorStop(0.3, '#3a2a3a');
    g.addColorStop(0.6, '#2a1a2a');
    g.addColorStop(0.85, '#1a0a1a');
    g.addColorStop(1, '#0a050a');
    // corpo da tumba — trapézio invertido (largo embaixo)
    c.beginPath();
    c.moveTo(-28 * s, -40 * s);
    c.lineTo(28 * s, -40 * s);
    c.lineTo(38 * s, 30 * s);
    c.lineTo(-38 * s, 30 * s);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // topo — lápide arqueada
    c.beginPath();
    c.moveTo(-28 * s, -40 * s);
    c.quadraticCurveTo(0, -52 * s, 28 * s, -40 * s);
    c.fillStyle = g;
    c.fill();
    // === Fenda para o vazio (centro, com brilho roxo pulsante) ===
    c.shadowColor = '#9900cc';
    c.shadowBlur = 18 * s;
    const riftG = c.createRadialGradient(0, 0, 2 * s, 0, 0, 18 * s);
    riftG.addColorStop(0, '#000000');
    riftG.addColorStop(0.3, '#1a0a2a');
    riftG.addColorStop(0.6, '#4a2060');
    riftG.addColorStop(0.85, '#9900cc');
    riftG.addColorStop(1, 'rgba(153,0,204,0)');
    c.beginPath();
    c.ellipse(0, -5 * s, 10 * s, (18 + Math.sin(t * 3) * 3) * s, 0, 0, Math.PI * 2);
    c.fillStyle = riftG;
    c.fill();
    // === Runas sombrias gravadas na pedra ===
    c.shadowBlur = 0;
    c.strokeStyle = '#6b3a7d';
    c.lineWidth = 1.5 * s;
    c.globalAlpha = 0.6;
    // runa esquerda — losango com linha
    c.beginPath();
    c.moveTo(-20 * s, -20 * s);
    c.lineTo(-14 * s, -26 * s);
    c.lineTo(-8 * s, -20 * s);
    c.lineTo(-14 * s, -14 * s);
    c.closePath();
    c.moveTo(-14 * s, -26 * s);
    c.lineTo(-14 * s, -14 * s);
    c.stroke();
    // runa direita — círculo com cruz
    c.beginPath();
    c.arc(16 * s, -18 * s, 5 * s, 0, Math.PI * 2);
    c.moveTo(16 * s, -23 * s);
    c.lineTo(16 * s, -13 * s);
    c.moveTo(11 * s, -18 * s);
    c.lineTo(21 * s, -18 * s);
    c.stroke();
    c.globalAlpha = 1;
    // === Crânios flutuantes ===
    c.shadowColor = '#ff3333';
    c.shadowBlur = 8 * s;
    const skulls = [
      { x: -22, y: 5, sz: 5 },
      { x: 22, y: 0, sz: 4 },
      { x: 0, y: 18, sz: 6 },
    ];
    for (const sk of skulls) {
      const fy = Math.sin(t * 1.5 + sk.x) * 4 * s;
      // crânio
      c.beginPath();
      c.arc(sk.x * s, sk.y * s + fy, sk.sz * s, 0, Math.PI * 2);
      const sg = c.createRadialGradient(sk.x * s, sk.y * s + fy - 1 * s, 1 * s, sk.x * s, sk.y * s + fy, sk.sz * s);
      sg.addColorStop(0, '#8a7a90');
      sg.addColorStop(0.5, '#4a3a4a');
      sg.addColorStop(1, '#2a1a2a');
      c.fillStyle = sg;
      c.fill();
      // órbitas oculares
      for (const ox of [-1.5, 1.5]) {
        c.beginPath();
        c.arc((sk.x + ox) * s, (sk.y - 1) * s + fy, 1 * s, 0, Math.PI * 2);
        c.fillStyle = '#ff0000';
        c.globalAlpha = 0.9;
        c.fill();
      }
      c.globalAlpha = 1;
      // mandíbula
      c.beginPath();
      c.moveTo(sk.x * s - 2 * s, (sk.y + sk.sz * 0.7) * s + fy);
      c.lineTo(sk.x * s + 2 * s, (sk.y + sk.sz * 0.7) * s + fy);
      c.strokeStyle = '#3a2a3a';
      c.lineWidth = 1 * s;
      c.stroke();
    }
    // === Pedregulhos na base ===
    c.shadowBlur = 0;
    c.globalAlpha = 0.5;
    const rocks = [
      { x: -32, y: 28, r: 6 },
      { x: -12, y: 32, r: 4 },
      { x: 14, y: 30, r: 5 },
      { x: 32, y: 28, r: 4 },
    ];
    for (const rk of rocks) {
      c.beginPath();
      c.arc(rk.x * s, rk.y * s, rk.r * s, 0, Math.PI * 2);
      c.fillStyle = '#2a1a2a';
      c.fill();
    }
    c.globalAlpha = 1;
    // === Vinhas mortas subindo ===
    c.strokeStyle = '#3a2a3a';
    c.lineWidth = 2 * s;
    c.lineCap = 'round';
    c.globalAlpha = 0.4;
    for (let i = 0; i < 3; i++) {
      const vx = (-15 + i * 15) * s;
      c.beginPath();
      c.moveTo(vx, 30 * s);
      c.quadraticCurveTo(vx + Math.sin(t + i) * 5 * s, 15 * s, vx + Math.sin(t * 1.5 + i) * 3 * s, 0);
      c.stroke();
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },
  fx_lux_ventus(c, e, s, t) {
    // Aurora — CRIATURA voadora etérea (não paisagem).
    // Pássaro espiritual com asas de luz dançante, corpo etéreo e cauda fluente.
    c.shadowColor = e.color3;
    c.shadowBlur = 25 * s;
    // === ASAS de luz dançante (3 camadas por asa, como penas de aurora) ===
    for (let side = -1; side <= 1; side += 2) {
      c.save();
      c.scale(side, 1);
      // 3 camadas de penas de luz (aurora boreal style)
      for (let layer = 0; layer < 3; layer++) {
        const layerOffset = layer * 4 * s;
        c.beginPath();
        c.moveTo(5 * s, -15 * s + layerOffset);
        // pena superior — ondula como aurora
        for (let p = 0; p <= 1; p += 0.1) {
          const wave = Math.sin(p * Math.PI * 2 + t * (1.5 + layer * 0.3)) * (6 + layer * 3) * s;
          const px = (10 + p * 35) * s;
          const py = (-25 + p * 20 + wave + layerOffset) * s;
          c.lineTo(px, py);
        }
        // retorno da pena
        for (let p = 1; p >= 0; p -= 0.1) {
          const px = (10 + p * 30) * s;
          const py = (-5 + p * 15 + layerOffset) * s;
          c.lineTo(px, py);
        }
        c.closePath();
        const wg = c.createLinearGradient(0, -25 * s, 35 * s, 0);
        const layerColors = [
          ['#ffffff', e.color3, e.color2],
          [e.color3, e.color2, e.color],
          [e.color2, e.color, 'rgba(100,150,200,0.3)'],
        ];
        const lc = layerColors[layer];
        wg.addColorStop(0, lc[0]);
        wg.addColorStop(0.5, lc[1]);
        wg.addColorStop(1, lc[2]);
        c.fillStyle = wg;
        c.globalAlpha = 0.6 - layer * 0.15;
        c.fill();
      }
      c.globalAlpha = 1;
      c.restore();
    }
    // === CORPO — núcleo etéreo (pássaro espiritual) ===
    c.shadowColor = e.color3;
    c.shadowBlur = 20 * s;
    const bodyG = c.createRadialGradient(0, -10 * s, 3 * s, 0, -5 * s, 20 * s);
    bodyG.addColorStop(0, '#ffffff');
    bodyG.addColorStop(0.25, e.color3);
    bodyG.addColorStop(0.6, e.color2);
    bodyG.addColorStop(1, e.color);
    c.beginPath();
    c.ellipse(0, -8 * s, 14 * s, 18 * s, 0, 0, Math.PI * 2);
    c.fillStyle = bodyG;
    c.fill();
    // === CABEÇA — pequena, etérea ===
    c.beginPath();
    c.ellipse(0, -28 * s, 9 * s, 8 * s, 0, 0, Math.PI * 2);
    c.fillStyle = bodyG;
    c.fill();
    // bico pequeno (pássaro)
    c.beginPath();
    c.moveTo(0, -25 * s);
    c.lineTo(5 * s, -23 * s);
    c.lineTo(0, -21 * s);
    c.closePath();
    c.fillStyle = e.color2;
    c.fill();
    // === OLHOS brilhantes (alto contraste) ===
    c.shadowColor = '#ffffff';
    c.shadowBlur = 8 * s;
    for (const ox of [-4, 4]) {
      // branco do olho
      c.beginPath();
      c.arc(ox * s, -30 * s, 2.5 * s, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
      // iris dourada
      c.beginPath();
      c.arc(ox * s, -30 * s, 1.5 * s, 0, Math.PI * 2);
      c.fillStyle = e.color2;
      c.fill();
      // pupila preta
      c.beginPath();
      c.arc(ox * s, -30 * s, 0.8 * s, 0, Math.PI * 2);
      c.fillStyle = '#000000';
      c.fill();
    }
    // === CAUDA fluente (ondas de luz caindo) ===
    c.shadowColor = e.color3;
    c.shadowBlur = 10 * s;
    c.strokeStyle = e.color3;
    c.lineWidth = 3 * s;
    c.lineCap = 'round';
    c.globalAlpha = 0.7;
    for (let i = 0; i < 3; i++) {
      const offset = (i - 1) * 4 * s;
      c.beginPath();
      c.moveTo(offset, 8 * s);
      for (let p = 0; p <= 1; p += 0.1) {
        const wave = Math.sin(t * 2 + p * 3 + i) * 8 * s;
        const cx = offset + wave;
        const cy = 8 * s + p * 30 * s;
        c.lineTo(cx, cy);
      }
      c.stroke();
    }
    c.globalAlpha = 1;
    // === Partículas de luz (faíscas) ===
    c.shadowBlur = 0;
    for (let i = 0; i < 8; i++) {
      const a = t * 0.5 + (i / 8) * Math.PI * 2;
      const r = (25 + Math.sin(t * 1.5 + i) * 10) * s;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r * 0.6 - 5 * s;
      c.beginPath();
      c.arc(px, py, 1.2 * s, 0, Math.PI * 2);
      c.fillStyle = i % 2 === 0 ? '#ffffff' : e.color3;
      c.globalAlpha = 0.4 + Math.sin(t * 2 + i) * 0.3;
      c.fill();
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },

  // ===== PRISMA (aqua + lux) — cristal de luz refratada =====
  // Forma de cristal prisma que emite raios coloridos (arco-íris) + OLHO central
  fx_aqua_lux(c, e, s, t) {
    // Núcleo cristalino — PRISMA triangular facetado (mais prismático que losango simples)
    const g = c.createLinearGradient(0, -40 * s, 0, 40 * s);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.15, '#e8f4ff');
    g.addColorStop(0.4, '#88ddff');
    g.addColorStop(0.6, '#ffffff');
    g.addColorStop(0.8, '#aaddff');
    g.addColorStop(1, '#4488cc');
    c.shadowColor = '#aaeeff';
    c.shadowBlur = 24 * s;
    // CORPO — prisma hexagonal facetado (não losango simples)
    c.beginPath();
    c.moveTo(0, -42 * s);          // topo
    c.lineTo(24 * s, -20 * s);     // ombro dir
    c.lineTo(28 * s, 8 * s);       // quadril dir
    c.lineTo(0, 38 * s);           // base
    c.lineTo(-28 * s, 8 * s);      // quadril esq
    c.lineTo(-24 * s, -20 * s);    // ombro esq
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // FACETAS internas (linhas do cristal — mais prismático)
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.2 * s;
    c.globalAlpha = 0.6;
    // faceta vertical central
    c.beginPath();
    c.moveTo(0, -42 * s); c.lineTo(0, 38 * s);
    c.stroke();
    // facetas diagonais (prisma)
    c.beginPath();
    c.moveTo(-24 * s, -20 * s); c.lineTo(24 * s, -20 * s);
    c.moveTo(-28 * s, 8 * s); c.lineTo(28 * s, 8 * s);
    c.moveTo(-24 * s, -20 * s); c.lineTo(0, 38 * s);
    c.moveTo(24 * s, -20 * s); c.lineTo(0, 38 * s);
    c.stroke();
    // faceta superior (topo do prisma)
    c.beginPath();
    c.moveTo(0, -42 * s);
    c.lineTo(-12 * s, -28 * s);
    c.moveTo(0, -42 * s);
    c.lineTo(12 * s, -28 * s);
    c.stroke();
    c.globalAlpha = 1;
    c.shadowBlur = 0;
    // Raios de arco-íris saindo do prisma (6 raios coloridos rotacionando)
    const colors = ['#ff4444', '#ffaa00', '#ffff00', '#44ff44', '#4488ff', '#aa44ff'];
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + t * 0.5;
      const len = (35 + Math.sin(t * 2 + i) * 8) * s;
      const ox = Math.cos(angle) * len;
      const oy = Math.sin(angle) * len * 0.7;
      c.strokeStyle = colors[i];
      c.lineWidth = 3 * s;
      c.globalAlpha = 0.5 + Math.sin(t * 3 + i) * 0.2;
      c.beginPath();
      c.moveTo(Math.cos(angle) * 15 * s, Math.sin(angle) * 12 * s);
      c.lineTo(ox, oy);
      c.stroke();
    }
    c.globalAlpha = 1;
    // === OLHO central (novo — criatura com olho) ===
    c.shadowColor = '#ffffff';
    c.shadowBlur = 12 * s;
    const eyePulse = 1 + Math.sin(t * 2) * 0.15;
    // globo ocular (branco)
    c.beginPath();
    c.arc(0, -2 * s, 7 * s * eyePulse, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    // iris arco-íris (gira como prisma)
    const irisColors = ['#ff4444', '#ffaa00', '#ffff00', '#44ff44', '#4488ff', '#aa44ff'];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + t * 0.8;
      c.beginPath();
      c.moveTo(0, -2 * s);
      c.arc(0, -2 * s, 5 * s * eyePulse, a, a + Math.PI / 3);
      c.lineTo(0, -2 * s);
      c.fillStyle = irisColors[i];
      c.globalAlpha = 0.7;
      c.fill();
    }
    c.globalAlpha = 1;
    // pupila preta (central)
    c.beginPath();
    c.arc(0, -2 * s, 2 * s, 0, Math.PI * 2);
    c.fillStyle = '#000000';
    c.fill();
    // brilho no olho
    c.beginPath();
    c.arc(-1.5 * s, -3.5 * s, 1 * s, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    c.shadowBlur = 0;
  },
  // ===== v0.44.6: formas CATALYST-ONLY =====
  // Chama Celeste (ignis+lux): ave radiante — asas de fogo dourado, halo de luz,
  // cauda de plumas flamejantes. Pulsa em brilho a cada batida (t).
  fx_ignis_lux(c, e, s, t) {
    const pulse = 1 + Math.sin(t * 2.2) * 0.08;
    // === Halo de luz atrás (auréola radial) ===
    c.save();
    c.globalAlpha = 0.35 + Math.sin(t * 1.5) * 0.1;
    const haloG = c.createRadialGradient(0, -8 * s, 5 * s, 0, -8 * s, 55 * s);
    haloG.addColorStop(0, 'rgba(255,250,200,0.9)');
    haloG.addColorStop(0.4, 'rgba(255,200,80,0.5)');
    haloG.addColorStop(1, 'rgba(255,150,0,0)');
    c.fillStyle = haloG;
    c.beginPath();
    c.arc(0, -8 * s, 55 * s * pulse, 0, Math.PI * 2);
    c.fill();
    c.restore();
    // === Asas de fogo (esquerda + direita) — leques de plumas flamejantes ===
    const wing = (dir: number) => {
      c.save();
      c.scale(dir, 1);
      const flap = Math.sin(t * 3) * 0.12;
      c.rotate(-0.35 + flap);
      for (let i = 0; i < 5; i++) {
        const len = (30 + i * 7) * s;
        const wid = (7 - i * 0.8) * s;
        const ang = -0.9 + (i / 4) * 1.5;
        const wg = c.createLinearGradient(6 * s, -10 * s, 6 * s + Math.cos(ang) * len, -10 * s + Math.sin(ang) * len);
        wg.addColorStop(0, '#fff7cc');
        wg.addColorStop(0.35, '#ffc233');
        wg.addColorStop(0.7, '#ff7a00');
        wg.addColorStop(1, 'rgba(200,40,0,0.15)');
        c.strokeStyle = wg;
        c.lineWidth = wid;
        c.lineCap = 'round';
        c.globalAlpha = 0.85;
        c.beginPath();
        c.moveTo(7 * s, -10 * s);
        c.quadraticCurveTo(
          7 * s + Math.cos(ang) * len * 0.5, -10 * s + Math.sin(ang) * len * 0.5 - 8 * s,
          7 * s + Math.cos(ang) * len, -10 * s + Math.sin(ang) * len,
        );
        c.stroke();
      }
      c.restore();
    };
    c.shadowColor = '#ffaa00';
    c.shadowBlur = 18 * s;
    wing(1);
    wing(-1);
    c.globalAlpha = 1;
    // === Corpo — gota de chama radiante ===
    const bodyG = c.createRadialGradient(0, -12 * s, 3 * s, 0, -12 * s, 24 * s);
    bodyG.addColorStop(0, '#ffffff');
    bodyG.addColorStop(0.25, '#ffe27a');
    bodyG.addColorStop(0.6, '#ff9e2e');
    bodyG.addColorStop(1, '#e25822');
    c.beginPath();
    c.moveTo(0, -32 * s);              // topo da cabeça
    c.quadraticCurveTo(14 * s, -18 * s, 11 * s, 0);    // peito dir
    c.quadraticCurveTo(6 * s, 14 * s, 0, 22 * s);      // barriga
    c.quadraticCurveTo(-6 * s, 14 * s, -11 * s, 0);    // peito esq
    c.quadraticCurveTo(-14 * s, -18 * s, 0, -32 * s);  // costas
    c.closePath();
    c.fillStyle = bodyG;
    c.fill();
    // === Crista/head plume — 3 plumas de fogo no topo ===
    c.strokeStyle = '#ffdd55';
    c.shadowColor = '#ffcc33';
    c.shadowBlur = 12 * s;
    for (const [dx, len] of [[-6, 14], [0, 20], [6, 15]] as const) {
      c.lineWidth = 3.5 * s;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(dx * s * 0.6, -30 * s);
      c.quadraticCurveTo(dx * s, -30 * s - len * s * 0.7, dx * s * 0.4 + Math.sin(t * 4 + dx) * 3 * s, -30 * s - len * s);
      c.stroke();
    }
    // === Bico curto dourado ===
    c.beginPath();
    c.moveTo(4 * s, -26 * s);
    c.lineTo(11 * s, -23.5 * s);
    c.lineTo(4 * s, -21 * s);
    c.closePath();
    c.fillStyle = '#e8a020';
    c.fill();
    // === Olhos brilhantes ===
    c.shadowColor = '#ffffff';
    c.shadowBlur = 10 * s;
    c.beginPath();
    c.arc(2.5 * s, -26 * s, 2.6 * s, 0, Math.PI * 2);
    c.fillStyle = '#fff8d0';
    c.fill();
    c.beginPath();
    c.arc(3 * s, -26 * s, 1.2 * s, 0, Math.PI * 2);
    c.fillStyle = '#c25a00';
    c.fill();
    // === Cauda — 3 plumas longas de fogo descendo ===
    c.shadowColor = '#ff8811';
    c.shadowBlur = 14 * s;
    for (const [dx, len, w] of [[-8, 30, 5], [0, 38, 6.5], [8, 32, 5]] as const) {
      const tg = c.createLinearGradient(dx * s, 16 * s, dx * s * 2.2, 16 * s + len * s);
      tg.addColorStop(0, '#ffd75e');
      tg.addColorStop(0.5, '#ff8a1e');
      tg.addColorStop(1, 'rgba(220,60,0,0.1)');
      c.strokeStyle = tg;
      c.lineWidth = w * s;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(dx * s * 0.4, 14 * s);
      c.quadraticCurveTo(
        dx * s + Math.sin(t * 2 + dx) * 6 * s, 14 * s + len * s * 0.5,
        dx * s * 2.2 + Math.sin(t * 1.6 + dx) * 5 * s, 14 * s + len * s,
      );
      c.stroke();
    }
    // === Faíscas douradas subindo (renascimento da ave) ===
    c.shadowBlur = 6 * s;
    for (let i = 0; i < 7; i++) {
      const ph = (t * 0.6 + i / 7) % 1;
      const fy = 26 * s - ph * 60 * s;
      const fx = Math.sin(i * 2.4 + t * 2) * (10 + i * 2.5) * s;
      c.globalAlpha = (1 - ph) * 0.8;
      c.beginPath();
      c.arc(fx, fy, (1.6 + Math.sin(t * 5 + i) * 0.6) * s, 0, Math.PI * 2);
      c.fillStyle = i % 2 ? '#fff3b0' : '#ffc233';
      c.fill();
    }
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },
  // Miragem (terra+ventus): espectro de dunas — corpo translúcido que ondula,
  // imagem dupla tremida (efeito calor), vértices de areia girando, olhos vazios.
  fx_terra_ventus(c, e, s, t) {
    const shimmer = Math.sin(t * 1.8);
    // === Corpos duplos deslocados (efeito miragem/ calor) ===
    const drawBody = (offX: number, alpha: number, tint: string) => {
      c.save();
      c.globalAlpha = alpha;
      c.translate(offX, 0);
      const g = c.createLinearGradient(0, -35 * s, 0, 30 * s);
      g.addColorStop(0, tint);
      g.addColorStop(0.5, '#d9b96a');
      g.addColorStop(1, '#8a6d3b');
      // silhueta espectral: torso de duna com "cabeça" esvoaçante
      c.beginPath();
      c.moveTo(0, -34 * s);
      c.quadraticCurveTo(16 * s, -26 * s, 13 * s, -8 * s);
      c.quadraticCurveTo(18 * s + Math.sin(t * 2.5) * 3 * s, 10 * s, 8 * s, 24 * s);
      c.quadraticCurveTo(0, 32 * s, -8 * s, 24 * s);
      c.quadraticCurveTo(-18 * s + Math.sin(t * 2.5 + 1) * 3 * s, 10 * s, -13 * s, -8 * s);
      c.quadraticCurveTo(-16 * s, -26 * s, 0, -34 * s);
      c.closePath();
      c.fillStyle = g;
      c.fill();
      // camadas de duna internas (estratos de areia)
      c.globalAlpha = alpha * 0.5;
      c.strokeStyle = '#f0dcae';
      c.lineWidth = 1.2 * s;
      for (let i = 0; i < 3; i++) {
        const yy = (-18 + i * 12) * s;
        const wob = Math.sin(t * 2 + i * 1.3) * 3 * s;
        c.beginPath();
        c.moveTo(-12 * s, yy + wob);
        c.quadraticCurveTo(0, yy - 5 * s + wob, 12 * s, yy + wob);
        c.stroke();
      }
      c.restore();
    };
    // imagem-fantasma atras (mais translúcida, deslocada na direção do vento)
    c.shadowColor = 'rgba(220,190,120,0.8)';
    c.shadowBlur = 16 * s;
    drawBody(-7 * s - shimmer * 2 * s, 0.28, '#e8d5a3');
    // corpo principal (translúcido — não é sólido)
    drawBody(0, 0.75, '#e5c98a');
    // === Olhos vazios brilhando (vazios/ocres) ===
    c.globalAlpha = 0.9;
    for (const ex of [-5.5, 5.5]) {
      c.beginPath();
      c.ellipse(ex * s, -20 * s, 2.8 * s, 4 * s, 0, 0, Math.PI * 2);
      c.fillStyle = '#2b1f0e';
      c.fill();
      c.beginPath();
      c.arc(ex * s, -20 * s, 1.1 * s, 0, Math.PI * 2);
      c.fillStyle = '#ffe9a8';
      c.fill();
    }
    c.globalAlpha = 1;
    // === Vértices de areia orbitando (vento) — arcos finos girando ===
    c.strokeStyle = '#e8d5a3';
    for (let i = 0; i < 10; i++) {
      const a = t * 0.9 + (i / 10) * Math.PI * 2;
      const rx = (24 + (i % 3) * 9) * s;
      const ry = (14 + (i % 4) * 6) * s;
      const px = Math.cos(a) * rx;
      const py = Math.sin(a) * ry - 4 * s;
      c.globalAlpha = 0.3 + Math.sin(t * 3 + i) * 0.25;
      c.lineWidth = 1.5 * s;
      c.beginPath();
      c.arc(px, py, 1.8 * s, 0, Math.PI * 2);
      c.fillStyle = i % 3 === 0 ? '#f5e6bf' : '#cfa85c';
      c.fill();
      // rastro curto de vento atrás de algumas partículas
      if (i % 3 === 0) {
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px - Math.sin(a) * 10 * s, py + Math.cos(a) * 4 * s);
        c.stroke();
      }
    }
    c.globalAlpha = 1;
    // === Base: dunas ondulando (a criatura "derrete" no chão) ===
    c.globalAlpha = 0.5;
    const baseG = c.createLinearGradient(0, 24 * s, 0, 44 * s);
    baseG.addColorStop(0, '#d9b96a');
    baseG.addColorStop(1, 'rgba(138,109,59,0)');
    c.fillStyle = baseG;
    c.beginPath();
    c.moveTo(-30 * s, 40 * s);
    for (let x = -30; x <= 30; x += 6) {
      c.lineTo(x * s, (30 + Math.sin(t * 2 + x * 0.3) * 6) * s);
    }
    c.lineTo(30 * s, 40 * s);
    c.closePath();
    c.fill();
    c.globalAlpha = 1;
    c.shadowBlur = 0;
  },
  // ===== ALIASES para chaves sortidas alfabeticamente =====
  // gBK() ordena [bodyElement, colorElement].sort() antes de gerar a chave.
  // Algumas funções no BS usam a ordem "não-sortida" (ex: fx_terra_aqua em
  // vez de fx_aqua_terra). Estes aliases garantem que o sort encontre a função.
  fx_aqua_terra: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) {
    BS.fx_terra_aqua(c, e, s, t);
  },

  // ===== Task 2-a: Variantes 'a' — alias das funções originais =====
  // gBK agora produz chaves com sufixo 'a'/'b' para formas 0 e 1. Estas aliases
  // garantem que a chave 'ignis_0a' (produzida para variante 'a') aponte para a
  // MESMA função original 'ignis_0'. Mantém 'ignis_0' registrado para backward
  // compat com qualquer código que ainda use a chave antiga.
  ignis_0a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.ignis_0(c, e, s, t); },
  ignis_1a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.ignis_1(c, e, s, t); },
  terra_0a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.terra_0(c, e, s, t); },
  terra_1a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.terra_1(c, e, s, t); },
  aqua_0a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.aqua_0(c, e, s, t); },
  aqua_1a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.aqua_1(c, e, s, t); },
  ventus_0a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.ventus_0(c, e, s, t); },
  ventus_1a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.ventus_1(c, e, s, t); },
  umbra_0a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.umbra_0(c, e, s, t); },
  umbra_1a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.umbra_1(c, e, s, t); },
  lux_0a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.lux_0(c, e, s, t); },
  lux_1a: function(c: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number) { BS.lux_1(c, e, s, t); },

  // ===== Task 2-a: Variantes 'b' — formas VISUALMENTE DISTINTAS das 'a' =====
  // Mesma paleta (gE/gBE), geometria/proportions diferentes para variar as formas 0 e 1.

  /* ignis_0b — Gota de Lava com chifre (vs. ignis_0a = blob de chama vertical)
   * Redondo, bulboso, com UM chifre no topo e lava escorrendo nas laterais. */
  ignis_0b(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 18 * s;
    // corpo: gota arredondada (largo embaixo, ponto em cima)
    const g = c.createRadialGradient(0, 5 * s, 5 * s, 0, 5 * s, 40 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.55, e.color2);
    g.addColorStop(1, e.color);
    c.beginPath();
    c.moveTo(0, -38 * s);
    c.bezierCurveTo(28 * s, -32 * s, 32 * s, 10 * s, 22 * s, 30 * s);
    c.bezierCurveTo(15 * s, 40 * s, -15 * s, 40 * s, -22 * s, 30 * s);
    c.bezierCurveTo(-32 * s, 10 * s, -28 * s, -32 * s, 0, -38 * s);
    c.fillStyle = g;
    c.fill();
    // UM chifre central rígido (vs. 5 chamas flickering do _0a)
    c.beginPath();
    c.moveTo(-5 * s, -38 * s);
    c.lineTo(0, -54 * s);
    c.lineTo(5 * s, -38 * s);
    c.closePath();
    c.fillStyle = e.color3;
    c.fill();
    // gotejamentos de lava nas laterais (diferente das chamas no topo do _0a)
    for (const side of [-1, 1]) {
      const drip = (10 + Math.sin(t * 3 + side * 1.5) * 4) * s;
      c.beginPath();
      c.moveTo(side * 20 * s, 8 * s);
      c.quadraticCurveTo(side * 26 * s, 18 * s + drip, side * 18 * s, 28 * s + drip);
      c.quadraticCurveTo(side * 14 * s, 22 * s, side * 20 * s, 8 * s);
      c.fillStyle = e.color3;
      c.globalAlpha = 0.85;
      c.fill();
      c.globalAlpha = 1;
    }
    // brilho interno central
    c.beginPath();
    c.arc(-4 * s, -2 * s, 6 * s, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.fill();
  },

  /* ignis_1b — Pilar de Chamas com núcleo pulsante (vs. ignis_1a = núcleo com 2 asas laterais)
   * Coluna vertical de fogo com múltiplas línguas subindo e um núcleo brilhante central. */
  ignis_1b(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 22 * s;
    // pilar central — rect arredondado alto
    const g = c.createLinearGradient(0, -50 * s, 0, 40 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.4, e.color2);
    g.addColorStop(1, e.color);
    c.beginPath();
    c.moveTo(-14 * s, 32 * s);
    c.quadraticCurveTo(-22 * s, -10 * s, -10 * s, -42 * s);
    c.quadraticCurveTo(0, -50 * s, 10 * s, -42 * s);
    c.quadraticCurveTo(22 * s, -10 * s, 14 * s, 32 * s);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // línguas de fogo laterais subindo (vs. asas largas do _1a)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const baseY = -20 * s + i * 14 * s;
        const h = (18 + Math.sin(t * 4 + i + side) * 6) * s;
        c.beginPath();
        c.moveTo(side * 14 * s, baseY);
        c.quadraticCurveTo(side * (28 + i * 4) * s, baseY - h * 0.5, side * (20 + i * 3) * s, baseY - h);
        c.quadraticCurveTo(side * 14 * s, baseY - h * 0.4, side * 14 * s, baseY);
        c.fillStyle = e.color3;
        c.globalAlpha = 0.75;
        c.fill();
        c.globalAlpha = 1;
      }
    }
    // núcleo branco quente central pulsante (diferente do _1a que só tem núcleo sem pulse)
    const pulse = 1 + Math.sin(t * 5) * 0.2;
    const ng = c.createRadialGradient(0, -8 * s, 2 * s, 0, -8 * s, 10 * s);
    ng.addColorStop(0, '#ffffff');
    ng.addColorStop(0.5, e.color3);
    ng.addColorStop(1, 'rgba(0,0,0,0)');
    c.beginPath();
    c.arc(0, -8 * s, 8 * s * pulse, 0, Math.PI * 2);
    c.fillStyle = ng;
    c.fill();
  },

  /* terra_0b — Cubo Rochoso com musgo e cristais (vs. terra_0a = rect arredondado com 2 horns triangulares)
   * Forma cúbica mais angular, com musgo no topo e cristais laterais. */
  terra_0b(c, e, s) {
    const g = c.createLinearGradient(-30 * s, -30 * s, 30 * s, 30 * s);
    g.addColorStop(0, e.color2);
    g.addColorStop(0.5, e.color);
    g.addColorStop(1, e.color3);
    c.shadowColor = e.color;
    c.shadowBlur = 12 * s;
    // corpo cúbico com cantos CHAMFRED (não arredondados como _0a)
    c.beginPath();
    c.moveTo(-32 * s, -20 * s);
    c.lineTo(-20 * s, -32 * s);
    c.lineTo(20 * s, -32 * s);
    c.lineTo(32 * s, -20 * s);
    c.lineTo(32 * s, 20 * s);
    c.lineTo(20 * s, 32 * s);
    c.lineTo(-20 * s, 32 * s);
    c.lineTo(-32 * s, 20 * s);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // facetas em X (cubicidade)
    c.strokeStyle = e.color3;
    c.lineWidth = 1.5 * s;
    c.globalAlpha = 0.5;
    c.beginPath();
    c.moveTo(-32 * s, -20 * s); c.lineTo(32 * s, 20 * s);
    c.moveTo(32 * s, -20 * s); c.lineTo(-32 * s, 20 * s);
    c.moveTo(-20 * s, -32 * s); c.lineTo(20 * s, 32 * s);
    c.moveTo(20 * s, -32 * s); c.lineTo(-20 * s, 32 * s);
    c.stroke();
    c.globalAlpha = 1;
    // musgo verde no topo (vs. 2 chifres do _0a)
    c.fillStyle = e.color2;
    c.globalAlpha = 0.7;
    c.beginPath();
    c.ellipse(0, -32 * s, 18 * s, 5 * s, 0, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
    // 2 cristais laterais (em vez de horns no topo)
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(side * 32 * s, 0);
      c.lineTo(side * 44 * s, -8 * s);
      c.lineTo(side * 32 * s, -16 * s);
      c.closePath();
      c.fillStyle = e.color3;
      c.fill();
    }
  },

  /* terra_1b — Besta Quadrúpede de pedra (vs. terra_1a = golem bípede com cabeça+braços+pernas)
   * Corpo baixo horizontal com 4 pernas curtas e dorso com crista de pedra. */
  terra_1b(c, e, s) {
    c.shadowColor = e.color;
    c.shadowBlur = 10 * s;
    const g = c.createLinearGradient(0, -30 * s, 0, 30 * s);
    g.addColorStop(0, e.color2);
    g.addColorStop(1, e.color);
    // corpo horizontal (low+long vs _1a vertical+tall)
    rR(c, -38 * s, -22 * s, 76 * s, 36 * s, 10 * s);
    c.fillStyle = g;
    c.fill();
    // 4 pernas curtas (vs. 2 pernas altas no _1a)
    for (const lx of [-30, -10, 10, 30]) {
      rR(c, lx * s - 5 * s, 12 * s, 10 * s, 22 * s, 3 * s);
      c.fill();
    }
    // cabeça na lateral direita (vs. cabeça no topo do _1a)
    rR(c, 30 * s, -28 * s, 22 * s, 20 * s, 6 * s);
    c.fill();
    // chifre único na cabeça (vs. sem chifre no _1a)
    c.beginPath();
    c.moveTo(44 * s, -28 * s);
    c.lineTo(52 * s, -40 * s);
    c.lineTo(48 * s, -26 * s);
    c.closePath();
    c.fillStyle = e.color3;
    c.fill();
    // crista de pedra no dorso (3 picos dorsais — vs. sem no _1a)
    for (let i = 0; i < 3; i++) {
      const bx = -20 * s + i * 18 * s;
      c.beginPath();
      c.moveTo(bx, -22 * s);
      c.lineTo(bx + 6 * s, -34 * s);
      c.lineTo(bx + 12 * s, -22 * s);
      c.closePath();
      c.fillStyle = e.color3;
      c.globalAlpha = 0.85;
      c.fill();
      c.globalAlpha = 1;
    }
  },

  /* aqua_0b — Concha/Caracol aquático (vs. aqua_0a = blob orgânico com 2 tentáculos)
   * Forma de concha espiral com abertura. */
  aqua_0b(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 16 * s;
    const g = c.createRadialGradient(0, 0, 5 * s, 0, 0, 42 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.6, e.color2);
    g.addColorStop(1, e.color);
    // concha: círculo base com espiral
    c.beginPath();
    c.arc(0, 0, 36 * s, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    // espiral interna (linhas concêntricas — vs. contorno orgânico do _0a)
    c.strokeStyle = e.color3;
    c.lineWidth = 2 * s;
    c.globalAlpha = 0.7;
    for (let i = 0; i < 3; i++) {
      const rr = (28 - i * 8 + Math.sin(t * 2 + i) * 1.5) * s;
      c.beginPath();
      c.arc(2 * s * i, 0, rr, -Math.PI * 0.7, Math.PI * 0.7);
      c.stroke();
    }
    c.globalAlpha = 1;
    // abertura da concha (vs. 2 tentáculos no _0a)
    c.beginPath();
    c.ellipse(-22 * s, 8 * s, 8 * s, 14 * s, 0.3, 0, Math.PI * 2);
    c.fillStyle = e.color;
    c.fill();
    // pé/antena saindo da abertura
    c.beginPath();
    c.moveTo(-26 * s, 4 * s);
    c.quadraticCurveTo(-36 * s + Math.sin(t * 3) * 4 * s, 0, -32 * s, -8 * s + Math.sin(t * 2 + 1) * 3 * s);
    c.strokeStyle = e.color2;
    c.lineWidth = 4 * s;
    c.lineCap = 'round';
    c.stroke();
  },

  /* aqua_1b — Água-viva (vs. aqua_1a = serpente marinha)
   * Corpo em forma de sino com vários tentáculos finos pendentes. */
  aqua_1b(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 16 * s;
    // sino (bell) — vs. cabeça triangular de cobra no _1a
    const g = c.createRadialGradient(0, -10 * s, 5 * s, 0, -10 * s, 30 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.5, e.color2);
    g.addColorStop(1, e.color);
    c.beginPath();
    c.moveTo(-32 * s, 0);
    c.bezierCurveTo(-30 * s, -36 * s, 30 * s, -36 * s, 32 * s, 0);
    c.bezierCurveTo(28 * s, 6 * s, -28 * s, 6 * s, -32 * s, 0);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // brilho interno no sino
    c.beginPath();
    c.ellipse(-8 * s, -18 * s, 8 * s, 4 * s, 0.3, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,0.4)';
    c.fill();
    // 8 tentáculos finos curtos (vs. corpo longo ondulante do _1a)
    for (let i = 0; i < 8; i++) {
      const tx = -28 * s + i * 8 * s;
      const wave = Math.sin(t * 3 + i * 0.7) * 4 * s;
      const len = (18 + (i % 2) * 8) * s;
      c.beginPath();
      c.moveTo(tx, 4 * s);
      c.quadraticCurveTo(tx + wave, 4 * s + len * 0.5, tx, 4 * s + len);
      c.strokeStyle = e.color2;
      c.lineWidth = 2.5 * s;
      c.lineCap = 'round';
      c.globalAlpha = 0.85;
      c.stroke();
      c.globalAlpha = 1;
    }
  },

  /* ventus_0b — Nuvem fofa com face (vs. ventus_0a = elipse horizontal com streaks)
   * 3 círculos sobrepostos formando uma nuvem cumulus arredondada. */
  ventus_0b(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 14 * s;
    const g = c.createRadialGradient(0, -5 * s, 5 * s, 0, -5 * s, 40 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.6, e.color2);
    g.addColorStop(1, e.color);
    // 3 blobs sobrepostos (vs. 1 elipse grande no _0a)
    for (const blob of [{ x: -22, y: 2, r: 22 }, { x: 0, y: -8, r: 26 }, { x: 22, y: 2, r: 22 }]) {
      c.beginPath();
      c.arc(blob.x * s, blob.y * s + Math.sin(t * 1.5 + blob.x) * 1.5 * s, blob.r * s, 0, Math.PI * 2);
      c.fillStyle = g;
      c.fill();
    }
    // pequenas swirls em cima (vs. 5 linhas horizontais no _0a)
    c.globalAlpha = 0.45;
    c.strokeStyle = e.color3;
    c.lineWidth = 2 * s;
    for (let i = -2; i <= 2; i++) {
      c.beginPath();
      c.arc(i * 10 * s, -16 * s + Math.sin(t * 2 + i) * 2 * s, 4 * s, 0, Math.PI * 2);
      c.stroke();
    }
    c.globalAlpha = 1;
  },

  /* ventus_1b — Balão com fitas flutuantes (vs. ventus_1a = tornado cônico com espirais)
   * Balão redondo com 5 fitas ondulantes pendentes. */
  ventus_1b(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 16 * s;
    // corpo do balão (redondo vs. cone alongado do _1a)
    const g = c.createRadialGradient(-6 * s, -14 * s, 3 * s, 0, -8 * s, 28 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.5, e.color2);
    g.addColorStop(1, e.color);
    c.beginPath();
    c.ellipse(0, -8 * s, 26 * s, 30 * s, 0, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    // nó do balão no topo (diferente do _1a que tem ponta angular)
    c.beginPath();
    c.moveTo(-3 * s, -36 * s);
    c.lineTo(3 * s, -36 * s);
    c.lineTo(2 * s, -42 * s);
    c.lineTo(-2 * s, -42 * s);
    c.closePath();
    c.fillStyle = e.color2;
    c.fill();
    // 5 fitas ondulantes pendentes (vs. espirais no _1a)
    c.lineCap = 'round';
    c.lineWidth = 2.5 * s;
    for (let i = 0; i < 5; i++) {
      const rx = (-12 + i * 6) * s;
      c.beginPath();
      c.moveTo(rx, 22 * s);
      for (let p = 0; p < 6; p++) {
        const py = 22 * s + p * 6 * s;
        const px = rx + Math.sin(t * 3 + i + p * 0.6) * 5 * s;
        if (p === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.strokeStyle = i % 2 === 0 ? e.color3 : e.color2;
      c.globalAlpha = 0.8;
      c.stroke();
    }
    c.globalAlpha = 1;
  },

  /* umbra_0b — Triângulo demoníaco com 2 chifres (vs. umbra_0a = blob com picos irregulares)
   * Silhueta triangular rígida com 2 chifres no topo e olhos vermelhos. */
  umbra_0b(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 22 * s;
    const g = c.createRadialGradient(0, 0, 5 * s, 0, 0, 45 * s);
    g.addColorStop(0, e.color2);
    g.addColorStop(1, e.color3);
    // corpo: triângulo com lados curvos (vs. blob irregular com picos no _0a)
    c.beginPath();
    c.moveTo(0, -40 * s);
    c.bezierCurveTo(28 * s, -38 * s, 42 * s, 0, 30 * s, 28 * s);
    c.bezierCurveTo(20 * s, 38 * s, -20 * s, 38 * s, -30 * s, 28 * s);
    c.bezierCurveTo(-42 * s, 0, -28 * s, -38 * s, 0, -40 * s);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // 2 chifres rígidos no topo (vs. 9 picos alternados no _0a)
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(side * 8 * s, -38 * s);
      c.lineTo(side * 14 * s, -54 * s);
      c.lineTo(side * 16 * s, -36 * s);
      c.closePath();
      c.fillStyle = e.color3;
      c.fill();
    }
    // 1 olho central vermelho (vs. 2 olhos separados no _0a) — umbra desenha próprios olhos
    c.shadowColor = '#ff0000';
    c.shadowBlur = 10 * s;
    const eyePulse = 1 + Math.sin(t * 3) * 0.2;
    c.beginPath();
    c.ellipse(0, -8 * s, 7 * s, 4 * s * eyePulse, 0, 0, Math.PI * 2);
    c.fillStyle = '#ff3333';
    c.fill();
    c.beginPath();
    c.arc(0, -8 * s, 1.8 * s, 0, Math.PI * 2);
    c.fillStyle = '#000';
    c.fill();
    c.shadowBlur = 0;
  },

  /* umbra_1b — Sombra com múltiplos tentáculos (vs. umbra_1a = fantasma com capa fluindo)
   * Corpo central redondo com 5 tentáculos saindo da base. */
  umbra_1b(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 20 * s;
    const g = c.createRadialGradient(0, -10 * s, 5 * s, 0, 0, 38 * s);
    g.addColorStop(0, e.color3);
    g.addColorStop(0.5, e.color2);
    g.addColorStop(1, e.color);
    // cabeça redonda (vs. cabeça semicircular + capa do _1a)
    c.beginPath();
    c.arc(0, -12 * s, 22 * s, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    // 5 tentáculos saindo da base da cabeça (vs. 1 grande capa ondulante no _1a)
    for (let i = 0; i < 5; i++) {
      const baseA = Math.PI * 0.3 + (i / 4) * Math.PI * 0.4;
      const baseX = Math.cos(baseA) * 22 * s;
      const baseY = -12 * s + Math.sin(baseA) * 22 * s;
      const tx = baseX + Math.cos(baseA) * (20 + Math.sin(t * 2 + i) * 6) * s;
      const ty = baseY + Math.sin(baseA) * (20 + Math.sin(t * 2 + i) * 6) * s + 10 * s;
      c.beginPath();
      c.moveTo(baseX, baseY);
      c.quadraticCurveTo(baseX + Math.sin(t * 3 + i) * 8 * s, (baseY + ty) * 0.5, tx, ty);
      c.strokeStyle = e.color2;
      c.lineWidth = 7 * s;
      c.lineCap = 'round';
      c.globalAlpha = 0.85;
      c.stroke();
      c.globalAlpha = 1;
    }
    // 2 olhos vermelhos (umbra desenha próprios olhos)
    c.shadowColor = '#ff0000';
    c.shadowBlur = 10 * s;
    for (const ox of [-9, 9]) {
      c.beginPath();
      c.arc(ox * s, -14 * s, 4 * s, 0, Math.PI * 2);
      c.fillStyle = '#ff3333';
      c.fill();
      c.beginPath();
      c.arc(ox * s, -14 * s, 1.4 * s, 0, Math.PI * 2);
      c.fillStyle = '#000';
      c.fill();
    }
    c.shadowBlur = 0;
  },

  /* lux_0b — Diamante/losango com raios (vs. lux_0a = círculo com 8 raios)
   * Forma de losango (4 pontas) com raios mais curtos e 4 estrelas decorativas. */
  lux_0b(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 28 * s;
    const g = c.createRadialGradient(0, 0, 3 * s, 0, 0, 36 * s);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.3, e.color3);
    g.addColorStop(0.7, e.color);
    g.addColorStop(1, e.color2);
    // corpo: losango / diamante (vs. círculo no _0a)
    c.beginPath();
    c.moveTo(0, -34 * s);
    c.lineTo(28 * s, 0);
    c.lineTo(0, 34 * s);
    c.lineTo(-28 * s, 0);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    // brilho facetado (linhas em X)
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.5 * s;
    c.globalAlpha = 0.6;
    c.beginPath();
    c.moveTo(0, -34 * s); c.lineTo(0, 34 * s);
    c.moveTo(-28 * s, 0); c.lineTo(28 * s, 0);
    c.stroke();
    c.globalAlpha = 1;
    // 4 estrelas pequenas orbitando (vs. 8 raios no _0a)
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + t * 0.6;
      const sx = Math.cos(ang) * 44 * s;
      const sy = Math.sin(ang) * 44 * s;
      c.globalAlpha = 0.7;
      c.beginPath();
      c.arc(sx, sy, 3 * s + Math.sin(t * 4 + i) * 1 * s, 0, Math.PI * 2);
      c.fillStyle = e.color3;
      c.fill();
    }
    c.globalAlpha = 1;
  },

  /* lux_1b — Flor de 8 pétalas (vs. lux_1a = estrela de 12 pontas com anel interno)
   * 8 pétalas arredondadas em volta de um núcleo pulsante. */
  lux_1b(c, e, s, t) {
    c.shadowColor = e.color;
    c.shadowBlur = 25 * s;
    // 8 pétalas elípticas (vs. 12 pontas afiadas no _1a)
    c.save();
    c.rotate(t * 0.25);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      c.save();
      c.rotate(ang);
      const petalG = c.createRadialGradient(0, -22 * s, 3 * s, 0, -22 * s, 18 * s);
      petalG.addColorStop(0, '#ffffff');
      petalG.addColorStop(0.4, e.color3);
      petalG.addColorStop(0.8, e.color);
      petalG.addColorStop(1, e.color2);
      c.beginPath();
      c.ellipse(0, -22 * s, 9 * s, 18 * s, 0, 0, Math.PI * 2);
      c.fillStyle = petalG;
      c.fill();
      c.restore();
    }
    c.restore();
    // núcleo central pulsante (diferente do anel interno do _1a)
    const pulse = 1 + Math.sin(t * 3) * 0.18;
    const ng = c.createRadialGradient(0, 0, 2 * s, 0, 0, 12 * s);
    ng.addColorStop(0, '#ffffff');
    ng.addColorStop(0.5, e.color3);
    ng.addColorStop(1, e.color);
    c.beginPath();
    c.arc(0, 0, 11 * s * pulse, 0, Math.PI * 2);
    c.fillStyle = ng;
    c.fill();
    // pequena cruz branca no centro
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2 * s;
    c.globalAlpha = 0.7;
    c.beginPath();
    c.moveTo(-6 * s, 0); c.lineTo(6 * s, 0);
    c.moveTo(0, -6 * s); c.lineTo(0, 6 * s);
    c.stroke();
    c.globalAlpha = 1;
  },
};

// Fallback caso a forma não exista — garante que nenhum monstro fique invisível
export function drawFallbackShape(ctx: CanvasRenderingContext2D, e: ElementInfo | FusionData, s: number, t: number): void {
  ctx.shadowColor = e.color;
  ctx.shadowBlur = 18 * s;
  const g = ctx.createRadialGradient(0, 0, 5 * s, 0, 0, 40 * s);
  g.addColorStop(0, e.color3 || e.color2);
  g.addColorStop(0.6, e.color2);
  g.addColorStop(1, e.color);
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = (32 + Math.sin(t * 3 + i) * 4) * s;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  // olhos genéricos
  for (const ox of [-10, 10]) {
    ctx.beginPath();
    ctx.arc(ox * s, -4 * s, 4 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ox * s, -3 * s, 2 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#222';
    ctx.fill();
  }
}

export function drawParticles(ctx: CanvasRenderingContext2D, el: ElementInfo | FusionData, s: number, time: number): void {
  ctx.shadowBlur = 0;
  for (let i = 0; i < 5; i++) {
    const pa = time * 0.8 + i * 1.3;
    const pr = (30 + Math.sin(pa * 0.7) * 15) * s;
    ctx.beginPath();
    ctx.arc(Math.cos(pa) * pr, Math.sin(pa * 1.3) * pr * 0.7, Math.max((1.5 + Math.sin(pa) * 0.8) * s, 0.5), 0, Math.PI * 2);
    ctx.fillStyle = el.color;
    ctx.globalAlpha = 0.25 + Math.sin(pa * 2) * 0.15;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawMonster(
  ctx: CanvasRenderingContext2D,
  m: Monster | Enemy | null,
  x: number,
  y: number,
  scale: number,
  time: number,
  opts?: { bounce?: boolean; happy?: boolean },
): void {
  if (!m) return;
  const bk = gBK(m);
  const el = gE(m as Monster);
  // ===== Task 1E: Shiny =====
  // Se o monstro for shiny, desenhamos com as cores invertidas (color/color2/color3).
  // Contornos, glow e shadowColor permanecem os mesmos do monstro base.
  // drawEl substitui `el` em todo o corpo da função.
  const isShiny = (m as Monster).shiny === true;
  const drawEl = isShiny
    ? {
        ...el,
        color: invertHue(el.color),
        color2: invertHue(el.color2),
        color3: invertHue(el.color3),
      }
    : el;
  const fn = BS[bk];
  const s = scale;
  const bounce = opts?.bounce ?? true;
  const happy = opts?.happy ?? false;
  ctx.save();
  ctx.translate(x, y);
  const bob = bounce ? Math.sin(time * 2) * 3 * s : 0;
  // pulinhos felizes
  const happyHop = happy ? Math.max(0, Math.sin(time * 6) * 8 * s) : 0;
  const br = 1 + Math.sin(time * 2.5) * 0.03 + (happy ? Math.abs(Math.sin(time * 6)) * 0.06 : 0);
  ctx.translate(0, bob - happyHop);
  ctx.scale(br, br);
  // glow
  ctx.save();
  ctx.globalAlpha = 0.12 + Math.sin(time * 3) * 0.04;
  ctx.shadowColor = drawEl.color;
  ctx.shadowBlur = 35 * s;
  ctx.beginPath();
  ctx.arc(0, 0, 48 * s, 0, Math.PI * 2);
  ctx.fillStyle = drawEl.color;
  ctx.fill();
  ctx.restore();

  if (!fn) {
    // Fallback garante forma visível mesmo se a key não existir
    drawFallbackShape(ctx, drawEl, s, time);
  } else {
    fn(ctx, drawEl, s, time);
  }

  const isU = bk.indexOf('umbra') === 0 || bk.indexOf('fx_') === 0;
  if (!isU) {
    const bl = Math.sin(time * 0.8);
    const eH = bl > 0.97 ? 1 : 6;
    ctx.shadowBlur = 0;
    let eY = -6 * s;
    let esp = 12 * s;
    if (bk.indexOf('terra_1') >= 0) {
      eY = -40 * s;
      esp = 8 * s;
    } else if (bk.indexOf('aqua_1') >= 0 || bk.indexOf('lux_1') >= 0 || bk.indexOf('lux_2') >= 0 || bk.indexOf('aqua_2') >= 0 || bk.indexOf('ventus_2') >= 0 || bk.indexOf('_3') >= 0) {
      drawParticles(ctx, drawEl, s, time);
      ctx.restore();
      // ===== Task 1E: Shiny — faíscas orbitais =====
      drawShinySparks(ctx, isShiny, x, y, scale, time);
      return;
    } else if (bk.indexOf('fx_') >= 0) {
      drawParticles(ctx, drawEl, s, time);
      ctx.restore();
      // ===== Task 1E: Shiny — faíscas orbitais =====
      drawShinySparks(ctx, isShiny, x, y, scale, time);
      return;
    } else if (bk.indexOf('ventus_1') >= 0) {
      eY = -20 * s;
      esp = 8 * s;
    } else if (bk.indexOf('ignis_1') >= 0) {
      eY = -4 * s;
      esp = 10 * s;
    }
    const eyes = [-esp, esp];
    for (const ox of eyes) {
      ctx.beginPath();
      ctx.ellipse(ox, eY, 6 * s, eH * s, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      if (eH > 2) {
        ctx.beginPath();
        ctx.arc(ox, eY + s, 3.5 * s, 0, Math.PI * 2);
        ctx.fillStyle = drawEl.color;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ox, eY + s, 1.8 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#0a0805';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ox + 1.5 * s, eY - s, 1.2 * s, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fill();
      }
    }
    if (bk.indexOf('ventus_1') < 0 && bk.indexOf('terra_1') < 0) {
      ctx.beginPath();
      ctx.arc(0, eY + 16 * s, 6 * s, 0.1, Math.PI - 0.1);
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 1.5 * s;
      ctx.stroke();
    }
  }
  drawParticles(ctx, drawEl, s, time);
  ctx.restore();
  // ===== Task 1E: Shiny — faíscas orbitais =====
  // Desenhado APÓS ctx.restore() para usar coordenadas absolutas (x,y) do canvas.
  // 6 faíscas brancas com glow dourado orbitando ao redor do monstro.
  drawShinySparks(ctx, isShiny, x, y, scale, time);
}

// ===== Task 1E: Shiny — faíscas orbitais =====
// Helper extraído de drawMonster para evitar duplicação entre os 3 caminhos de retorno
// (return early para aqua/lux/ventus-2/_3 e fx_, e caminho normal no fim da função).
// Só desenha se isShiny=true. Caso contrário é no-op (zero custo em runtime).
// 6 faíscas brancas com glow dourado (#FFD700), posicionadas em órbita pelo tempo.
function drawShinySparks(
  ctx: CanvasRenderingContext2D,
  isShiny: boolean,
  x: number,
  y: number,
  scale: number,
  time: number,
): void {
  if (!isShiny) return;
  const numSparks = 6;
  for (let i = 0; i < numSparks; i++) {
    const angle = (i / numSparks) * Math.PI * 2 + time * 0.5;
    // radius em unidades "draw-space" (30±15) — multiplicado por scale para ajustar ao tamanho
    // do monstro e por 1.5 para que a órbita fique pouco fora do corpo (~50-70px a scale=1).
    const radius = 30 + Math.sin(time * 2 + i * 1.7) * 15;
    const sx = x + Math.cos(angle) * radius * scale * 1.5;
    const sy = y + Math.sin(angle) * radius * scale * 1.5;
    // opacidade pisca com o tempo — efeito "energia mágica"
    const alpha = 0.3 + Math.abs(Math.sin(time * 3 + i * 2.1)) * 0.7;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = '#FFD700';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(sx, sy, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// PRNG determinístico (mulberry32) — usado para features per-player (árvores, estrelas).
// Helper de módulo (definido antes de drawRanchEnv) para reuso em múltiplos streams
// com salts diferentes — desacopla features (mudar uma não afeta a outra).
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let r = Math.imul(s ^ (s >>> 15), 1 | s);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// ===== Ambiente do rancho =====
// Cena de rancho detalhada: céu (dia/noite), grama texturizada, cerca de madeira,
// celeiro com telhado triangular, árvores e arbustos em segundo plano.
// Parâmetros:
//   ctx  — contexto 2D do canvas
//   w, h — largura/altura do canvas (RANCH_CANVAS_W x RANCH_CANVAS_H)
//   t    — tempo em segundos (para animações sutis)
//   d    — dia atual do jogo (gs.day); ciclo dia/noite derivado de `d % 8`
export function drawRanchEnv(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  d: number,
  weather?: 'rain' | null,
  seasonId?: string, // 'verao' | 'outono' | 'inverno' | 'primavera'
  ranchSeed?: number, // seed determinística para posições de árvores (0 = padrão)
  rainbowActive?: boolean, // Rework 0809-31: se true, desenha arco-íris no céu
): void {
  // ---- Ciclo dia/noite: dias 0-1 e 6-7 da semana de 8 dias = noite ----
  const cyclePos = (d % 8) / 8; // 0..1
  const isNight = cyclePos < 0.25 || cyclePos > 0.75;

  // ===== CÉU =====
  // Dia: gradiente do zênite (mais escuro) ao horizonte (mais claro)
  // Noite: azul-escuro profundo, com estrelas
  // Chuva: céu cinza-azulado sobrepõe o gradiente normal (diminui saturação)
  const isRaining = weather === 'rain';
  const skyTop = h * 0.65;
  const sg = ctx.createLinearGradient(0, 0, 0, skyTop);
  if (isRaining) {
    // Céu chuvoso: cinza-azulado, mais escuro à noite
    if (isNight) {
      sg.addColorStop(0, '#1a2030');
      sg.addColorStop(0.5, '#2a3040');
      sg.addColorStop(1, '#3a4050');
    } else {
      sg.addColorStop(0, '#4a5560');  // topo (cinza-escuro)
      sg.addColorStop(0.55, '#6a7580');
      sg.addColorStop(1, '#8a95a0');  // horizonte (cinza-claro)
    }
  } else if (isNight) {
    sg.addColorStop(0, '#0a0e2a');
    sg.addColorStop(0.5, '#141a3e');
    sg.addColorStop(1, '#1f2350');
  } else {
    // dia — claro no horizonte, mais escuro no topo
    sg.addColorStop(0, '#3a6fae');  // topo (zênite)
    sg.addColorStop(0.55, '#6aa0d4');
    sg.addColorStop(1, '#b9d8ee');  // horizonte (base do céu)
  }
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, w, skyTop);

  // ===== CORPOS CELESTES =====
  // Sol/Lua em posição que varia por dia (sempre no quadrante superior do céu)
  const cx = w * (0.2 + ((d * 0.137) % 0.6)); // varia por dia, faixa 0.2-0.8
  const cy = skyTop * (0.15 + ((d * 0.083) % 0.25)); // varia por dia, sempre no alto do céu
  if (isNight) {
    // Lua com glow prateado
    ctx.save();
    ctx.shadowColor = 'rgba(220,230,255,0.8)';
    ctx.shadowBlur = 28;
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fillStyle = '#e8e8f5';
    ctx.fill();
    ctx.restore();
    // crateras sutis
    ctx.fillStyle = 'rgba(150,160,200,0.5)';
    ctx.beginPath(); ctx.arc(cx - 4, cy - 3, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 5, cy + 2, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx - 1, cy + 5, 2, 0, Math.PI * 2); ctx.fill();

    // Estrelas — constelações ÚNICAS POR JOGADOR (stream PRNG com salt por feature).
    // Cada rancho tem seu próprio céu noturno, derivado da seed da conta.
    // (Antes: hash Math.sin fixo por índice = mesmo céu para todos os jogadores.)
    // Salt 'STAR' (0x57415254) desacopla do stream de árvores — mudar um não afeta o outro.
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'transparent';
    const starRng = mulberry32(((ranchSeed || 0x5141) ^ 0x57415254) >>> 0 || 0x5141);
    const starCount = 80;
    for (let i = 0; i < starCount; i++) {
      // Posição: cobre todo o céu (0..w, 0..skyTop), com leve viés para o topo (céu mais denso em cima).
      const sx = starRng() * w;
      const sy = starRng() * skyTop * 0.92 + skyTop * 0.04;
      // Tamanho variado: maioria pequena (1px), algumas médias (1.5-2px), raras grandes (2.5px).
      const sizeRoll = starRng();
      const r = sizeRoll > 0.92 ? 2.5 : sizeRoll > 0.7 ? 1.6 : 1.0;
      // Twinkle: opacidade varia suavemente, com fase única por estrela.
      const tw = 0.5 + 0.5 * Math.sin(t * 1.2 + i * 0.7);
      const opacity = (0.45 + 0.55 * tw) * (sizeRoll > 0.92 ? 1 : sizeRoll > 0.7 ? 0.9 : 0.7);
      // Cor: maioria branca, algumas amarelas quentes (raras azuladas).
      const colorRoll = starRng();
      const color = colorRoll > 0.85 ? '255,250,210' : colorRoll > 0.7 ? '210,225,255' : '255,255,255';
      ctx.fillStyle = `rgba(${color},${opacity})`;
      // Estrelas maiores têm glow (cruz de brilho).
      if (r >= 1.6) {
        ctx.save();
        ctx.shadowColor = `rgba(${color},${opacity * 0.8})`;
        ctx.shadowBlur = r * 3;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
        // Cruz de brilho para as maiores (estilo "estrela cintilante").
        if (r >= 2.5) {
          ctx.strokeStyle = `rgba(${color},${opacity * 0.4})`;
          ctx.lineWidth = 0.5;
          ctx.beginPath();
          ctx.moveTo(sx - r * 2.5, sy);
          ctx.lineTo(sx + r * 2.5, sy);
          ctx.moveTo(sx, sy - r * 2.5);
          ctx.lineTo(sx, sy + r * 2.5);
          ctx.stroke();
        }
        ctx.restore();
      } else {
        // Estrelas pequenas: ponto simples.
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  } else {
    // Sol com glow dourado.
    // Em dias de chuva SEM arco-íris: sol escondido (nuvens cobrem) — comportamento original.
    // Em dias de chuva COM arco-íris: sol VISÍVEL no lado oposto ao arco-íris (física correta:
    // o arco-íris requer sol atrás do observador e chuva à frente; o sol aparece pálido entre
    // nuvens, sem o glow intenso de um dia limpo).
    // Correção 0809-37: antes o sol sumia totalmente na chuva, deixando o arco-íris sem fonte
    // de luz visível — parecia flutuar sem sentido.
    const showSunInRain = isRaining && rainbowActive;
    if (!isRaining || showSunInRain) {
      ctx.save();
      if (showSunInRain) {
        // Sol pálido entre nuvens — sem glow intenso, menor, mais amarelado
        // Posicionado no canto ESQUERDO (oposto ao arco-íris que está à direita)
        const sunX = w * 0.08;
        const sunY = skyTop * 0.25;
        ctx.shadowColor = 'rgba(255,220,120,0.4)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 16, 0, Math.PI * 2);
        ctx.fillStyle = '#ffe8a8';
        ctx.globalAlpha = 0.75;
        ctx.fill();
      } else {
        // Sol normal de dia limpo — glow dourado intenso
        ctx.shadowColor = 'rgba(255,220,120,0.9)';
        ctx.shadowBlur = 35;
        ctx.beginPath();
        ctx.arc(cx, cy, 22, 0, Math.PI * 2);
        ctx.fillStyle = '#ffe066';
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // ===== NUVENS (dia OU chuva) =====
  // Chuva: nuvens sempre visíveis (mesmo à noite), mais escuras e densas.
  if (!isNight || isRaining) {
    const cloudY = skyTop * 0.28;
    const drawCloud = (x: number, y: number, s: number) => {
      // Chuva: nuvens cinza-escuras; dia: brancas.
      ctx.fillStyle = isRaining ? 'rgba(60,65,75,0.92)' : 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(x, y, 14 * s, 0, Math.PI * 2);
      ctx.arc(x + 14 * s, y - 4 * s, 18 * s, 0, Math.PI * 2);
      ctx.arc(x + 30 * s, y, 14 * s, 0, Math.PI * 2);
      ctx.arc(x + 18 * s, y + 6 * s, 12 * s, 0, Math.PI * 2);
      ctx.fill();
    };
    // três nuvens, movimento lento; chuva move mais rápido (vento)
    const speed = isRaining ? 12 : 6;
    const off = (t * speed) % (w + 200);
    drawCloud(((w * 0.2 + off) % (w + 200)) - 100, cloudY, 1.0);
    drawCloud(((w * 0.55 + off * 0.6) % (w + 200)) - 100, cloudY + 18, 0.8);
    drawCloud(((w * 0.85 + off * 0.3) % (w + 200)) - 100, cloudY - 8, 0.7);
    // Nuvem extra em chuva (cobertura mais densa)
    if (isRaining) {
      drawCloud(((w * 0.4 + off * 0.4) % (w + 200)) - 100, cloudY + 28, 1.1);
    }
  }

  // ===== COLINAS DISTANTES (silhueta) — variação por estação =====
  // Outono: colinas em tons amarronzados/âmbar (não verdes)
  const hillColor = seasonId === 'outono'
    ? (isNight ? '#3a2418' : '#9a7a4a')
    : (isNight ? '#1a2a1f' : '#7aa860');
  ctx.fillStyle = hillColor;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.62);
  for (let x = 0; x <= w; x += 20) {
    const yy = h * 0.6 - Math.sin(x * 0.004) * 22 - Math.sin(x * 0.013 + 1) * 12;
    ctx.lineTo(x, yy);
  }
  ctx.lineTo(w, h * 0.62);
  ctx.lineTo(0, h * 0.62);
  ctx.fill();

  // ===== ARCO-ÍRIS (Rework 0809-31, Correção 0809-36) =====
  // Desenhado AQUI (após as colinas distantes, ANTES das árvores/grama/celeiro/etc) para
  // que fique ATRÁS de tudo no rancho, só visível acima da linha das colinas.
  // Antes estava no final do bloco de chuva (overlay) — aparecia na frente de tudo.
  // Arco duplo: arco primário (7 cores, mais intenso) + arco secundário (invertido, sutil).
  // Centro posicionado ABAIXO do horizonte (fora da tela) para só a parte superior do arco
  // ser visível, criando o efeito natural de arco-íris cujas extremidades tocam o horizonte.
  if (rainbowActive) {
    const horizonY = h * 0.54;      // linha do horizonte (onde as colinas distantes começam)
    const cx = w * 0.95;            // centro X deslocado para a direita (arco sai da borda)
    const cy = horizonY + w * 0.18; // centro ABAIXO do horizonte — só a parte de cima é visível
    const baseR = w * 0.42;         // raio bem maior — extremidades tocam o horizonte
    // Sutil pulsação de opacidade (o arco-íris "respira" levemente)
    const pulse = 0.85 + 0.15 * Math.sin(t * 0.5);
    // Arco primário — 7 faixas concêntricas (vermelho → violeta)
    const colors = ['#ff0000', '#ff7f00', '#ffff00', '#00ff00', '#0000ff', '#4b0082', '#9400d3'];
    ctx.save();
    ctx.lineWidth = 4;
    for (let bi = 0; bi < colors.length; bi++) {
      ctx.strokeStyle = colors[bi];
      ctx.globalAlpha = (0.55 - bi * 0.04) * pulse;
      ctx.beginPath();
      // Semi-arco superior (π a 2π) — extremidades tocam o horizonte pois cy = horizonY + offset.
      ctx.arc(cx, cy, baseR + bi * 4, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    // Arco secundário (acima do primário, mais largo e sutil — arco supérfluo real)
    // Cores invertidas (vermelho fora, violeta dentro) — característica do arco-íris secundário.
    for (let bi = 0; bi < colors.length; bi++) {
      ctx.strokeStyle = colors[colors.length - 1 - bi];
      ctx.globalAlpha = (0.25 - bi * 0.025) * pulse;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR + 32 + bi * 3, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ===== ÁRVORES DE FUNDO (variação por estação) =====
  // Verão: copa verde cheia (igual ao original)
  // Primavera: copa verde com flores rosa/brancas nos galhos
  // Outono: copa laranja/amarela com folhas caindo
  // Inverno: árvores sem folhas (apenas tronco + galhos), neve no topo
  // Trees: [tx (x), tyPct (0..1 — menor = mais ao fundo, maior = mais perto), ts (escala)]
  // Posições geradas por PRNG a partir da seed do rancho (cada jogador tem árvores únicas).
  // Seed 0 = posições padrão (para usuários não logados).
  // mulberry32 é helper de módulo (promovido acima) — reusado com salt por feature.
  // v0.40: Árvores 60% maiores para maior detalhe visual (copa em 3 camadas mais visível).
  const TREE_SIZE_MULT = 1.6;
  const seed = ranchSeed || 0;
  const rng = mulberry32(seed > 0 ? seed : 12345);
  // v0.40.11: trees carrega `depth` (0 longe → 1 perto) para névoa atmosférica.
  const trees: Array<[number, number, number, number]> = [];
  // Número de árvores varia por seed do jogador (5-9) — floresta única por conta
  const treeCount = 5 + Math.floor(rng() * 5);
  for (let i = 0; i < treeCount; i++) {
    const x = 30 + rng() * 610;        // 30-640 (evita celeiro em w*0.78+)
    // yPct sempre >= horizonte (0.62), descendo para o campo (nunca acima, no céu)
    const yPct = 0.60 + rng() * 0.20;   // 0.60-0.80 (do horizonte ao campo do rancho)
    // Escala correlacionada com profundidade (mais perto = maior) + jitter aleatório
    const depth = (yPct - 0.60) / 0.20; // 0 (longe) a 1 (perto)
    const scale = (0.60 + depth * 0.50 + rng() * 0.20) * TREE_SIZE_MULT; // 0.60-1.30 * 1.75
    trees.push([Math.floor(x), yPct, scale, depth]);
  }
  // Ordena por Y (mais ao fundo primeiro — desenha de trás para frente)
  trees.sort((a, b) => a[1] - b[1]);
  // Cores da copa por estação
  const seasonLeaf = {
    verao:    { base: isNight ? '#152418' : '#3d6e2e', hi: isNight ? '#1d3a22' : '#4f8a3a', shadow: isNight ? '#0a160c' : '#1a3a14' },
    primavera:{ base: isNight ? '#1a2e1a' : '#4a8a3a', hi: isNight ? '#244a24' : '#5fa045', shadow: isNight ? '#0d1a0d' : '#1a4a1a' },
    outono:   { base: isNight ? '#3a2418' : '#c87a2e', hi: isNight ? '#4a3018' : '#e8a040', shadow: isNight ? '#1e1408' : '#8a4a14' },
    inverno:  { base: isNight ? '#2a2a2a' : '#6a6a6a', hi: isNight ? '#3a3a3a' : '#8a8a8a', shadow: isNight ? '#1a1a1a' : '#4a4a4a' },
  };
  const sLeaf = seasonLeaf[seasonId as keyof typeof seasonLeaf] || seasonLeaf.verao;
  // ===== [Tree drawing moved to AFTER grass block — trunks visíveis no campo] =====
  // (Antes as árvores eram desenhadas antes da grama, então o tronco abaixo do
  //  horizonte ficava escondido. Agora árvores descem para o campo com profundidade.)

  // ===== Verão: pássaros voando entre as árvores (ocasionais, não sempre) =====
  // Aparecem em ciclos: visíveis por ~8s, ausentes por ~6s, repetindo.
  if (seasonId === 'verao') {
    const birdCycle = (t % 14); // ciclo de 14s
    const birdsVisible = birdCycle < 8; // visíveis nos primeiros 8s
    if (birdsVisible) {
      const birdProgress = birdCycle / 8; // 0..1 progresso do voo
      for (let bi = 0; bi < 3; bi++) {
        // Cada pássaro voa em trajetória senoidal da direita para esquerda
        const startX = w + 30;
        const endX = -30;
        const bx = startX + (endX - startX) * birdProgress + bi * 60;
        const by = h * 0.18 + Math.sin(birdProgress * Math.PI * 3 + bi * 1.5) * 12 + bi * 15;
        const wingFlap = Math.sin(t * 12 + bi * 2); // batida de asas rápida
        // corpo do pássaro (ponto escuro)
        ctx.fillStyle = isNight ? '#1a1a2a' : '#2a2a3a';
        ctx.beginPath();
        ctx.arc(bx, by, 2 * 1.0, 0, Math.PI * 2);
        ctx.fill();
        // asas (V invertido que bate)
        ctx.strokeStyle = isNight ? '#1a1a2a' : '#2a2a3a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(bx - 5, by + wingFlap * 1.5);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx + 5, by + wingFlap * 1.5);
        ctx.stroke();
      }
    }
  }

  // ===== CAMPO DE GRAMA (textura com múltiplos tons — variação por estação) =====
  // Base — gradiente
  const gg = ctx.createLinearGradient(0, h * 0.62, 0, h);
  if (seasonId === 'inverno') {
    // Inverno: campo com neve (branco/azulado)
    if (isNight) {
      gg.addColorStop(0, '#3a4a5a');
      gg.addColorStop(0.5, '#2a3a4a');
      gg.addColorStop(1, '#1a2a3a');
    } else {
      gg.addColorStop(0, '#e8f0f5');
      gg.addColorStop(0.5, '#d8e4ed');
      gg.addColorStop(1, '#c0d0dc');
    }
  } else if (seasonId === 'outono') {
    // Outono: campo amarelado/secos
    if (isNight) {
      gg.addColorStop(0, '#3a3018');
      gg.addColorStop(0.5, '#2a2410');
      gg.addColorStop(1, '#1a1808');
    } else {
      gg.addColorStop(0, '#c8a850');
      gg.addColorStop(0.5, '#b89840');
      gg.addColorStop(1, '#9a8030');
    }
  } else if (isNight) {
    gg.addColorStop(0, '#1d3a1a');
    gg.addColorStop(0.5, '#152815');
    gg.addColorStop(1, '#0d1a0d');
  } else {
    gg.addColorStop(0, '#6aa840');
    gg.addColorStop(0.5, '#5a9434');
    gg.addColorStop(1, '#3f7026');
  }
  ctx.fillStyle = gg;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);

  // Primavera: flores espalhadas pelo campo (pequenos pontos coloridos)
  if (seasonId === 'primavera' && !isNight) {
    const fieldFlowerColors = ['#ffb6c1', '#ffd700', '#ff69b4', '#ffffff', '#ff8c00'];
    for (let i = 0; i < 30; i++) {
      const fx = ((i * 53.7 + 17) % w);
      const fy = h * 0.66 + ((i * 29.3) % (h * 0.3));
      ctx.fillStyle = fieldFlowerColors[i % 5];
      ctx.beginPath();
      ctx.arc(fx, fy, 1.8 + (i % 3) * 0.5, 0, Math.PI * 2);
      ctx.fill();
      // centro amarelo
      ctx.fillStyle = '#fffacd';
      ctx.beginPath();
      ctx.arc(fx, fy, 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Manchas de grama mais escuras (textura) — outono usa tons amarronzados
  const patchDark = seasonId === 'outono'
    ? (isNight ? 'rgba(50,30,10,0.55)' : 'rgba(120,80,30,0.45)')
    : (isNight ? 'rgba(20,40,20,0.5)' : 'rgba(50,90,30,0.45)');
  ctx.fillStyle = patchDark;
  for (let i = 0; i < 14; i++) {
    const px = ((i * 67.3 + 13) % w);
    const py = h * 0.66 + ((i * 31.7) % (h * 0.3));
    ctx.beginPath();
    ctx.ellipse(px, py, 22 + (i % 3) * 6, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Manchas mais claras (textura) — outono usa tons âmbar
  const patchLight = seasonId === 'outono'
    ? (isNight ? 'rgba(80,60,25,0.45)' : 'rgba(180,140,60,0.4)')
    : (isNight ? 'rgba(40,70,40,0.4)' : 'rgba(120,170,70,0.4)');
  ctx.fillStyle = patchLight;
  for (let i = 0; i < 12; i++) {
    const px = ((i * 91.7 + 41) % w);
    const py = h * 0.7 + ((i * 23.1) % (h * 0.25));
    ctx.beginPath();
    ctx.ellipse(px, py, 18 + (i % 4) * 5, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tufos de grama individuais (animados levemente com t) — outono: grama seca amarelada
  const bladeColor = seasonId === 'outono'
    ? (isNight ? '#4a3a15' : '#8a7030')
    : (isNight ? '#2a5a2a' : '#5a9a3a');
  ctx.strokeStyle = bladeColor;
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 60; i++) {
    const bx = (i * 14.5 + 7) % w;
    const by = h * 0.78 + ((i * 11.3) % (h * 0.18));
    const sway = Math.sin(t * 1.5 + i * 0.4) * 2;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + sway, by - 6, bx + sway * 1.5, by - 10);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx - 3, by);
    ctx.quadraticCurveTo(bx - 4 + sway, by - 5, bx - 5 + sway, by - 8);
    ctx.stroke();
  }

  // ===== ÁRVORES (desenhadas APÓS a grama — troncos visíveis no campo) =====
  // yPct 0.60-0.80: árvores descendem do horizonte para o campo (profundidade real).
  // Ordenadas por Y (trás p/ frente): árvores ao fundo primeiro, da frente por último.
  // Clamp trunkBottom = max(ty+4*ts, groundY) garante que árvores ao fundo (yPct≈0.60)
  // tenham o tronco terminando no horizonte, enquanto as da frente estendem ao campo.
  //
  // v0.40.11 — 6 melhorias visuais de alto impacto:
  //   (1) Copas com silhuetas recortadas (drawPuff — polígonos radiais com dentes
  //       suaves) em vez de elipses geométricas + aquarela na primavera/outono.
  //   (2) Sombra de contato no chão (âncora espacial imediata).
  //   (3) Curvatura real do tronco (eixo central curvo com lean, não só wobble).
  //   (4) Galhos com afilamento (taper) e bifurcação simples.
  //   (5) Profundidade atmosférica (névoa nas árvores ao fundo, via globalAlpha).
  //   (6) Brisa contínua sutil em todas as estações + pétalas caindo na primavera.

  // Helper: desenha uma "almofada" recortada (silhueta ilustrada, não elipse).
  // Polígono radial com dentes suaves alternados — dá aspecto de nuvem orgânica.
  // teeth = nº de vértices; jag = intensidade do dente (0.08-0.12 = sutil).
  const drawPuff = (
    cx: number, cy: number, rx: number, ry: number,
    teeth: number, hashFn: (n: number) => number, jag: number, seedOff: number,
  ) => {
    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      const hv = hashFn(seedOff + i);
      // alterna "dente" de folha para dar silhueta ilustrada sem exagero
      const toothMod = 1 + (i % 2 === 0 ? jag : -jag * 0.5) * (0.5 + hv * 0.5);
      const px = cx + Math.cos(a) * rx * toothMod;
      const py = cy + Math.sin(a) * ry * toothMod;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  };

  for (const [tx, tyPct, ts, depth] of trees) {
    const ty = h * tyPct;
    const groundY = h * 0.62; // linha do horizonte (onde a grama começa)
    const trunkBottom = Math.max(ty + 4 * ts, groundY);
    const trunkTop = ty - 22 * ts;
    const trunkH = trunkBottom - trunkTop;
    const baseW = 10 * ts;
    const topW = 5 * ts;
    const trunkHash = (i: number) => ((tx * (i * 3.7 + 1) + i * 2.1) % 1 + 1) % 1;

    // (5) Profundidade atmosférica: árvores ao fundo (depth < 0.35) ganham névoa —
    //     levemente translúcidas, reforçando paisagem profunda sem camadas extras.
    //     globalAlpha varia de 0.62 (longe) a 1.0 (perto); restaurado no fim do loop.
    const fogAlpha = depth < 0.35 ? 0.62 + depth * 1.1 : 1;
    ctx.save();
    ctx.globalAlpha = fogAlpha;

    // (2) Sombra de contato no chão — elipse achatada escura translúcida em
    //     (tx, trunkBottom). Desenhada ANTES do tronco — prende a árvore ao
    //     gramado instantaneamente, especialmente nas árvores mais próximas.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(tx, trunkBottom + 3, baseW * 1.05, baseW * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();

    // Helper: largura do tronco em uma altura f (0=topo, 1=base)
    const trunkWidthAt = (f: number) => topW + (baseW - topW) * f;

    // (3) Curvatura real do tronco: o eixo central se desloca com uma curva suave
    //     (Math.sin(f * Math.PI) * lean * ts), inclinando a árvore como se
    //     crescida torta ou soprada. lean é determinístico por árvore (direção
    //     aleatória). Nos extremos (f=0 topo, f=1 base) o deslocamento é ~0.
    const lean = (trunkHash(77) - 0.5) * 2 * 1.8; // ±1.8 * ts
    const leanAt = (f: number) => Math.sin(f * Math.PI) * lean * ts;

    // v0.40.5: Raízes = alargamento triangular da base (não elipses!)
    // O tronco alarga na base em formato de "flare" — como árvores reais.
    // Desenhado como parte do path do tronco, não como formas separadas.
    const rootFlareW = baseW * 1.5; // base alargada
    const flareH = 6 * ts; // altura do flare

    // Pontos da borda esquerda e direita (com flare na base + curvatura do eixo)
    const leftPts: [number, number][] = [];
    const rightPts: [number, number][] = [];
    const segCount = 6;
    for (let si = 0; si <= segCount; si++) {
      const f = si / segCount; // 0 (topo) a 1 (base)
      const y = trunkTop + f * trunkH;
      let w: number;
      if (f > 0.8) {
        // Últimos 20%: alargamento (flare) das raízes
        const flareF = (f - 0.8) / 0.2; // 0 a 1
        w = trunkWidthAt(0.8) + (rootFlareW - trunkWidthAt(0.8)) * flareF;
      } else {
        w = trunkWidthAt(f);
      }
      const wobble = (trunkHash(si * 2) - 0.5) * 2 * ts;
      const cxOff = leanAt(f); // deslocamento do eixo (curvatura real)
      leftPts.push([tx - w / 2 + wobble + cxOff, y]);
      rightPts.push([tx + w / 2 + wobble + cxOff, y]);
    }

    // Tronco principal com gradiente (mais escuro embaixo, mais claro no topo)
    const trunkGrad = ctx.createLinearGradient(0, trunkTop, 0, trunkBottom);
    trunkGrad.addColorStop(0, isNight ? '#3a2a1a' : '#6a4a2a');
    trunkGrad.addColorStop(0.5, isNight ? '#2a1f15' : '#5a3a20');
    trunkGrad.addColorStop(1, isNight ? '#1a120a' : '#4a2e18');
    ctx.fillStyle = trunkGrad;
    ctx.beginPath();
    ctx.moveTo(leftPts[0][0], leftPts[0][1]);
    for (let si = 1; si < leftPts.length; si++) {
      ctx.lineTo(leftPts[si][0], leftPts[si][1]);
    }
    for (let si = rightPts.length - 1; si >= 0; si--) {
      ctx.lineTo(rightPts[si][0], rightPts[si][1]);
    }
    ctx.closePath();
    ctx.fill();

    // Sulcos de casca — DENTRO do tronco (clampados pela largura em cada altura).
    // v0.40.11: deslocados pelo lean no meio (acompanham a curvatura do eixo).
    ctx.strokeStyle = isNight ? 'rgba(10,5,2,0.7)' : 'rgba(35,20,8,0.6)';
    ctx.lineWidth = 0.7 * ts;
    const grooveCount = 3;
    for (let bi = 0; bi < grooveCount; bi++) {
      const t01 = (bi + 0.5) / grooveCount; // 0.17, 0.5, 0.83
      // Posição X no topo, meio e base (dentro do tronco + curvatura lean)
      const xTop = tx + (t01 - 0.5) * topW * 0.7 + leanAt(0);
      const xMid = tx + (t01 - 0.5) * trunkWidthAt(0.5) * 0.7 + leanAt(0.5);
      const xBot = tx + (t01 - 0.5) * baseW * 0.7 + leanAt(1);
      ctx.beginPath();
      ctx.moveTo(xBot + (trunkHash(bi * 3) - 0.5) * 1.5, trunkBottom - 2 * ts);
      ctx.quadraticCurveTo(
        xMid + (trunkHash(bi * 3 + 1) - 0.5) * 2,
        trunkTop + trunkH * 0.5,
        xTop + (trunkHash(bi * 3 + 2) - 0.5) * 1.5,
        trunkTop + 4 * ts,
      );
      ctx.stroke();
    }

    // Galhos curtos saindo do topo (contidos, não sobem pro ar).
    // v0.40.11: galhos acompanham o lean (saem do topo deslocado) + afilamento
    //   (taper): segundo segmento da bifurcação usa lineWidth * 0.65.
    ctx.strokeStyle = isNight ? '#2a1f15' : '#4a2e18';
    ctx.lineCap = 'round';
    const branchCount = 2;
    for (let bri = 0; bri < branchCount; bri++) {
      const side = bri === 0 ? -1 : 1;
      const angle = -Math.PI / 2 + side * (0.6 + trunkHash(bri + 110) * 0.3);
      const bLen = (5 + trunkHash(bri + 120) * 4) * ts; // curtos (5-9)
      const startX = tx + side * topW * 0.3 + leanAt(0);
      const startY = trunkTop + 2 * ts;
      const endX = startX + Math.cos(angle) * bLen;
      const endY = startY + Math.sin(angle) * bLen;
      ctx.lineWidth = 1.5 * ts;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(
        (startX + endX) / 2 + side * 2,
        (startY + endY) / 2,
        endX, endY,
      );
      ctx.stroke();
      // (4) Bifurcação simples: 1 ramo curto saindo do meio, espessura reduzida.
      if (trunkHash(bri + 130) > 0.4) {
        const mid = 0.55 + trunkHash(bri + 131) * 0.2;
        const fx = startX + (endX - startX) * mid;
        const fy = startY + (endY - startY) * mid;
        const fa = angle + side * (0.4 + trunkHash(bri + 132) * 0.3);
        const fl = bLen * (0.4 + trunkHash(bri + 133) * 0.2);
        const feX = fx + Math.cos(fa) * fl;
        const feY = fy + Math.sin(fa) * fl;
        ctx.lineWidth = 1.5 * ts * 0.65;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.quadraticCurveTo((fx + feX) / 2 + side * 1.5, (fy + feY) / 2, feX, feY);
        ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';
    // Inverno: árvores sem folhas — apenas tronco + galhos + neve no topo.
    // v0.40.11: galhos com afilamento (taper) e bifurcação + lean + restore da névoa.
    if (seasonId === 'inverno') {
      // galhos (linhas escuras saindo do topo do tronco cônico) — mais galhos para inverno
      ctx.strokeStyle = isNight ? '#2a1f15' : '#4a2f18';
      ctx.lineCap = 'round';
      const winterBranches = 4;
      for (let wbi = 0; wbi < winterBranches; wbi++) {
        const side = wbi % 2 === 0 ? -1 : 1;
        const angle = -Math.PI / 2 + side * (0.35 + trunkHash(wbi + 300) * 0.5);
        const bLen = (14 + trunkHash(wbi + 310) * 10) * ts;
        const startX = tx + side * topW * 0.2 + leanAt(0);
        const startY = trunkTop - wbi * 4 * ts;
        const endX = startX + Math.cos(angle) * bLen;
        const endY = startY + Math.sin(angle) * bLen;
        // galho principal (espessura cheia)
        ctx.lineWidth = 2 * ts;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.quadraticCurveTo(
          (startX + endX) / 2 + side * 3,
          (startY + endY) / 2,
          endX, endY,
        );
        ctx.stroke();
        // (4) Bifurcação: 1 ramo curto saindo do meio/ponta, espessura reduzida (taper)
        if (trunkHash(wbi + 320) > 0.4) {
          const forkMid = 0.55 + trunkHash(wbi + 330) * 0.2;
          const fx = startX + (endX - startX) * forkMid;
          const fy = startY + (endY - startY) * forkMid;
          const forkAngle = angle + side * (0.4 + trunkHash(wbi + 340) * 0.3);
          const forkLen = bLen * (0.35 + trunkHash(wbi + 350) * 0.2);
          const feX = fx + Math.cos(forkAngle) * forkLen;
          const feY = fy + Math.sin(forkAngle) * forkLen;
          ctx.lineWidth = 2 * ts * 0.65;
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.quadraticCurveTo(
            (fx + feX) / 2 + side * 2,
            (fy + feY) / 2,
            feX, feY,
          );
          ctx.stroke();
        }
        // neve nos galhos (no fim de cada galho)
        ctx.fillStyle = isNight ? 'rgba(200,210,230,0.5)' : 'rgba(245,250,255,0.8)';
        ctx.beginPath();
        ctx.ellipse(endX, endY, 3.5 * ts, 2 * ts, angle + Math.PI / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineCap = 'butt';
      // neve acumulada no topo do tronco (deslocada pelo lean)
      ctx.fillStyle = isNight ? 'rgba(200,210,230,0.6)' : 'rgba(245,250,255,0.85)';
      ctx.beginPath();
      ctx.ellipse(tx + leanAt(0), trunkTop + 2 * ts, 9 * ts, 3.5 * ts, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore(); // (5) fim da névoa/profundidade
      continue;
    }
    // v0.40.7: COPA em CAMADAS horizontais (estilo shutterstock/magnific)
    // A copa é formada por 2-5 camadas horizontais empilhadas (5 é raro), cada uma um
    // "tufo achatado" com deslocamento horizontal entre camadas.
    // v0.40.11: cada camada agora é um drawPuff (silhueta recortada, não elipse) +
    //   (6) brisa contínua sutil em TODAS as estações (amplitude 0.6*ts, exceto
    //   inverno que é rígido — já tratado no continue acima).
    const breeze = Math.sin(t * 0.7 + tx * 0.01) * 0.6 * ts;
    ctx.save();
    ctx.translate(breeze, 0);
    // v0.40.8: Copas desceram (canopyY mais perto do tronco) para não ter "tronco vazio"
    const canopyY = ty - 32 * ts;

    // Hash determinístico por (tx, index)
    const hash = (i: number) => {
      const v = ((tx * (i * 2.718 + 1) + i * 4.2) % 1 + 1) % 1;
      return v;
    };

    // v0.40.8: 2-5 camadas (5 é raro — 10% de chance)
    const roll = hash(88);
    const layerCount = roll < 0.35 ? 2 : roll < 0.75 ? 3 : roll < 0.95 ? 4 : 5;
    const layers: { y: number; rx: number; ry: number; cx: number }[] = [];
    // Deslocamento horizontal entre camadas (oscila levemente — árvore orgânica)
    for (let li = 0; li < layerCount; li++) {
      const f = li / Math.max(1, layerCount - 1); // 0 (base) a 1 (topo)
      // Camada inferior = mais larga; superior = mais estreita
      const rx = (22 - f * 8 + hash(li * 3) * 4) * ts;
      const ry = (10 - f * 2 + hash(li * 3 + 1) * 2) * ts;
      // Cada camada sobe 11px, com deslocamento horizontal alternado (±5px por seed)
      const cxOffset = Math.sin(li * 1.5 + hash(li * 3 + 3) * Math.PI) * 5 * ts;
      const y = canopyY - li * 11 * ts;
      layers.push({ y, rx, ry, cx: tx + cxOffset });
    }

    // v0.40.11: Galhos expostos por baixo das copas — REDUZIDOS (1-2 bem curtos)
    //   para não poluir; ficam escondidos atrás do passe de sombra da copa.
    //   Acompanham o lean + afilamento (taper) na bifurcação.
    ctx.strokeStyle = isNight ? '#2a1f15' : '#4a2f18';
    ctx.lineCap = 'round';
    const bareBranches = 1 + (trunkHash(55) > 0.5 ? 1 : 0); // 1 ou 2
    for (let bri = 0; bri < bareBranches; bri++) {
      const side = bri % 2 === 0 ? -1 : 1;
      const angle = -Math.PI / 2 + side * (0.5 + trunkHash(bri + 200) * 0.4);
      const bLen = (6 + trunkHash(bri + 210) * 4) * ts; // curtos (6-10)
      const startX = tx + side * topW * 0.2 + leanAt(0);
      const startY = trunkTop - 2 * ts;
      const endX = startX + Math.cos(angle) * bLen;
      const endY = startY + Math.sin(angle) * bLen;
      ctx.lineWidth = 2 * ts;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(
        (startX + endX) / 2 + side * 3,
        (startY + endY) / 2,
        endX, endY,
      );
      ctx.stroke();
    }
    ctx.lineCap = 'butt';

    // (1) COPA com silhuetas recortadas (drawPuff — polígonos radiais com dentes).
    //     teeth/jag determinísticos por árvore (variação orgânica entre copas).
    const teeth = 16 + Math.floor(hash(99) * 9); // 16-24 vértices
    const jag = 0.11 + hash(100) * 0.05;          // 0.11-0.16 (sutil mas visível)

    // CAMADA 1: Sombra — almofadas maiores e mais baixas (recorte escuro por baixo)
    ctx.fillStyle = sLeaf.shadow;
    for (let li = 0; li < layers.length; li++) {
      const l = layers[li];
      drawPuff(l.cx + 1, l.y + 3 * ts, l.rx * 1.06, l.ry * 1.05, teeth, hash, jag, 200 + li);
    }

    // CAMADA 2: Cor base — almofadas principais (silhueta recortada)
    ctx.fillStyle = sLeaf.base;
    for (let li = 0; li < layers.length; li++) {
      const l = layers[li];
      drawPuff(l.cx, l.y, l.rx, l.ry, teeth, hash, jag, 300 + li);
    }

    // CAMADA 3: Realce — almofadas deslocadas para cima/frente (volume de luz no topo)
    if (!isNight) {
      ctx.fillStyle = sLeaf.hi;
      for (let li = 0; li < layers.length; li++) {
        const l = layers[li];
        drawPuff(l.cx - 1, l.y - l.ry * 0.25, l.rx * 0.82, l.ry * 0.72, teeth, hash, jag, 400 + li);
      }
    }

    // (1b) Aspecto de aquarela: na primavera/outono, variar levemente a cor de
    //   1-2 lóbulos — re-desenha puffs pequenos com sLeaf.hi sobre a base em
    //   posições determinísticas. Dá aspecto ilustrado/aquarela sem inflar código.
    if ((seasonId === 'primavera' || seasonId === 'outono') && !isNight) {
      ctx.fillStyle = sLeaf.hi;
      const aqCount = 1 + Math.floor(hash(111) * 2); // 1-2 lóbulos de destaque
      for (let ai = 0; ai < aqCount; ai++) {
        const l = layers[Math.floor(hash(112 + ai) * layers.length) % layers.length];
        const px = l.cx + (hash(113 + ai) - 0.5) * l.rx * 0.6;
        const py = l.y + (hash(114 + ai) - 0.5) * l.ry * 0.5;
        drawPuff(px, py, l.rx * 0.45, l.ry * 0.45, teeth, hash, jag * 1.3, 500 + ai);
      }
    }
    // Verão: frutas/baginhas vermelhas nas camadas (colheita de verão)
    // v0.40.9: Distribuição UNIFORME ao redor de cada camada — ângulo base
    //   evenly-spaced (fi/total * 2π) + jitter determinístico, e raio variado
    //   (0.3–0.8 do rx). Antes, o hash puro de ângulos podia concentrar todos os
    //   frutos no mesmo quadrante para certas sementes (anomalia observada:
    //   frutos agrupados num lado só, "colados" na borda da copa).
    if (seasonId === 'verao') {
      const fruitColors = ['#e74c3c', '#ff6347', '#c0392b'];
      const FRUIT_COUNT = 6;
      for (let fi = 0; fi < FRUIT_COUNT; fi++) {
        const layer = layers[fi % layers.length];
        const fa = (fi / FRUIT_COUNT) * Math.PI * 2 + hash(fi * 5 + 31) * 0.8;
        const fr = layer.rx * (0.3 + hash(fi * 5 + 37) * 0.5);
        const fx = layer.cx + Math.cos(fa) * fr;
        const fy = layer.y + Math.sin(fa) * layer.ry * 0.7;
        ctx.fillStyle = fruitColors[fi % 3];
        ctx.beginPath();
        ctx.arc(fx, fy, 2 * ts, 0, Math.PI * 2);
        ctx.fill();
        // brilho na fruta
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        ctx.arc(fx - 0.7 * ts, fy - 0.7 * ts, 0.7 * ts, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Primavera: flores rosa/brancas nas camadas da copa
    // v0.40.9: Mesmo padrão de distribuição uniforme dos frutos — evita flores
    //   agrupadas num lado só da copa (mesmo bug do hash de ângulos).
    if (seasonId === 'primavera') {
      const flowerColors = isNight
        ? ['#6a5060', '#7a6070', '#5a5060', '#6a505a']
        : ['#ffb6c1', '#ffc8dd', '#ffffff', '#ff9eb5'];
      const FLOWER_COUNT = 8;
      for (let fi = 0; fi < FLOWER_COUNT; fi++) {
        const layer = layers[fi % layers.length];
        const fa = (fi / FLOWER_COUNT) * Math.PI * 2 + hash(fi * 7 + 41) * 0.7;
        const fr = layer.rx * (0.3 + hash(fi * 7 + 43) * 0.55);
        const fx = layer.cx + Math.cos(fa) * fr;
        const fy = layer.y + Math.sin(fa) * layer.ry * 0.7;
        ctx.fillStyle = flowerColors[fi % 4];
        ctx.beginPath();
        ctx.arc(fx, fy, 2.5 * ts, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // (6b) Pétalas caindo na primavera — reutiliza a lógica das folhas do outono,
    //   mas mais lentas e em tons rosa/branco (pétalas leves flutuando).
    if (seasonId === 'primavera') {
      ctx.fillStyle = isNight ? 'rgba(200,180,200,0.6)' : 'rgba(255,210,225,0.7)';
      for (let li = 0; li < 4; li++) {
        const lseed = (tx * 7 + li * 13);
        const lfall = ((t * 10 + lseed) % 50) / 50; // mais lento que o outono
        const lx = tx - 18 * ts + ((lseed * 3) % 36) + Math.sin(t * 1.5 + li) * 8;
        const ly = canopyY + 8 * ts + lfall * 55 * ts;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(t * 2 + li);
        ctx.beginPath();
        ctx.ellipse(0, 0, 2.5 * ts, 1.8 * ts, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    // Outono: folhas caindo (partículas animadas)
    if (seasonId === 'outono') {
      ctx.fillStyle = isNight ? 'rgba(180,100,40,0.7)' : 'rgba(220,140,50,0.8)';
      for (let li = 0; li < 4; li++) {
        const lseed = (tx * 7 + li * 13);
        const lfall = ((t * 15 + lseed) % 40) / 40; // 0..1 ciclo de queda
        const lx = tx - 18 * ts + ((lseed * 3) % 36) + Math.sin(t * 2 + li) * 8;
        const ly = canopyY + 8 * ts + lfall * 50 * ts;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(t * 3 + li);
        ctx.beginPath();
        ctx.ellipse(0, 0, 3 * ts, 2 * ts, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore(); // (6) fim da brisa (copa)
    ctx.restore(); // (5) fim da névoa/profundidade
  }

  // ===== Outono: abóboras espalhadas no chão (4 unidades, posições fixas via hash) =====
  // Pequenas abóboras laranja com talo marrom + linhas de gomos — posições determinísticas (não move entre frames)
  if (seasonId === 'outono') {
    const pH = (n: number) => { const v = Math.sin((n + 1) * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
    const pColorMain = isNight ? '#a85420' : '#e67e22';
    const pColorDark = isNight ? '#6a3008' : '#d35400';
    const pColorStem = isNight ? '#3a2810' : '#6a4a20';
    const pCount = 4;
    for (let i = 0; i < pCount; i++) {
      // Posições hash-based (estáveis entre frames) — x em 5%-75% (evita o celeiro à direita), y em h*0.75-h*0.85
      const px = w * 0.05 + pH(i * 7 + 13) * (w * 0.70);
      const py = h * 0.75 + pH(i * 11 + 5) * (h * 0.10);
      const pr = 4 + pH(i * 17 + 3) * 2; // 4-6px de raio
      // Corpo da abóbora (círculo laranja ligeiramente achatado — formato típico)
      ctx.fillStyle = pColorMain;
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
      // Gomos: 3 linhas verticais mais escuras sugerindo as saliências da abóbora
      ctx.strokeStyle = pColorDark;
      ctx.lineWidth = 0.7;
      for (let ri = -1; ri <= 1; ri++) {
        const rx = px + ri * pr * 0.5;
        ctx.beginPath();
        ctx.moveTo(rx, py - pr * 0.85);
        ctx.quadraticCurveTo(rx + ri * 0.8, py, rx, py + pr * 0.85);
        ctx.stroke();
      }
      // Talo marrom curto no topo
      ctx.fillStyle = pColorStem;
      ctx.fillRect(px - 0.8, py - pr * 0.9 - 3, 1.6, 3);
    }
  }

  // ===== Outono: folhas voando com o vento (partículas em toda a tela) =====
  if (seasonId === 'outono') {
    const leafFlyColors = ['#e8a040', '#c87a2e', '#d4881e', '#b86820', '#e8c050'];
    const flyCount = 12;
    const windSpeed = 60; // px/s (vento levando folhas)
    for (let i = 0; i < flyCount; i++) {
      const hf = (n: number) => { const v = Math.sin((n + 1) * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
      const seedX = hf(i * 3) * w;
      const seedY = hf(i * 3 + 1) * h * 0.6;
      const speedVar = 0.5 + hf(i * 5 + 7) * 1.0;
      // Folha viaja da direita para esquerda (vento) + cai lentamente
      const lx = (seedX - t * windSpeed * speedVar) % w;
      const x = lx < 0 ? lx + w : lx;
      const ly = (seedY + t * 12 * speedVar) % (h * 0.7);
      ctx.save();
      ctx.translate(x, ly);
      ctx.rotate(t * 4 + i);
      ctx.fillStyle = leafFlyColors[i % 5];
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // ===== CELEIRO 3D (canto direito — com profundidade como as casas da cidade) =====
  // v0.40: Rancho 40% maior para combinar com as árvores maiores.
  // Posição X ajustada para manter o celeiro dentro da tela (direita alinhada).
  // v0.40.1: barnY movido mais para o fundo (0.62 → 0.58) para não colar na cerca.
  const BARN_SIZE_MULT = 1.4;
  const barnW = w * 0.16 * BARN_SIZE_MULT;
  const barnH = h * 0.20 * BARN_SIZE_MULT;
  const barnX = w - barnW - w * 0.02; // 2% de margem direita
  const barnY = h * 0.58; // mais para o fundo (antes 0.62)
  const barnDepth = barnW * 0.15; // profundidade da parede lateral (3D)

  // Sombra no chão
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(barnX + barnW / 2 + 4, barnY + barnH + 4, barnW * 0.6, barnH * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Parede lateral direita (profundidade 3D)
  ctx.fillStyle = isNight ? '#3a1410' : '#7a2a1a';
  ctx.beginPath();
  ctx.moveTo(barnX + barnW, barnY);
  ctx.lineTo(barnX + barnW + barnDepth, barnY - barnDepth * 0.4);
  ctx.lineTo(barnX + barnW + barnDepth, barnY + barnH - barnDepth * 0.4);
  ctx.lineTo(barnX + barnW, barnY + barnH);
  ctx.closePath();
  ctx.fill();

  // Corpo frontal do celeiro
  const barnGrad = ctx.createLinearGradient(barnX, barnY, barnX + barnW, barnY);
  barnGrad.addColorStop(0, isNight ? '#6a2a1a' : '#b84a30');
  barnGrad.addColorStop(1, isNight ? '#4a1a10' : '#8a2a18');
  ctx.fillStyle = barnGrad;
  ctx.fillRect(barnX, barnY, barnW, barnH);

  // Listras horizontais (tábuas)
  ctx.strokeStyle = isNight ? 'rgba(0,0,0,0.4)' : 'rgba(60,15,5,0.5)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i++) {
    const yy = barnY + (barnH * i) / 5;
    ctx.beginPath();
    ctx.moveTo(barnX, yy);
    ctx.lineTo(barnX + barnW, yy);
    ctx.stroke();
  }

  // Porta grande (central) com profundidade
  // v0.40.1: doorH reduzido (0.65 → 0.55) para não ser cortado pela borda inferior
  ctx.fillStyle = isNight ? '#2a0e08' : '#5a1a10';
  const doorW = barnW * 0.42;
  const doorH = barnH * 0.55;
  const doorX = barnX + (barnW - doorW) / 2;
  const doorY = barnY + barnH - doorH;
  // Moldura da porta (mais escura, dá profundidade)
  ctx.fillRect(doorX - 2, doorY - 2, doorW + 4, doorH + 2);
  ctx.fillStyle = isNight ? '#3a140e' : '#6e2418';
  ctx.fillRect(doorX, doorY, doorW, doorH);
  // Cruz na porta (X)
  ctx.strokeStyle = isNight ? 'rgba(255,255,255,0.15)' : 'rgba(255,240,220,0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(doorX, doorY);
  ctx.lineTo(doorX + doorW, doorY + doorH);
  ctx.moveTo(doorX + doorW, doorY);
  ctx.lineTo(doorX, doorY + doorH);
  ctx.stroke();

  // Janela (lado esquerdo do celeiro — nova, adiciona vida)
  const winX = barnX + barnW * 0.12;
  const winY = barnY + barnH * 0.15;
  const winW = barnW * 0.18;
  const winH = barnH * 0.22;
  ctx.fillStyle = isNight ? 'rgba(255,200,100,0.5)' : '#3a3a4a';
  ctx.fillRect(winX, winY, winW, winH);
  ctx.strokeStyle = isNight ? '#2a1a10' : '#4a3a2a';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(winX, winY, winW, winH);
  // Cruz na janela
  ctx.beginPath();
  ctx.moveTo(winX + winW / 2, winY);
  ctx.lineTo(winX + winW / 2, winY + winH);
  ctx.moveTo(winX, winY + winH / 2);
  ctx.lineTo(winX + winW, winY + winH / 2);
  ctx.stroke();

  // Telhado 3D (duas faces: frontal + lateral)
  const roofPeakX = barnX + barnW / 2;
  const roofPeakY = barnY - barnH * 0.45;
  const roofOverhang = 6;
  // Face lateral do telhado (direita — vista em perspectivaiva)
  ctx.fillStyle = isNight ? '#2a1a14' : '#3a2a1e';
  ctx.beginPath();
  ctx.moveTo(barnX + barnW + roofOverhang, barnY);
  ctx.lineTo(roofPeakX, roofPeakY);
  ctx.lineTo(roofPeakX + barnDepth, roofPeakY - barnDepth * 0.4);
  ctx.lineTo(barnX + barnW + barnDepth + roofOverhang, barnY - barnDepth * 0.4);
  ctx.closePath();
  ctx.fill();
  // Face frontal do telhado
  const roofGrad = ctx.createLinearGradient(barnX, roofPeakY, barnX + barnW, barnY);
  roofGrad.addColorStop(0, isNight ? '#4a3a2a' : '#6a4a32');
  roofGrad.addColorStop(1, isNight ? '#3a2a20' : '#4a2a1a');
  ctx.fillStyle = roofGrad;
  ctx.beginPath();
  ctx.moveTo(barnX - roofOverhang, barnY);
  ctx.lineTo(roofPeakX, roofPeakY);
  ctx.lineTo(barnX + barnW + roofOverhang, barnY);
  ctx.closePath();
  ctx.fill();
  // Beirado do telhado (linha mais escura)
  ctx.strokeStyle = isNight ? '#1a120a' : '#2a1a10';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(barnX - roofOverhang, barnY);
  ctx.lineTo(roofPeakX, roofPeakY);
  ctx.lineTo(barnX + barnW + roofOverhang, barnY);
  ctx.stroke();

  // Chaminé com fumaça (animada) — no topo do telhado, lado direito
  // v0.40.1: Chaminé reposicionada sobre o telhado (não dentro do corpo) e maior.
  //   Antes: chimY = barnY - barnH * 0.25 (dentro do corpo), tamanho 8x14.
  //   Agora: chimY = roofPeakY + barnH * 0.15 (sobre o telhado), tamanho proporcional ao celeiro.
  const chimW = barnW * 0.08; // proporcional à largura do celeiro
  const chimH = barnH * 0.25; // proporcional à altura do celeiro
  const chimX = barnX + barnW * 0.68;
  const chimY = roofPeakY + barnH * 0.15; // sobre o telhado, abaixo do pico
  ctx.fillStyle = isNight ? '#2a1a14' : '#5a3a2a';
  ctx.fillRect(chimX, chimY, chimW, chimH);
  // topo da chaminé (mais escuro) — "cachimbo"
  ctx.fillStyle = isNight ? '#1a0e08' : '#3a2a1a';
  ctx.fillRect(chimX - chimW * 0.15, chimY, chimW * 1.3, chimH * 0.2);
  // fumaça
  if (!isNight) {
    for (let i = 0; i < 3; i++) {
      const ph = ((t * 0.6 + i * 0.5) % 1);
      const py = chimY - ph * 30;
      ctx.fillStyle = `rgba(220,220,220,${0.4 * (1 - ph)})`;
      ctx.beginPath();
      ctx.arc(chimX + 4 + Math.sin(t + i) * 3, py, 4 + ph * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ===== CERCAS DE MADEIRA (através da parte inferior) =====
  const fenceY = h * 0.84;
  const fenceBottom = h * 0.92;
  const postColor = isNight ? '#3a2a1a' : '#8a6a3a';
  const railColor = isNight ? '#2a1f12' : '#6e4f28';
  const railShadow = isNight ? 'rgba(0,0,0,0.4)' : 'rgba(60,40,20,0.4)';

  // traves horizontais (2 linhas)
  ctx.strokeStyle = railColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, fenceY);
  ctx.lineTo(w, fenceY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, fenceY + 14);
  ctx.lineTo(w, fenceY + 14);
  ctx.stroke();

  // sombra sob as traves
  ctx.strokeStyle = railShadow;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, fenceY + 4);
  ctx.lineTo(w, fenceY + 4);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, fenceY + 18);
  ctx.lineTo(w, fenceY + 18);
  ctx.stroke();

  // postes verticais
  const postInterval = 64;
  ctx.fillStyle = postColor;
  for (let x = 8; x < w; x += postInterval) {
    ctx.fillRect(x - 3, fenceY - 12, 6, fenceBottom - fenceY + 12);
    // topo afilado
    ctx.beginPath();
    ctx.moveTo(x - 3, fenceY - 12);
    ctx.lineTo(x, fenceY - 18);
    ctx.lineTo(x + 3, fenceY - 12);
    ctx.closePath();
    ctx.fill();
    // sombra no poste
    ctx.fillStyle = railShadow;
    ctx.fillRect(x, fenceY - 12, 1, fenceBottom - fenceY + 12);
    ctx.fillStyle = postColor;
  }

  // ===== ARBUSTOS PRÓXIMOS (foreground) =====
  const bushes: Array<[number, number, number]> = [
    [40, 0.90, 1.0],
    [220, 0.88, 0.8],
    [470, 0.92, 1.1],
    [700, 0.89, 0.9],
  ];
  for (const [bx, byPct, bs] of bushes) {
    const by = h * byPct;
    ctx.fillStyle = isNight ? '#1a2e1a' : '#3a6a28';
    ctx.beginPath();
    ctx.arc(bx - 8 * bs, by, 10 * bs, 0, Math.PI * 2);
    ctx.arc(bx + 8 * bs, by, 9 * bs, 0, Math.PI * 2);
    ctx.arc(bx, by - 4 * bs, 11 * bs, 0, Math.PI * 2);
    ctx.fill();
    if (!isNight) {
      ctx.fillStyle = '#4f8a3a';
      ctx.beginPath();
      ctx.arc(bx - 2 * bs, by - 6 * bs, 4 * bs, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ===== Vagalumes à noite (piscando) =====
  if (isNight) {
    for (let i = 0; i < 8; i++) {
      const fx = (i * 113.5 + 23) % w;
      const fy = h * 0.75 + ((i * 47.3) % (h * 0.18));
      const blink = 0.5 + 0.5 * Math.sin(t * 2 + i * 1.7);
      ctx.fillStyle = `rgba(180,255,120,${0.7 * blink})`;
      ctx.shadowColor = 'rgba(180,255,120,0.8)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  // ===== CLIMA DE CHUVA (Task 11) — overlay final =====
  // Desenha gotas de chuva caindo (40 gotas), flash de raio ocasional e
  // leve escurecimento para simular céu nublado. Combina com isNight.
  if (isRaining) {
    // Escurecimento sutil (chuva deixa o ambiente mais sombrio)
    ctx.fillStyle = isNight ? 'rgba(10,15,25,0.30)' : 'rgba(40,50,65,0.18)';
    ctx.fillRect(0, 0, w, h);

    // ===== Flash de raio (5% de chance por frame, flash branco rápido) =====
    // Usa t para criar pulsos esporádicos determinísticos (evita flicker puro aleatório).
    const lightningPhase = (t * 0.7) % 12; // ciclo ~12s
    if (lightningPhase < 0.18) {
      // Flash inicial intenso (branco), decai rápido
      const flashIntensity = 1 - (lightningPhase / 0.18);
      ctx.fillStyle = `rgba(220,230,255,${0.45 * flashIntensity})`;
      ctx.fillRect(0, 0, w, h);
    } else if (lightningPhase < 0.30) {
      // Segundo flash menor (como um eco do raio)
      const flashIntensity = 1 - ((lightningPhase - 0.18) / 0.12);
      ctx.fillStyle = `rgba(200,210,240,${0.25 * flashIntensity})`;
      ctx.fillRect(0, 0, w, h);
    }

    // ===== Precipitação: neve no inverno, chuva nas demais estações =====
    // Inverno: flocos de neve brancos, maiores, queda lenta com leve flutuação
    // Outras estações: gotas de chuva (linhas diagonais rápidas)
    const isSnow = seasonId === 'inverno';
    if (isSnow) {
      // ===== Flocos de neve (35 flocos animados, queda lenta) =====
      ctx.fillStyle = isNight ? 'rgba(220,230,245,0.8)' : 'rgba(245,250,255,0.9)';
      const flakeCount = 35;
      const fallSpeed = 60;   // px/s (lento)
      const driftSpeed = 25;  // px/s (flutuação horizontal)
      const hf = (n: number) => { const v = Math.sin((n + 1) * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
      for (let i = 0; i < flakeCount; i++) {
        const seedX = hf(i * 2) * w;
        const seedY = hf(i * 2 + 1) * h;
        const speedVar = 0.6 + hf(i * 3 + 7) * 0.8; // 0.6 a 1.4 (variação de velocidade)
        const size = 2 + hf(i * 5 + 3) * 3; // 2-5px (tamanho do floco)
        // Movimento: queda lenta + flutuação senoidal (neve ondula ao cair)
        const dx = (seedX + t * driftSpeed * speedVar + Math.sin(t * 0.8 + i) * 15) % w;
        const dy = (seedY + t * fallSpeed * speedVar) % (h + 20);
        // Floco de neve: círculo branco com leve brilho
        ctx.beginPath();
        ctx.arc(dx, dy, size, 0, Math.PI * 2);
        ctx.fill();
        // Brilho sutil em alguns flocos maiores
        if (size > 3.5) {
          ctx.save();
          ctx.globalAlpha = 0.4;
          ctx.beginPath();
          ctx.arc(dx, dy, size + 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    } else {
      // ===== Gotas de chuva (40 gotas animadas) =====
      ctx.strokeStyle = isNight ? 'rgba(160,180,210,0.55)' : 'rgba(200,220,240,0.6)';
      ctx.lineWidth = 1.2;
      const dropCount = 40;
      const fallSpeed = 380;  // px/s (rápido)
      const windSpeed = 90;   // px/s (leve diagonal)
      for (let i = 0; i < dropCount; i++) {
        const hf = (n: number) => { const v = Math.sin((n + 1) * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
        const seedX = hf(i * 2) * w;
        const seedY = hf(i * 2 + 1) * h;
        const speedVar = 0.7 + hf(i * 3 + 7) * 1.0; // 0.7 a 1.7
        const dx = (seedX + t * windSpeed * speedVar) % w;
        const dy = (seedY + t * fallSpeed * speedVar) % (h + 20);
        const dropLen = 8 + hf(i * 5 + 3) * 8; // 8-16px
        ctx.beginPath();
        ctx.moveTo(dx, dy);
        ctx.lineTo(dx - 2, dy + dropLen);
        ctx.stroke();
      }
    }

    // ===== Ondas de impacto na grama (círculos pequenos no chão) =====
    // Simula gotas caindo no chão — efeito sutil de respingo.
    ctx.strokeStyle = 'rgba(180,200,220,0.35)';
    ctx.lineWidth = 0.8;
    const groundY = h * 0.78;
    for (let i = 0; i < 8; i++) {
      const rippleT = (t * 1.5 + i * 0.7) % 2; // ciclo 2s
      if (rippleT < 0.4) {
        const rx = (i * 91.3 + t * 30) % w;
        const ry = groundY + ((i * 31.7) % (h * 0.15));
        const r = rippleT * 8; // raio cresce
        ctx.beginPath();
        ctx.ellipse(rx, ry, r, r * 0.3, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // NOTA: o arco-íris foi movido para APÓS as colinas distantes (antes das árvores/grama)
    // para ficar ATRÁS de tudo no rancho. Ver bloco "ARCO-ÍRIS" acima, após hillColor.
  }
}

// v0.39: Arena do coliseu — arena redonda com arquibancada e céu aberto.
//   Respeita o clima (chuva/neve) e horário (dia/noite) do rancho.
//   Parâmetros: day (para determinar dia/noite), weather ('clear'|'rain'|'snow'|'storm'|null)
export function drawColiseumArena(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  day: number,
  weather: string | null,
): void {
  // Determina dia/noite baseado no dia do ano (estação)
  // Simplificado: dia 1-300, alterna claro/nublado por estação
  const seasonDay = day % 300;
  const isNight = seasonDay >= 225 || seasonDay < 75; // inverno/outono初期 = mais escuro
  const isDusk = seasonDay >= 150 && seasonDay < 225; // verão/outono = pôr do sol

  // ===== Céu =====
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.55);
  if (isNight) {
    skyGrad.addColorStop(0, '#0a0a1a');
    skyGrad.addColorStop(0.5, '#1a1a3a');
    skyGrad.addColorStop(1, '#2a2a4a');
  } else if (isDusk) {
    skyGrad.addColorStop(0, '#3a2a4a');
    skyGrad.addColorStop(0.5, '#6a4a3a');
    skyGrad.addColorStop(1, '#8a6a4a');
  } else {
    skyGrad.addColorStop(0, '#3a6a9a');
    skyGrad.addColorStop(0.5, '#6a9aca');
    skyGrad.addColorStop(1, '#9ac0e0');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h * 0.55);

  // Estrelas à noite
  if (isNight) {
    ctx.fillStyle = 'rgba(255,255,200,0.7)';
    for (let i = 0; i < 30; i++) {
      const sx = (i * 37 + 13) % w;
      const sy = (i * 23 + 7) % (h * 0.4);
      const tw = 0.5 + Math.sin(t * 2 + i) * 0.3;
      ctx.fillRect(sx, sy, tw, tw);
    }
  }

  // Sol/lua
  if (!isNight) {
    ctx.fillStyle = isDusk ? 'rgba(255,180,80,0.6)' : 'rgba(255,240,180,0.7)';
    ctx.beginPath();
    ctx.arc(w * 0.85, h * 0.15, 18, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(200,200,240,0.6)';
    ctx.beginPath();
    ctx.arc(w * 0.85, h * 0.15, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // ===== Arquibancada (fundo, semi-circular) =====
  // Linhas de degraus em perspectiva, do centro da arena expandindo para cima
  const arenaCx = w * 0.5;
  const arenaCy = h * 0.62;
  const arenaRx = w * 0.48;
  const arenaRy = h * 0.12;

  // Arquibancada: arcos concêntricos atrás da arena
  for (let tier = 5; tier >= 1; tier--) {
    const rx = arenaRx + tier * 22;
    const ry = arenaRy + tier * 14;
    const yOff = tier * 8;
    ctx.fillStyle = tier % 2 === 0 ? '#5a4a3a' : '#4a3a2a';
    ctx.beginPath();
    ctx.ellipse(arenaCx, arenaCy - yOff, rx, ry, 0, Math.PI, 0, false);
    ctx.lineTo(arenaCx + rx, arenaCy);
    ctx.lineTo(arenaCx - rx, arenaCy);
    ctx.closePath();
    ctx.fill();
    // Espectadores (pontos coloridos) nos degraus
    if (tier <= 4) {
      const colors = ['#e74c3c', '#3498db', '#2ecc71', '#f39c12', '#9b59b6', '#e67e22'];
      for (let i = 0; i < 24; i++) {
        const angle = Math.PI + (i / 24) * Math.PI;
        const ex = arenaCx + Math.cos(angle) * (rx - 6);
        const ey = arenaCy - yOff + Math.sin(angle) * (ry - 4) - 2;
        ctx.fillStyle = colors[(i + tier) % colors.length];
        const bob = Math.sin(t * 3 + i + tier) * 1;
        ctx.fillRect(ex - 1.5, ey - 1.5 + bob, 3, 3);
      }
    }
  }

  // ===== Arena (chão redondo, areia) =====
  // Elipse para dar perspectiva 3D
  const arenaGrad = ctx.createRadialGradient(arenaCx, arenaCy, 10, arenaCx, arenaCy, arenaRx);
  arenaGrad.addColorStop(0, '#d4a868');
  arenaGrad.addColorStop(0.6, '#c4985a');
  arenaGrad.addColorStop(1, '#a47840');
  ctx.fillStyle = arenaGrad;
  ctx.beginPath();
  ctx.ellipse(arenaCx, arenaCy, arenaRx, arenaRy, 0, 0, Math.PI * 2);
  ctx.fill();

  // Borda da arena (muro de pedra)
  ctx.strokeStyle = '#6a5a4a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(arenaCx, arenaCy, arenaRx, arenaRy, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Linhas decorativas no chão da arena (círculos concêntricos)
  ctx.strokeStyle = 'rgba(255,240,200,0.2)';
  ctx.lineWidth = 1;
  for (let r = 0.3; r < 0.9; r += 0.25) {
    ctx.beginPath();
    ctx.ellipse(arenaCx, arenaCy, arenaRx * r, arenaRy * r, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // ===== Clima (chuva/neve sobre a arena) =====
  if (weather === 'rain' || weather === 'storm') {
    ctx.strokeStyle = 'rgba(150,180,220,0.4)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 40; i++) {
      const rx = (i * 53 + t * 200) % w;
      const ry = (i * 31 + t * 300) % h;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 2, ry + 8);
      ctx.stroke();
    }
  } else if (weather === 'snow') {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 25; i++) {
      const sx = (i * 41 + Math.sin(t + i) * 20) % w;
      const sy = (i * 29 + t * 40) % h;
      ctx.fillRect(sx, sy, 2, 2);
    }
  }

  // Sombra no topo da arena (para profundidade)
  const shadowGrad = ctx.createLinearGradient(0, arenaCy - arenaRy, 0, arenaCy);
  shadowGrad.addColorStop(0, 'rgba(0,0,0,0.25)');
  shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(arenaCx, arenaCy, arenaRx, arenaRy, 0, Math.PI, 0, false);
  ctx.fill();
}

export function drawBattleEnv(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  type: string,
  t: number,
): void {
  const es: Record<string, { s: [string, string, string]; g: [string, string] }> = {
    meadow: { s: ['#3a6a9a', '#6a9aca', '#90c0e0'], g: ['#4a8a3a', '#3a7a2a'] },
    volcanic: { s: ['#1a0808', '#4a1515', '#7a2020'], g: ['#3a1a0a', '#2a1005'] },
    ocean: { s: ['#1a2a4a', '#3a5a8a', '#6a8aba'], g: ['#1a4a6a', '#0a3a5a'] },
    dark: { s: ['#08080f', '#15152a', '#25254a'], g: ['#15152a', '#0a0a1a'] },
    sky: { s: ['#2a4a7a', '#5a8aba', '#8ab0e0'], g: ['#4a7a9a', '#3a6a8a'] },
    desert: { s: ['#5a4a30', '#8a7a50', '#baa070'], g: ['#8a7a40', '#6a6a30'] },
  };
  const env = es[type] || es.meadow;
  const sg = ctx.createLinearGradient(0, 0, 0, h * 0.6);
  sg.addColorStop(0, env.s[0]);
  sg.addColorStop(0.5, env.s[1]);
  sg.addColorStop(1, env.s[2]);
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, w, h * 0.6);
  const gg = ctx.createLinearGradient(0, h * 0.55, 0, h);
  gg.addColorStop(0, env.g[0]);
  gg.addColorStop(1, env.g[1]);
  ctx.fillStyle = gg;
  ctx.fillRect(0, h * 0.55, w, h * 0.45);
  if (type === 'volcanic') {
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const vx = w * (0.2 + i * 0.3);
      const vy = h * 0.5;
      ctx.moveTo(vx - 20, vy);
      ctx.lineTo(vx, vy - 30 - Math.sin(t * 2 + i) * 5);
      ctx.lineTo(vx + 20, vy);
      ctx.fillStyle = 'rgba(255,80,0,' + (0.3 + Math.sin(t * 3 + i) * 0.2) + ')';
      ctx.fill();
    }
  }
  if (type === 'dark') {
    ctx.fillStyle = 'rgba(100,50,150,' + (0.1 + Math.sin(t) * 0.05) + ')';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(Math.sin(t * 0.5 + i * 2) * w * 0.3 + w * 0.5, Math.cos(t * 0.3 + i * 3) * h * 0.2 + h * 0.3, 30 + Math.sin(t + i) * 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Galeria: lista todas as chaves de forma possíveis para a galeria
// Inclui formas base (24) + formas exclusivas de fusão (5 pares opostos) + formas híbridas (15 pares)
export interface GalleryForm {
  key: string;
  element: ElementKey;
  form: FormIndex;
  label: string;
  bodyElement?: ElementKey;
  colorElement?: ElementKey;
  isFusion?: boolean;
  isExclusive?: boolean;
  // ===== Task 2-a: Variante A/B =====
  // Para formas 0 e 1, indica qual variante visual (A=original, B=variante distinta).
  // Formas 2 e 3 não têm variante (ficam undefined).
  variant?: 'a' | 'b';
}

export function getAllFormKeys(): GalleryForm[] {
  const result: GalleryForm[] = [];
  // Formas base: 6 elementos x 4 formas = 24 (3ª = lendária)
  // ===== Task 2-a: Variantes A/B =====
  // Para formas 0 e 1, enumera DUAS variantes (a e b) — chaves e rótulos distintos.
  // Para formas 2 e 3, mantém uma única chave (sem variante).
  for (const e of Object.keys(EL) as ElementKey[]) {
    for (let f = 0; f < 4; f++) {
      const baseLabel = FN[e][f];
      if (f === 0 || f === 1) {
        // Variantes A e B — chaves com sufixo 'a' e 'b'.
        result.push({ key: e + '_' + f + 'a', element: e, form: f as FormIndex, label: baseLabel + ' A', variant: 'a' });
        result.push({ key: e + '_' + f + 'b', element: e, form: f as FormIndex, label: baseLabel + ' B', variant: 'b' });
      } else {
        // Forma 2 (fusão base) e 3 (lendária) — sem variante.
        result.push({ key: e + '_' + f, element: e, form: f as FormIndex, label: baseLabel });
      }
    }
  }
  // Formas exclusivas de fusão (pares opostos) — 5 formas
  // Ordena os elementos do par alfabeticamente para consistência com gBK/makeFormKey.
  for (const pair of Object.keys(EXCL_PAIRS)) {
    const [e1raw, e2raw] = pair.split('+') as [ElementKey, ElementKey];
    const [e1, e2] = [e1raw, e2raw].sort() as [ElementKey, ElementKey];
    const key = 'fx_' + e1 + '_' + e2;
    const label = EXCL_NAMES[e1 + '_' + e2] || EXCL_NAMES[e2 + '_' + e1] || 'Hibrido Exclusivo';
    result.push({ key, element: e1, form: 2, label, bodyElement: e1, colorElement: e2, isFusion: true, isExclusive: true });
  }
  return result;
}

export function makeFormKey(m: Monster | Enemy): string {
  if (isExclFx(m)) {
    // ordena para garantir consistência com getAllFormKeys (que usa EXCL_PAIRS sorted)
    const [a, b] = [m.bodyElement, m.colorElement].sort();
    return 'fx_' + a + '_' + b;
  }
  // ===== Task 2-a: Variantes A/B para formas 0 e 1 =====
  // Formas 2 (fusão base) e 3 (lendária) NÃO têm variante — chave simples.
  // Formas 0 e 1 recebem sufixo 'a' (default) ou 'b'.
  const variantSuffix = (m.form === 0 || m.form === 1) ? (m.variant === 'b' ? 'b' : 'a') : '';
  return (m.bodyElement || m.element) + '_' + (m.form || 0) + variantSuffix;
}
