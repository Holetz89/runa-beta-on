import type { Monster } from '../types';
import { EL } from '../data';
import { drawMonster, gBE, gET, gFN } from '../monsterDraw';
import { RARITIES } from '../rarity';
import { drawBattleScenery, drawContactShadow } from './battleScenery';
import { RUNE_GLYPHS, glyphPath } from './runeGlyphs';

const W = 1080;
const H = 1350;
const ART_H = 960;

function paintCard(m: Monster, day: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const element = gBE(m);
  const ink = RUNE_GLYPHS[element].ink;

  drawBattleScenery(ctx, W, ART_H, gET(m), 0);
  drawContactShadow(ctx, W / 2, 810, 5);
  drawMonster(ctx, m, W / 2, 560, 5, 0.4);

  ctx.fillStyle = '#17110b';
  ctx.fillRect(0, ART_H, W, H - ART_H);
  ctx.fillStyle = ink;
  ctx.fillRect(0, ART_H, W, 6);

  ctx.save();
  ctx.translate(64, 1020);
  ctx.scale(1.5, 1.5);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(glyphPath(element)));
  ctx.restore();

  ctx.fillStyle = '#f0c040';
  ctx.font = '700 76px Cinzel, serif';
  ctx.fillText(m.name, 260, 1082, W - 320);
  ctx.fillStyle = '#e8dcc8';
  ctx.font = '600 36px Nunito, sans-serif';
  ctx.fillText(`${gFN(m)} de ${EL[element].name}, ${RARITIES[m.rarity ?? 'common'].name.toLowerCase()}, nível ${m.level}`, 260, 1142, W - 320);
  ctx.fillText(`Ataque ${m.attack}   Defesa ${m.defense}   Velocidade ${m.speed}   Magia ${m.magic}`, 64, 1244, W - 128);
  ctx.fillStyle = '#a8977a';
  ctx.font = '600 30px Nunito, sans-serif';
  ctx.fillText(`Runa Rancher, dia ${day}`, 64, 1304);
  return canvas;
}

/** Compartilha o retrato onde o aparelho permite; senão, baixa a imagem. */
export async function shareMonsterCard(m: Monster, day: number): Promise<void> {
  const blob = await new Promise<Blob | null>((done) => paintCard(m, day).toBlob(done, 'image/png'));
  if (!blob) throw new Error('Não foi possível gerar o retrato');
  const file = new File([blob], `${m.name}.png`, { type: 'image/png' });

  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch(() => {}); // fechar a folha de compartilhar não é erro
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}
