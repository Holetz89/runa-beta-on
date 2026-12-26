// Sistema de Loja do Runa Rancher
// Itens consumíveis e permanentes que dão bônus

import { maxEnergy } from './loot';
import type { TempBuffs } from './types';

export type ItemType = 'consumable' | 'permanent';

export interface ShopItem {
  id: string;
  name: string;
  description: string;
  icon: string;
  cost: number;
  type: ItemType;
  // efeitos
  effect: {
    hp?: number; // restaura HP
    energy?: number; // restaura energia
    happiness?: number; // restaura felicidade
    hunger?: number; // restaura fome
    statBonus?: { stat: 'attack' | 'defense' | 'speed' | 'magic'; bonus: number }; // bônus permanente de stat (respeita cap)
    tempBuff?: { stat: keyof TempBuffs; amount: number }; // buff temporário duradouro (bypassa cap, máx +20/stat)
    exp?: number; // ganho de EXP
    gold?: number; // ganho de ouro (investimento)
  };
  color: string;
}

export const SHOP_ITEMS: ShopItem[] = [
  // Consumíveis
  {
    id: 'potion_hp',
    name: 'Poção de Cura',
    description: 'Restaura 50 HP do monstro ativo. Vai para o inventário.',
    icon: 'fa-flask',
    cost: 30,
    type: 'consumable',
    effect: { hp: 50 },
    color: '#2ecc71',
  },
  {
    id: 'potion_hp_max',
    name: 'Elixir Máximo',
    description: 'Restaura TODO o HP do monstro ativo (cura completa).',
    icon: 'fa-flask-vial',
    // Custo DINAMICO: 50 + maxHp*0.5 (calculado em getDynamicCost).
    // Base 50 aqui é apenas referência — o custo real é calculado em runtime.
    cost: 50,
    type: 'consumable',
    effect: { hp: 9999 },
    color: '#27ae60',
  },
  {
    id: 'potion_energy',
    name: 'Elixir de Energia',
    description: 'Restaura 40 de energia do monstro ativo.',
    icon: 'fa-bolt',
    // Custo aumentado: recurso raro e controlado (era 25, depois 60).
    cost: 100,
    type: 'consumable',
    effect: { energy: 40 },
    color: '#5dade2',
  },
  {
    id: 'potion_happy',
    name: 'Doce Especial',
    description: 'Restaura 30 de felicidade do monstro ativo.',
    icon: 'fa-candy-cane',
    cost: 20,
    type: 'consumable',
    effect: { happiness: 30 },
    color: '#ff5a7a',
  },
  {
    id: 'feast',
    name: 'Banquete Real',
    description: 'Refeição completa: +30 HP, +20 energia, +30 felicidade, +50 saciedade.',
    icon: 'fa-utensils',
    cost: 250,
    type: 'consumable',
    // Energia reduzida em 10 (era 30) — banquete é uma refeição, não um estimulante.
    effect: { hp: 30, energy: 20, happiness: 30, hunger: 50 },
    color: '#f0c040',
  },
  {
    id: 'exp_crystal',
    name: 'Cristal de EXP',
    description: 'Ganha 50 EXP instantaneamente para o monstro ativo.',
    icon: 'fa-gem',
    cost: 50,
    type: 'consumable',
    effect: { exp: 50 },
    color: '#b388ff',
  },
  // Semente de Ouro: planta que cresce em 5 dias, recompensa baseada em kills
  {
    id: 'gold_seed',
    name: 'Semente de Ouro',
    description: 'Plante uma semente e colha frutos dourados.',
    icon: 'fa-seedling',
    cost: 100,
    type: 'consumable',
    effect: { gold: 0 }, // handled specially — recompensa calculada ao colher
    color: '#f0c040',
  },
  // Cristal Vital (HP máximo) — movido para antes dos elixires de stat
  {
    id: 'elixir_maxhp',
    name: 'Cristal Vital',
    description: '+20 HP máximo permanente (não respeita o cap).',
    icon: 'fa-heart',
    cost: 200,
    type: 'permanent',
    effect: { statBonus: { stat: 'attack', bonus: 0 }, hp: 0 }, // handled specially
    color: '#e91e63',
  },
  // Elixires de stat permanente (respeitam o cap de base)
  {
    id: 'elixir_atk',
    name: 'Elixir de Forca',
    description: '+5 ATK permanente no monstro ativo.',
    icon: 'fa-hand-fist',
    cost: 150,
    type: 'permanent',
    effect: { statBonus: { stat: 'attack', bonus: 5 } },
    color: '#e74c3c',
  },
  {
    id: 'elixir_def',
    name: 'Elixir de Defesa',
    description: '+5 DEF permanente no monstro ativo.',
    icon: 'fa-shield-halved',
    cost: 150,
    type: 'permanent',
    effect: { statBonus: { stat: 'defense', bonus: 5 } },
    color: '#3498db',
  },
  {
    id: 'elixir_spd',
    name: 'Elixir de Agilidade',
    description: '+5 SPD permanente no monstro ativo.',
    icon: 'fa-bolt-lightning',
    cost: 150,
    type: 'permanent',
    effect: { statBonus: { stat: 'speed', bonus: 5 } },
    color: '#f39c12',
  },
  {
    id: 'elixir_mag',
    name: 'Elixir Arcano',
    description: '+5 MAG permanente no monstro ativo.',
    icon: 'fa-wand-sparkles',
    cost: 150,
    type: 'permanent',
    effect: { statBonus: { stat: 'magic', bonus: 5 } },
    color: '#9b59b6',
  },
  // === Tônicos (buffs temporários duradouros — bypassam o cap, máx +20 por stat) ===
  // Mais baratos que Elixires permanentes, mas somam numa camada separada (pós-cap).
  // Permitem que monstros no nível máximo (com stats no cap) ganhem força extra.
  {
    id: 'tonic_atk',
    name: 'Tonico de Furia',
    description: '+8 ATK temporário (bypassa o cap, dura 1 semana).',
    icon: 'fa-fire-flame-curved',
    cost: 80,
    type: 'permanent',
    effect: { tempBuff: { stat: 'attack', amount: 8 } },
    color: '#ff6b35',
  },
  {
    id: 'tonic_def',
    name: 'Tonico de Guarda',
    description: '+8 DEF temporário (bypassa o cap, dura 1 semana).',
    icon: 'fa-shield',
    cost: 80,
    type: 'permanent',
    effect: { tempBuff: { stat: 'defense', amount: 8 } },
    color: '#3aa6ff',
  },
  {
    id: 'tonic_spd',
    name: 'Tonico de Velocidade',
    description: '+8 SPD temporário (bypassa o cap, dura 1 semana).',
    icon: 'fa-wind',
    cost: 80,
    type: 'permanent',
    effect: { tempBuff: { stat: 'speed', amount: 8 } },
    color: '#f7d046',
  },
  {
    id: 'tonic_mag',
    name: 'Tonico Arcano',
    description: '+8 MAG temporário (bypassa o cap, dura 1 semana).',
    icon: 'fa-hat-wizard',
    cost: 80,
    type: 'permanent',
    effect: { tempBuff: { stat: 'magic', amount: 8 } },
    color: '#a06bd9',
  },
];

