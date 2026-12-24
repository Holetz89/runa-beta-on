// v0.16.0 — Definições de itens do sistema de Inventário + Crafting.
// Itens consumíveis (poções, bombas), materiais (fragmentos, essências),
// equipamentos (amuletos), fusion_catalysts (catalisadores de fusão especial),
// e especiais (eventos/quests).
//
// Os IDs são únicos e referenciados por InventoryState.stackable (para empilháveis)
// ou EquipmentInstance.itemId (para instâncias únicas).
//
// Categorias e raridades controlam organização visual no inventário:
// - consumable: poções, bombas — usável em batalha/rancho
// - material: fragmentos, essências — ingrediente de crafting
// - equipment: amuletos — 1 slot por monstro, bônus de stats passivos
// - fusion_catalyst: catalisa fusão de espécie especial — vinculado ao monstro
// - special: itens de evento — não vendível, não destrutível

import type { ItemDef, CraftingRecipe, ElementKey } from './types';
import { GUILD_AMULET_DEFS } from './guild';

// ===== Consumíveis (empilháveis) =====
// Poções de cura, energia, antídotos, bombas, buff temporário de batalha.
export const CONSUMABLE_ITEMS: ItemDef[] = [
  {
    id: 'potion_hp_small',
    name: 'Pocao de Cura',
    description: 'Restaura 50 HP do monstro ativo.',
    icon: 'fa-flask',
    category: 'consumable',
    rarity: 'common',
    color: '#2ecc71',
    sellable: true,
    destroyable: true,
    sellPrice: 10,
    effect: { kind: 'heal_hp', amount: 50 },
    usableInBattle: true,
    usableInRanch: true,
  },
  // v0.34: Poção Maior (receita da guilda) — cura 200 HP. Fabricada com essência de presa.
  {
    id: 'potion_hp_greater',
    name: 'Pocao Maior da Guilda',
    description: 'Restaura 200 HP do monstro ativo. Receita exclusiva da guilda.',
    icon: 'fa-flask-vial',
    category: 'consumable',
    rarity: 'uncommon',
    color: '#16a085',
    sellable: true,
    destroyable: true,
    sellPrice: 30,
    effect: { kind: 'heal_hp', amount: 200 },
    usableInBattle: true,
    usableInRanch: true,
  },
  {
    id: 'potion_hp_medium',
    name: 'Pocao Maior',
    description: 'Restaura 120 HP do monstro ativo.',
    icon: 'fa-flask-vial',
    category: 'consumable',
    rarity: 'uncommon',
    color: '#27ae60',
    sellable: true,
    destroyable: true,
    sellPrice: 25,
    effect: { kind: 'heal_hp', amount: 120 },
    usableInBattle: true,
    usableInRanch: true,
  },
  {
    id: 'potion_hp_full',
    name: 'Elixir Maximo',
    description: 'Restaura todo o HP do monstro ativo.',
    icon: 'fa-flask-vial',
    category: 'consumable',
    rarity: 'rare',
    color: '#1abc9c',
    sellable: true,
    destroyable: true,
    sellPrice: 60,
    effect: { kind: 'heal_hp_pct', amount: 100 },
    usableInBattle: true,
    usableInRanch: true,
  },
  {
    id: 'potion_energy',
    name: 'Elixir de Energia',
    description: 'Restaura 40 de energia do monstro ativo.',
    icon: 'fa-bolt',
    category: 'consumable',
    rarity: 'uncommon',
    color: '#5dade2',
    sellable: true,
    destroyable: true,
    sellPrice: 20,
    effect: { kind: 'heal_energy', amount: 40 },
    usableInBattle: false,
    usableInRanch: true,
  },
  {
    id: 'antidote',
    name: 'Antidoto',
    description: 'Cura todos os debuffs do monstro (queimadura, atordoamento, etc.).',
    icon: 'fa-prescription-bottle',
    category: 'consumable',
    rarity: 'common',
    color: '#f1c40f',
    sellable: true,
    destroyable: true,
    sellPrice: 15,
    effect: { kind: 'cure_all_debuffs' },
    usableInBattle: true,
    usableInRanch: true,
  },
  {
    id: 'bomb_fire',
    name: 'Bomba de Fogo',
    description: 'Causa 40 de dano de fogo ao inimigo.',
    icon: 'fa-fire',
    category: 'consumable',
    rarity: 'uncommon',
    color: '#ff4500',
    sellable: true,
    destroyable: true,
    sellPrice: 20,
    effect: { kind: 'damage_enemy', amount: 40, element: 'ignis' },
    usableInBattle: true,
    usableInRanch: false,
  },
  {
    id: 'bomb_ice',
    name: 'Bomba de Gelo',
    description: 'Causa 35 de dano de gelo ao inimigo.',
    icon: 'fa-snowflake',
    category: 'consumable',
    rarity: 'uncommon',
    color: '#008b8b',
    sellable: true,
    destroyable: true,
    sellPrice: 20,
    effect: { kind: 'damage_enemy', amount: 35, element: 'aqua' },
    usableInBattle: true,
    usableInRanch: false,
  },
  {
    id: 'smoke_bomb',
    name: 'Bomba de Fumaca',
    description: 'Garante fuga da batalha atual.',
    icon: 'fa-cloud',
    category: 'consumable',
    rarity: 'uncommon',
    color: '#8899aa',
    sellable: true,
    destroyable: true,
    sellPrice: 25,
    effect: { kind: 'cure_all_debuffs' }, // flee handled specially
    usableInBattle: true,
    usableInRanch: false,
  },
  {
    id: 'berserk_potion',
    name: 'Pocao de Furia',
    description: '+50% ATK por 3 turnos, mas -30% DEF por 3 turnos.',
    icon: 'fa-fire-flame-curved',
    category: 'consumable',
    rarity: 'rare',
    color: '#e74c3c',
    sellable: true,
    destroyable: true,
    sellPrice: 40,
    effect: { kind: 'buff_atk', amount: 50, buffTurns: 3 },
    usableInBattle: true,
    usableInRanch: false,
  },
  {
    id: 'shield_potion',
    name: 'Pocao de Escudo',
    description: 'Concede escudo que absorve 30 de dano por 3 turnos.',
    icon: 'fa-shield',
    category: 'consumable',
    rarity: 'rare',
    color: '#3498db',
    sellable: true,
    destroyable: true,
    sellPrice: 40,
    effect: { kind: 'buff_shield', amount: 30, buffTurns: 3 },
    usableInBattle: true,
    usableInRanch: false,
  },
  // ===== v0.16.6: Pergaminhos de poder (raros, alto dano, baixo custo de energia) =====
  // Itens de uso único em batalha — alto dano direto, não consomem energia do monstro.
  {
    id: 'scroll_power_ignis',
    name: 'Pergaminho de Fogo',
    description: 'Causa 80 de dano de fogo ao inimigo. Nao custa energia.',
    icon: 'fa-scroll',
    category: 'consumable',
    rarity: 'rare',
    color: '#FF4500',
    sellable: true,
    destroyable: true,
    sellPrice: 60,
    effect: { kind: 'damage_enemy', amount: 80, element: 'ignis' },
    usableInBattle: true,
    usableInRanch: false,
  },
  {
    id: 'scroll_power_aqua',
    name: 'Pergaminho de Gelo',
    description: 'Causa 75 de dano de agua ao inimigo. Nao custa energia.',
    icon: 'fa-scroll',
    category: 'consumable',
    rarity: 'rare',
    color: '#008B8B',
    sellable: true,
    destroyable: true,
    sellPrice: 60,
    effect: { kind: 'damage_enemy', amount: 75, element: 'aqua' },
    usableInBattle: true,
    usableInRanch: false,
  },
  {
    id: 'scroll_power_lux',
    name: 'Pergaminho de Luz',
    description: 'Causa 90 de dano de luz ao inimigo. Nao custa energia.',
    icon: 'fa-scroll',
    category: 'consumable',
    rarity: 'epic',
    color: '#DAA520',
    sellable: true,
    destroyable: true,
    sellPrice: 80,
    effect: { kind: 'damage_enemy', amount: 90, element: 'lux' },
    usableInBattle: true,
    usableInRanch: false,
  },
  // ===== v0.16.6: Pergaminhos de buff inicial (usados antes da batalha) =====
  // Quando usados no rancho, aplicam um buff que dura apenas a PROXIMA batalha.
  // O buff é aplicado no startBattle e consumido.
  {
    id: 'scroll_berserk',
    name: 'Pergaminho de Furia',
    description: 'Inicia a proxima batalha com +50% ATK e -30% DEF por 3 turnos.',
    icon: 'fa-fire-flame-curved',
    category: 'consumable',
    rarity: 'rare',
    color: '#e74c3c',
    sellable: true,
    destroyable: true,
    sellPrice: 50,
    effect: { kind: 'buff_atk', amount: 50, buffTurns: 3 },
    usableInBattle: false,
    usableInRanch: true,
  },
  {
    id: 'scroll_shield',
    name: 'Pergaminho de Protecao',
    description: 'Inicia a proxima batalha com escudo de 40 de dano por 3 turnos.',
    icon: 'fa-shield',
    category: 'consumable',
    rarity: 'rare',
    color: '#3498db',
    sellable: true,
    destroyable: true,
    sellPrice: 50,
    effect: { kind: 'buff_shield', amount: 40, buffTurns: 3 },
    usableInBattle: false,
    usableInRanch: true,
  },
];

