// ===== Task 2C: Sistema de Habilidades/Magias de Combate =====
//
// Cada monstro aprende 4 habilidades (1 básica no Lvl 1, +1 geral no Lvl 5,
// +1 elemental no Lvl 10, +1 elemental/super no Lvl 15).
//
// Total: 24 elementais (6 elementos × 4) + 5 gerais + 16 exclusivas (8 pares × 2) = 45 skills.
//
// Implementação segue INSTRUCOES_IMPLEMENTACAO.txt seção 12 (v3 — correção completa).

import type { ElementKey, Monster } from './types';
import { EXCL_PAIRS } from './data';
import { gBE } from './monsterDraw';

export interface Skill {
  id: string;
  name: string;
  description: string;
  icon: string; // FontAwesome
  category: 'offensive' | 'defensive' | 'utility';
  element: ElementKey | 'general';
  levelReq: 1 | 5 | 10 | 15 | 20 | 25;
  energyCost: number;
  effect: {
    damage?: number | string; // multiplicador de dano (ex: 1.5 = 150% do ATK/MAG/SPD) OU fórmula mista (LIST-0609-BATCH2): '1.5*spd+1.0*mag'
    damageType?: 'physical' | 'magical' | 'speed';
    debuff?: { type: string; chance: number; turns: number; potency: number };
    buff?: { stat: 'attack' | 'defense' | 'speed' | 'magic'; amount: number; turns: number };
    heal?: number; // % do HP máximo (0.15 = 15%)
    shield?: number | string; // absorve X de dano (valor absoluto) OU fórmula mista (LIST-0609-BATCH2): '1.0*def+0.5*mag'
    shieldDuration?: number; // turnos restantes do escudo (LIST-0609-BATCH2: te_bulwark)
    cureDebuff?: boolean; // remove debuffs negativos do jogador
    stealStat?: 'attack' | 'defense' | 'speed' | 'magic'; // drena stat do inimigo
    reflectDamage?: number; // % do dano refletido (0.5 = 50%)
    reflectDuration?: number; // turnos de reflect (LIST-0609-BATCH2: ig_thorns)
    reflectStat?: string; // fórmula base de reflect (mixed-stat, ex: '0.8*def+0.6*atk') — garantia mínima de reflect
    extraAttack?: boolean; // ataca 2x no mesmo turno (segundo golpe a 80%)
    ignoreDefense?: number; // % da defesa ignorada (0.5 = ignora 50%)
    // Extensões opcionais além do template do spec — necessárias para representar
    // efeitos especiais descritos nas tabelas da seção 12 (life leech, debuff immune, fuga garantida).
    lifeLeech?: number; // % do dano causado curado como HP (0.5 = cura 50% do dano)
    debuffImmune?: number; // turnos de imunidade a debuffs
    fleeGuaranteed?: boolean; // próxima tentativa de fuga sempre funciona
    // ===== LIST-0609-BATCH2: self-healing baseado em fórmula (não % do HP máximo) =====
    // Usado por lu_judgment ('0.2*maxHp' = 20% do HP máximo em valor absoluto).
    // Diferente de `heal` (que é uma fração 0..1 do maxHp), selfHeal é uma fórmula
    // completa parseada por parseStatFormula — pode combinar múltiplos stats.
    selfHeal?: string;
  };
  // ===== LIST-0609-BATCH2: Charged attack skills =====
  // chargeTurns: 1 significa que a skill precisa de 1 turno de carga antes de
  // desferir dano. No primeiro uso, o player entra em "charging" (sem dano, turno
  // passa ao inimigo). No próximo turno, qualquer ação de dano do player recebe
  // +50% de multiplicador (charge bonus) e reseta o estado de charging.
  // Cooldown NÃO é aplicado na fase de carga — só quando a skill desferir dano.
  chargeTurns?: number;
  color: string;
}

// ===== HABILIDADES ELEMENTAIS — 4 skills por elemento =====
// Ordem em cada array: [básica Lvl1, def/út Lvl10, ofensiva Lvl10, super Lvl15]

