// =============================================================================
// COLISEU — Sistema de Torneios e Combate entre Rancheiros
// =============================================================================
// Referência: Etapa 2 do roadmap.
//
// Estrutura:
//   - Torneios: chave de eliminação direta SEM byes (v0.44.9). Padrão = 8
//     participantes (quartas→semis→final + disputa de 3º). v0.45: o Torneio
//     de Ascensão (subida de categoria) tem chave MAIOR — 16 participantes
//     (oitavas→quartas→semis→final + disputa de 3º).
//   - Calendário determinístico por semana: cada semana sabe qual torneio está
//     anunciado, em inscrição, ou acontecendo.
//   - Ranking de monstros por total de stat points (leveling para matchmaking justo)
//   - Sistema de eliminação direta (bracket tree) — 8 monstros, 1 vencedor
//   - Recompensas: ouro, tokens da guilda, itens (consumíveis, materiais, equipamentos)
//   - Amistosos (Etapa 2.1): duelos 1x1 entre rancheiros via API (sem aposta — v0.46)
//
// Regras:
//   - Avisos: Regionais 2 semanas antes, Grandes 4 semanas antes
//   - Inscrições: 1 semana de antecedência
//   - Torneios acontecem em dia específico (Regional = dia 7n+7, Grande = dia 28n+28)
//   - 1 monstro ativo por rancheiro (o monstro ativo do jogador)
// =============================================================================

import { getItemDef } from './itemsData';
import type { ElementKey, Monster, ItemDef } from './types';
import type { RankId } from './guild';

// ===== Tipos de Torneio =====
// v0.40.8: Adicionados torneios de festivais (flores, noite_eterna, aboboras, estrela_guia).
//   Cada festival tem seu próprio torneio especial que ocorre durante a semana do festival.
//   Categoria do festival = o MAIOR rank já obtido pelo jogador (stored em gs.guild.bestRank).
export type TournamentType =
  | 'regional' | 'grand' | 'ascension' | 'champion'
  | 'festival_flores' | 'festival_noite' | 'festival_aboboras' | 'festival_estrela';

// v0.36.1: Custo de inscrição. Pode ser ouro, tokens da guilda, ou convites especiais.
export type EntryCostType = 'gold' | 'guildTokens' | 'championInvite';

export interface EntryCost {
  type: EntryCostType;
  amount: number;
  label: string; // texto curto para exibir (ex: "50g", "3 tokens", "1 convite")
}

export interface TournamentDef {
  type: TournamentType;
  name: string;
  icon: string;
  emoji: string;
  color: string;
  participants: number;
  noticeWeeks: number;
  registrationWeeks: number;
  description: string;
  minRank: import('./guild').RankId;
  allowOverlap?: boolean;
  promotesRank?: boolean;
  // v0.36.1: Custo de inscrição (simbólico em relação ao prêmio).
  // Torneios básicos custam ouro; especiais custam tokens ou convites.
  entryCost: EntryCost;
  // v0.36.1: Torneio especial (requer moeda especial para entrar).
  isSpecial?: boolean;
  // v0.39: Tier cap — oponentes são limitados pela CATEGORIA do torneio,
  // não pelo nível do monstro do jogador. Um jogador Diamante num Regional
  // enfrenta oponentes no máximo Prata (domina); num Champion enfrenta Diamante.
  // maxTierIdx = índice em MONSTER_TIERS (0=bronze, 1=silver, ..., 4=diamond).
  maxTierIdx: number;
}

