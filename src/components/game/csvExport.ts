// ===== Exportação de dados do jogo em CSV (análise manual) =====
//
// v0.40.9: Gera 3 arquivos CSV para análise manual em planilha:
//   1. ITENS/EQUIPAMENTOS — nome, origem, função/efeito
//   2. CONQUISTAS — nome, descrição, oculta ou não
//   3. MAGIAS (skills) — nome, custo, nível, efeito
//
// Formato: separador ';' + BOM UTF-8 (\uFEFF) — abre corretamente no Excel
// PT-BR (que espera ';' como separador e UTF-8 com BOM para acentos).

import { ALL_ITEMS, CRAFTING_RECIPES } from './itemsData';
import { SHOP_ITEMS } from './shop';
import { GUILD_AMULET_DEFS } from './guild';
import { ACHIEVEMENTS } from './achievements';
import {
  SKILLS,
  ELEMENTAL_SKILLS,
  GENERAL_SKILLS,
  EXCLUSIVE_SKILLS,
  SKILLS_MASTER,
  UNSTABLE_SKILLS,
  getSkillCooldown,
} from './skills';
import type { Skill } from './skills';
import type { ItemDef } from './types';

// ===== Utilitários CSV =====

// Escapa um campo CSV: envolve em aspas se contém separador/aspas/quebra de linha,
// e duplica aspas internas (padrão RFC 4180).
function csvEscape(value: string): string {
  if (/[";\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// Gera e baixa o arquivo CSV. BOM UTF-8 para Excel reconhecer acentuação.
function downloadCsv(filename: string, rows: (string | number | undefined)[][]): void {
  const csv = rows
    .map((row) => row.map((cell) => csvEscape(String(cell ?? ''))).join(';'))
    .join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ===== 1. ITENS / EQUIPAMENTOS =====

// Categoria → rótulo PT
const CATEGORY_LABELS: Record<string, string> = {
  consumable: 'Consumível',
  material: 'Material',
  equipment: 'Equipamento (amuleto)',
  fusion_catalyst: 'Catalisador de Fusão',
  special: 'Especial',
};

const RARITY_LABELS: Record<string, string> = {
  common: 'Comum',
  uncommon: 'Incomum',
  rare: 'Raro',
  epic: 'Épico',
  legendary: 'Lendário',
};

const STAT_LABELS: Record<string, string> = {
  hpBonus: 'HP',
  atkBonus: 'ATK',
  defBonus: 'DEF',
  speedBonus: 'SPD',
  magicBonus: 'MAG',
  critBonus: 'CRIT%',
  dodgeBonus: 'ESQ%',
};

const EFFECT_KIND_LABELS: Record<string, string> = {
  heal_hp: 'Cura {amount} HP',
  heal_hp_pct: 'Cura {amount} de HP',
  heal_energy: 'Restaura {amount} energia',
  heal_happiness: 'Restaura {amount} felicidade',
  heal_hunger: 'Restaura {amount} fome',
  cure_debuff: 'Cura debuff ({debuffType})',
  cure_all_debuffs: 'Cura todos os debuffs',
  damage_enemy: 'Causa {amount} de dano ({element})',
  damage_enemy_pct: 'Causa {amount} de dano ({element})',
  buff_atk: '+{amount} ATK por {buffTurns} turnos',
  buff_def: '+{amount} DEF por {buffTurns} turnos',
  buff_spd: '+{amount} SPD por {buffTurns} turnos',
  buff_mag: '+{amount} MAG por {buffTurns} turnos',
  buff_shield: 'Escudo de {amount} por {buffTurns} turnos',
  grant_exp: 'Concede {amount} EXP',
  grant_gold: 'Concede {amount} ouro',
};

// Sumariza o efeito estruturado do item em texto PT.
function describeItemEffect(item: ItemDef): string[] {
  const parts: string[] = [];
  const eff = item.effect;
  if (eff) {
    const tmpl = EFFECT_KIND_LABELS[eff.kind];
    if (tmpl) {
      parts.push(
        tmpl
          .replace('{amount}', String(eff.amount ?? ''))
          .replace('{debuffType}', eff.debuffType ?? '')
          .replace('{buffTurns}', String(eff.buffTurns ?? ''))
          .replace('{element}', eff.element ?? ''),
      );
    }
  }
  const sb = item.statBonus;
  if (sb) {
    const bonuses: string[] = [];
    for (const [key, label] of Object.entries(STAT_LABELS)) {
      const v = (sb as Record<string, number | undefined>)[key];
      if (v) bonuses.push(key === 'critBonus' || key === 'dodgeBonus' ? `+${Math.round(v * 100)}${label}` : `+${v} ${label}`);
    }
    if (bonuses.length > 0) parts.push(`Bônus: ${bonuses.join(', ')}`);
  }
  if (item.battleStartShieldPct) parts.push(`Escudo inicial: ${Math.round(item.battleStartShieldPct * 100)}% do HP máx`);
  if (item.doubleShadowPct) parts.push(`Sombra Duplicada: +${Math.round(item.doubleShadowPct * 100)}% do dano refletido ao inimigo`);
  if (item.returnMagicPct) parts.push(`Mágica de Retorno: reflete ${Math.round(item.returnMagicPct * 100)}% do dano mágico`);
  if (item.fusionResult) parts.push(`Fusão → ${item.fusionResult}`);
  if (item.usableInBattle) parts.push('Usável em batalha');
  if (item.usableInRanch) parts.push('Usável no rancho');
  return parts;
}

// Determina a(s) ORIGEM(ns) do item: loja, craft, guilda, categoria base.
function describeItemOrigin(item: ItemDef): string {
  const sources: string[] = [];
  const inShop = SHOP_ITEMS.some((s) => s.id === item.id);
  const inCraft = CRAFTING_RECIPES.some((r) => r.resultItemId === item.id);
  const inGuild = GUILD_AMULET_DEFS.some((g) => g.id === item.id);
  if (inShop) sources.push('Loja');
  if (inCraft) sources.push('Craft (receita)');
  if (inGuild) sources.push('Guilda');
  if (sources.length === 0) {
    // Fallback pela categoria: materiais vêm de drops/coleta, catalisadores de
    // exploração/fusão, equipamentos de drops, especiais de eventos.
    switch (item.category) {
      case 'material': sources.push('Drops / coleta'); break;
      case 'equipment': sources.push('Drop / recompensa'); break;
      case 'fusion_catalyst': sources.push('Exploração / drops raros'); break;
      case 'special': sources.push('Evento / especial'); break;
      case 'consumable': sources.push('Consumível'); break;
      default: sources.push('—');
    }
  }
  return sources.join(' + ');
}

export function exportItemsCsv(): void {
  const rows: (string | number | undefined)[][] = [
    ['ID', 'Nome', 'Categoria', 'Raridade', 'Origem', 'Função/Efeito', 'Preço de Venda', 'Vendável'],
  ];
  for (const item of ALL_ITEMS) {
    const funcParts = [item.description, ...describeItemEffect(item)].filter(Boolean);
    rows.push([
      item.id,
      item.name,
      CATEGORY_LABELS[item.category] ?? item.category,
      RARITY_LABELS[item.rarity] ?? item.rarity,
      describeItemOrigin(item),
      funcParts.join(' | '),
      item.sellPrice,
      item.sellable ? 'Sim' : 'Não',
    ]);
  }
  downloadCsv(`runa_itens_equipamentos.csv`, rows);
}

// ===== 2. CONQUISTAS =====

export function exportAchievementsCsv(): void {
  const rows: (string | number | undefined)[][] = [
    ['ID', 'Nome', 'Descrição', 'Oculta (spoiler)'],
  ];
  for (const a of ACHIEVEMENTS) {
    rows.push([a.id, a.name, a.description, a.hidden ? 'Sim' : 'Não']);
  }
  downloadCsv(`runa_conquistas.csv`, rows);
}

// ===== 3. MAGIAS (Skills) =====

// Rotula a categoria da skill a partir da(s) fonte(s) em que ela aparece.
function buildSkillSourceMap(): Map<string, string> {
  const map = new Map<string, string>();
  const add = (id: string, label: string) => {
    const prev = map.get(id);
    map.set(id, prev ? `${prev} + ${label}` : label);
  };
  for (const el of Object.keys(ELEMENTAL_SKILLS) as (keyof typeof ELEMENTAL_SKILLS)[]) {
    for (const sk of ELEMENTAL_SKILLS[el]) add(sk.id, `Elemental ${el}`);
  }
  for (const sk of GENERAL_SKILLS) add(sk.id, 'Geral');
  for (const pairKey of Object.keys(EXCLUSIVE_SKILLS)) {
    add(EXCLUSIVE_SKILLS[pairKey].basic.id, `Exclusiva (${pairKey})`);
    add(EXCLUSIVE_SKILLS[pairKey].super.id, `Exclusiva Suprema (${pairKey})`);
  }
  for (const el of Object.keys(SKILLS_MASTER) as (keyof typeof SKILLS_MASTER)[]) {
    for (const sk of SKILLS_MASTER[el]) add(sk.id, `Mestre ${el} (lvl 25)`);
  }
  for (const el of Object.keys(UNSTABLE_SKILLS) as (keyof typeof UNSTABLE_SKILLS)[]) {
    add(UNSTABLE_SKILLS[el].id, `Instável ${el} (ultimate)`);
  }
  return map;
}

export function exportSpellsCsv(): void {
  const sourceMap = buildSkillSourceMap();
  const CATEGORY_LABELS_SKILL: Record<string, string> = {
    offensive: 'Ofensiva',
    defensive: 'Defensiva',
    utility: 'Utilitária',
  };
  const rows: (string | number | undefined)[][] = [
    ['ID', 'Nome', 'Tipo/Origem', 'Elemento', 'Categoria', 'Nível Requerido', 'Custo (energia)', 'Cooldown', 'Efeito'],
  ];
  // SKILLS é o mapa unificado (todas as skills registradas).
  const skills = Object.values(SKILLS) as Skill[];
  skills.sort((a, b) => a.element.localeCompare(b.element) || a.levelReq - b.levelReq || a.name.localeCompare(b.name));
  for (const sk of skills) {
    rows.push([
      sk.id,
      sk.name,
      sourceMap.get(sk.id) ?? '—',
      sk.element,
      CATEGORY_LABELS_SKILL[sk.category] ?? sk.category,
      sk.levelReq,
      sk.energyCost,
      getSkillCooldown(sk),
      sk.description,
    ]);
  }
  downloadCsv(`runa_magias.csv`, rows);
}