export const ELEMENTAL_SKILLS: Record<ElementKey, Skill[]> = {
  ignis: [
    {
      id: 'ig_basic',
      name: 'Chama',
      description: '120% MAG + 20% chance de queimadura (3 HP/2 turnos).',
      icon: 'fa-fire',
      category: 'offensive',
      element: 'ignis',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'magical',
        debuff: { type: 'burn', chance: 0.20, turns: 2, potency: 3 },
      },
      color: '#FF4500',
    },
    {
      id: 'ig_fireball',
      name: 'Bola de Fogo',
      description: '130% MAG + 40% chance de queimadura (5 HP/3 turnos).',
      icon: 'fa-fire-flame-curved',
      category: 'offensive',
      element: 'ignis',
      levelReq: 10,
      energyCost: 5,
      effect: {
        damage: 1.3,
        damageType: 'magical',
        debuff: { type: 'burn', chance: 0.40, turns: 3, potency: 5 },
      },
      color: '#FF4500',
    },
    {
      id: 'ig_shield',
      name: 'Escudo Flamejante',
      description: 'Reflete 50% do dano recebido por 3 turnos + cura 10% HP.',
      icon: 'fa-shield-halved',
      category: 'defensive',
      element: 'ignis',
      levelReq: 10,
      energyCost: 5,
      effect: {
        reflectDamage: 0.5,
        heal: 0.10,
      },
      color: '#FF4500',
    },
    {
      id: 'ig_inferno',
      name: 'Inferno',
      description: '150% MAG + 60% chance de queimadura (8 HP/3 turnos).',
      icon: 'fa-meteor',
      category: 'offensive',
      element: 'ignis',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.5,
        damageType: 'magical',
        debuff: { type: 'burn', chance: 0.60, turns: 3, potency: 8 },
      },
      color: '#FF4500',
    },
    // ===== LIST-0609-BATCH2: charged attack skill (Ignis) =====
    {
      id: 'ig_eruption',
      name: 'Erupção',
      description: 'Carrega por 1 turno. Causa 180% MAG de dano de fogo e aplica queimadura.',
      icon: 'fa-volcano',
      category: 'offensive',
      element: 'ignis',
      levelReq: 15,
      energyCost: 6,
      chargeTurns: 1,
      effect: {
        damage: '1.8*mag',
        damageType: 'magical',
        debuff: { type: 'burn', chance: 1.0, turns: 3, potency: 8 },
      },
      color: '#FF4500',
    },
    // ===== LIST-0609-BATCH2: mixed-stat defensive skill (Ignis + DEF) =====
    {
      id: 'ig_thorns',
      name: 'Armadura de Espinhos',
      description: 'Reflete 50% do dano recebido por 2 turnos. Baseado em 80% DEF + 60% ATK.',
      icon: 'fa-bug',
      category: 'defensive',
      element: 'ignis',
      levelReq: 10,
      energyCost: 4,
      effect: {
        reflectDamage: 0.5,
        reflectDuration: 2,
        reflectStat: '0.8*def+0.6*atk',
      },
      color: '#FF4500',
    },
    // ===== 0809-75b: mixed-stat skills (Ignis) — hybrid ATK/MAG/DEF/SPD builds, sum > 100% =====
    {
      id: 'mx_ignis_basic',
      name: 'Brasa Cortante',
      description: 'Causa 72% ATK + 48% MAG de dano + 20% chance de queimadura (3 HP/2 turnos).',
      icon: 'fa-fire-flame-simple',
      category: 'offensive',
      element: 'ignis',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: '0.72*atk+0.48*mag',
        damageType: 'magical',
        debuff: { type: 'burn', chance: 0.20, turns: 2, potency: 3 },
      },
      color: '#FF4500',
    },
    {
      id: 'mx_ignis_lvl5',
      name: 'Brasa Vital',
      description: 'Causa 48% DEF + 72% MAG de dano + cura 10% HP.',
      icon: 'fa-shield-halved',
      category: 'utility',
      element: 'ignis',
      levelReq: 5,
      energyCost: 4,
      effect: {
        damage: '0.48*def+0.72*mag',
        damageType: 'magical',
        heal: 0.10,
      },
      color: '#FF4500',
    },
    {
      id: 'mx_ignis_lvl10',
      name: 'Golpe Vulcânico',
      description: 'Causa 90% ATK + 60% DEF de dano + 40% chance de queimadura (5 HP/3 turnos).',
      icon: 'fa-volcano',
      category: 'offensive',
      element: 'ignis',
      levelReq: 10,
      energyCost: 5,
      effect: {
        damage: '0.90*atk+0.60*def',
        damageType: 'physical',
        debuff: { type: 'burn', chance: 0.40, turns: 3, potency: 5 },
      },
      color: '#FF4500',
    },
    {
      id: 'mx_ignis_ult',
      name: 'Tempestade Flamejante',
      description: 'Causa 90% SPD + 90% MAG de dano + 60% chance de queimadura (8 HP/3 turnos).',
      icon: 'fa-tornado',
      category: 'offensive',
      element: 'ignis',
      levelReq: 15,
      energyCost: 7,
      effect: {
        damage: '0.90*spd+0.90*mag',
        damageType: 'speed',
        debuff: { type: 'burn', chance: 0.60, turns: 3, potency: 8 },
      },
      color: '#FF4500',
    },
  ],
  terra: [
    {
      id: 'te_basic',
      name: 'Pedra',
      description: '120% ATK + 10% chance de atordoar (1 turno).',
      icon: 'fa-mountain',
      category: 'offensive',
      element: 'terra',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'physical',
        debuff: { type: 'stun', chance: 0.10, turns: 1, potency: 0 },
      },
      color: '#8B6914',
    },
    {
      id: 'te_barrier',
      name: 'Barreira',
      description: 'Escudo absorve dano baseado em DEF+MAG por 2 turnos.',
      icon: 'fa-shield',
      category: 'defensive',
      element: 'terra',
      levelReq: 10,
      energyCost: 5,
      effect: {
        shield: '0.8*def+0.4*mag',
        shieldDuration: 2,
      },
      color: '#8B6914',
    },
    {
      id: 'te_quake',
      name: 'Terremoto',
      description: '140% ATK + 50% chance de atordoar (1 turno).',
      icon: 'fa-house-crack',
      category: 'offensive',
      element: 'terra',
      levelReq: 10,
      energyCost: 6,
      effect: {
        damage: 1.4,
        damageType: 'physical',
        debuff: { type: 'stun', chance: 0.50, turns: 1, potency: 0 },
      },
      color: '#8B6914',
    },
    {
      id: 'te_monolith',
      name: 'Monólito',
      description: '160% ATK + imune a debuffs por 2 turnos.',
      icon: 'fa-cube',
      category: 'offensive',
      element: 'terra',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.6,
        damageType: 'physical',
        debuffImmune: 2,
      },
      color: '#8B6914',
    },
    // ===== LIST-0609-BATCH2: charged attack skill (Terra) =====
    {
      id: 'te_tremor',
      name: 'Tremor',
      description: 'Carrega por 1 turno. Causa 180% ATK de dano e atordoa o inimigo.',
      icon: 'fa-house-crack',
      category: 'offensive',
      element: 'terra',
      levelReq: 15,
      energyCost: 6,
      chargeTurns: 1,
      effect: {
        damage: '1.8*atk',
        damageType: 'physical',
        debuff: { type: 'stun', chance: 1.0, turns: 1, potency: 0 },
      },
      color: '#8B6914',
    },
    // ===== LIST-0609-BATCH2: mixed-stat defensive skill (Terra + MAG) =====
    {
      id: 'te_bulwark',
      name: 'Fortaleza',
      description: 'Escudo baseado em 100% DEF + 50% MAG. Dura 3 turnos.',
      icon: 'fa-shield',
      category: 'defensive',
      element: 'terra',
      levelReq: 10,
      energyCost: 4,
      effect: {
        shield: '1.0*def+0.5*mag',
        shieldDuration: 3,
      },
      color: '#8B6914',
    },
    // ===== 0809-75b: mixed-stat skills (Terra) — hybrid ATK/MAG/DEF/SPD builds, sum > 100% =====
    {
      id: 'mx_terra_basic',
      name: 'Fragmento Afiado',
      description: 'Causa 72% ATK + 48% DEF de dano + 15% chance de atordoar (1 turno).',
      icon: 'fa-cube',
      category: 'offensive',
      element: 'terra',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: '0.72*atk+0.48*def',
        damageType: 'physical',
        debuff: { type: 'stun', chance: 0.15, turns: 1, potency: 0 },
      },
      color: '#8B6914',
    },
    {
      id: 'mx_terra_lvl5',
      name: 'Broquel Acelerado',
      description: 'Causa 48% ATK + 72% SPD de dano + +30% DEF por 3 turnos.',
      icon: 'fa-shoe-prints',
      category: 'utility',
      element: 'terra',
      levelReq: 5,
      energyCost: 4,
      effect: {
        damage: '0.48*atk+0.72*spd',
        damageType: 'speed',
        buff: { stat: 'defense', amount: 0.30, turns: 3 },
      },
      color: '#8B6914',
    },
    {
      id: 'mx_terra_lvl10',
      name: 'Pulso Sísmico',
      description: 'Causa 90% DEF + 60% SPD de dano + 35% chance de atordoar (1 turno).',
      icon: 'fa-house-crack',
      category: 'offensive',
      element: 'terra',
      levelReq: 10,
      energyCost: 5,
      effect: {
        damage: '0.90*def+0.60*spd',
        damageType: 'speed',
        debuff: { type: 'stun', chance: 0.35, turns: 1, potency: 0 },
      },
      color: '#8B6914',
    },
    {
      id: 'mx_terra_ult',
      name: 'Apocalipse Telúrico',
      description: 'Causa 90% ATK + 90% MAG de dano + 50% chance de atordoar (1 turno) + imune a debuffs por 1 turno.',
      icon: 'fa-meteor',
      category: 'offensive',
      element: 'terra',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: '0.90*atk+0.90*mag',
        damageType: 'magical',
        debuff: { type: 'stun', chance: 0.50, turns: 1, potency: 0 },
        debuffImmune: 1,
      },
      color: '#8B6914',
    },
  ],
  aqua: [
    {
      id: 'aq_basic',
      name: 'Jato',
      description: '120% MAG + 15% chance de molhar (reduz SPD inimigo 2 turnos).',
      icon: 'fa-water',
      category: 'offensive',
      element: 'aqua',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'magical',
        debuff: { type: 'slow', chance: 0.15, turns: 2, potency: 0 },
      },
      color: '#008B8B',
    },
    {
      id: 'aq_heal',
      name: 'Onda Curativa',
      description: 'Cura 20% HP + remove 1 debuff negativo.',
      icon: 'fa-heart-pulse',
      category: 'utility',
      element: 'aqua',
      levelReq: 10,
      energyCost: 5,
      effect: {
        heal: 0.20,
        cureDebuff: true,
      },
      color: '#008B8B',
    },
    {
      id: 'aq_whirlpool',
      name: 'Redemoinho',
      description: '120% MAG + 30% chance de atordoar (1 turno).',
      icon: 'fa-hurricane',
      category: 'offensive',
      element: 'aqua',
      levelReq: 10,
      energyCost: 6,
      effect: {
        damage: 1.2,
        damageType: 'magical',
        debuff: { type: 'stun', chance: 0.30, turns: 1, potency: 0 },
      },
      color: '#008B8B',
    },
    {
      id: 'aq_tsunami',
      name: 'Tsunami',
      description: '150% MAG ignora 50% da DEF inimiga.',
      icon: 'fa-water-arrow-up',
      category: 'offensive',
      element: 'aqua',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.5,
        damageType: 'magical',
        ignoreDefense: 0.5,
      },
      color: '#008B8B',
    },
    // ===== LIST-0609-BATCH2: charged attack skill (Aqua) =====
    {
      id: 'aq_tsunami2',
      name: 'Maremoto',
      description: 'Carrega por 1 turno. Causa 160% MAG de dano e cura 30% do dano causado.',
      icon: 'fa-water-arrow-up',
      category: 'offensive',
      element: 'aqua',
      levelReq: 15,
      energyCost: 6,
      chargeTurns: 1,
      effect: {
        damage: '1.6*mag',
        damageType: 'magical',
        lifeLeech: 0.3,
      },
      color: '#008B8B',
    },
    // ===== 0809-75b: mixed-stat skills (Aqua) — hybrid ATK/MAG/DEF/SPD builds, sum > 100% =====
    {
      id: 'mx_aqua_basic',
      name: 'Lâmina Líquida',
      description: 'Causa 72% SPD + 48% MAG de dano + 15% chance de lentidão (2 turnos).',
      icon: 'fa-droplet',
      category: 'offensive',
      element: 'aqua',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: '0.72*spd+0.48*mag',
        damageType: 'speed',
        debuff: { type: 'slow', chance: 0.15, turns: 2, potency: 0 },
      },
      color: '#008B8B',
    },
    {
      id: 'mx_aqua_lvl5',
      name: 'Corrente Revigorante',
      description: 'Causa 48% DEF + 72% MAG de dano + cura 15% HP.',
      icon: 'fa-heart-pulse',
      category: 'utility',
      element: 'aqua',
      levelReq: 5,
      energyCost: 5,
      effect: {
        damage: '0.48*def+0.72*mag',
        damageType: 'magical',
        heal: 0.15,
      },
      color: '#008B8B',
    },
    {
      id: 'mx_aqua_lvl10',
      name: 'Golpe Glacial',
      description: 'Causa 90% ATK + 60% SPD de dano + 35% chance de lentidão (2 turnos).',
      icon: 'fa-snowflake',
      category: 'offensive',
      element: 'aqua',
      levelReq: 10,
      energyCost: 5,
      effect: {
        damage: '0.90*atk+0.60*spd',
        damageType: 'speed',
        debuff: { type: 'slow', chance: 0.35, turns: 2, potency: 0 },
      },
      color: '#008B8B',
    },
    {
      id: 'mx_aqua_ult',
      name: 'Cataclismo Aquoso',
      description: 'Causa 90% DEF + 90% SPD de dano + 50% chance de atordoar (1 turno) + cura 25% do dano causado.',
      icon: 'fa-water-arrow-up',
      category: 'offensive',
      element: 'aqua',
      levelReq: 15,
      energyCost: 7,
      effect: {
        damage: '0.90*def+0.90*spd',
        damageType: 'speed',
        debuff: { type: 'stun', chance: 0.50, turns: 1, potency: 0 },
        lifeLeech: 0.25,
      },
      color: '#008B8B',
    },
  ],
  ventus: [
    {
      id: 've_basic',
      name: 'Brisa',
      description: '120% SPD + 10% chance de cegar (1 turno).',
      icon: 'fa-wind',
      category: 'offensive',
      element: 'ventus',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'speed',
        debuff: { type: 'blind', chance: 0.10, turns: 1, potency: 0 },
      },
      color: '#8899AA',
    },
    {
      id: 've_tailwind',
      name: 'Vento Favorável',
      description: '+50% SPD por 3 turnos (fuga garantida).',
      icon: 'fa-flag',
      category: 'utility',
      element: 'ventus',
      levelReq: 10,
      energyCost: 5,
      effect: {
        buff: { stat: 'speed', amount: 0.5, turns: 3 },
        fleeGuaranteed: true,
      },
      color: '#8899AA',
    },
    {
      id: 've_gust',
      name: 'Rajada',
      description: '120% SPD atacando 2x (segundo golpe a 80%).',
      icon: 'fa-bolt',
      category: 'offensive',
      element: 'ventus',
      levelReq: 10,
      energyCost: 4,
      effect: {
        damage: 1.2,
        damageType: 'speed',
        extraAttack: true,
      },
      color: '#8899AA',
    },
    {
      id: 've_cyclone',
      name: 'Ciclone',
      description: '130% SPD + 50% chance de cegar (2 turnos).',
      icon: 'fa-tornado',
      category: 'offensive',
      element: 'ventus',
      levelReq: 15,
      energyCost: 7,
      effect: {
        damage: 1.3,
        damageType: 'speed',
        debuff: { type: 'blind', chance: 0.50, turns: 2, potency: 0 },
      },
      color: '#8899AA',
    },
    // ===== LIST-0609-BATCH2: charged attack skill with MIXED STATS (Ventus: SPD + MAG) =====
    {
      id: 've_cyclone2',
      name: 'Ciclone Devastador',
      description: 'Carrega por 1 turno. Causa 150% SPD + 100% MAG de dano.',
      icon: 'fa-tornado',
      category: 'offensive',
      element: 'ventus',
      levelReq: 15,
      energyCost: 6,
      chargeTurns: 1,
      effect: {
        damage: '1.5*spd+1.0*mag',
        damageType: 'magical',
      },
      color: '#8899AA',
    },
    // ===== 0809-75b: mixed-stat skills (Ventus) — hybrid ATK/MAG/DEF/SPD builds, sum > 100% =====
    {
      id: 'mx_ventus_basic',
      name: 'Lâmina de Vento',
      description: 'Causa 72% ATK + 48% SPD de dano + 15% chance de cegar (1 turno).',
      icon: 'fa-wind',
      category: 'offensive',
      element: 'ventus',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: '0.72*atk+0.48*spd',
        damageType: 'speed',
        debuff: { type: 'blind', chance: 0.15, turns: 1, potency: 0 },
      },
      color: '#8899AA',
    },
    {
      id: 'mx_ventus_lvl5',
      name: 'Ventania Curativa',
      description: 'Causa 48% SPD + 72% MAG de dano + cura 12% HP.',
      icon: 'fa-heart-pulse',
      category: 'utility',
      element: 'ventus',
      levelReq: 5,
      energyCost: 5,
      effect: {
        damage: '0.48*spd+0.72*mag',
        damageType: 'speed',
        heal: 0.12,
      },
      color: '#8899AA',
    },
    {
      id: 'mx_ventus_lvl10',
      name: 'Vendaval Afiado',
      description: 'Causa 90% DEF + 60% SPD de dano + 40% chance de cegar (2 turnos).',
      icon: 'fa-bolt',
      category: 'offensive',
      element: 'ventus',
      levelReq: 10,
      energyCost: 5,
      effect: {
        damage: '0.90*def+0.60*spd',
        damageType: 'speed',
        debuff: { type: 'blind', chance: 0.40, turns: 2, potency: 0 },
      },
      color: '#8899AA',
    },
    {
      id: 'mx_ventus_ult',
      name: 'Tornado Eterno',
      description: 'Causa 90% ATK + 90% MAG de dano + 50% chance de cegar (2 turnos) + +30% SPD por 3 turnos.',
      icon: 'fa-tornado',
      category: 'offensive',
      element: 'ventus',
      levelReq: 15,
      energyCost: 7,
      effect: {
        damage: '0.90*atk+0.90*mag',
        damageType: 'magical',
        debuff: { type: 'blind', chance: 0.50, turns: 2, potency: 0 },
        buff: { stat: 'speed', amount: 0.30, turns: 3 },
      },
      color: '#8899AA',
    },
  ],
  umbra: [
    {
      id: 'um_basic',
      name: 'Sombra',
      description: '120% MAG + 15% chance de amaldiçoar (-20% ATK 2 turnos).',
      icon: 'fa-moon',
      category: 'offensive',
      element: 'umbra',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'magical',
        debuff: { type: 'atkReduced', chance: 0.15, turns: 2, potency: 0.20 },
      },
      color: '#6B3A7D',
    },
    {
      id: 'um_curse',
      name: 'Maldição',
      description: 'Reduz ATK do inimigo em 40% por 3 turnos.',
      icon: 'fa-skull',
      category: 'utility',
      element: 'umbra',
      levelReq: 10,
      energyCost: 6,
      effect: {
        debuff: { type: 'atkReduced', chance: 1.0, turns: 3, potency: 0.40 },
      },
      color: '#6B3A7D',
    },
    {
      id: 'um_drain',
      name: 'Drenar Vida',
      description: '120% MAG, cura 50% do dano causado.',
      icon: 'fa-droplet',
      category: 'offensive',
      element: 'umbra',
      levelReq: 10,
      energyCost: 5,
      effect: {
        damage: 1.2,
        damageType: 'magical',
        lifeLeech: 0.5,
      },
      color: '#6B3A7D',
    },
    {
      id: 'um_nightmare',
      name: 'Pesadelo',
      description: '140% MAG + drena 30% do ATK do inimigo (permanente).',
      icon: 'fa-ghost',
      category: 'offensive',
      element: 'umbra',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.4,
        damageType: 'magical',
        stealStat: 'attack',
      },
      color: '#6B3A7D',
    },
    // ===== LIST-0609-BATCH2: charged attack skill with MIXED STATS (Umbra: MAG + ATK) =====
    {
      id: 'um_nightmare2',
      name: 'Pesadelo Profundo',
      description: 'Carrega por 1 turno. Causa 140% MAG + 80% ATK de dano e aplica drenagem.',
      icon: 'fa-ghost',
      category: 'offensive',
      element: 'umbra',
      levelReq: 15,
      energyCost: 7,
      chargeTurns: 1,
      effect: {
        damage: '1.4*mag+0.8*atk',
        damageType: 'magical',
        lifeLeech: 0.5,
      },
      color: '#6B3A7D',
    },
    // ===== 0809-75b: mixed-stat skills (Umbra) — hybrid ATK/MAG/DEF/SPD builds, sum > 100% =====
    {
      id: 'mx_umbra_basic',
      name: 'Punhal Sombrio',
      description: 'Causa 72% DEF + 48% MAG de dano + 20% chance de amaldiçoar (-25% ATK 2 turnos).',
      icon: 'fa-moon',
      category: 'offensive',
      element: 'umbra',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: '0.72*def+0.48*mag',
        damageType: 'magical',
        debuff: { type: 'atkReduced', chance: 0.20, turns: 2, potency: 0.25 },
      },
      color: '#6B3A7D',
    },
    {
      id: 'mx_umbra_lvl5',
      name: 'Dreno Sombrio',
      description: 'Causa 48% ATK + 72% MAG de dano + cura 40% do dano causado.',
      icon: 'fa-droplet',
      category: 'utility',
      element: 'umbra',
      levelReq: 5,
      energyCost: 5,
      effect: {
        damage: '0.48*atk+0.72*mag',
        damageType: 'magical',
        lifeLeech: 0.40,
      },
      color: '#6B3A7D',
    },
    {
      id: 'mx_umbra_lvl10',
      name: 'Corte Profano',
      description: 'Causa 90% ATK + 60% DEF de dano + 35% chance de amaldiçoar (-30% ATK 2 turnos).',
      icon: 'fa-skull',
      category: 'offensive',
      element: 'umbra',
      levelReq: 10,
      energyCost: 5,
      effect: {
        damage: '0.90*atk+0.60*def',
        damageType: 'physical',
        debuff: { type: 'atkReduced', chance: 0.35, turns: 2, potency: 0.30 },
      },
      color: '#6B3A7D',
    },
    {
      id: 'mx_umbra_ult',
      name: 'Devorador Veloz',
      description: 'Causa 90% SPD + 90% MAG de dano + 60% chance de amaldiçoar (-35% ATK 2 turnos) + cura 35% do dano causado.',
      icon: 'fa-ghost',
      category: 'offensive',
      element: 'umbra',
      levelReq: 15,
      energyCost: 7,
      effect: {
        damage: '0.90*spd+0.90*mag',
        damageType: 'speed',
        debuff: { type: 'atkReduced', chance: 0.60, turns: 2, potency: 0.35 },
        lifeLeech: 0.35,
      },
      color: '#6B3A7D',
    },
  ],
  lux: [
    {
      id: 'lu_basic',
      name: 'Luz',
      description: '120% MAG + 15% chance de cegar (1 turno).',
      icon: 'fa-sun',
      category: 'offensive',
      element: 'lux',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'magical',
        debuff: { type: 'blind', chance: 0.15, turns: 1, potency: 0 },
      },
      color: '#DAA520',
    },
    {
      id: 'lu_blessing',
      name: 'Bênção',
      description: '+40% MAG própria por 3 turnos + cura 10% HP.',
      icon: 'fa-feather',
      category: 'utility',
      element: 'lux',
      levelReq: 10,
      energyCost: 7,
      effect: {
        buff: { stat: 'magic', amount: 0.40, turns: 3 },
        heal: 0.10,
      },
      color: '#DAA520',
    },
    {
      id: 'lu_flash',
      name: 'Flash',
      description: '100% MAG + 75% chance de cegar (2 turnos).',
      icon: 'fa-eye',
      category: 'offensive',
      element: 'lux',
      levelReq: 10,
      energyCost: 4,
      effect: {
        damage: 1.0,
        damageType: 'magical',
        debuff: { type: 'blind', chance: 0.75, turns: 2, potency: 0 },
      },
      color: '#DAA520',
    },
    {
      id: 'lu_seraph',
      name: 'Serafim',
      description: '150% MAG + cura 15% HP + remove todos os debuffs.',
      icon: 'fa-dove',
      category: 'offensive',
      element: 'lux',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.5,
        damageType: 'magical',
        heal: 0.15,
        cureDebuff: true,
      },
      color: '#DAA520',
    },
    // ===== LIST-0609-BATCH2: charged attack skill (Lux) =====
    {
      id: 'lu_judgment',
      name: 'Julgamento',
      description: 'Carrega por 1 turno. Causa 170% MAG de dano e cura 20% do HP máximo.',
      icon: 'fa-sun-plant-wilt',
      category: 'offensive',
      element: 'lux',
      levelReq: 15,
      energyCost: 6,
      chargeTurns: 1,
      effect: {
        damage: '1.7*mag',
        damageType: 'magical',
        selfHeal: '0.2*maxHp',
      },
      color: '#DAA520',
    },
    // ===== 0809-75b: mixed-stat skills (Lux) — hybrid ATK/MAG/DEF/SPD builds, sum > 100% =====
    {
      id: 'mx_lux_basic',
      name: 'Luz Protetora',
      description: 'Causa 72% DEF + 48% MAG de dano + 20% chance de cegar (1 turno).',
      icon: 'fa-sun',
      category: 'offensive',
      element: 'lux',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: '0.72*def+0.48*mag',
        damageType: 'magical',
        debuff: { type: 'blind', chance: 0.20, turns: 1, potency: 0 },
      },
      color: '#DAA520',
    },
    {
      id: 'mx_lux_lvl5',
      name: 'Bênção Acelerada',
      description: 'Causa 48% ATK + 72% SPD de dano + cura 10% HP.',
      icon: 'fa-feather',
      category: 'utility',
      element: 'lux',
      levelReq: 5,
      energyCost: 5,
      effect: {
        damage: '0.48*atk+0.72*spd',
        damageType: 'speed',
        heal: 0.10,
      },
      color: '#DAA520',
    },
    {
      id: 'mx_lux_lvl10',
      name: 'Lança Radiante',
      description: 'Causa 90% SPD + 60% MAG de dano + 50% chance de cegar (2 turnos).',
      icon: 'fa-bolt',
      category: 'offensive',
      element: 'lux',
      levelReq: 10,
      energyCost: 5,
      effect: {
        damage: '0.90*spd+0.60*mag',
        damageType: 'speed',
        debuff: { type: 'blind', chance: 0.50, turns: 2, potency: 0 },
      },
      color: '#DAA520',
    },
    {
      id: 'mx_lux_ult',
      name: 'Juízo Solar',
      description: 'Causa 90% ATK + 90% DEF de dano + cura 15% HP + remove debuffs.',
      icon: 'fa-dove',
      category: 'offensive',
      element: 'lux',
      levelReq: 15,
      energyCost: 7,
      effect: {
        damage: '0.90*atk+0.90*def',
        damageType: 'physical',
        heal: 0.15,
        cureDebuff: true,
      },
      color: '#DAA520',
    },
  ],
};