export const TOURNAMENT_DEFS: Record<TournamentType, TournamentDef> = {
  regional: {
    type: 'regional',
    name: 'Torneio Regional',
    icon: 'fa-shield-halved',
    emoji: '🥉',
    color: '#cd7f32',
    // v0.44.9: 6→8 — fim do formato de 6 participantes (chave com 2 byes
    //   fantasma não fazia sentido). Agora todos os torneios têm chave real.
    participants: 8,
    noticeWeeks: 2,
    registrationWeeks: 1,
    description: 'Torneio local aberto a todos os rancheiros. 8 participantes. Bom para ganhar experiência e ouro inicial.',
    minRank: 'recruta',
    entryCost: { type: 'gold', amount: 100, label: '100 ouro' },
    // v0.39: Regional = cap Prata (idx 1). Oponentes fracos — iniciantes.
    maxTierIdx: 1,
  },
  grand: {
    type: 'grand',
    name: 'Grande Torneio',
    icon: 'fa-crown',
    emoji: '🏆',
    color: '#daa520',
    participants: 8,
    noticeWeeks: 4,
    registrationWeeks: 1,
    description: 'Torneio prestigioso para caçadores experientes. 8 participantes. Recompensas significativas.',
    minRank: 'cacador',
    entryCost: { type: 'gold', amount: 300, label: '300 ouro' },
    // v0.39: Grand = cap Ouro (idx 2). Oponentes intermediários.
    maxTierIdx: 2,
  },
  ascension: {
    type: 'ascension',
    name: 'Torneio de Ascensão',
    icon: 'fa-star',
    emoji: '⭐',
    color: '#9b59b6',
    // v0.45: 8→16 — o torneio de SUBIDA DE CATEGORIA ganha a chave grande:
    //   oitavas→quartas→semis→final (+ disputa de 3º). 16 = 2^4 encaixa na
    //   eliminação direta sem byes; o campeão luta 4 partidas (1 a mais).
    participants: 16,
    noticeWeeks: 3,
    registrationWeeks: 1,
    description: 'Torneio especial que promove seu rank na guilda. Chave grande: 16 participantes. Oponentes podem ter formas exclusivas. Pode coincidir com outros eventos.',
    minRank: 'aprendiz',
    allowOverlap: true,
    promotesRank: true,
    entryCost: { type: 'guildTokens', amount: 2, label: '2 tokens' },
    isSpecial: true,
    // v0.39: Ascensão = cap Platina (idx 3). Oponentes avançados.
    maxTierIdx: 3,
  },
  champion: {
    type: 'champion',
    name: 'Torneio dos Campeões',
    icon: 'fa-trophy',
    emoji: '👑',
    color: '#e74c3c',
    participants: 8,
    noticeWeeks: 4,
    registrationWeeks: 1,
    description: 'Torneio lendário para veteranos+. Oponentes podem ter formas exclusivas. Recompensas excepcionais.',
    minRank: 'veterano',
    entryCost: { type: 'championInvite', amount: 1, label: '1 Convite de Campeão' },
    isSpecial: true,
    // v0.39: Champion = sem cap (Diamante idx 4). Oponentes lendários.
    maxTierIdx: 4,
  },
  // ===== v0.40.8: Torneios de Festivais =====
  // Cada festival tem um torneio especial que ocorre durante sua semana.
  // v0.46.1: a categoria do festival escala com o rank ATUAL do jogador
  //   (derivado do PR acumulado — ver generateTournamentOpponents), com
  //   teto máximo de 700 pts (Diamante). Todos os níveis podem participar.
  festival_flores: {
    type: 'festival_flores',
    name: 'Torneio das Flores',
    icon: 'fa-fan',
    emoji: '🌸',
    color: '#ff69b4',
    // v0.44.9: 6→8 — padronização da chave (sem byes).
    participants: 8,
    noticeWeeks: 1,
    registrationWeeks: 1,
    description: 'Torneio especial do Festival das Flores. A categoria escala com seu rank atual na guilda.',
    minRank: 'recruta',
    entryCost: { type: 'gold', amount: 150, label: '150 ouro' },
    isSpecial: true,
    allowOverlap: true,
    maxTierIdx: 4, // será ajustado dinamicamente pelo bestRank
    isFestival: 'flores',
  } as any,
  festival_noite: {
    type: 'festival_noite',
    name: 'Torneio da Noite Eterna',
    icon: 'fa-moon',
    emoji: '🌙',
    color: '#5dade2',
    // v0.44.9: 6→8 — padronização da chave (sem byes).
    participants: 8,
    noticeWeeks: 1,
    registrationWeeks: 1,
    description: 'Torneio especial do Festival da Noite Eterna. A categoria escala com seu rank atual na guilda.',
    minRank: 'recruta',
    entryCost: { type: 'gold', amount: 150, label: '150 ouro' },
    isSpecial: true,
    allowOverlap: true,
    maxTierIdx: 4,
    isFestival: 'noite_eterna',
  } as any,
  festival_aboboras: {
    type: 'festival_aboboras',
    name: 'Torneio das Abóboras',
    icon: 'fa-ghost',
    emoji: '🎃',
    color: '#e67e22',
    // v0.44.9: 6→8 — padronização da chave (sem byes).
    participants: 8,
    noticeWeeks: 1,
    registrationWeeks: 1,
    description: 'Torneio especial do Festival das Abóboras. A categoria escala com seu rank atual na guilda.',
    minRank: 'recruta',
    entryCost: { type: 'gold', amount: 150, label: '150 ouro' },
    isSpecial: true,
    allowOverlap: true,
    maxTierIdx: 4,
    isFestival: 'aboboras',
  } as any,
  festival_estrela: {
    type: 'festival_estrela',
    name: 'Torneio da Estrela Guia',
    icon: 'fa-star',
    emoji: '⭐',
    color: '#f1c40f',
    participants: 8,
    noticeWeeks: 1,
    registrationWeeks: 1,
    description: 'Torneio especial do Festival da Estrela Guia. A categoria escala com seu rank atual na guilda.',
    minRank: 'recruta',
    entryCost: { type: 'gold', amount: 200, label: '200 ouro' },
    isSpecial: true,
    allowOverlap: true,
    maxTierIdx: 4,
    isFestival: 'estrela_guia',
  } as any,
};

// ===== Ranking de Monstros (leveling para matchmaking) =====
// Total de stat points = ATK + DEF + SPD + MAG + floor(maxHp / 10)
// Usado para nivelar oponentes — o jogador enfrenta monstros de tier similar.
export type MonsterTier = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';

export interface TierDef {
  id: MonsterTier;
  name: string;
  color: string;
  emoji: string;
  minPoints: number;
  maxPoints: number;
}

// Faixas de rank: Bronze até 200 · Prata até 300 · Ouro até 400 ·
//   Platina até 599 · Diamante 600 pra cima. O maxPoints também é o teto dos
//   oponentes de cada categoria; no Diamante, nenhum inimigo passa de 700
//   (o rótulo do jogador continua Diamante acima disso).
export const COLISEUM_MAX_POINTS = 700;

export const MONSTER_TIERS: TierDef[] = [
  { id: 'bronze',   name: 'Bronze',   color: '#cd7f32', emoji: '🥉', minPoints: 0,   maxPoints: 200 },
  { id: 'silver',   name: 'Prata',    color: '#c0c0c0', emoji: '🥈', minPoints: 201, maxPoints: 300 },
  { id: 'gold',     name: 'Ouro',     color: '#ffd700', emoji: '🥇', minPoints: 301, maxPoints: 400 },
  { id: 'platinum', name: 'Platina',  color: '#e5e4e2', emoji: '💎', minPoints: 401, maxPoints: 599 },
  { id: 'diamond',  name: 'Diamante', color: '#5dade2', emoji: '🔷', minPoints: 600, maxPoints: COLISEUM_MAX_POINTS },
];

export function getMonsterTier(monster: Monster): TierDef {
  const points = getMonsterStatPoints(monster);
  for (const t of MONSTER_TIERS) {
    if (points >= t.minPoints && points <= t.maxPoints) return t;
  }
  // v0.46.1: acima do teto do Diamante (500) o monstro CONTINUA Diamante —
  //   a última categoria é ABERTA no rótulo. O teto de 500 só limita o
  //   orçamento dos oponentes nos torneios (matchmaking); jamais rebaixa
  //   um monstro lendário a Bronze (comportamento do range antigo
  //   501..99999, preservado para quem já passou do teto).
  const last = MONSTER_TIERS[MONSTER_TIERS.length - 1];
  return points >= last.minPoints ? last : MONSTER_TIERS[0];
}

// Só atributos próprios: buffs ficam fora (tempBuffs) e o HP de equipamento,
// que é somado em maxHp ao equipar, é descontado aqui.
export function getMonsterStatPoints(m: Monster): number {
  const itemId = (m as { equippedItemDefId?: string }).equippedItemDefId;
  const equipHp = (itemId && getItemDef(itemId)?.statBonus?.hpBonus) || 0;
  return m.attack + m.defense + m.speed + m.magic + Math.floor((m.maxHp - equipHp) / 10);
}