// ===== Materiais (empilháveis) =====
// Ingrediente para crafting. Drop de batalhas, eventos, ou desmontagem de itens.
export const MATERIAL_ITEMS: ItemDef[] = [
  {
    id: 'fragment_ignis',
    name: 'Fragmento Ignis',
    description: 'Fragmento de energia flamejante. Material de crafting.',
    icon: 'fa-fire',
    category: 'material',
    rarity: 'uncommon',
    color: '#FF4500',
    sellable: true,
    destroyable: true,
    sellPrice: 5,
  },
  {
    id: 'fragment_aqua',
    name: 'Fragmento Aqua',
    description: 'Fragmento de energia aquática. Material de crafting.',
    icon: 'fa-water',
    category: 'material',
    rarity: 'uncommon',
    color: '#008B8B',
    sellable: true,
    destroyable: true,
    sellPrice: 5,
  },
  {
    id: 'fragment_terra',
    name: 'Fragmento Terra',
    description: 'Fragmento de energia terrosa. Material de crafting.',
    icon: 'fa-mountain',
    category: 'material',
    rarity: 'uncommon',
    color: '#8B6914',
    sellable: true,
    destroyable: true,
    sellPrice: 5,
  },
  {
    id: 'fragment_ventus',
    name: 'Fragmento Ventus',
    description: 'Fragmento de energia eólica. Material de crafting.',
    icon: 'fa-wind',
    category: 'material',
    rarity: 'uncommon',
    color: '#8899AA',
    sellable: true,
    destroyable: true,
    sellPrice: 5,
  },
  {
    id: 'essence_crystal',
    name: 'Essencia Cristalina',
    description: 'Cristal purificado usado em crafting de equipamentos.',
    icon: 'fa-gem',
    category: 'material',
    rarity: 'rare',
    color: '#b388ff',
    sellable: true,
    destroyable: true,
    sellPrice: 15,
  },
  {
    id: 'ancient_shard',
    name: 'Fragmento Ancestral',
    description: 'Relíquia de eras passadas. Material raro para crafting avançado.',
    icon: 'fa-scroll',
    category: 'material',
    rarity: 'epic',
    color: '#daa520',
    sellable: true,
    destroyable: true,
    sellPrice: 40,
  },
  // ===== v0.34: Essência de Presa =====
  // Material único dropado por PREYs (inimigo especial da missão Caça de Presa).
  // Usado em receitas exclusivas da guilda (básica/rara/épica/lendária).
  {
    id: 'prey_essence',
    name: 'Essência de Presa',
    description: 'Essência de Presa (EP): energia vital condensada de uma fera selvagem derrotada. Material raro das receitas exclusivas da guilda.',
    icon: 'fa-paw',
    category: 'material',
    rarity: 'epic',
    color: '#27ae60',
    sellable: true,
    destroyable: true,
    sellPrice: 30,
  },
  // v0.44.8: Tokens da Guilda (TK) — consultados como MATERIAL dentro do inventário
  // (o saldo vive no estado da guilda, não no stackable — o modal injeta via guildTokens).
  // Não vendível, não destrutível. Padrão de ícone do projeto: TK = fa-gem roxo (#9b59b6).
  {
    id: 'guild_token',
    name: 'Tokens da Guilda',
    description: 'Tokens da Guilda (TK): ganhos em missões, torneios e resgate semanal. Usados no balcão da guilda — ofertas de equipamentos, receitas e fragmentos elementais.',
    icon: 'fa-gem',
    category: 'material',
    rarity: 'rare',
    color: '#9b59b6',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
  },
  // v0.36.1: Convite de Campeão — moeda especial para o Torneio dos Campeões.
  // Obtido como recompensa de outros torneios (Grand, Ascensão). Não vendível.
  {
    id: 'champion_invite',
    name: 'Convite de Campeão',
    description: 'Convite especial para participar do Torneio dos Campeões. Obtido em torneios prestigiosos.',
    icon: 'fa-scroll',
    category: 'material',
    rarity: 'legendary',
    color: '#e74c3c',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
  },
];

