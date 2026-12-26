import type { Monster } from '../types';
import { drawMonster, gBE, gE, gET, gFN } from '../monsterDraw';
import { RARITIES, type Rarity } from '../rarity';
import { SKILLS } from '../skills';
import { drawBattleScenery, drawContactShadow } from './battleScenery';

const W = 1080;
const H = 1590;
const SCALE = 0.75; // resolução do arquivo: menos pixels = geração mais rápida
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

/** Selo de raridade: é o do rancho ampliado, com todas as medidas lidas do CSS. */
function drawRarityBadge(ctx: Ctx, id: Rarity, right: number, cy: number): void {
  const { name, icon } = RARITIES[id];
  const probe = document.body.appendChild(Object.assign(document.createElement('span'), { className: `rr-rarity-badge rr-rarity-${id}` }));
  probe.innerHTML = `<i class="fas ${icon}"></i>${name}`;
  probe.style.animation = 'none';
  const css = getComputedStyle(probe);
  const k = 3.2; // px da tela → px da carta
  const px = (v: string) => (parseFloat(v) || 0) * k;
  const size = px(css.fontSize);
  const spacing = px(css.letterSpacing);
  const pad = px(css.paddingLeft);
  const gap = px(css.columnGap);
  const line = px(css.borderTopWidth);
  const height = probe.getBoundingClientRect().height * k;
  const iconW = (probe.firstElementChild as HTMLElement).getBoundingClientRect().width * k;
  const font = `${css.fontWeight} ${size}px ${css.fontFamily}`;
  const color = css.color;
  const border = css.borderTopColor;
  // O lendário usa degradê (background-image); os demais, cor sólida.
  const fills = css.backgroundImage.match(/rgba?\([^)]+\)/g) ?? [css.backgroundColor];
  const glow = css.boxShadow.match(/rgba?\([^)]+\)/)?.[0];
  probe.remove();

  const label = name.toUpperCase();
  ctx.save();
  ctx.font = font;
  ctx.letterSpacing = `${spacing}px`;
  const width = line * 2 + pad * 2 + iconW + gap + ctx.measureText(label).width;
  const x = right - width;
  const top = cy - height / 2;
  const fill = ctx.createLinearGradient(x, top, right, top + height);
  fill.addColorStop(0, fills[0]);
  fill.addColorStop(1, fills[fills.length - 1]);
  ctx.save();
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 10 * k;
  }
  box(ctx, x + line / 2, top + line / 2, width - line, height - line, height / 2, fill, border, line);
  ctx.restore();
  drawIcon(ctx, icon, x + line + pad + iconW / 2, cy, size, color);
  text(ctx, label, x + line + pad + iconW + gap, cy + 1, font, color);
  ctx.restore();
}