// ===== HABILIDADES GERAIS (Lvl 5, qualquer elemento) =====

export const GENERAL_SKILLS: Skill[] = [
  {
    id: 'g_guard',
    name: 'Guarda',
    description: '+50% DEF por 3 turnos (melhor que Defender).',
    icon: 'fa-shield-halved',
    category: 'defensive',
    element: 'general',
    levelReq: 5,
    energyCost: 3,
    effect: {
      buff: { stat: 'defense', amount: 0.50, turns: 3 },
    },
    color: '#7F8C8D',
  },
  {
    id: 'g_focus',
    name: 'Foco',
    description: '+30% MAG por 3 turnos (amplifica magia).',
    icon: 'fa-brain',
    category: 'utility',
    element: 'general',
    levelReq: 5,
    energyCost: 3,
    effect: {
      buff: { stat: 'magic', amount: 0.30, turns: 3 },
    },
    color: '#7F8C8D',
  },
  {
    id: 'g_recover',
    name: 'Recuperar',
    description: 'Cura 15% do HP máximo.',
    icon: 'fa-heart',
    category: 'utility',
    element: 'general',
    levelReq: 5,
    energyCost: 5,
    effect: {
      heal: 0.15,
    },
    color: '#7F8C8D',
  },
  {
    id: 'g_steady',
    name: 'Passo Firme',
    description: 'Escudo absorve 30 de dano por 1 turno.',
    icon: 'fa-shield',
    category: 'defensive',
    element: 'general',
    levelReq: 5,
    energyCost: 4,
    effect: {
      shield: '0.6*def+0.3*mag',
      shieldDuration: 2,
    },
    color: '#7F8C8D',
  },
  {
    id: 'g_swift',
    name: 'Investida',
    description: 'Ataca 2x no mesmo turno (80% ATK cada golpe).',
    icon: 'fa-person-running',
    category: 'offensive',
    element: 'general',
    levelReq: 5,
    energyCost: 5,
    effect: {
      damage: 1.0,
      damageType: 'physical',
      extraAttack: true,
    },
    color: '#7F8C8D',
  },
];

