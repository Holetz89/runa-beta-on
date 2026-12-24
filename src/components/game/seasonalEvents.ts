// ===== Sistema de Eventos Sazonais do Runa Rancher =====
//
// Festivais sazonais que ocorrem em janelas específicas do calendário (ano de 300 dias).
// Cada festival oferece:
//   - Itens exclusivos (EventItem): consumíveis compráveis na loja, com limite diário.
//   - Promoções: descontos (20% ou 40%) em itens existentes da SHOP_ITEMS.
//   - Tema visual: emoji + cor para o banner da loja.
//
// Os itens de evento seguem a estrutura de ShopItem (de ./shop) mas têm:
//   - `eventId`: qual festival os oferece.
//   - `maxPerDay`: limite de compra diário por evento (default 2).
//   - Sem `type`: são sempre consumíveis de uso único (efeitos imediatos ou via inventário).
//
// Hemisfério Sul — ordem das estações:
//   Verão (1-75) → Outono (76-150) → Inverno (151-225) → Primavera (226-300)
//
// Festivais:
//   a) Festival das Flores        — primeira semana da Primavera (226-232)        🌸
//   b) Festival da Noite Eterna   — semana do meio do Inverno (188-194)            🌙
//   c) Festival das Abóboras      — última semana do Outono (144-150)              🎃
//   d) Festival da Estrela Guia   — véspera a pós-Ano-Novo (298-300 e 1-2)          ⭐

import { getDayInYear } from './calendar';
import { getShopItem } from './shop';

// ===== Tipos =====

export type SeasonalEventId = 'flores' | 'noite_eterna' | 'aboboras' | 'estrela_guia';

export interface EventItem {
  id: string;
  name: string;
  description: string;
  icon: string;
  cost: number;
  eventId: SeasonalEventId;
  effect: {
    hp?: number;
    energy?: number;
    happiness?: number;
    hunger?: number;
    statBonus?: { stat: 'attack' | 'defense' | 'speed' | 'magic'; bonus: number };
    exp?: number;
  };
  color: string;
  /** Limite de compras diárias por evento (default 2). */
  maxPerDay?: number;
}

export interface SeasonalPromotion {
  shopItemId: string;
  discountPercent: number; // 20 ou 40
  label: string;
  eventId: SeasonalEventId;
}

export interface SeasonalEvent {
  id: SeasonalEventId;
  name: string;
  description: string;
  icon: string;
  color: string;
  /** Retorna true se o festival está ativo no dia (dia cumulativo). */
  isActive: (day: number) => boolean;
  /** Retorna dias restantes do festival (0 se inativo). */
  daysRemaining: (day: number) => number;
  /** Itens exclusivos do festival. */
  items: EventItem[];
  /** Promoções: desconto em itens existentes da SHOP_ITEMS. */
  promotions: SeasonalPromotion[];
  /** Emoji temático para o banner da loja. */
  themeEmoji: string;
}

// ===== Festivais =====

const FLORES: SeasonalEvent = {
  id: 'flores',
  name: 'Festival das Flores',
  description: 'A Primavera desperta e o rancho se enche de pétalas perfumadas.',
  icon: 'fa-fan',
  color: '#ff69b4',
  themeEmoji: '🌸',
  isActive: (day) => {
    const diy = getDayInYear(day);
    return diy >= 226 && diy <= 232;
  },
  daysRemaining: (day) => {
    const diy = getDayInYear(day);
    if (diy >= 226 && diy <= 232) return 232 - diy + 1;
    return 0;
  },
  items: [
    {
      id: 'flor_nectar',
      name: 'Néctar Floral',
      description: 'Néctar doce das primeiras flores. +30 fome, +10 felicidade, +2 MAG.',
      icon: 'fa-droplet',
      cost: 60,
      eventId: 'flores',
      effect: { hunger: 30, happiness: 10, statBonus: { stat: 'magic', bonus: 2 } },
      color: '#ff8fc7',
      maxPerDay: 2,
    },
    {
      id: 'petala_dourada',
      name: 'Pétala Dourada',
      description: 'Pétala rara que brilha como o sol. +20 felicidade, +50 HP.',
      icon: 'fa-feather',
      cost: 90,
      eventId: 'flores',
      effect: { happiness: 20, hp: 50 },
      color: '#ffd700',
      maxPerDay: 1,
    },
  ],
  promotions: [
    { shopItemId: 'potion_happy', discountPercent: 40, label: 'Pétalas Doces', eventId: 'flores' },
  ],
};

