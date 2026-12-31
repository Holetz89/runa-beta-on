// Ébano: a bênção do altar deixa o monstro sem cor, só com luz e sombra.
// O corpo fica quase preto, o que era muito claro continua quase branco e os olhos ficam intactos.

// Olhos de cada corpo: [x, y, raioX, raioY] em escala 1, a partir do centro do monstro.
const EYES: Record<string, number[][]> = {
  ignis_2: [[-12,-6,6,6],[12,-6,6,6]],
  terra_2: [[-12,-6,6,6],[12,-6,6,6]],
  umbra_2: [[-18,-10,2.5,2.5],[0,-22,2.5,2.5],[18,-10,2.5,2.5]],
  ignis_3: [[-8,-14,5,5],[8,-14,5,5]],
  terra_3: [[-14,-38,6,6],[14,-38,6,6]],
  aqua_3: [[0,-18,14.9,14.9],[0,-38,5.7,5.7]],
  ventus_3: [[0,0,15,15]],
  umbra_3: [[-25.2,-25.5,6.7,6.7],[-4,-36.9,8.7,8.7],[18.8,-25.5,5.9,5.9],[25.2,-25.5,5.9,5.9]],
  lux_3: [[-6.8,-18,5,5],[6.8,-18,5,5]],
  fx_ignis_umbra: [[-10,-20,4,4],[10,-20,4,4]],
  fx_terra_aqua: [[-8,-26,6,5],[8,-26,6,5]],
  fx_lux_umbra: [[14,-8,8.7,6.5]],
  fx_aqua_ventus: [[0,-10,10,8]],
  fx_terra_umbra: [[-22,3.3,5,5],[22,-1.8,4,4],[0,19.7,6,6]],
  fx_lux_ventus: [[-4,-30,2.5,2.5],[4,-30,2.5,2.5]],
  fx_aqua_lux: [[0,-2,7.6,7.6]],
  fx_aqua_terra: [[-8,-26,6,5],[8,-26,6,5]],
  ignis_0a: [[-12,-6,6,6],[12,-6,6,6]],
  ignis_1a: [[-10,-4,6,6],[10,-4,6,6]],
  terra_0a: [[-12,-6,6,6],[12,-6,6,6]],
  terra_1a: [[-8,-40,6,6],[8,-40,6,6]],
  aqua_0a: [[-12,-6,6,6],[12,-6,6,6]],
  aqua_1a: [[-53,4.3,3,2.5],[-46,4.3,3,2.5]],
  ventus_0a: [[-12,-6,6,6],[12,-6,6,6]],
  ventus_1a: [[-8,-20,6,6],[8,-20,6,6]],
  umbra_0a: [[-12,-5,4,4],[12,-5,4,4]],
  umbra_1a: [[-8,-22,3.5,3.5],[8,-22,3.5,3.5]],
  lux_0a: [[-12,-6,6,6],[12,-6,6,6]],
  ignis_0b: [[-12,-6,6,6],[12,-6,6,6]],
  ignis_1b: [[-10,-4,6,6],[10,-4,6,6]],
  terra_0b: [[-12,-6,6,6],[12,-6,6,6]],
  terra_1b: [[-8,-40,6,6],[8,-40,6,6]],
  aqua_0b: [[-12,-6,6,6],[12,-6,6,6]],
  ventus_0b: [[-12,-6,6,6],[12,-6,6,6]],
  ventus_1b: [[-8,-20,6,6],[8,-20,6,6]],
  umbra_0b: [[0,-8,7,4.6]],
  umbra_1b: [[-9,-14,4,4],[9,-14,4,4]],
  lux_0b: [[-12,-6,6,6],[12,-6,6,6]],
};

// [abaixo disto escurece, acima disto fica branco] por elemento
const LIGHT: Record<string, [number, number]> = {
  ignis: [0.76, 0.95], terra: [0.76, 0.95], aqua: [0.7, 0.92], ventus: [0.88, 0.99], umbra: [0.76, 0.95], lux: [0.82, 0.96],
};

let layer: HTMLCanvasElement | null = null;

export function drawEbano(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  time: number,
  opts: { bounce?: boolean; happy?: boolean } | undefined,
  bodyKey: string,
  element: string,
  paint: (off: CanvasRenderingContext2D, cx: number, cy: number) => void,
): void {
  const half = 115 * scale; // cabe até o maior lendário
  const t = ctx.getTransform();
  const size = Math.max(8, Math.min(460, Math.ceil(half * 2 * (Math.hypot(t.a, t.b) || 1))));
  const k = size / (half * 2);
  layer ??= document.createElement('canvas');
  if (layer.width !== size) { layer.width = size; layer.height = size; }
  const off = layer.getContext('2d', { willReadFrequently: true });
  if (!off) return paint(ctx, x, y);
  off.setTransform(1, 0, 0, 1, 0, 0);
  off.clearRect(0, 0, size, size);
  off.setTransform(k, 0, 0, k, 0, 0);
  paint(off, half, half);

  // posição atual dos olhos (acompanha o balanço e a respiração de drawMonster)
  const happy = opts?.happy ?? false;
  const bob = (opts?.bounce ?? true) ? Math.sin(time * 2) * 3 * scale : 0;
  const hop = happy ? Math.max(0, Math.sin(time * 6) * 8 * scale) : 0;
  const br = 1 + Math.sin(time * 2.5) * 0.03 + (happy ? Math.abs(Math.sin(time * 6)) * 0.06 : 0);
  const unit = scale * br * k;
  const eyes = (EYES[bodyKey] || []).map(([ex, ey, rx, ry]) => [
    size / 2 + ex * unit, (half + bob - hop) * k + ey * unit, rx * unit, ry * unit,
  ]);

  const image = off.getImageData(0, 0, size, size);
  const d = image.data;
  const [lo, hi] = LIGHT[element] || LIGHT.ignis;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    const s = Math.min(1, Math.max(0, (l - lo) / (hi - lo)));
    const dark = 6 + l * 34;
    const v = dark + (245 - dark) * s * s * (3 - 2 * s);
    if (eyes.length) {
      const px = (i >> 2) % size;
      const py = (i >> 2) / size | 0;
      if (eyes.some(([ex, ey, rx, ry]) => ((px - ex) / rx) ** 2 + ((py - ey) / ry) ** 2 <= 1)) continue;
    }
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  off.putImageData(image, 0, 0);

  ctx.save();
  // brilho prateado: sem ele o corpo some no fundo escuro
  ctx.shadowColor = 'rgba(215,215,215,0.55)';
  ctx.shadowBlur = 7 * scale * k + 4;
  ctx.drawImage(layer, x - half, y - half, half * 2, half * 2);
  ctx.restore();
}