// ===== Equipamentos (instância única) =====
// Amuletos/accessórios — 1 slot por monstro. Bônus de stats passivos.
export const EQUIPMENT_ITEMS: ItemDef[] = [
  {
    id: 'amulet_hp',
    name: 'Amuleto da Vida',
    description: '+25 HP maximo enquanto equipado.',
    icon: 'fa-heart',
    category: 'equipment',
    rarity: 'uncommon',
    color: '#e91e63',
    sellable: true,
    destroyable: false,
    sellPrice: 50,
    statBonus: { hpBonus: 25 },
  },
  {
    id: 'amulet_atk',
    name: 'Amuleto da Furia',
    description: '+8 ATK enquanto equipado.',
    icon: 'fa-hand-fist',
    category: 'equipment',
    rarity: 'uncommon',
    color: '#e74c3c',
    sellable: true,
    destroyable: false,
    sellPrice: 50,
    statBonus: { atkBonus: 8 },
  },
  {
    id: 'amulet_def',
    name: 'Amuleto da Guarda',
    description: '+8 DEF enquanto equipado.',
    icon: 'fa-shield-halved',
    category: 'equipment',
    rarity: 'uncommon',
    color: '#3498db',
    sellable: true,
    destroyable: false,
    sellPrice: 50,
    statBonus: { defBonus: 8 },
  },
  {
    id: 'amulet_spd',
    name: 'Amuleto do Vento',
    description: '+8 SPD enquanto equipado.',
    icon: 'fa-bolt-lightning',
    category: 'equipment',
    rarity: 'uncommon',
    color: '#f39c12',
    sellable: true,
    destroyable: false,
    sellPrice: 50,
    statBonus: { speedBonus: 8 },
  },
  {
    id: 'amulet_mag',
    name: 'Amuleto Arcano',
    description: '+8 MAG enquanto equipado.',
    icon: 'fa-hat-wizard',
    category: 'equipment',
    rarity: 'uncommon',
    color: '#9b59b6',
    sellable: true,
    destroyable: false,
    sellPrice: 50,
    statBonus: { magicBonus: 8 },
  },
  {
    id: 'amulet_lucky',
    name: 'Amuleto da Sorte',
    description: '+10% chance de critico. +5% esquiva.',
    icon: 'fa-clover',
    category: 'equipment',
    rarity: 'rare',
    color: '#2ecc71',
    sellable: true,
    destroyable: false,
    sellPrice: 100,
    statBonus: { critBonus: 0.1, dodgeBonus: 0.05 },
  },
  {
    id: 'amult_balanced',
    name: 'Amuleto Equilibrado',
    description: '+4 ATK, +4 DEF, +4 SPD, +4 MAG.',
    icon: 'fa-circle-nodes',
    category: 'equipment',
    rarity: 'rare',
    color: '#1abc9c',
    sellable: true,
    destroyable: false,
    sellPrice: 100,
    statBonus: { atkBonus: 4, defBonus: 4, speedBonus: 4, magicBonus: 4 },
  },
  {
    id: 'amulet_mighty',
    name: 'Amuleto do Poder',
    description: '+15 ATK, +5% critico.',
    icon: 'fa-crown',
    category: 'equipment',
    rarity: 'epic',
    color: '#ff6b35',
    sellable: true,
    destroyable: false,
    sellPrice: 200,
    statBonus: { atkBonus: 15, critBonus: 0.05 },
  },
  // ===== v0.16.7: Pingentes de Proteção =====
  // Diferente dos pergaminhos (uso único), o pingente é um equipamento (amuleto)
  // que aplica um escudo automaticamente no início de TODA batalha.
  // O escudo = % do maxHp do monstro (não cumulativo com shields de skills).
  {
    id: 'pendant_shield_basic',
    name: 'Pingente de Protecao',
    description: 'Inicia toda batalha com escudo de 5% do HP maximo.',
    icon: 'fa-shield-halved',
    category: 'equipment',
    rarity: 'common',
    color: '#3498db',
    sellable: true,
    destroyable: false,
    sellPrice: 30,
    battleStartShieldPct: 0.05,
  },
  {
    id: 'pendant_shield_rare',
    name: 'Pingente Aparavel',
    description: 'Inicia toda batalha com escudo de 10% do HP maximo.',
    icon: 'fa-shield',
    category: 'equipment',
    rarity: 'rare',
    color: '#2980b9',
    sellable: true,
    destroyable: false,
    sellPrice: 80,
    battleStartShieldPct: 0.10,
  },
  {
    id: 'pendant_shield_epic',
    name: 'Pingente Bulwark',
    description: 'Inicia toda batalha com escudo de 15% do HP maximo.',
    icon: 'fa-shield-heart',
    category: 'equipment',
    rarity: 'epic',
    color: '#1abc9c',
    sellable: true,
    destroyable: false,
    sellPrice: 180,
    battleStartShieldPct: 0.15,
  },
  // ===== v0.18: Sombra Duplicada — dano extra ao inimigo =====
  {
    id: 'pendant_shadow_basic',
    name: 'Sombra Duplicada',
    description: 'Causa 5% do dano causado como dano extra ao inimigo.',
    icon: 'fa-clone',
    category: 'equipment',
    rarity: 'common',
    color: '#9b59b6',
    sellable: true,
    destroyable: false,
    sellPrice: 40,
    doubleShadowPct: 0.05,
  },
  {
    id: 'pendant_shadow_rare',
    name: 'Sombra Espelhada',
    description: 'Causa 10% do dano causado como dano extra ao inimigo.',
    icon: 'fa-clone',
    category: 'equipment',
    rarity: 'rare',
    color: '#8e44ad',
    sellable: true,
    destroyable: false,
    sellPrice: 120,
    doubleShadowPct: 0.10,
  },
  // ===== v0.18: Return Magic — reflete dano mágico recebido =====
  {
    id: 'pendant_return_basic',
    name: 'Retorno Magico',
    description: 'Reflete 10% do dano magico recebido de volta ao inimigo.',
    icon: 'fa-rotate',
    category: 'equipment',
    rarity: 'common',
    color: '#e67e22',
    sellable: true,
    destroyable: false,
    sellPrice: 40,
    returnMagicPct: 0.10,
  },
  {
    id: 'pendant_return_rare',
    name: 'Retorno Arcano',
    description: 'Reflete 20% do dano magico recebido de volta ao inimigo.',
    icon: 'fa-rotate',
    category: 'equipment',
    rarity: 'rare',
    color: '#d35400',
    sellable: true,
    destroyable: false,
    sellPrice: 120,
    returnMagicPct: 0.20,
  },
];