// ===== HABILIDADES EXCLUSIVAS DE FUSÃO (8 pares × 2 = 16 skills) =====
// Cada par exclusivo ganha:
//   - 1 skill básica própria (Lvl 1, custo 3) — efeitos combinados dos 2 elementos
//   - 1 super exclusiva ofensiva (Lvl 15, garantida) — poderosa, combina efeitos
//
// A chave do mapa é a string "elemA_elemB" com os dois elementos ordenados
// alfabeticamente — mesma convenção usada por EXCL_NAMES em data.ts.

export const EXCLUSIVE_SKILLS: Record<string, { basic: Skill; super: Skill }> = {
  ignis_umbra: {
    basic: {
      id: 'ex_ignis_umbra_basic',
      name: 'Chama Sombria',
      description: '120% MAG + 25% chance de queimadura (4 HP/2T) ou amaldiçoar.',
      icon: 'fa-fire-flame-simple',
      category: 'offensive',
      element: 'ignis',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'magical',
        debuff: { type: 'burn', chance: 0.25, turns: 2, potency: 4 },
      },
      color: '#FF4500',
    },
    super: {
      id: 'ex_ignis_umbra_ult',
      name: 'Devorador de Almas',
      description: '150% MAG + queimadura (6 HP/3T) + drena 20% ATK do inimigo.',
      icon: 'fa-skull-crossbones',
      category: 'offensive',
      element: 'ignis',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.5,
        damageType: 'magical',
        debuff: { type: 'burn', chance: 1.0, turns: 3, potency: 6 },
        stealStat: 'attack',
      },
      color: '#FF4500',
    },
  },
  terra_aqua: {
    basic: {
      id: 'ex_terra_aqua_basic',
      name: 'Lama Viva',
      description: '120% ATK + 20% chance de reduzir SPD inimigo (2T).',
      icon: 'fa-mountain-sun',
      category: 'offensive',
      element: 'terra',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'physical',
        debuff: { type: 'slow', chance: 0.20, turns: 2, potency: 0 },
      },
      color: '#8B6914',
    },
    super: {
      id: 'ex_terra_aqua_ult',
      name: 'Pântano',
      description: '140% ATK + reduz SPD + 50% chance de atordoar (1T).',
      icon: 'fa-water-arrow-down',
      category: 'offensive',
      element: 'terra',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.4,
        damageType: 'physical',
        debuff: { type: 'stun', chance: 0.50, turns: 1, potency: 0 },
      },
      color: '#8B6914',
    },
  },
  ignis_ventus: {
    basic: {
      id: 'ex_ignis_ventus_basic',
      name: 'Inferno',
      description: '120% MAG + 25% chance de queimadura (3 HP/2T).',
      icon: 'fa-fire-flame-curved',
      category: 'offensive',
      element: 'ignis',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'magical',
        debuff: { type: 'burn', chance: 0.25, turns: 2, potency: 3 },
      },
      color: '#FF4500',
    },
    super: {
      id: 'ex_ignis_ventus_ult',
      name: 'Tempestade de Fogo',
      description: '150% MAG + 60% queimadura (5 HP/3T) + 40% cegueira (2T).',
      icon: 'fa-meteor',
      category: 'offensive',
      element: 'ignis',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.5,
        damageType: 'magical',
        debuff: { type: 'blind', chance: 0.40, turns: 2, potency: 0 },
      },
      color: '#FF4500',
    },
  },
  lux_umbra: {
    basic: {
      id: 'ex_lux_umbra_basic',
      name: 'Eclipse',
      description: '120% MAG + 20% chance de cegar (1T) ou amaldiçoar.',
      icon: 'fa-circle-half-stroke',
      category: 'offensive',
      element: 'lux',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'magical',
        debuff: { type: 'blind', chance: 0.20, turns: 1, potency: 0 },
      },
      color: '#DAA520',
    },
    super: {
      id: 'ex_lux_umbra_ult',
      name: 'Singularidade',
      description: '150% MAG + 60% chance de atordoar (1T) + amaldiçoa (-30% ATK 3T).',
      icon: 'fa-circle-dot',
      category: 'offensive',
      element: 'lux',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.5,
        damageType: 'magical',
        debuff: { type: 'atkReduced', chance: 0.60, turns: 3, potency: 0.30 },
      },
      color: '#DAA520',
    },
  },
  aqua_ventus: {
    basic: {
      id: 'ex_aqua_ventus_basic',
      name: 'Tempestade',
      description: '120% SPD + 20% chance de molhar (reduz SPD 2T).',
      icon: 'fa-cloud-showers-water',
      category: 'offensive',
      element: 'aqua',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'speed',
        debuff: { type: 'slow', chance: 0.20, turns: 2, potency: 0 },
      },
      color: '#008B8B',
    },
    super: {
      id: 'ex_aqua_ventus_ult',
      name: 'Furacão',
      description: '140% SPD atacando 2x + 50% chance de cegar (2T).',
      icon: 'fa-hurricane',
      category: 'offensive',
      element: 'aqua',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.4,
        damageType: 'speed',
        extraAttack: true,
        debuff: { type: 'blind', chance: 0.50, turns: 2, potency: 0 },
      },
      color: '#008B8B',
    },
  },
  terra_umbra: {
    basic: {
      id: 'ex_terra_umbra_basic',
      name: 'Cripta',
      description: '120% ATK + 20% chance de petrificar (1T).',
      icon: 'fa-land-mine-on',
      category: 'offensive',
      element: 'terra',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'physical',
        debuff: { type: 'petrify', chance: 0.20, turns: 1, potency: 0 },
      },
      color: '#8B6914',
    },
    super: {
      id: 'ex_terra_umbra_ult',
      name: 'Tumba',
      description: '150% ATK + escudo 50 + drena 30% MAG do inimigo.',
      icon: 'fa-tombstone',
      category: 'offensive',
      element: 'terra',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.5,
        damageType: 'physical',
        shield: '0.7*def+0.7*mag',
        shieldDuration: 2,
        stealStat: 'magic',
      },
      color: '#8B6914',
    },
  },
  lux_ventus: {
    basic: {
      id: 'ex_lux_ventus_basic',
      name: 'Aurora',
      description: '120% SPD + 20% chance de cegar (1T) + cura 5% HP.',
      icon: 'fa-cloud-sun',
      category: 'offensive',
      element: 'lux',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'speed',
        debuff: { type: 'blind', chance: 0.20, turns: 1, potency: 0 },
        heal: 0.05,
      },
      color: '#DAA520',
    },
    super: {
      id: 'ex_lux_ventus_ult',
      name: 'Amanhecer',
      description: '150% MAG + cura 15% HP + +30% SPD por 3 turnos.',
      icon: 'fa-sun-plant-wilt',
      category: 'offensive',
      element: 'lux',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.5,
        damageType: 'magical',
        heal: 0.15,
        buff: { stat: 'speed', amount: 0.30, turns: 3 },
      },
      color: '#DAA520',
    },
  },
  aqua_lux: {
    basic: {
      id: 'ex_aqua_lux_basic',
      name: 'Prisma',
      description: '120% MAG + 20% chance de cegar (1T) + cura 5% HP.',
      icon: 'fa-prism',
      category: 'offensive',
      element: 'aqua',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'magical',
        debuff: { type: 'blind', chance: 0.20, turns: 1, potency: 0 },
        heal: 0.05,
      },
      color: '#008B8B',
    },
    super: {
      id: 'ex_aqua_lux_ult',
      name: 'Refração',
      description: '150% MAG + 70% chance de cegar (2T) + cura 15% HP.',
      icon: 'fa-rainbow',
      category: 'offensive',
      element: 'aqua',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.5,
        damageType: 'magical',
        debuff: { type: 'blind', chance: 0.70, turns: 2, potency: 0 },
        heal: 0.15,
      },
      color: '#008B8B',
    },
  },
  // ===== v0.44.6: pares CATALYST-ONLY (Chama Celeste ignis+lux, Miragem terra+ventus) =====
  ignis_lux: {
    basic: {
      id: 'ex_ignis_lux_basic',
      name: 'Pluma Radiante',
      description: '120% MAG + 25% chance de queimadura (3 HP/2T) + cura 5% HP.',
      icon: 'fa-feather',
      category: 'offensive',
      element: 'ignis',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'magical',
        debuff: { type: 'burn', chance: 0.25, turns: 2, potency: 3 },
        heal: 0.05,
      },
      color: '#FFB300',
    },
    super: {
      id: 'ex_ignis_lux_ult',
      name: 'Renascimento Solar',
      description: '140% MAG + queimadura garantida (5 HP/3T) + cura 25% HP e purifica maldições.',
      icon: 'fa-sun',
      category: 'offensive',
      element: 'ignis',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.4,
        damageType: 'magical',
        debuff: { type: 'burn', chance: 1.0, turns: 3, potency: 5 },
        heal: 0.25,
        cureDebuff: true,
      },
      color: '#FFB300',
    },
  },
  terra_ventus: {
    basic: {
      id: 'ex_terra_ventus_basic',
      name: 'Areia Fantasma',
      description: '120% ATK + 25% chance de cegar (2T).',
      icon: 'fa-wind',
      category: 'offensive',
      element: 'terra',
      levelReq: 1,
      energyCost: 3,
      effect: {
        damage: 1.2,
        damageType: 'physical',
        debuff: { type: 'blind', chance: 0.25, turns: 2, potency: 0 },
      },
      color: '#C2A24B',
    },
    super: {
      id: 'ex_terra_ventus_ult',
      name: 'Tempestade de Areia',
      description: '150% ATK + ignora 30% da defesa + 50% chance de cegar (2T).',
      icon: 'fa-tornado',
      category: 'offensive',
      element: 'terra',
      levelReq: 15,
      energyCost: 8,
      effect: {
        damage: 1.5,
        damageType: 'physical',
        debuff: { type: 'blind', chance: 0.50, turns: 2, potency: 0 },
        ignoreDefense: 0.3,
      },
      color: '#C2A24B',
    },
  },
};