function paintCard(m: Monster, day: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0b0806'; // JPEG não tem transparência nos cantos
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(SCALE, SCALE);
  const el = gE(m);

  // Moldura na cor do elemento
  const frame = ctx.createLinearGradient(0, 0, W, H);
  frame.addColorStop(0, el.color2);
  frame.addColorStop(0.5, el.color);
  frame.addColorStop(1, el.color3);
  box(ctx, 0, 0, W, H, 48, frame);
  box(ctx, 24, 24, W - 48, H - 48, 34, '#0b0806', m.shiny ? '#FFD700' : 'rgba(255,255,255,.25)', m.shiny ? 6 : 3);
  const tint = ctx.createLinearGradient(0, 24, 0, H - 24);
  tint.addColorStop(0, el.color + '30');
  tint.addColorStop(0.55, el.color + '0a');
  tint.addColorStop(1, el.color + '1c');
  box(ctx, 24, 24, W - 48, H - 48, 34, tint);

  // Cabeçalho: ícone do elemento, nome, cromático e nível
  ctx.beginPath();
  ctx.arc(PAD + 46, 102, 46, 0, Math.PI * 2);
  ctx.fillStyle = el.color;
  ctx.fill();
  drawIcon(ctx, el.icon, PAD + 46, 104, 48, '#fff');
  text(ctx, m.name, PAD + 116, 106, `700 40px ${SERIF}`, '#f0c040', 'left', INNER - 370);
  if (m.shiny) {
    const nameW = Math.min(ctx.measureText(m.name).width, INNER - 370);
    ctx.save();
    ctx.shadowColor = '#FFD700';
    ctx.shadowBlur = 24;
    text(ctx, '✨', PAD + 132 + nameW, 100, `36px ${SANS}`, '#FFD700');
    ctx.restore();
  }
  text(ctx, `Nv.${m.level}/${m.maxLevel}`, W - PAD, 106, `700 34px ${SERIF}`, '#e8dcc8', 'right');

  // Janela da arte, com o cenário do elemento
  const art = document.createElement('canvas');
  art.width = INNER * SCALE;
  art.height = ART_H * SCALE;
  const a = art.getContext('2d')!;
  a.scale(SCALE, SCALE);
  drawBattleScenery(a, INNER, ART_H, gET(m), 0);
  a.fillStyle = 'rgba(0,0,0,.45)';
  a.fillRect(0, 0, INNER, ART_H);
  const glow = a.createRadialGradient(INNER / 2, ART_H * 0.5, 40, INNER / 2, ART_H * 0.5, INNER * 0.6);
  glow.addColorStop(0, el.color + '44');
  glow.addColorStop(1, el.color + '00');
  a.fillStyle = glow;
  a.fillRect(0, 0, INNER, ART_H);
  drawContactShadow(a, INNER / 2, ART_H * 0.82, 4);
  drawMonster(a, m, INNER / 2, ART_H * 0.52, 3.8, 0.4);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(PAD, ART_Y, INNER, ART_H, 20);
  ctx.clip();
  ctx.drawImage(art, PAD, ART_Y, INNER, ART_H);
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(PAD, ART_Y, INNER, ART_H, 20);
  ctx.strokeStyle = el.color2;
  ctx.lineWidth = 6;
  ctx.stroke();

  // Linha de tipo
  let y = ART_Y + ART_H + 22;
  box(ctx, PAD, y, INNER, 70, 14, 'rgba(0,0,0,.45)', el.color);
  text(ctx, `${el.name} — ${gFN(m)}${(m.generation ?? 1) >= 2 ? ` · G${m.generation}` : ''}`, PAD + 24, y + 36, `700 32px ${SANS}`, '#e8dcc8', 'left', INNER - 340);
  drawRarityBadge(ctx, m.rarity ?? 'common', W - PAD - 16, y + 35);

  // Só atributos fixos: o que muda no dia a dia fica no rancho.
  y += 96;
  const half = (INNER - 16) / 2;
  const stat = (label: string, value: number, x: number, top: number, width: number) => {
    box(ctx, x, top, width, 64, 12, 'rgba(0,0,0,.45)');
    text(ctx, label, x + 24, top + 33, `600 32px ${SANS}`, '#a8977a');
    text(ctx, String(value), x + width - 24, top + 33, `800 38px ${SANS}`, el.color2, 'right');
  };
  stat('HP MÁX', m.maxHp, PAD, y, INNER);
  [['ATK', m.attack], ['DEF', m.defense], ['SPD', m.speed], ['MAG', m.magic]].forEach(([label, value], i) => {
    stat(String(label), Number(value), PAD + (i % 2) * (half + 16), y + 76 + Math.floor(i / 2) * 76, half);
  });
  y += 260;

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
    [`900 48px ${ICON_FONT}`, `700 40px ${SERIF}`, `700 32px ${SANS}`].map((f) => document.fonts.load(f, f.startsWith('900') ? '\uf06d' : 'A').catch(() => [])),
  );
  const blob = await new Promise<Blob | null>((done) => paintCard(m, day).toBlob(done, 'image/jpeg', 0.9));
  if (!blob) throw new Error('Não foi possível gerar o retrato');
  const file = new File([blob], `${m.name}.jpg`, { type: 'image/jpeg' });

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