// ===== Fusion Catalysts (instância única) =====
// Itens que catalisam fusão de espécie especial. Vinculados ao monstro.
// Não podem estar no inventário e no monstro ao mesmo tempo.
// Descrição é INTENCIONALMENTE indireta — o jogador deve deduzir os elementos.
export const FUSION_CATALYST_ITEMS: ItemDef[] = [
  {
    id: 'catalyst_inferno',
    name: 'Brasa do Vendaval',
    description: 'Uma brasa que arde mais intensa quando soprada pelo vento.',
    lore: 'Este artefato pulsa com calor selvagem. Correntes de ar parecem alimenta-lo ao inves de apaga-lo. Talvez reaja a um monstro de fogo puro junto de um de vento puro...',
    icon: 'fa-fire-flame-curved',
    category: 'fusion_catalyst',
    rarity: 'legendary',
    color: '#ff6b35',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
    fusionCompatibleElements: ['ignis', 'ventus'],
    fusionResult: 'ignis_ventus',
  },
  {
    id: 'catalyst_tempest',
    name: 'Cristal da Tempestade',
    description: 'Gotas de agua que nao cessam, movidas por um vento invisivel.',
    lore: 'Este cristal esta sempre umido e vibra suavemente. A agua dentro dele danca como se algo a impulsionasse. Talvez reaja a um monstro de agua junto de um de vento...',
    icon: 'fa-cloud-bolt',
    category: 'fusion_catalyst',
    rarity: 'legendary',
    color: '#5dade2',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
    fusionCompatibleElements: ['aqua', 'ventus'],
    fusionResult: 'aqua_ventus',
  },
  {
    id: 'catalyst_eclipse',
    name: 'Selo do Eclipse',
    description: 'Metade brilha como o sol, metade se oculta nas sombras.',
    lore: 'Este selo contem duas naturezas opostas em equilibrio precario. A luz e a escuridao coexistem dentro dele. Talvez reaja a um monstro de luz junto de um de sombra...',
    icon: 'fa-circle-half-stroke',
    category: 'fusion_catalyst',
    rarity: 'legendary',
    color: '#daa520',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
    fusionCompatibleElements: ['lux', 'umbra'],
    fusionResult: 'lux_umbra',
  },
  {
    id: 'catalyst_prism',
    name: 'Prisma Espectral',
    description: 'Refrata luz em cores impossiveis atraves de agua cristalina.',
    lore: 'Este prisma divide a luz em feixes coloridos, mas so funciona quando submerso em agua pura. Talvez reaja a um monstro de luz junto de um de agua...',
    icon: 'fa-prism',
    category: 'fusion_catalyst',
    rarity: 'legendary',
    color: '#FFD700',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
    fusionCompatibleElements: ['lux', 'aqua'],
    fusionResult: 'aqua_lux',
  },
  {
    id: 'catalyst_crypt',
    name: 'Coracao de Cripta',
    description: 'Pedra antiga que pulsa em harmonia com a terra e a sombra.',
    lore: 'Este coracao de pedra parece vivo, pulsando lentamente na escuridao. A terra ao redor dele parece mais densa, mais sombria. Talvez reaja a um monstro de terra junto de um de sombra...',
    icon: 'fa-skull',
    category: 'fusion_catalyst',
    rarity: 'legendary',
    color: '#6B3A7D',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
    fusionCompatibleElements: ['terra', 'umbra'],
    fusionResult: 'terra_umbra',
  },
  {
    id: 'catalyst_abyss',
    name: 'Nucleo do Abismo',
    description: 'Terra que respira como um ser vivo, submersa em agua escura.',
    lore: 'Este nucleo parece uma massa de lama viva. A terra e a agua nele se fundem em algo novo, algo que nao e nem um nem outro. Talvez reaja a um monstro de terra junto de um de agua...',
    icon: 'fa-droplet',
    category: 'fusion_catalyst',
    rarity: 'legendary',
    color: '#8B6914',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
    fusionCompatibleElements: ['terra', 'aqua'],
    fusionResult: 'terra_aqua',
  },
  {
    id: 'catalyst_shadowflame',
    name: 'Chama das Profundezas',
    description: 'Fogo que nao emite luz, apenas sombra crescente.',
    lore: 'Esta chama arde sem iluminar. A escuridao ao redor dela parece se alimentar do calor em vez de recua-lo. Talvez reaca a um monstro de fogo junto de um de sombra...',
    icon: 'fa-fire',
    category: 'fusion_catalyst',
    rarity: 'legendary',
    color: '#6B3A7D',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
    fusionCompatibleElements: ['ignis', 'umbra'],
    fusionResult: 'ignis_umbra',
  },
  {
    // v0.44.6: CATALYST-ONLY — Chama Celeste (ignis+lux) NÃO existe por sorte.
    // (Nome 'Pena Celeste': 'Fenix' já é a forma 1 pura de ignis — evitar colisão.)
    id: 'catalyst_phoenix',
    name: 'Pena Celeste',
    description: 'Uma pena que arde em chamas douradas sem jamais se consumir.',
    lore: 'Esta pena irradia um calor acolhedor e uma luz viva, como se lembrasse de um renascimento. Alguns dizem que ela escolhe o portador. Talvez reaja a um monstro de fogo junto de um de luz...',
    icon: 'fa-feather',
    category: 'fusion_catalyst',
    rarity: 'legendary',
    color: '#FFB300',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
    fusionCompatibleElements: ['ignis', 'lux'],
    fusionResult: 'ignis_lux',
  },
  {
    // v0.44.6: CATALYST-ONLY — Miragem (terra+ventus) NÃO existe por sorte.
    id: 'catalyst_mirage',
    name: 'Olho do Deserto',
    description: 'Uma gem lisa que mostra cidades de areia que piscam e somem.',
    lore: 'Quando voce olha dentro dela, o horizonte parece ondular. Ventos que ja sopraram sobre dunas distantes sussuram algo. Talvez reaja a um monstro de terra junto de um de vento...',
    icon: 'fa-eye',
    category: 'fusion_catalyst',
    rarity: 'legendary',
    color: '#C2A24B',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
    fusionCompatibleElements: ['terra', 'ventus'],
    fusionResult: 'terra_ventus',
  },
];