// ===== SKILLS MESTRE (lvl 25) — 1 por elemento, custo 12, cooldown 4 =====
// Skills poderosas desbloqueadas ao atingir nível 25 (junto com a conquista "Mestre").
export const SKILLS_MASTER: Record<ElementKey, Skill[]> = {
  ignis: [
    {
      id: 'ig_apocalypse',
      name: 'Apocalipse Flamejante',
      description: 'Causa 3.0× ATK de dano físico + aplica queimadura (3 stacks). Cura 15% do HP máx.',
      icon: 'fa-fire-burner',
      category: 'offensive',
      element: 'ignis',
      levelReq: 25,
      energyCost: 12,
      effect: {
        damage: 3.0,
        damageType: 'physical',
        debuff: { type: 'burn', chance: 1.0, turns: 3, potency: 5 },
        heal: 0.15,
      },
      color: '#FF4500',
    },
  ],
  terra: [
    {
      id: 'te_titanomachia',
      name: 'Titanomaquia',
      description: 'Causa 2.8× MAG de dano mágico + escudo DEF+MAG por 2 turnos + petrifica 1 turno.',
      icon: 'fa-mountain-sun',
      category: 'offensive',
      element: 'terra',
      levelReq: 25,
      energyCost: 12,
      effect: {
        damage: 2.8,
        damageType: 'magical',
        shield: '0.7*def+0.7*mag',
        shieldDuration: 2,
        debuff: { type: 'petrify', chance: 0.5, turns: 1, potency: 1 },
      },
      color: '#8B6914',
    },
  ],
  aqua: [
    {
      id: 'aq_maelstrom',
      name: 'Maelstrom Abissal',
      description: 'Causa 2.5× MAG + reduz DEF 50% por 3 turnos + cura 20% HP máx.',
      icon: 'fa-water-arrow-up',
      category: 'offensive',
      element: 'aqua',
      levelReq: 25,
      energyCost: 12,
      effect: {
        damage: 2.5,
        damageType: 'magical',
        debuff: { type: 'defReduce', chance: 1.0, turns: 3, potency: 0.5 },
        heal: 0.20,
      },
      color: '#008B8B',
    },
  ],
  ventus: [
    {
      id: 've_tempestade',
      name: 'Tempestade Final',
      description: 'Causa 2.8× SPD de dano + atordoa 2 turnos + bônus +50% SPD por 3 turnos.',
      icon: 'fa-wind',
      category: 'offensive',
      element: 'ventus',
      levelReq: 25,
      energyCost: 12,
      effect: {
        damage: 2.8,
        damageType: 'speed',
        debuff: { type: 'stun', chance: 0.8, turns: 2, potency: 0.5 },
        buff: { stat: 'speed', amount: 0.5, turns: 3 },
      },
      color: '#8899AA',
    },
  ],
  umbra: [
    {
      id: 'um_annihilation',
      name: 'Aniquilação Sombria',
      description: 'Causa 3.0× MAG + rouba 30% ATK do inimigo + drena vida (50% do dano).',
      icon: 'fa-skull',
      category: 'offensive',
      element: 'umbra',
      levelReq: 25,
      energyCost: 12,
      effect: {
        damage: 3.0,
        damageType: 'magical',
        stealStat: 'attack',
        lifeLeech: 0.5,
      },
      color: '#6B3A7D',
    },
  ],
  lux: [
    {
      id: 'lu_judgement',
      name: 'Julgamento Radiante',
      description: 'Causa 2.8× MAG + cura 20% HP + escudo DEF+MAG + remove debuffs.',
      icon: 'fa-sun',
      category: 'offensive',
      element: 'lux',
      levelReq: 25,
      energyCost: 12,
      effect: {
        damage: 2.8,
        damageType: 'magical',
        heal: 0.20,
        shield: '0.7*def+0.7*mag',
        shieldDuration: 2,
        cureDebuff: true,
      },
      color: '#DAA520',
    },
  ],
};

