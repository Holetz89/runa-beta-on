// ===== Sistema de Calendário do Runa Rancher =====
//
// Ano = 300 dias, divididos em 4 estações de 75 dias cada.
// Cada estação tem 3 meses de 25 dias.
//
// Hemisfério Sul (o ano começa com Verão):
//   Dias 1-75    = Verão    (Summer)  ☀️
//   Dias 76-150  = Outono   (Autumn)  🍂
//   Dias 151-225 = Inverno  (Winter)  ❄️
//   Dias 226-300 = Primavera (Spring) 🌸
//
// Fórmulas (1-indexed, jogo novo começa no dia 1):
//   dayInYear = ((day - 1) % 300) + 1        → 1 a 300
//   year      = ceil(day / 300)               → 1, 2, 3...
//   monthInYear = ceil((dayInYear - 1) / 25) + 1  → 1 a 12
//   seasonIndex = ceil(dayInYear / 75)        → 1 a 4

export const DAYS_PER_MONTH = 25;

export const DAYS_PER_SEASON = 75;
export const DAYS_PER_YEAR = 300; // 4 * 75 = 300

export type SeasonId = 'verao' | 'outono' | 'inverno' | 'primavera';

export interface SeasonInfo {
  id: SeasonId;
  name: string;
  icon: string; // FontAwesome
  color: string;
  emoji: string;
  /** Multiplicador de frequência de chuva (1.0 = normal) */
  rainFreqMult: number;
  /** Tonalidade da paleta do ambiente (ajuda a diferenciar visualmente) */
  paletteHint: string;
}

// Ordem: Verão → Outono → Inverno → Primavera (hemisfério sul)
export const SEASONS: SeasonInfo[] = [
  {
    id: 'verao',
    name: 'Verão',
    icon: 'fa-sun',
    color: '#f39c12',
    emoji: '☀️',
    rainFreqMult: 0.6, // verão: menos chuva
    paletteHint: 'warm',
  },
  {
    id: 'outono',
    name: 'Outono',
    icon: 'fa-leaf',
    color: '#d2691e',
    emoji: '🍂',
    rainFreqMult: 1.2, // outono: mais chuva
    paletteHint: 'amber',
  },
  {
    id: 'inverno',
    name: 'Inverno',
    icon: 'fa-snowflake',
    color: '#5dade2',
    emoji: '❄️',
    rainFreqMult: 1.0, // inverno: neve em vez de chuva
    paletteHint: 'cold',
  },
  {
    id: 'primavera',
    name: 'Primavera',
    icon: 'fa-fan',
    color: '#ff69b4',
    emoji: '🌸',
    rainFreqMult: 1.3, // primavera: chuvas frequentes
    paletteHint: 'fresh',
  },
];

export const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março',      // Verão
  'Abril', 'Maio', 'Junho',              // Outono
  'Julho', 'Agosto', 'Setembro',        // Inverno
  'Outubro', 'Novembro', 'Dezembro',     // Primavera
];

// ===== Funções de cálculo =====

/** Dia dentro do ano (1-300). Ano começa no dia 1. */
export function getDayInYear(day: number): number {
  return ((day - 1) % DAYS_PER_YEAR) + 1;
}

/** Ano atual (1-indexed). Ano 1 = dias 1-300. */
export function getYear(day: number): number {
  return Math.ceil(day / DAYS_PER_YEAR);
}

/** Mês dentro do ano (1-12). Cada mês tem 25 dias. */
export function getMonthInYear(day: number): number {
  return Math.ceil((getDayInYear(day) - 1) / DAYS_PER_MONTH) + 1;
}

/** Índice da estação (1-4). 1=Verão, 2=Outono, 3=Inverno, 4=Primavera. */
export function getSeasonIndex(day: number): number {
  return Math.ceil(getDayInYear(day) / DAYS_PER_SEASON);
}

/** Informação da estação atual. */
export function getSeason(day: number): SeasonInfo {
  return SEASONS[getSeasonIndex(day) - 1];
}

/** Nome do mês (1-12). */
export function getMonthName(day: number): string {
  return MONTH_NAMES[getMonthInYear(day) - 1] || 'Mês ?';
}