const NOITE_ETERNA: SeasonalEvent = {
  id: 'noite_eterna',
  name: 'Festival da Noite Eterna',
  description: 'No coração do Inverno, a lua reina absoluta sobre o rancho.',
  icon: 'fa-moon',
  color: '#6c3483',
  themeEmoji: '🌙',
  isActive: (day) => {
    const diy = getDayInYear(day);
    return diy >= 188 && diy <= 194;
  },
  daysRemaining: (day) => {
    const diy = getDayInYear(day);
    if (diy >= 188 && diy <= 194) return 194 - diy + 1;
    return 0;
  },
  items: [
    {
      id: 'essencia_sombria',
      name: 'Essência Sombria',
      description: 'Essência colhida à meia-noite. +15 felicidade, +3 ATK, +20 energia.',
      icon: 'fa-flask-vial',
      cost: 80,
      eventId: 'noite_eterna',
      effect: { happiness: 15, statBonus: { stat: 'attack', bonus: 3 }, energy: 20 },
      color: '#9b59b6',
      maxPerDay: 2,
    },
    {
      id: 'lua_negra',
      name: 'Fragmento Lunar',
      description: 'Fragmento da lua negra. +40 HP, +3 MAG.',
      icon: 'fa-moon',
      cost: 120,
      eventId: 'noite_eterna',
      effect: { hp: 40, statBonus: { stat: 'magic', bonus: 3 } },
      color: '#5b2c6f',
      maxPerDay: 1,
    },
  ],
  promotions: [
    { shopItemId: 'elixir_maxhp', discountPercent: 20, label: 'Vitalidade Noturna', eventId: 'noite_eterna' },
  ],
};

const ABOBORAS: SeasonalEvent = {
  id: 'aboboras',
  name: 'Festival das Abóboras',
  description: 'A última colheita do Outono ilumina o rancho com lanternas laranjas.',
  icon: 'fa-fire-flame-curved',
  color: '#d2691e',
  themeEmoji: '🎃',
  isActive: (day) => {
    const diy = getDayInYear(day);
    return diy >= 144 && diy <= 150;
  },
  daysRemaining: (day) => {
    const diy = getDayInYear(day);
    if (diy >= 144 && diy <= 150) return 150 - diy + 1;
    return 0;
  },
  items: [
    {
      id: 'abobora_doces',
      name: 'Doce de Abóbora',
      description: 'Doce de abóbora da colheita. +25 fome, +5 felicidade, +2 DEF.',
      icon: 'fa-cookie-bite',
      cost: 50,
      eventId: 'aboboras',
      effect: { hunger: 25, happiness: 5, statBonus: { stat: 'defense', bonus: 2 } },
      color: '#e67e22',
      maxPerDay: 2,
    },
    {
      id: 'lanterna_magica',
      name: 'Lanterna Mágica',
      description: 'Lanterna encantada que espanta o medo. +30 energia, +3 ATK, +10 felicidade.',
      icon: 'fa-fire-flame-curved',
      cost: 100,
      eventId: 'aboboras',
      effect: { energy: 30, statBonus: { stat: 'attack', bonus: 3 }, happiness: 10 },
      color: '#ff8c00',
      maxPerDay: 1,
    },
  ],
  promotions: [
    { shopItemId: 'potion_hp', discountPercent: 40, label: 'Poções da Colheita', eventId: 'aboboras' },
  ],
};