// ===== 0809-78b: Ultimate Instável (Phase 4) =====
// 6 skills Ultimate Instável, uma por elemento. APENAS aprendidas via Fragmento
// Elemental (drop em boss T2 RAID) — NÃO aprendidas por level-up.
// - levelReq: 20 (tier separado do Mestre lvl 25)
// - energyCost: 18-20 (acima do Mestre's 12)
// - cooldown: 5 turnos (via getSkillCooldown override)
// - damage: 3.2-3.6× (acima do Mestre's 2.5-3.0)
// - Eficácia elemental reduzida (1.4× super / 0.75× pouco eficaz) — ver getUnstableElementMultiplier
// - Recoil elemental (aplicado após o uso em applySkillEffect):
//   ignis: -5% maxHp | terra: petrify 1T | aqua: -20% SPD 2T
//   ventus: -30% ATK 1T | umbra: -10% EXP acumulada | lux: +10% HP (positivo!)
// - HP mínimo: não pode usar se HP < 15% maxHp (check em battleAction)
export const UNSTABLE_SKILLS: Record<ElementKey, Skill> = {
  ignis: {
    id: 'unstable_ignis',
    name: '◈ Inferno Instável',
    description: 'Causa 3.6× MAG de dano + 80% queimadura (3T). Recoil: -5% HP máximo. Eficácia elemental reduzida (1.4× super / 0.75× pouco eficaz).',
    icon: 'fa-fire-flame-curved',
    category: 'offensive',
    element: 'ignis',
    levelReq: 20,
    energyCost: 18,
    effect: {
      damage: 3.6,
      damageType: 'magical',
      debuff: { type: 'burn', chance: 0.80, turns: 3, potency: 8 },
    },
    color: '#FF4500',
  },
  terra: {
    id: 'unstable_terra',
    name: '◈ Titan Instável',
    description: 'Causa 3.5× ATK de dano + 60% petrificar (1T). Recoil: petrificado 1 turno. Eficácia elemental reduzida.',
    icon: 'fa-mountain',
    category: 'offensive',
    element: 'terra',
    levelReq: 20,
    energyCost: 19,
    effect: {
      damage: 3.5,
      damageType: 'physical',
      debuff: { type: 'petrify', chance: 0.60, turns: 1, potency: 1 },
    },
    color: '#8B6914',
  },
  aqua: {
    id: 'unstable_aqua',
    name: '◈ Abismo Instável',
    description: 'Causa 3.4× MAG + 100% reduzir DEF 50% (3T). Recoil: -20% SPD por 2 turnos. Eficácia elemental reduzida.',
    icon: 'fa-water',
    category: 'offensive',
    element: 'aqua',
    levelReq: 20,
    energyCost: 18,
    effect: {
      damage: 3.4,
      damageType: 'magical',
      debuff: { type: 'defReduce', chance: 1.0, turns: 3, potency: 0.5 },
    },
    color: '#008B8B',
  },
  ventus: {
    id: 'unstable_ventus',
    name: '◈ Furacão Instável',
    description: 'Causa 3.5× SPD + 70% cegar (2T). Recoil: -30% ATK por 1 turno. Eficácia elemental reduzida.',
    icon: 'fa-wind',
    category: 'offensive',
    element: 'ventus',
    levelReq: 20,
    energyCost: 18,
    effect: {
      damage: 3.5,
      damageType: 'speed',
      debuff: { type: 'blind', chance: 0.70, turns: 2, potency: 0 },
    },
    color: '#8899AA',
  },
  umbra: {
    id: 'unstable_umbra',
    name: '◈ Devorador Instável',
    description: 'Causa 3.6× MAG + rouba 40% ATK do inimigo. Recoil: perde 10% da EXP acumulada. Eficácia elemental reduzida.',
    icon: 'fa-skull',
    category: 'offensive',
    element: 'umbra',
    levelReq: 20,
    energyCost: 20,
    effect: {
      damage: 3.6,
      damageType: 'magical',
      stealStat: 'attack',
    },
    color: '#6B3A7D',
  },
  lux: {
    id: 'unstable_lux',
    name: '◈ Apoteose Instável',
    description: 'Causa 3.4× MAG + cura 20% HP + escudo DEF+MAG. Recoil POSITIVO: cura 10% HP. Eficácia elemental reduzida.',
    icon: 'fa-sun',
    category: 'offensive',
    element: 'lux',
    levelReq: 20,
    energyCost: 20,
    effect: {
      damage: 3.4,
      damageType: 'magical',
      heal: 0.20,
      shield: '0.7*def+0.7*mag',
      shieldDuration: 2,
    },
    color: '#DAA520',
  },
};