// ===== v0.41: Relíquias da Guilda (itens especiais de masmorra) =====
// Encontradas em salas ocultas das masmorras. Entregues na guilda para PR + tickets.
// Não vendíveis, não destrutíveis (categoria 'special').
export const SPECIAL_ITEMS: ItemDef[] = [
  {
    id: 'guild_relic_longa',
    name: 'Relíquia Longa',
    description: 'Uma relíquia alongada coberta de runas antigas. A guilda a quer de volta.',
    icon: 'fa-scroll',
    category: 'special',
    rarity: 'rare',
    color: '#daa520',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
  },
  {
    id: 'guild_relic_pequena',
    name: 'Relíquia Pequena',
    description: 'Uma pequena relíquia intacta. Compacta mas valiosa para a guilda.',
    icon: 'fa-gem',
    category: 'special',
    rarity: 'rare',
    color: '#b388ff',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
  },
  {
    id: 'guild_relic_fraturada',
    name: 'Relíquia Fraturada',
    description: 'Uma relíquia quebrada em pedaços. Mesmo assim, a guilda recompensa sua devolução.',
    icon: 'fa-puzzle-piece',
    category: 'special',
    rarity: 'uncommon',
    color: '#e74c3c',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
  },
  {
    id: 'guild_relic_delicada',
    name: 'Relíquia Delicada',
    description: 'Uma relíquia frágil e rara. A mais valiosa de todas — entrega generosa na guilda.',
    icon: 'fa-feather',
    category: 'special',
    rarity: 'epic',
    color: '#2ecc71',
    sellable: false,
    destroyable: false,
    sellPrice: 0,
  },
];

