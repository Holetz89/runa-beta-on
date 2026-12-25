import type { Monster } from '../types';
import { drawMonster, gBE, gE, gET, gFN } from '../monsterDraw';
import { monsterAge } from '../gameLogic';
import { RARITIES } from '../rarity';
import { SKILLS } from '../skills';
import { drawBattleScenery, drawContactShadow } from './battleScenery';

const W = 1080;
const H = 1760;
const PAD = 56; // margem interna da carta
const ART_Y = 176;
const ART_H = 680;
const INNER = W - PAD * 2;

// next/font renomeia as famílias; o nome real fica nas variáveis CSS do layout.
const family = (name: string, fallback: string) => getComputedStyle(document.body).getPropertyValue(name).trim() || fallback;
let SERIF = 'serif';
let SANS = 'sans-serif';
let ICON_FONT = '"Font Awesome 6 Free"'; // conferida no CSS antes de desenhar

type Ctx = CanvasRenderingContext2D;

/** Lê do CSS o caractere de um ícone Font Awesome, o mesmo usado nas telas do jogo. */
function iconChar(icon: string): string {
  const el = document.createElement('i');
  el.className = `fas ${icon}`;
  document.body.appendChild(el);
  const content = getComputedStyle(el, '::before').content;
  el.remove();
  // O Font Awesome pode devolver `"x" / ""`: vale só o primeiro texto entre aspas.
  return content.match(/^["'](.+?)["']/)?.[1] ?? '';
}

function drawIcon(ctx: Ctx, icon: string, x: number, y: number, size: number, color: string): void {
  ctx.save();
  ctx.font = `900 ${size}px ${ICON_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(iconChar(icon), x, y);
  ctx.restore();
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient, stroke?: string, line = 2): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = line;
    ctx.stroke();
  }
}

function text(ctx: Ctx, value: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', max?: number): void {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y, max);
}

function paintCard(m: Monster, day: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const el = gE(m);
  const rarity = RARITIES[m.rarity ?? 'common'];

  // Moldura na cor do elemento
  const frame = ctx.createLinearGradient(0, 0, W, H);
  frame.addColorStop(0, el.color2);
  frame.addColorStop(0.5, el.color);
  frame.addColorStop(1, el.color3);
  box(ctx, 0, 0, W, H, 48, frame);
  box(ctx, 24, 24, W - 48, H - 48, 34, '#17110b', m.shiny ? '#FFD700' : 'rgba(255,255,255,.25)', m.shiny ? 6 : 3);
  const tint = ctx.createLinearGradient(0, 24, 0, H - 24);
  tint.addColorStop(0, el.color + '55');
  tint.addColorStop(0.55, el.color + '18');
  tint.addColorStop(1, el.color + '40');
  box(ctx, 24, 24, W - 48, H - 48, 34, tint);

  // Cabeçalho: ícone do elemento, nome, cromático e nível
  ctx.beginPath();
  ctx.arc(PAD + 46, 102, 46, 0, Math.PI * 2);
  ctx.fillStyle = el.color;
  ctx.fill();
  drawIcon(ctx, el.icon, PAD + 46, 104, 48, '#fff');
  text(ctx, m.name, PAD + 116, 106, `700 62px ${SERIF}`, '#f0c040', 'left', INNER - 370);
  if (m.shiny) {
    const nameW = Math.min(ctx.measureText(m.name).width, INNER - 370);
    ctx.save();
    ctx.shadowColor = '#FFD700';
    ctx.shadowBlur = 24;
    text(ctx, '✨', PAD + 132 + nameW, 100, `52px ${SANS}`, '#FFD700');
    ctx.restore();
  }
  text(ctx, `Nv.${m.level}/${m.maxLevel}`, W - PAD, 106, `700 46px ${SERIF}`, '#e8dcc8', 'right');

  // Janela da arte, com o cenário do elemento
  const art = document.createElement('canvas');
  art.width = INNER;
  art.height = ART_H;
  const a = art.getContext('2d')!;
  drawBattleScenery(a, INNER, ART_H, gET(m), 0);
  const glow = a.createRadialGradient(INNER / 2, ART_H * 0.5, 40, INNER / 2, ART_H * 0.5, INNER * 0.6);
  glow.addColorStop(0, el.color + '66');
  glow.addColorStop(1, el.color + '00');
  a.fillStyle = glow;
  a.fillRect(0, 0, INNER, ART_H);
  drawContactShadow(a, INNER / 2, ART_H * 0.82, 4);
  drawMonster(a, m, INNER / 2, ART_H * 0.52, 3.8, 0.4);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(PAD, ART_Y, INNER, ART_H, 20);
  ctx.clip();
  ctx.drawImage(art, PAD, ART_Y);
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(PAD, ART_Y, INNER, ART_H, 20);
  ctx.strokeStyle = el.color2;
  ctx.lineWidth = 6;
  ctx.stroke();

  // Linha de tipo
  let y = ART_Y + ART_H + 22;
  box(ctx, PAD, y, INNER, 70, 14, 'rgba(0,0,0,.45)', el.color);
  text(ctx, `${el.name} — ${gFN(m)} — Idade: ${monsterAge(m, day)}d`, PAD + 24, y + 36, `700 32px ${SANS}`, '#e8dcc8', 'left', INNER - 280);
  text(ctx, rarity.name, W - PAD - 24, y + 36, `800 32px ${SANS}`, '#f0c040', 'right');

  // Barras, como no rancho
  y += 100;
  const bars = [
    { label: 'HP', val: m.hp, max: m.maxHp, color: '#2ecc71' },
    { label: 'Fome', val: m.hunger, max: 100, color: '#f39c12' },
    { label: 'Felicidade', val: m.happiness, max: 100, color: '#ff6b6b' },
    { label: 'Energia', val: m.energy, max: 100, color: '#5dade2' },
    { label: 'EXP', val: m.exp, max: m.expNext, color: '#f0c040' },
  ];
  for (const b of bars) {
    text(ctx, b.label, PAD, y, `600 30px ${SANS}`, '#a8977a');
    const x = PAD + 190;
    const width = INNER - 370;
    box(ctx, x, y - 11, width, 22, 11, 'rgba(0,0,0,.6)');
    const fill = Math.max(0, Math.min(1, b.val / b.max)) * width;
    if (fill > 0) box(ctx, x, y - 11, fill, 22, 11, b.color);
    text(ctx, `${Math.floor(b.val)}/${b.max}`, W - PAD, y, `700 30px ${SANS}`, '#e8dcc8', 'right');
    y += 48;
  }

  // Atributos em duas colunas
  y += 4;
  const half = (INNER - 16) / 2;
  [['ATK', m.attack], ['DEF', m.defense], ['SPD', m.speed], ['MAG', m.magic]].forEach(([label, value], i) => {
    const x = PAD + (i % 2) * (half + 16);
    const top = y + Math.floor(i / 2) * 76;
    box(ctx, x, top, half, 64, 12, 'rgba(0,0,0,.45)');
    text(ctx, String(label), x + 24, top + 33, `600 32px ${SANS}`, '#a8977a');
    text(ctx, String(value), x + half - 24, top + 33, `800 38px ${SANS}`, el.color2, 'right');
  });
  y += 176;

  // Magias
  text(ctx, 'MAGIAS', PAD, y, `700 32px ${SERIF}`, '#f0c040');
  y += 32;
  const ids = [...(m.skills ?? []), ...(m.unstableSkill ? [m.unstableSkill] : [])];
  const skills = ids.map((id) => SKILLS[id]).filter(Boolean).slice(0, 6);
  if (!skills.length) text(ctx, 'Nenhuma magia aprendida ainda.', PAD, y + 34, `600 30px ${SANS}`, '#a8977a');
  skills.forEach((skill, i) => {
    const x = PAD + (i % 2) * (half + 16);
    const top = y + Math.floor(i / 2) * 82;
    box(ctx, x, top, half, 70, 12, 'rgba(0,0,0,.45)', el.color);
    drawIcon(ctx, skill.icon, x + 40, top + 36, 30, el.color2);
    text(ctx, skill.name, x + 76, top + 36, `700 28px ${SANS}`, '#e8dcc8', 'left', half - 100);
  });

  text(ctx, `Runa Rancher — dia ${day}`, W / 2, H - 58, `600 26px ${SANS}`, '#a8977a', 'center');
  return canvas;
}

/** Compartilha o retrato onde o aparelho permite; senão, baixa a imagem. */
export async function shareMonsterCard(m: Monster, day: number): Promise<void> {
  SERIF = family('--font-cinzel', 'Cinzel, serif');
  SANS = family('--font-nunito', 'Nunito, sans-serif');
  const probe = document.body.appendChild(Object.assign(document.createElement('i'), { className: 'fas fa-fire' }));
  ICON_FONT = getComputedStyle(probe).fontFamily || ICON_FONT;
  probe.remove();
  // As fontes precisam estar carregadas antes de desenhar no canvas.
  await Promise.all(
    [`900 48px ${ICON_FONT}`, `700 62px ${SERIF}`, `700 32px ${SANS}`].map((f) => document.fonts.load(f, f.startsWith('900') ? '\uf06d' : 'A').catch(() => [])),
  );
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