const ESTRELA_GUIA: SeasonalEvent = {
  id: 'estrela_guia',
  name: 'Festival da Estrela Guia',
  description: 'O Ano Novo se aproxima e uma estrela brilha sobre o rancho.',
  icon: 'fa-star',
  color: '#f1c40f',
  themeEmoji: '⭐',
  isActive: (day) => {
    const diy = getDayInYear(day);
    // 298-300 (véspera do ano novo) E 1-2 (início do novo ano).
    return diy >= 298 || diy <= 2;
  },
  daysRemaining: (day) => {
    const diy = getDayInYear(day);
    if (diy >= 298) return (300 - diy) + 1 + 2; // dias 298-300 + 2 dias do ano novo
    if (diy <= 2) return 2 - diy + 1;
    return 0;
  },
  items: [
    {
      id: 'poeira_estelar',
      name: 'Poeira Estelar',
      description: 'Poeira brilhante das estrelas cadentes. +20 felicidade, +3 MAG, +25 energia.',
      icon: 'fa-wand-sparkles',
      cost: 70,
      eventId: 'estrela_guia',
      effect: { happiness: 20, statBonus: { stat: 'magic', bonus: 3 }, energy: 25 },
      color: '#f1c40f',
      maxPerDay: 2,
    },
    {
      id: 'cometa_fulgor',
      name: 'Cometa Fulgurante',
      description: 'Fragmento de cometa que cruza os céus. +35 HP, +3 ATK, +10 felicidade.',
      icon: 'fa-meteor',
      cost: 110,
      eventId: 'estrela_guia',
      effect: { hp: 35, statBonus: { stat: 'attack', bonus: 3 }, happiness: 10 },
      color: '#ffec8b',
      maxPerDay: 1,
    },
  ],
  promotions: [
    { shopItemId: 'exp_crystal', discountPercent: 20, label: 'Sabedoria do Ano Novo', eventId: 'estrela_guia' },
  ],
};

export const SEASONAL_EVENTS: SeasonalEvent[] = [
  FLORES,
  NOITE_ETERNA,
  ABOBORAS,
  ESTRELA_GUIA,
];

// ===== Funções auxiliares =====

/** Todos os festivais ativos no dia informado (dia cumulativo). */
export function getActiveEvents(day: number): SeasonalEvent[] {
  return SEASONAL_EVENTS.filter((e) => e.isActive(day));
}

/** Lista plana de itens de evento ativos no dia (todos os festivais ativos). */
export function getActiveEventItems(day: number): EventItem[] {
  return getActiveEvents(day).flatMap((e) => e.items);
}

/** Todas as promoções ativas no dia (de todos os festivais ativos). */
export function getActivePromotions(day: number): SeasonalPromotion[] {
  return getActiveEvents(day).flatMap((e) => e.promotions);
}

/**
 * Retorna o custo com desconto de um item da SHOP_ITEMS, aplicando o MAIOR desconto
 * ativo caso múltiplos festivais promovam o mesmo item.
 * Retorna `null` se o item não existe ou não tem promoção ativa.
 *
 * Nota: o desconto é aplicado sobre o custo base do item (item.cost). Para itens com
 * custo dinâmico (potion_hp_max, exp_crystal), o caller deve aplicar o desconto sobre
 * o custo dinâmico calculado.
 */
export function getItemDiscountedCost(shopItemId: string, day: number): number | null {
  const shopItem = getShopItem(shopItemId);
  if (!shopItem) return null;
  const promos = getActivePromotions(day).filter((p) => p.shopItemId === shopItemId);
  if (promos.length === 0) return null;
  const maxDiscount = Math.max(...promos.map((p) => p.discountPercent));
  return Math.floor(shopItem.cost * (1 - maxDiscount / 100));
}

/** Retorna o percentual de desconto ativo para um item (0 se nenhum). Usa o maior. */
export function getItemDiscountPercent(shopItemId: string, day: number): number {
  const promos = getActivePromotions(day).filter((p) => p.shopItemId === shopItemId);
  if (promos.length === 0) return 0;
  return Math.max(...promos.map((p) => p.discountPercent));
}

/** Busca um festival pelo ID. */
export function getEventById(id: SeasonalEventId): SeasonalEvent | undefined {
  return SEASONAL_EVENTS.find((e) => e.id === id);
}

/** Busca um item de evento pelo ID (em qualquer festival, ativo ou não). */
export function getEventItem(id: string): EventItem | undefined {
  for (const e of SEASONAL_EVENTS) {
    const item = e.items.find((it) => it.id === id);
    if (item) return item;
  }
  return undefined;
}

/** Retorna todos os festivais (para fins de listagem/debug). */
export function getAllEvents(): SeasonalEvent[] {
  return SEASONAL_EVENTS;
}