export function getShopItem(id: string): ShopItem | undefined {
  return SHOP_ITEMS.find((x) => x.id === id);
}

// ===== Custo dinâmico de itens =====
// Alguns itens têm custo que varia conforme o estado do monstro ativo:
// - Elixir Maior (potion_hp_max): proporcional ao HP máximo (50 + maxHp*0.5).
//   Ex: maxHp 100 → 100, maxHp 200 → 150, maxHp 300 → 200, maxHp 500 → 300.
// - Cristal de EXP (exp_crystal): base + usos semanais × 15 (calculado no caller).
// - Demais itens: custo fixo (item.cost).
// O caller (buyItem / ShopModal) deve usar esta função em vez de item.cost direto.
export function getDynamicCost(item: ShopItem, monster?: { maxHp?: number } | null, expCrystalUsesThisWeek = 0): number {
  if (item.id === 'potion_hp_max') {
    const maxHp = monster?.maxHp ?? 100;
    return Math.floor(50 + maxHp * 0.5);
  }
  if (item.id === 'exp_crystal') {
    return item.cost + expCrystalUsesThisWeek * 15;
  }
  return item.cost;
}

// Aplica o efeito de um item ao monstro
export function applyItemEffect(m: {
  hp: number;
  maxHp: number;
  energy: number;
  happiness: number;
  hunger: number;
  attack: number;
  defense: number;
  speed: number;
  magic: number;
  exp: number;
  expNext: number;
  maxAttack?: number;
  maxDefense?: number;
  maxSpeed?: number;
  maxMagic?: number;
  maxEnergy?: number;
}, item: ShopItem): { hp?: number; energy?: number; happiness?: number; leveledUp?: boolean } {
  const result: { hp?: number; energy?: number; happiness?: number; leveledUp?: boolean } = {};
  if (item.effect.hp) {
    const before = m.hp;
    m.hp = Math.min(m.maxHp, m.hp + item.effect.hp);
    result.hp = m.hp - before;
  }
  if (item.effect.energy) {
    const before = m.energy;
    m.energy = Math.min(maxEnergy(m), m.energy + item.effect.energy);
    result.energy = m.energy - before;
  }
  if (item.effect.happiness) {
    const before = m.happiness;
    m.happiness = Math.min(100, m.happiness + item.effect.happiness);
    result.happiness = m.happiness - before;
  }
  if (item.effect.hunger) {
    m.hunger = Math.min(100, m.hunger + item.effect.hunger);
  }
  if (item.effect.exp) {
    m.exp += item.effect.exp;
  }
  if (item.effect.gold) {
    // ouro é adicionado pelo caller
  }
  if (item.effect.statBonus && item.effect.statBonus.bonus > 0) {
    const stat = item.effect.statBonus.stat;
    if (stat === 'attack') m.attack += item.effect.statBonus.bonus;
    else if (stat === 'defense') m.defense += item.effect.statBonus.bonus;
    else if (stat === 'speed') m.speed += item.effect.statBonus.bonus;
    else if (stat === 'magic') m.magic += item.effect.statBonus.bonus;
    // Aplica cap após adicionar (elixires permanentes respeitam o cap de base)
    const capMap = { attack: m.maxAttack, defense: m.maxDefense, speed: m.maxSpeed, magic: m.maxMagic } as const;
    const cap = capMap[stat];
    if (cap != null && m[stat] > cap) m[stat] = cap;
  }
  // Cristal Vital: +20 HP max
  if (item.id === 'elixir_maxhp') {
    m.maxHp += 20;
    m.hp += 20;
    result.hp = (result.hp || 0) + 20;
  }
  // tempBuff é tratado pelo caller (buyItem) via addTempBuff — não aqui, pois
  // addTempBuff precisa do objeto Monster completo (com tempBuffs field).
  return result;
}