export function getTierById(id: MonsterTier): TierDef {
  return MONSTER_TIERS.find((t) => t.id === id) || MONSTER_TIERS[0];
}

// ===== v0.45: Estrutura da chave — suporte a 8 e 16 participantes =====
// A chave de eliminação direta tem log2(N) rodadas do TÍTULO + 1 disputa de 3º:
//   8 participantes  → 3 rodadas (quartas, semis, final)          + bronze
//   16 participantes → 4 rodadas (oitavas, quartas, semis, final) + bronze
// Índices derivados (titleRounds = getTitleRoundCount):
//   rodada inicial = 0 · semi = titleRounds-2 · final = titleRounds-1 · bronze = titleRounds
// v0.46: apenas 8 e 16 (potências de 2) — o formato de 6 (pré-v0.44.9) foi
//   REMOVIDO; saves legados com bracket de 6 em andamento são purgados na
//   migração do save (saveManager), então nenhum valor fora de 8/16 chega aqui.
export function getTitleRoundCount(participants: number): number {
  const p = Math.max(2, Math.floor(participants));
  return Math.max(2, Math.ceil(Math.log2(p)));
}

// Tamanho real da chave (potência de 2 >= participantes).
export function getBracketSize(participants: number): number {
  return 1 << getTitleRoundCount(participants);
}

// Nome curto da rodada para as colunas da chave ('Oitavas', 'Quartas', ...).
export function getRoundName(round: number, participants: number): string {
  const titleRounds = getTitleRoundCount(participants);
  if (round >= titleRounds) return '3º Lugar';
  const fromEnd = titleRounds - 1 - round; // 0=final, 1=semis, 2=quartas, 3=oitavas
  const names = ['Final', 'Semis', 'Quartas', 'Oitavas'];
  return names[fromEnd] || `Rodada ${round + 1}`;
}

// Nome completo (cabeçalho do placar, mensagens de resultado).
export function getRoundFullName(round: number, participants: number): string {
  const titleRounds = getTitleRoundCount(participants);
  if (round >= titleRounds) return 'Disputa de 3º Lugar';
  const fromEnd = titleRounds - 1 - round;
  const names = ['Final', 'Semifinal', 'Quartas de Final', 'Oitavas de Final'];
  return names[fromEnd] || `Rodada ${round + 1}`;
}

// Letra da coluna na tabela de classificação (O/Q/S/F/3º).
export function getRoundLetter(round: number, participants: number): string {
  const titleRounds = getTitleRoundCount(participants);
  if (round >= titleRounds) return '3º';
  const fromEnd = titleRounds - 1 - round;
  const letters = ['F', 'S', 'Q', 'O'];
  return letters[fromEnd] || `R${round + 1}`;
}

// ===== Calendário de Torneios (v0.36: aleatório determinístico por semana) =====
// A cada semana, um RNG baseado no número da semana decide quais torneios ocorrem.
// Regras:
//   - Regional: ~50% de chance por semana. Não pode cair no mesmo dia de um Grand.
//   - Grand: ~20% de chance por semana. Requer rank Caçador+ para aparecer.
//   - Ascension: ~12% de chance por semana. Pode se sobrepor (allowOverlap).
//     Requer rank Aprendiz+. Vencer promove o rank do jogador.
// O calendário é determinístico por (semana, ranchSeed) — mesma semana = mesmos eventos.
// Aviso prévio: o calendário mostra eventos com noticeWeeks de antecedência.

export interface ScheduledTournament {
  type: TournamentType;
  def: TournamentDef;
  eventDay: number;          // dia do evento (quando a batalha acontece)
  eventWeek: number;         // semana do evento
  registrationOpenDay: number; // dia em que inscrições abrem (eventDay - 7)
  registrationOpen: boolean;   // inscrições estão abertas agora?
  isToday: boolean;            // o evento é hoje?
  daysUntilEvent: number;      // dias até o evento (0 = hoje)
  daysUntilRegistration: number; // dias até inscrições abrirem (-1 = já abertas)
  status: 'announced' | 'registration' | 'today' | 'past';
}