// ===== Magias do Ébano (bênção do altar): básica e ultimate próprias =====
export const EBANO_SKILLS: [Skill, Skill] = [
  {
    id: 'eb_nulidade', name: 'Nulidade', description: '70% ATK + 70% MAG + 20% chance de cegar.',
    icon: 'fa-hurricane', category: 'offensive', element: 'general', levelReq: 1, energyCost: 3,
    effect: { damage: '0.7*atk+0.7*mag', damageType: 'magical', debuff: { type: 'blind', chance: 0.2, turns: 2, potency: 0 } },
    color: '#b8b8c0',
  },
  {
    id: 'eb_soma_zero', name: 'Soma Zer0', description: '80% ATK + 80% MAG + 80% SPD. Consome 20% do HP máximo. 50% de imobilizar por 2 rodadas. Sem vantagem nem fraqueza.',
    icon: 'fa-hurricane', category: 'offensive', element: 'general', levelReq: 20, energyCost: 12,
    effect: { damage: '0.8*atk+0.8*mag+0.8*spd', damageType: 'magical', debuff: { type: 'petrify', chance: 0.5, turns: 2, potency: 0 } },
    color: '#e8e8f0',
  },
];

// ===== Mapa plano de todas as skills (para lookup por ID) =====
export const SKILLS: Record<string, Skill> = (() => {
  const map: Record<string, Skill> = {};
  for (const el of Object.keys(ELEMENTAL_SKILLS) as ElementKey[]) {
    for (const sk of ELEMENTAL_SKILLS[el]) {
      map[sk.id] = sk;
    }
  }
  for (const sk of [...GENERAL_SKILLS, ...EBANO_SKILLS]) {
    map[sk.id] = sk;
  }
  for (const pairKey of Object.keys(EXCLUSIVE_SKILLS)) {
    const pair = EXCLUSIVE_SKILLS[pairKey];
    map[pair.basic.id] = pair.basic;
    map[pair.super.id] = pair.super;
  }
  // Skills Mestre (lvl 25)
  for (const el of Object.keys(SKILLS_MASTER) as ElementKey[]) {
    for (const sk of SKILLS_MASTER[el]) {
      map[sk.id] = sk;
    }
  }
  // 0809-78b: Ultimate Instável (Phase 4)
  for (const el of Object.keys(UNSTABLE_SKILLS) as ElementKey[]) {
    map[UNSTABLE_SKILLS[el].id] = UNSTABLE_SKILLS[el];
  }
  return map;
})();

// ===== Helpers =====

/**
 * Retorna true se o monstro é um híbrido EXCLUSIVO (fusão exclusiva real).
 * v0.44.5: detecta pela forma 2 + bodyElement + colorElement + FLAG
 * isExclusiveFusion (híbridos comuns de par exclusivo — progressão de forma —
 * não têm mais skills exclusivas). Saves antigos (flag indefinida) mantêm o
 * comportamento legado.
 */