// ===== Todos os itens (lookup unificado) =====
// v0.34: inclui também GUILD_AMULET_DEFS (amuletos do balcão + tônicos da guilda + receitas craftáveis).
// v0.41: inclui SPECIAL_ITEMS (relíquias da guilda de masmorras).
export const ALL_ITEMS: ItemDef[] = [
  ...CONSUMABLE_ITEMS,
  ...MATERIAL_ITEMS,
  ...EQUIPMENT_ITEMS,
  ...FUSION_CATALYST_ITEMS,
  ...GUILD_AMULET_DEFS,
  ...SPECIAL_ITEMS,
];

// Mapa para lookup rápido por ID
const ITEM_MAP: Record<string, ItemDef> = {};
for (const item of ALL_ITEMS) {
  ITEM_MAP[item.id] = item;
}

export function getItemDef(id: string): ItemDef | undefined {
  return ITEM_MAP[id];
}

export function getItemsByCategory(category: string): ItemDef[] {
  return ALL_ITEMS.filter((i) => i.category === category);
}

// ===== Receitas de Crafting =====
// Receitas com learnable=false estão disponíveis desde o início.
// Receitas com learnable=true precisam ser aprendidas (via quests, bosses, eventos).
export const CRAFTING_RECIPES: CraftingRecipe[] = [
  {
    id: 'potion_hp_small',
    resultItemId: 'potion_hp_small',
    resultQuantity: 1,
    materials: { fragment_ignis: 1, fragment_aqua: 1 },
    goldCost: 10,
    learnable: false,
  },
  {
    id: 'potion_hp_medium',
    resultItemId: 'potion_hp_medium',
    resultQuantity: 1,
    materials: { fragment_ignis: 2, fragment_aqua: 2 },
    goldCost: 25,
    learnable: true,
  },
  {
    id: 'potion_energy',
    resultItemId: 'potion_energy',
    resultQuantity: 1,
    materials: { fragment_ventus: 2, fragment_aqua: 1 },
    goldCost: 30,
    learnable: true,
  },
  {
    id: 'antidote',
    resultItemId: 'antidote',
    resultQuantity: 1,
    materials: { fragment_terra: 1, fragment_aqua: 1 },
    goldCost: 15,
    learnable: false,
  },
  {
    id: 'bomb_fire',
    resultItemId: 'bomb_fire',
    resultQuantity: 2,
    materials: { fragment_ignis: 2 },
    goldCost: 20,
    learnable: true,
  },
  {
    id: 'bomb_ice',
    resultItemId: 'bomb_ice',
    resultQuantity: 2,
    materials: { fragment_aqua: 2 },
    goldCost: 20,
    learnable: true,
  },
  {
    id: 'shield_potion',
    resultItemId: 'shield_potion',
    resultQuantity: 1,
    materials: { fragment_terra: 2, essence_crystal: 1 },
    goldCost: 35,
    learnable: true,
  },
  {
    id: 'amulet_hp',
    resultItemId: 'amulet_hp',
    resultQuantity: 1,
    materials: { essence_crystal: 1, fragment_ignis: 1 },
    goldCost: 50,
    learnable: true,
  },
  {
    id: 'amulet_atk',
    resultItemId: 'amulet_atk',
    resultQuantity: 1,
    materials: { essence_crystal: 1, fragment_ignis: 2 },
    goldCost: 50,
    learnable: true,
  },
  {
    id: 'amulet_def',
    resultItemId: 'amulet_def',
    resultQuantity: 1,
    materials: { essence_crystal: 1, fragment_terra: 2 },
    goldCost: 50,
    learnable: true,
  },
  {
    id: 'amulet_lucky',
    resultItemId: 'amulet_lucky',
    resultQuantity: 1,
    materials: { essence_crystal: 2, ancient_shard: 1 },
    goldCost: 80,
    learnable: true,
  },
  {
    id: 'amulet_mighty',
    resultItemId: 'amulet_mighty',
    resultQuantity: 1,
    materials: { essence_crystal: 3, ancient_shard: 2, fragment_ignis: 3 },
    goldCost: 150,
    learnable: true,
  },
  // ===== v0.17.6: Novas receitas =====
  // Bomba de Fumaça — fragmento ventus + fragmento terra
  {
    id: 'smoke_bomb',
    resultItemId: 'smoke_bomb',
    resultQuantity: 1,
    materials: { fragment_ventus: 1, fragment_terra: 1 },
    goldCost: 20,
    learnable: true,
  },
  // Pingente de Proteção (básico) — 1 fragmento ancestral + 2 fragmentos elementais
  {
    id: 'pendant_shield_basic',
    resultItemId: 'pendant_shield_basic',
    resultQuantity: 1,
    materials: { ancient_shard: 1, fragment_ignis: 1, fragment_aqua: 1 },
    goldCost: 50,
    learnable: true,
  },
  // v0.18: Sombra Duplicada (básico) — 1 fragmento ancestral + 2 fragmentos umbra/ventus
  {
    id: 'pendant_shadow_basic',
    resultItemId: 'pendant_shadow_basic',
    resultQuantity: 1,
    materials: { ancient_shard: 1, fragment_ventus: 1, fragment_terra: 1 },
    goldCost: 50,
    learnable: true,
  },
  // v0.18: Retorno Mágico (básico) — 1 fragmento ancestral + 2 fragmentos ignis/aqua
  {
    id: 'pendant_return_basic',
    resultItemId: 'pendant_return_basic',
    resultQuantity: 1,
    materials: { ancient_shard: 1, fragment_ignis: 1, fragment_terra: 1 },
    goldCost: 50,
    learnable: true,
  },
  // ===== v0.34: Receitas da Guilda =====
  // Receitas exclusivas vendidas pela guilda em troca de tokens.
  // Cada receita requer Essência de Presa (drop de PREY) + materiais elementais.
  // Aprendidas via buyRecipe em guildLogic.ts (adicionadas a inventory.learnedRecipes).
  {
    id: 'guild_recipe_tonic_apprentice',
    resultItemId: 'guild_tonic_apprentice',
    resultQuantity: 1,
    materials: { prey_essence: 1, fragment_aqua: 1 },
    goldCost: 80,
    learnable: true,
  },
  {
    id: 'guild_recipe_potion_greater',
    resultItemId: 'potion_hp_greater',
    resultQuantity: 1,
    materials: { prey_essence: 1, fragment_ignis: 2 },
    goldCost: 60,
    learnable: true,
  },
  {
    id: 'guild_recipe_tonic_hunter',
    resultItemId: 'guild_tonic_hunter',
    resultQuantity: 1,
    materials: { prey_essence: 3, fragment_ventus: 2 },
    goldCost: 200,
    learnable: true,
  },
  {
    id: 'guild_recipe_amulet_balance',
    resultItemId: 'guild_amulet_balance_rare',
    resultQuantity: 1,
    materials: { prey_essence: 3, essence_crystal: 1 },
    goldCost: 150,
    learnable: true,
  },
  {
    id: 'guild_recipe_tonic_legend',
    resultItemId: 'guild_tonic_legend',
    resultQuantity: 1,
    materials: { prey_essence: 5, ancient_shard: 1, essence_crystal: 2 },
    goldCost: 500,
    learnable: true,
  },
  {
    id: 'guild_recipe_amulet_ascendant',
    resultItemId: 'guild_amulet_ascendant',
    resultQuantity: 1,
    materials: { prey_essence: 5, ancient_shard: 1, essence_crystal: 2 },
    goldCost: 600,
    learnable: true,
  },
];