// RNG determinístico (mulberry32) para gerar torneios por semana.
function weekRng(week: number, ranchSeed: number): () => number {
  let s = (week * 7919 + ranchSeed * 31 + 17) | 0;
  return () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let r = Math.imul(s ^ (s >>> 15), 1 | s);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// Determina quais torneios ocorrem numa semana específica.
// Retorna array de TournamentType (pode ser vazio, ou ter 1-2 tipos).
// Ascension pode coexistir com Regional ou Grand (allowOverlap).
function getTournamentsForWeek(week: number, ranchSeed: number): TournamentType[] {
  const rng = weekRng(week, ranchSeed);
  const result: TournamentType[] = [];
  // Rola Grand primeiro (prioridade) — 20% de chance
  const grandRoll = rng();
  if (grandRoll < 0.20) {
    result.push('grand');
  } else {
    // Se não há Grand nesta semana, 50% de chance de Regional
    const regionalRoll = rng();
    if (regionalRoll < 0.50) {
      result.push('regional');
    }
  }
  // Ascension: 12% de chance, independente dos outros (pode se sobrepor)
  const ascensionRoll = rng();
  if (ascensionRoll < 0.12) {
    result.push('ascension');
  }
  // v0.36.1: Champion: 5% de chance, independente (pode se sobrepor)
  // Torneio raro e lendário — requer Convite de Campeão para participar.
  const championRoll = rng();
  if (championRoll < 0.05) {
    result.push('champion');
  }
  // v0.40.8: Torneios de Festivais — fixos na semana do festival correspondente.
  //   Um dia representativo da semana: week * 7 + 3 (meio da semana).
  //   Cada festival tem uma janela de 7 dias no ano (300 dias):
  //   - Flores: dias 226-232 (Primavera)      -> Torneio das Flores
  //   - Noite Eterna: dias 188-194 (Inverno)  -> Torneio da Noite Eterna
  //   - Abóboras: dias 144-150 (Outono)       -> Torneio das Abóboras
  //   - Estrela Guia: dias 298-300 + 1-2      -> Torneio da Estrela Guia
  const midDayOfYear = ((week * 7 + 3 - 1) % 300) + 1;
  if (midDayOfYear >= 226 && midDayOfYear <= 232) result.push('festival_flores');
  if (midDayOfYear >= 188 && midDayOfYear <= 194) result.push('festival_noite');
  if (midDayOfYear >= 144 && midDayOfYear <= 150) result.push('festival_aboboras');
  // Estrela Guia: véspera + ano novo (298-300 e 1-2)
  if (midDayOfYear >= 298 || midDayOfYear <= 2) result.push('festival_estrela');
  return result;
}

// Gera o calendário de torneios para os próximos N dias (janela padrão = 4 semanas = 28 dias).
// v0.36: Agora aceita ranchSeed para aleatoriedade determinística.
//        E aceita o rank do jogador para filtrar torneios não visíveis.
export function getTournamentCalendar(
  currentDay: number,
  windowDays: number = 28,
  ranchSeed: number = 1,
  playerRankIdx: number = 0,
): ScheduledTournament[] {
  const calendar: ScheduledTournament[] = [];
  const currentWeek = Math.floor(currentDay / 7);
  const endWeek = Math.floor((currentDay + windowDays) / 7) + 1;
  // Order dos ranks para comparação
  const rankOrder: RankId[] = ['recruta', 'aprendiz', 'cacador', 'veterano', 'elite', 'lenda'];
  // Para cada semana na janela, determina quais torneios ocorrem
  for (let week = currentWeek; week <= endWeek; week++) {
    const types = getTournamentsForWeek(week, ranchSeed);
    for (const type of types) {
      const def = TOURNAMENT_DEFS[type];
      // Gating por rank: se o rank do jogador é menor que o minRank, não mostra
      const minRankIdx = rankOrder.indexOf(def.minRank);
      if (playerRankIdx < minRankIdx) continue;
      // O evento acontece no dia 7*week + offset (offset aleatório dentro da semana)
      const rng = weekRng(week, ranchSeed);
      rng(); // consome os primeiros rolls (já usados em getTournamentsForWeek)
      const dayOffset = Math.floor(rng() * 7); // 0-6 (dia dentro da semana)
      const eventDay = week * 7 + dayOffset;
      // Se o evento já passou (antes do dia atual), pula
      if (eventDay < currentDay - 7) continue;
      // Aviso prévio: só mostra se o evento está dentro do período de aviso
      const noticeStartDay = eventDay - def.noticeWeeks * 7;
      if (currentDay < noticeStartDay && eventDay > currentDay + windowDays) continue;
      // Calcula status
      const registrationOpenDay = eventDay - def.registrationWeeks * 7;
      const daysUntilEvent = eventDay - currentDay;
      const daysUntilRegistration = registrationOpenDay - currentDay;
      const isToday = daysUntilEvent === 0;
      // v0.40.8: Inscrição aberta apenas se o evento está a até 14 dias (2 semanas).
      //   Antes, torneios a 76+ dias apareciam com inscrição "aberta" (bug de janela).
      const MAX_REGISTRATION_DAYS_AHEAD = 14;
      const registrationOpen = currentDay >= registrationOpenDay
        && currentDay < eventDay
        && daysUntilEvent <= MAX_REGISTRATION_DAYS_AHEAD;
      let status: ScheduledTournament['status'];
      if (daysUntilEvent < 0) status = 'past';
      else if (isToday) status = 'today';
      else if (registrationOpen) status = 'registration';
      else status = 'announced';
      calendar.push({
        type,
        def,
        eventDay,
        eventWeek: week,
        registrationOpenDay,
        registrationOpen,
        isToday,
        daysUntilEvent,
        daysUntilRegistration,
        status,
      });
    }
  }
  // Remove duplicatas (mesmo tipo + mesmo dia — pode acontecer se a janela cobrir 2 rolagens)
  const seen = new Set<string>();
  const unique = calendar.filter((t) => {
    const key = `${t.type}_${t.eventDay}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // Ordena por dia do evento
  unique.sort((a, b) => a.eventDay - b.eventDay);
  return unique;
}

// Retorna o torneio que está acontecendo HOJE (se houver).
export function getTodayTournament(currentDay: number, ranchSeed: number = 1, playerRankIdx: number = 0): ScheduledTournament | null {
  const calendar = getTournamentCalendar(currentDay, 0, ranchSeed, playerRankIdx);
  return calendar.find((t) => t.isToday) || null;
}

// Retorna torneios com inscrições abertas agora.
export function getOpenRegistrations(currentDay: number, ranchSeed: number = 1, playerRankIdx: number = 0): ScheduledTournament[] {
  const calendar = getTournamentCalendar(currentDay, 28, ranchSeed, playerRankIdx);
  return calendar.filter((t) => t.registrationOpen);
}

// ===== Recompensas de Torneio =====
// Por tipo de torneio e colocação (1º, 2º, 3º, participação).
// Usa ouro, tokens da guilda, e itens existentes (não OP).
export interface TournamentReward {
  gold: number;
  guildTokens: number;
  items: { itemId: string; quantity: number }[];
  // PR (pontos de reputação da guilda) — só para torneios grandes
  pr?: number;
}

// v0.44.7: Premiação APENAS para os 3 primeiros colocados. O "prêmio de
//   participação" (4º-8º) foi REMOVIDO por design — colocar fora do pódio
//   não dá nada. Salva antigas com pendingRewards de participação continuam
//   resgatáveis normalmente (claimPendingReward não foi alterado).
const NO_TOURNAMENT_REWARD: TournamentReward = { gold: 0, guildTokens: 0, items: [] };

export function getTournamentRewards(type: TournamentType, placement: number): TournamentReward {
  // v0.40.8: Recompensas de Festivais — intermediárias entre Regional e Grand,
  //   mais o item exclusivo do festival correspondente.
  if (type.startsWith('festival_')) {
    // Itens exclusivos por festival (v0.40.8)
    const festivalItem: Record<string, string> = {
      festival_flores: 'flor_nectar',
      festival_noite: 'noite_tonic',
      festival_aboboras: 'abobora_candy',
      festival_estrela: 'estrela_charm',
    };
    const exclusiveItem = festivalItem[type] || 'potion_hp_medium';
    switch (placement) {
      case 1:
        return {
          gold: 800,
          guildTokens: 8,
          pr: 5,
          items: [
            { itemId: exclusiveItem, quantity: 2 },
            { itemId: 'essence_crystal', quantity: 2 },
            { itemId: 'potion_hp_full', quantity: 1 },
          ],
        };
      case 2:
        return {
          gold: 400,
          guildTokens: 4,
          items: [
            { itemId: exclusiveItem, quantity: 1 },
            { itemId: 'potion_hp_medium', quantity: 2 },
          ],
        };
      case 3:
        return {
          gold: 200,
          guildTokens: 2,
          items: [{ itemId: exclusiveItem, quantity: 1 }],
        };
      default: // v0.44.7: sem prêmio de participação
        return NO_TOURNAMENT_REWARD;
    }
  }
  if (type === 'regional') {
    switch (placement) {
      case 1: // Vencedor
        return {
          gold: 500,
          guildTokens: 5,
          items: [
            { itemId: 'essence_crystal', quantity: 2 },
            { itemId: 'potion_hp_full', quantity: 1 },
            { itemId: 'amulet_lucky', quantity: 1 }, // amuleto raro (sorte) — útil mas não OP
          ],
        };
      case 2: // Vice
        return {
          gold: 300,
          guildTokens: 3,
          items: [
            { itemId: 'essence_crystal', quantity: 1 },
            { itemId: 'potion_hp_medium', quantity: 2 },
          ],
        };
      case 3: // Terceiro
        return {
          gold: 150,
          guildTokens: 2,
          items: [
            { itemId: 'fragment_ignis', quantity: 3 },
            { itemId: 'potion_hp_small', quantity: 3 },
          ],
        };
      default: // v0.44.7: sem prêmio de participação
        return NO_TOURNAMENT_REWARD;
    }
  }
  if (type === 'grand') {
    switch (placement) {
      case 1: // Vencedor
        return {
          gold: 1500,
          guildTokens: 15,
          pr: 10,
          items: [
            { itemId: 'ancient_shard', quantity: 2 },
            { itemId: 'essence_crystal', quantity: 3 },
            { itemId: 'amulet_mighty', quantity: 1 }, // amuleto épico (poder) — forte mas não OP
            { itemId: 'potion_hp_full', quantity: 3 },
          ],
        };
      case 2: // Vice
        return {
          gold: 800,
          guildTokens: 8,
          pr: 5,
          items: [
            { itemId: 'ancient_shard', quantity: 1 },
            { itemId: 'essence_crystal', quantity: 2 },
            { itemId: 'potion_hp_full', quantity: 1 },
          ],
        };
      case 3: // Terceiro
        return {
          gold: 400,
          guildTokens: 5,
          pr: 3,
          items: [
            { itemId: 'essence_crystal', quantity: 2 },
            { itemId: 'potion_hp_medium', quantity: 3 },
          ],
        };
      default: // v0.44.7: sem prêmio de participação
        return NO_TOURNAMENT_REWARD;
    }
  }
  // v0.44.7 (fix código morto): as tabelas de Ascensão e Champion eram
  //   INATINGÍVEIS — o `else` acima cobria grand+ascension+champion e
  //   retornava sempre a tabela do Grand. Agora cada tipo tem seu bloco.
  if (type === 'ascension') {
    // Ascension — recompensas + PR alto para promover rank
    switch (placement) {
      case 1: // Vencedor — PR alto o suficiente para subir 1 rank
        return {
          gold: 1000,
          guildTokens: 10,
          pr: 25, // PR alto para garantir subida de rank
          items: [
            { itemId: 'ancient_shard', quantity: 2 },
            { itemId: 'essence_crystal', quantity: 3 },
            { itemId: 'potion_hp_full', quantity: 2 },
          ],
        };
      case 2:
        return {
          gold: 500,
          guildTokens: 6,
          pr: 10,
          items: [
            { itemId: 'ancient_shard', quantity: 1 },
            { itemId: 'essence_crystal', quantity: 2 },
          ],
        };
      case 3:
        return {
          gold: 250,
          guildTokens: 4,
          pr: 5,
          items: [
            { itemId: 'essence_crystal', quantity: 2 },
            { itemId: 'potion_hp_medium', quantity: 2 },
          ],
        };
      default:
        return NO_TOURNAMENT_REWARD;
    }
  }
  // Champion — recompensas excepcionais + convites para próximos torneios
  switch (placement) {
    case 1: // Vencedor
      return {
        gold: 3000,
        guildTokens: 20,
        pr: 15,
        items: [
          { itemId: 'ancient_shard', quantity: 3 },
          { itemId: 'essence_crystal', quantity: 5 },
          { itemId: 'amulet_mighty', quantity: 1 },
          { itemId: 'potion_hp_full', quantity: 5 },
          { itemId: 'champion_invite', quantity: 1 }, // convite para defender o título
        ],
      };
    case 2:
      return {
        gold: 1500,
        guildTokens: 12,
        pr: 8,
        items: [
          { itemId: 'ancient_shard', quantity: 2 },
          { itemId: 'essence_crystal', quantity: 3 },
        ],
      };
    case 3:
      return {
        gold: 700,
        guildTokens: 8,
        pr: 4,
        items: [
          { itemId: 'essence_crystal', quantity: 3 },
          { itemId: 'potion_hp_full', quantity: 2 },
        ],
      };
    default:
      return NO_TOURNAMENT_REWARD;
  }
}

// ===== Bracket de eliminação direta =====
// Representa a árvore do torneio. v0.45: tamanho DINÂMICO — a chave tem
// getTitleRoundCount(N) rodadas do título + 1 disputa de 3º lugar:
//   8 participantes  = quartas(0)→semis(1)→final(2) + bronze(3)
//   16 participantes = oitavas(0)→quartas(1)→semis(2)→final(3) + bronze(4)
// v0.46: fim do formato de 6 — brackets SEMPRE têm participantes reais (sem byes).
// v0.44.7: última rodada-extra = DISPUTA DE 3º LUGAR (bronze) — os dois
//   perdedores das semis lutam pelo bronze; o vencedor fica em 3º, o perdedor
//   em 4º. Só existe em brackets novos (saves antigos não têm o match).
export interface BracketMatch {
  round: number;        // 0 = rodada inicial (oitavas/quartas); final = titleRounds-1; bronze = titleRounds
  matchIdx: number;     // índice do match no round
  participantA?: number; // índice do participante (0-7) ou undefined (TBD)
  participantB?: number;
  winner?: number;      // índice do vencedor
  // Para exibição: nomes dos participantes
  nameA?: string;
  nameB?: string;
  elementA?: ElementKey;
  elementB?: ElementKey;
  tierA?: MonsterTier;
  tierB?: MonsterTier;
  isPlayerMatch?: boolean; // true se o jogador está neste match
  played?: boolean;        // true se já foi disputado
}

export interface TournamentBracket {
  type: TournamentType;
  participants: number;
  matches: BracketMatch[];   // todos os matches de todos os rounds
  playerParticipantIdx: number; // índice do jogador nos participantes
  currentRound: number;
  playerEliminated: boolean;
  playerPlacement: number; // 1 = vencedor, 2 = vice, etc. (0 se ainda em andamento)
  finished: boolean;
}

// ===== Estado persistido do Coliseu =====
export interface ColiseumState {
  // Inscrições: mapa tournamentKey (type+eventDay) → { registered, registeredDay, monsterSnapshot }
  registrations: Record<string, {
    registered: boolean;
    registeredDay: number;
    monsterName: string;
    monsterTier: MonsterTier;
    monsterStatPoints: number;
  }>;
  // Histórico de torneios disputados
  history: {
    type: TournamentType;
    eventDay: number;
    placement: number;
    rewards: TournamentReward;
  }[];
  // Torneio em andamento (se o jogador está no meio de um)
  activeTournament: {
    type: TournamentType;
    eventDay: number;
    bracket: TournamentBracket;
    // Snapshots dos oponentes (gerados ao iniciar o torneio)
    opponents: { name: string; element: ElementKey; form: 0 | 1 | 2; tier: MonsterTier; level: number; statPoints: number; archetype?: OpponentArchetype }[];
    // v0.35.5: Lista completa de participantes na ordem embaralhada. Armazenada
    // para que advanceWinners/simulateRound possam acessar os dados corretos
    // pelos mesmos índices do bracket. v0.46: sem isBye (fim do formato de 6).
    // v0.44.7: hpPct (0..1) — fração de HP remanescente dos vencedores AI
    //   após cada vitória (usada na disputa de 3º lugar).
    participants: { name: string; element: ElementKey; tier: MonsterTier; level: number; statPoints: number; isPlayer: boolean; hpPct?: number }[];
    // v0.44.7: HP do monstro do jogador ANTES da semifinal — na disputa de
    //   3º lugar ele entra com esse HP (regra da bronze). Gravado ao iniciar
    //   a batalha da semi (startTournamentBattle).
    playerPreSemiHp?: number;
  } | null;
  // Estatísticas
  totalTournaments: number;
  totalWins: number;
  bestPlacement: number; // melhor colocação (1 = vencedor)
  // v0.46: recorde de amistosos (PvP) agora é POR MONSTRO (Monster.pvpWins/
  //   pvpLosses) — o antigo friendlyStats global (wins/losses/goldWagered/
  //   goldWon) foi REMOVIDO junto com a aposta. Saves antigos podem carregar
  //   o campo friendlyStats no JSON; ele é ignorado (nunca lido).
  visitedOnce: boolean;
  // v0.35.3: Dia em que o lembrete de torneio foi exibido (evita repetir no mesmo dia).
  // -1 = nenhum lembrete exibido ainda.
  tournamentNotifiedDay: number;
  // v0.39: Bebida energética — uma vez por torneio, recupera 40 de energia.
  //   Resetado ao iniciar um novo torneio (startTournament).
  energyDrinkUsed: boolean;
  // v0.39: Recompensas pendentes — torneios finalizados cujo prêmio ainda não foi resgatado.
  //   O jogador pode resgatar até 1 semana após o evento. Após isso, expira.
  pendingRewards: {
    type: TournamentType;
    eventDay: number;
    placement: number;
    rewards: TournamentReward;
    claimed: boolean;
  }[];
}

export function createInitialColiseumState(): ColiseumState {
  return {
    registrations: {},
    history: [],
    activeTournament: null,
    totalTournaments: 0,
    totalWins: 0,
    bestPlacement: 0,
    visitedOnce: false,
    tournamentNotifiedDay: -1,
    energyDrinkUsed: false,
    pendingRewards: [],
  };
}

// ===== Helpers =====
export function getTournamentKey(type: TournamentType, eventDay: number): string {
  return `${type}_${eventDay}`;
}

// Gera oponentes para o torneio (nomes, elementos, tiers similares ao jogador).
// Determinístico por (eventDay, seed) para que o bracket seja consistente.
// v0.38: Arquétipos de oponentes — cada um com distribuição de stats diferente.
// O nome do oponente recebe um título que indica o arquétipo (ex: "Kael, o Tanque").
export type OpponentArchetype = 'balanced' | 'tank' | 'berserker' | 'mage' | 'speedster' | 'glasscannon';

export const ARCHETYPE_DEFS: Record<OpponentArchetype, {
  title: string;
  // Multiplicadores de distribuição de statPoints (soma não precisa ser 1, é normalizado)
  atk: number; def: number; spd: number; mag: number; hp: number;
  // v0.38.3: Peso de aparição (peso relativo, não precisa somar 100).
  //   balanced = maioria (ranchers comuns sem título); especialistas moderados mais comuns;
  //   arquétipos extremos (berserker, glasscannon) são raros — são perigosos/desbalanceados.
  weight: number;
}> = {
  balanced:    { title: '',               atk: 1.0, def: 1.0, spd: 1.0, mag: 1.0, hp: 1.0, weight: 50 },
  tank:        { title: ', o Tanque',     atk: 0.6, def: 1.8, spd: 0.5, mag: 0.6, hp: 1.6, weight: 12 },
  berserker:   { title: ', o Berserker',  atk: 1.8, def: 0.5, spd: 1.0, mag: 0.5, hp: 0.8, weight: 7  },
  mage:        { title: ', o Arcano',     atk: 0.5, def: 0.7, spd: 0.8, mag: 1.8, hp: 0.9, weight: 12 },
  speedster:   { title: ', o Veloz',      atk: 0.9, def: 0.6, spd: 1.8, mag: 0.7, hp: 0.7, weight: 12 },
  glasscannon: { title: ', o Devastador', atk: 1.7, def: 0.3, spd: 1.2, mag: 1.0, hp: 0.5, weight: 7  },
};

// Soma dos pesos (pré-calculada para a seleção ponderada)
const ARCHETYPE_TOTAL_WEIGHT = Object.values(ARCHETYPE_DEFS).reduce((s, a) => s + a.weight, 0);

// v0.38.3: Seleção ponderada de arquétipo — balanced é o mais comum (50%),
// especialistas moderados ~12% cada, extremos (berserker/glasscannon) ~7% cada.
function pickWeightedArchetype(rng: () => number): OpponentArchetype {
  let roll = rng() * ARCHETYPE_TOTAL_WEIGHT;
  const entries = Object.entries(ARCHETYPE_DEFS) as [OpponentArchetype, typeof ARCHETYPE_DEFS[OpponentArchetype]][];
  for (const [key, def] of entries) {
    roll -= def.weight;
    if (roll <= 0) return key;
  }
  return 'balanced';
}

export function generateTournamentOpponents(
  type: TournamentType,
  eventDay: number,
  playerMonster: Monster,
  count: number,
  // v0.46.1: índice do rank ATUAL do jogador em GUILD_RANKS (0..5). Usado
  //   apenas pelos torneios de FESTIVAL para escalar a categoria junto com
  //   o rank vigente (derivado do PR) — o teto nunca passa de 700 pts.
  playerRankIdx?: number,
): { name: string; element: ElementKey; form: 0 | 1 | 2; tier: MonsterTier; level: number; statPoints: number; archetype?: OpponentArchetype }[] {
  const def = TOURNAMENT_DEFS[type];
  let seed = (eventDay * 7919 + playerMonster.seed * 31) | 0;
  const rng = (): number => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const rancherNames = [
    'Thorne', 'Lyra', 'Garrick', 'Sable', 'Doran', 'Mira', 'Kael', 'Vera',
    'Rurik', 'Elina', 'Borin', 'Nessa', 'Tarek', 'Ysolde', 'Hakon', 'Petra',
  ];
  const result: { name: string; element: ElementKey; form: 0 | 1 | 2; tier: MonsterTier; level: number; statPoints: number; archetype?: OpponentArchetype }[] = [];
  const elements: ElementKey[] = ['ignis', 'terra', 'aqua', 'ventus', 'umbra', 'lux'];
  const usedNames = new Set<string>();
  // v0.38: Torneios especiais (Ascensão/Champion) podem ter oponentes com forma exclusiva (form 2)
  const allowExclusiveForm = type === 'ascension' || type === 'champion';
  // ===== v0.44.7: MATCHMAKING JUSTO — oponentes escalam pelo MONSTRO DO JOGADOR =====
  // ANTES (v0.39): statPoints era sorteado no range INTEIRO do tier cap do torneio
  //   (diamante = 501..99999!) — um jogador Nv.15 (~120 pts) podia encarar um
  //   "GARRICK (Nv.30)" com ~52k pontos e 149k de HP. Não havia NENHUMA ligação
  //   entre o poder do oponente e o do jogador (o monstro só entrava no seed).
  // AGORA: o orçamento-alvo de cada oponente é uma BANDA RELATIVA aos pontos do
  //   monstro inscrito (getMonsterStatPoints — a MESMA métrica do oponente),
  //   com dificuldade progressiva por tipo de torneio. O cap de categoria
  //   (maxTierIdx) continua valendo como TETO — jogador Diamante domina um
  //   Regional (≤200 pts v0.46.1) como no design v0.39, mas NINGUÉM abaixo do
  //   diamante encara um diamante real.
  // v0.46.1: FESTIVAIS escalam com o rank ATUAL do jogador (antes: fixo no
  //   Diamante): Recruta→Bronze · Aprendiz→Prata · Caçador→Ouro ·
  //   Veterano→Platina · Elite/Lenda→Diamante. O teto NUNCA passa de 700.
  const effMaxTierIdx = type.startsWith('festival_')
    ? Math.max(0, Math.min(4, playerRankIdx ?? 4))
    : Math.max(0, Math.min(4, def.maxTierIdx));
  const rawPoints = getMonsterStatPoints(playerMonster);
  // Sem monstro (espectador sem save): usa o piso da categoria do torneio como referência.
  const playerPoints = Number.isFinite(rawPoints) && rawPoints > 0
    ? rawPoints
    : MONSTER_TIERS[effMaxTierIdx].minPoints;
  const baseLevel = Number.isFinite((playerMonster as any).level) && (playerMonster as any).level > 0
    ? (playerMonster as any).level as number
    : 10;
  // Banda de dificuldade [mín, máx] × pontos do jogador, por tipo de torneio.
  const diffBands: Record<string, [number, number]> = {
    regional: [0.75, 1.00],   // iniciante: oponentes ≤ jogador
    grand: [0.90, 1.20],
    ascension: [0.95, 1.25],
    champion: [1.00, 1.30],   // só veteranos — desafio acima da média
  };
  const band: [number, number] = type.startsWith('festival_')
    ? [0.85, 1.10]
    : (diffBands[type] || [0.85, 1.15]);
  // Teto de categoria: Regional ≤ Prata (300), Grand ≤ Ouro (400),
  //   Ascensão ≤ Platina (599), Campeões/Festival top ≤ Diamante (700).
  const capPoints = MONSTER_TIERS[effMaxTierIdx].maxPoints;
  // Piso relativo: nem toda a chave pode virar pushover (mínimo 55% do jogador, ou 40 pts).
  const floorPoints = Math.max(40, Math.round(playerPoints * 0.55));
  for (let i = 0; i < count; i++) {
    let name: string;
    do { name = rancherNames[Math.floor(rng() * rancherNames.length)]; } while (usedNames.has(name));
    usedNames.add(name);
    // v0.38.3: Arquétipo ponderado — balanced (sem título) é o mais comum; extremos são raros
    const archetype = pickWeightedArchetype(rng);
    const archDef = ARCHETYPE_DEFS[archetype];
    name = name + archDef.title;
    const element = elements[Math.floor(rng() * elements.length)];
    // Forma: torneios especiais têm mais chance de form 2 (exclusiva/rara)
    // v0.38.1: Regional/Grand = 2% (rara), Ascensão/Champion = 10%
    const formRoll = rng();
    const form: 0 | 1 | 2 = allowExclusiveForm
      ? (formRoll > 0.90 ? 2 : formRoll > 0.60 ? 1 : 0) // 10% form 2, 30% form 1, 60% form 0
      : (formRoll > 0.98 ? 2 : formRoll > 0.70 ? 1 : 0); // 2% form 2, 28% form 1, 70% form 0
    // ===== v0.44.7: orçamento-alvo relativo ao jogador =====
    const formScale = form === 2 ? 1.4 : form === 1 ? 1.1 : 1.0; // mesmo fator de buildColiseumEnemy
    const factor = band[0] + rng() * (band[1] - band[0]);
    // E2E fix: o CAP DA CATEGORIA é aplicado POR ÚLTIMO (fora de tudo) — um
    //   jogador muito acima da categoria (ex.: Diamante num Regional) NÃO puxa
    //   os oponentes para cima do cap; ele DOMINA o torneio, como no design
    //   v0.39. O piso relativo (55% do jogador) só protege o jogador FRACO.
    const targetBudget = Math.min(
      capPoints,
      Math.max(floorPoints, Math.round(playerPoints * factor)),
    );
    // buildColiseumEnemy multiplica statPoints pelo formScale — dividimos aqui
    // para o orçamento EFETIVO (statPoints × formScale) voltar ao alvo.
    const statPoints = Math.max(1, Math.round(targetBudget / formScale));
    // Tier (flavor/label): tier que contém os pontos sorteados, limitado pela
    //   categoria do torneio (um oponente de Regional nunca é rotulado Ouro+).
    let oppTierIdx = MONSTER_TIERS.findIndex((t) => statPoints <= t.maxPoints);
    if (oppTierIdx < 0) oppTierIdx = 4;
    oppTierIdx = Math.min(oppTierIdx, effMaxTierIdx);
    const tier = MONSTER_TIERS[oppTierIdx].id;
    // Nv. próximo do jogador (±2) — ANTES vinha do tier (diamante => Nv.26-30).
    const level = Math.max(1, baseLevel + Math.floor(rng() * 5) - 2);
    result.push({ name, element, form, tier, level, statPoints, archetype });
  }
  return result;
}

// Gera um inimigo (Enemy) para batalha do coliseu baseado nos dados do oponente.
// v0.38.2: Stats respeitam o orçamento de statPoints (mesma métrica que getMonsterStatPoints:
//   atk + def + spd + mag + floor(maxHp/10) ≈ statPoints * formScale).
// BUG FIX (v0.38.2): A fórmula anterior aplicava scale=(1+(lvl-1)*0.08) sobre TODOS os stats,
//   duplamente contando o level (statPoints já inclui o nivel via tier do jogador), e usava
//   maxHp = (80 + basePoints*10) * scale — inflando HP para ~800 num monstro de ~200 pontos.
//   Agora o orçamento é distribuído diretamente, sem scale extra, mantendo o total fiel.
// v0.44.7: hpPct opcional — fração do HP máximo com que o oponente entra na disputa
//   de 3º lugar (HP remanescente das quartas; bronze segue a mesma regra do jogador).
export function buildColiseumEnemy(opp: {
  name: string;
  element: ElementKey;
  form: 0 | 1 | 2;
  level: number;
  statPoints: number;
  archetype?: OpponentArchetype;
  hpPct?: number;
}): import('./types').Enemy {
  const arch = ARCHETYPE_DEFS[opp.archetype || 'balanced'];
  // Form bonus: form 2 = +40%, form 1 = +10% sobre o orçamento total
  const formScale = opp.form === 2 ? 1.4 : opp.form === 1 ? 1.1 : 1.0;
  // Orçamento efetivo (statPoints é o total, mesma métrica do jogador)
  const budget = opp.statPoints * formScale;
  // Pesos do arquétipo normalizados (soma não precisa ser 1)
  const totalWeight = arch.atk + arch.def + arch.spd + arch.mag + arch.hp;
  // Variância leve para sabor (±10%) sem desequilibrar o total
  const variance = 0.10;
  const v = () => 1 + (Math.random() - 0.5) * 2 * variance;
  // Distribui o orçamento: HP contribui com maxHp/10 para o total de statPoints,
  // então maxHp = hpBudget * 10. Stats de combate (atk/def/spd/mag) são diretos.
  let atk = Math.max(1, Math.round(budget * (arch.atk / totalWeight) * v()));
  let def = Math.max(1, Math.round(budget * (arch.def / totalWeight) * v()));
  let spd = Math.max(1, Math.round(budget * (arch.spd / totalWeight) * v()));
  let mag = Math.max(1, Math.round(budget * (arch.mag / totalWeight) * v()));
  const hpBudget = budget * (arch.hp / totalWeight);
  let maxHp = Math.max(20, Math.round(hpBudget * 10 * v()));
  // Teto absoluto: forma e variância nunca levam o inimigo acima de 700 pts.
  const total = atk + def + spd + mag + Math.floor(maxHp / 10);
  if (total > COLISEUM_MAX_POINTS) {
    const k = COLISEUM_MAX_POINTS / total;
    [atk, def, spd, mag] = [atk, def, spd, mag].map((n) => Math.max(1, Math.floor(n * k)));
    maxHp = Math.max(20, Math.floor(maxHp * k));
  }
  // v0.44.7: disputa de bronze — oponente entra com o HP remanescente (hpPct),
  //   não com HP cheio. Fora da bronze (hpPct undefined) entra cheio como antes.
  const startHp = Math.max(1, Math.round(maxHp * (opp.hpPct != null ? Math.max(0.15, Math.min(1, opp.hpPct)) : 1)));
  return {
    name: opp.name,
    element: opp.element,
    bodyElement: null,
    colorElement: null,
    fusionData: null,
    form: opp.form as any,
    level: opp.level,
    maxHp,
    hp: startHp,
    attack: atk,
    defense: def,
    speed: spd,
    magic: mag,
    defending: false,
    isBossMonster: false,
  } as import('./types').Enemy;
}