export function isExclusiveHybrid(m: Monster): boolean {
  if (m.form !== 2 || !m.bodyElement || !m.colorElement) return false;
  return m.isExclusiveFusion === undefined ? true : m.isExclusiveFusion === true;
}

/**
 * Retorna a chave do par exclusivo (ex: "ignis_umbra") se o monstro for exclusivo,
 * ou null caso contrário. Segue a convenção alfabética de EXCL_NAMES/EXCLUSIVE_SKILLS.
 */
export function getExclusivePairKey(m: Monster): string | null {
  if (!isExclusiveHybrid(m) || !m.bodyElement || !m.colorElement) return null;
  const [a, b] = [m.bodyElement, m.colorElement].sort();
  const key = `${a}_${b}`;
  return EXCL_PAIRS[`${a}+${b}`] && EXCLUSIVE_SKILLS[key] ? key : null;
}

/**
 * Retorna a skill básica (Lvl 1) do monstro — seja do elemento (não-híbrido),
 * do bodyElement (híbrido normal), ou exclusiva própria (híbrido exclusivo).
 */
export function getBasicSkill(m: Monster): Skill {
  if (m.ebano) return EBANO_SKILLS[0];
  const exKey = getExclusivePairKey(m);
  if (exKey) {
    return EXCLUSIVE_SKILLS[exKey].basic;
  }
  const el = gBE(m);
  return ELEMENTAL_SKILLS[el][0];
}

/**
 * Retorna a super exclusiva (Lvl 15) do monstro, se for híbrido exclusivo.
 * Caso contrário, retorna null.
 */
export function getExclusiveSuper(m: Monster): Skill | null {
  const exKey = getExclusivePairKey(m);
  if (!exKey) return null;
  return EXCLUSIVE_SKILLS[exKey].super;
}

/**
 * Retorna a lista de elementos que o monstro pode acessar para skills:
 * - Não-híbrido: [element]
 * - Híbrido normal: [bodyElement, colorElement]
 * - Híbrido exclusivo: [] (usa apenas skills exclusivas)
 */
export function getMonsterElements(m: Monster): ElementKey[] {
  // FIX 0809-82: híbridos exclusivos (form 2 + bodyElement + colorElement) agora
  // retornam [bodyElement, colorElement] em vez de []. Antes, retornavam vazio,
  // o que fazia getAvailableSkillsForLevel(10/15) retornar pool vazio → monstro
  // não aprendia skill no Lvl 10. Híbridos exclusivos chegavam ao Lvl 21 com só
  // 3 skills (básica + lvl5 + lvl15 super) em vez de 4.
  if (m.bodyElement && m.colorElement) {
    return [m.bodyElement, m.colorElement];
  }
  return [m.element];
}

/**
 * Retorna as skills elementais (Lvl 10 ou Lvl 15) que o monstro pode aprender.
 * Exclui as já aprendidas (m.skills) e as básicas (levelReq 1).
 * Híbridos normais puxam da lista DOS DOIS elementos.
 */
export function getAvailableSkillsForLevel(m: Monster, level: 5 | 10 | 15): Skill[] {
  const alreadyLearned = new Set(m.skills || []);
  const out: Skill[] = [];
  if (level === 5) {
    // Gerais — todas disponíveis (random por seed em learnSkill)
    for (const sk of GENERAL_SKILLS) {
      if (!alreadyLearned.has(sk.id)) out.push(sk);
    }
    // FIX 0809-75: inclui skills elementais Lvl 5 mixed-stat (mx_*_lvl5)
    const lvl5Elements = getMonsterElements(m);
    for (const el of lvl5Elements) {
      const pool = ELEMENTAL_SKILLS[el];
      for (const sk of pool) {
        if (sk.levelReq === 5 && !alreadyLearned.has(sk.id)) {
          out.push(sk);
        }
      }
    }
    return out;
  }
  // level 10 ou 15: skills elementais do(s) elemento(s) do monstro
  const elements = getMonsterElements(m);
  for (const el of elements) {
    const pool = ELEMENTAL_SKILLS[el];
    for (const sk of pool) {
      if (sk.levelReq === level && !alreadyLearned.has(sk.id)) {
        out.push(sk);
      }
    }
  }
  return out;
}

/**
 * Sorteia (deterministicamente por seed) a skill que o monstro aprende ao
 * atingir o nível dado.
 *
 * Regras:
 * - Lvl 1: skill básica do elemento (ou exclusiva) — NÃO é sorteada, é fixa.
 *          learnSkill retorna o ID básico quando level === 1.
 * - Lvl 5: 1 geral (random por seed).
 * - Lvl 10: 1 elemental (random por seed do pool do elemento).
 * - Lvl 15: super exclusiva (se híbrido exclusivo) OU 1 elemental Lvl 15 random.
 *
 * Retorna null se não há skill para aprender naquele nível.
 *
 * 0809-78b: Ultimate Instável (lvl 20) NÃO é aprendida por level-up — apenas
 * via Fragmento Elemental. O level 20 não está no union type 1|5|10|15|25, então
 * este branch nunca roda para unstable skills. Defensivo: nunca retorna um
 * ID começando com 'unstable_'.
 */
export function learnSkill(seed: number, m: Monster, level: 1 | 5 | 10 | 15 | 25): string | null {
  if (level === 1) {
    return getBasicSkill(m).id;
  }
  if (level === 5) {
    const pool = getAvailableSkillsForLevel(m, 5);
    if (pool.length === 0) return null;
    return pool[seed % pool.length].id;
  }
  if (level === 10) {
    const pool = getAvailableSkillsForLevel(m, 10);
    if (pool.length === 0) return null;
    return pool[seed % pool.length].id;
  }
  if (level === 25) {
    // Ébano não tem Mestre: a suprema dele é Soma Zer0 (Nv.20, em checkLevelUp)
    if (m.ebano) return null;
    // ===== Skills Mestre (lvl 25) — exclusivas por elemento, custo 12 =====
    const pool = SKILLS_MASTER[m.element as ElementKey] || [];
    if (pool.length === 0) return null;
    // Não repete se já tem
    const available = pool.filter(s => !(m.skills || []).includes(s.id));
    if (available.length === 0) return null;
    return available[seed % available.length].id;
  }
  // level === 15
  // Híbrido exclusivo: super garantida
  const exUlt = getExclusiveSuper(m);
  if (exUlt) return exUlt.id;
  const pool = getAvailableSkillsForLevel(m, 15);
  if (pool.length === 0) return null;
  return pool[seed % pool.length].id;
}

// ===== 0809-78b: Ultimate Instável helpers (Phase 4) =====
// Retorna a skill Ultimate Instável para o elemento dado.
// Usado pela UI do Fragmento Elemental para aprender a skill no monstro.
export function getUnstableSkill(element: ElementKey): Skill {
  return UNSTABLE_SKILLS[element];
}

/**
 * Cooldown em turnos para uma skill:
 * - Ultimate Instável (lvl 20): 5 turnos
 * - Skills Mestre (lvl 25): 4 turnos
 * - Gerais (element === 'general'): 2 turnos
 * - Elementais e exclusivas: 3 turnos
 * - Básicas (levelReq === 1): 1 turno (custo baixo, mas evita spam)
 */
export function getSkillCooldown(skill: Skill): number {
  // 0809-78b: Ultimate Instável (lvl 20) — 5 turnos de cooldown
  if (skill.id.startsWith('unstable_')) return 5;
  // Skills Mestre (lvl 25): 4 turnos de cooldown
  if (skill.levelReq === 25 || skill.id === 'eb_soma_zero') return 4;
  if (skill.element === 'general') return 2;
  if (skill.levelReq === 1) return 1;
  if (skill.levelReq === 5) return 2; // FIX 0809-75: lvl 5 elementais mixed-stat
  return 3;
}