// ===== Helpers de inventário =====
// Gera um UID único para instâncias de equipamento.
let _uidCounter = 0;
export function generateItemUid(): string {
  _uidCounter++;
  return `eq_${Date.now()}_${_uidCounter}_${Math.floor(Math.random() * 100000)}`;
}

// Conta quantos itens empilháveis o jogador tem de um determinado ID.
export function countStackable(inv: { stackable: Record<string, number> } | undefined, itemId: string): number {
  if (!inv || !inv.stackable) return 0;
  return inv.stackable[itemId] || 0;
}

// Verifica se o jogador tem materiais suficientes para uma receita.
export function hasMaterialsForRecipe(
  inv: { stackable: Record<string, number> } | undefined,
  recipe: CraftingRecipe,
): boolean {
  if (!inv || !inv.stackable) return false;
  for (const [matId, needed] of Object.entries(recipe.materials)) {
    if ((inv.stackable[matId] || 0) < needed) return false;
  }
  return true;
}

// Conta quantas vezes uma receita pode ser executada com os materiais atuais.
export function maxCraftable(
  inv: { stackable: Record<string, number> } | undefined,
  recipe: CraftingRecipe,
): number {
  if (!inv || !inv.stackable) return 0;
  let max = Infinity;
  for (const [matId, needed] of Object.entries(recipe.materials)) {
    const have = inv.stackable[matId] || 0;
    const possible = Math.floor(have / needed);
    if (possible < max) max = possible;
  }
  return max === Infinity ? 0 : max;
}

// Raridade → cor de borda (para UI)
export const RARITY_COLORS: Record<string, string> = {
  common: '#888888',
  uncommon: '#2ecc71',
  rare: '#3498db',
  epic: '#9b59b6',
  legendary: '#daa520',
};

// Raridade → label em português
export const RARITY_LABELS: Record<string, string> = {
  common: 'Comum',
  uncommon: 'Incomum',
  rare: 'Raro',
  epic: 'Epico',
  legendary: 'Lendario',
};

// Categoria → label em português
export const CATEGORY_LABELS: Record<string, string> = {
  consumable: 'Consumivel',
  material: 'Material',
  equipment: 'Equipamento',
  fusion_catalyst: 'Catalisador',
  special: 'Especial',
};
