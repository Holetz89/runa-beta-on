// =============================================================================
// coliseumLogic.ts — Mutações de estado do Coliseu
// =============================================================================
// Funções puras que operam sobre o estado do jogo (gs). Cada função recebe o
// gs mutável e retorna um objeto descrevendo o resultado (sucesso/erro + msg).
//
// Funcionalidades:
//   - Inscrição em torneios (regional/grand)
//   - Geração de bracket (eliminação direta)
//   - Simulação de matches AI vs AI
//   - Início de batalha do jogador no torneio
//   - Resolução pós-batalha (avança bracket ou elimina)
//   - Distribuição de recompensas
//   - Amistosos (Etapa 2.1 — conexao multiplayer)
// =============================================================================

import type { ColiseumState,TournamentType,ScheduledTournament,TournamentBracket,MonsterTier,ElementKey } from './types';
import {
  TOURNAMENT_DEFS,
  getTournamentCalendar,
  getTodayTournament,getTournamentKey,
  getTournamentRewards,
  generateTournamentOpponents,
  getMonsterTier,
  getMonsterStatPoints,
  createInitialColiseumState,
  getTitleRoundCount,
  getBracketSize,
  type TournamentReward,
  type BracketMatch
} from './coliseum';
import { GUILD_RANKS,getRankForPR } from './guild';
import { generateItemUid,getItemDef } from './itemsData';
import { generateRandomName } from './names';

// ===== Helper: cria um participante "bye" com nome elemental apropriado =====
// LEGADO (v0.44.9): desde a padronização em 8 participantes reais, nenhum
//   torneio novo gera byes — este helper só permanece para brackets de saves
//   antigos (formato de 6) e como rede de segurança do buildBracket.
// Em vez de exibir "(bye)" na chave, gera um nome aleatório baseado num elemento
// sorteado (para que os byes tenham identidade visual na chave e nos nomes).
// O flag `isBye: true` é mantido para que a simulação continue tratando-os como
// perdedores automáticos (sem afetar o balanceamento do torneio).
const BYE_ELEMENTS: ElementKey[] = ['ignis', 'terra', 'aqua', 'ventus', 'umbra', 'lux'];
function makeByeParticipant() {
  const element = BYE_ELEMENTS[Math.floor(Math.random() * BYE_ELEMENTS.length)];
  return {
    name: generateRandomName(element),
    element,
    form: 0 as 0 | 1 | 2,
    tier: 'bronze' as MonsterTier,
    level: 1,
    statPoints: 0,
    isPlayer: false,
    isBye: true,
  };
}

// ===== Result type =====
export interface ColiseumOpResult {
  ok: boolean;
  message: string;
  toastType?: 'info' | 'success' | 'danger' | 'gold';
}

// ===== Helpers de estado =====
export function getColiseum(gs: any): ColiseumState {
  if (!gs.coliseum) {
    gs.coliseum = createInitialColiseumState();
  }
  return gs.coliseum as ColiseumState;
}

// ===== Inscrição em torneio =====
// Verifica se o jogador pode se inscrever no torneio dado.
// Pré-requisitos:
//   - Tem monstro ativo
//   - Inscrições estão abertas (registrationOpen = true)
//   - Não está inscrito no mesmo torneio
export function canRegister(gs: any, tournament: ScheduledTournament): ColiseumOpResult {
  const col = getColiseum(gs);
  if (!gs.monster) {
    return { ok: false, message: 'Você precisa de um monstro ativo para se inscrever.', toastType: 'danger' };
  }
  if (gs.monster.hp <= 0) {
    return { ok: false, message: 'Seu monstro está derrotado. Trate-o primeiro.', toastType: 'danger' };
  }
  if (!tournament.registrationOpen) {
    return { ok: false, message: 'Inscrições não estão abertas para este torneio.', toastType: 'danger' };
  }
  const key = getTournamentKey(tournament.type, tournament.eventDay);
  if (col.registrations[key]?.registered) {
    return { ok: false, message: 'Você já está inscrito neste torneio.', toastType: 'info' };
  }
  // v0.40.7: Verifica rank minimo do torneio
  const playerRank = getRankForPR(gs.guild?.reputation || 0);
  const minRankIdx = GUILD_RANKS.findIndex((r) => r.id === tournament.def.minRank);
  const playerRankIdx = GUILD_RANKS.findIndex((r) => r.id === playerRank.id);
  if (playerRankIdx < minRankIdx) {
    return { ok: false, message: `Rank insuficiente. Necessário: ${tournament.def.minRank} (você e ${playerRank.name}).`, toastType: 'danger' };
  }
  // v0.36.1: Verifica custo de inscrição
  const cost = tournament.def.entryCost;
  if (cost.type === 'gold' && gs.gold < cost.amount) {
    return { ok: false, message: `Ouro insuficiente. Custo: ${cost.label}.`, toastType: 'danger' };
  }
  if (cost.type === 'guildTokens' && (!gs.guild || gs.guild.tokens < cost.amount)) {
    return { ok: false, message: `Tokens insuficientes. Custo: ${cost.label}.`, toastType: 'danger' };
  }
  if (cost.type === 'championInvite') {
    const invites = gs.inventory?.stackable?.['champion_invite'] || 0;
    if (invites < cost.amount) {
      return { ok: false, message: `Convites de Campeão insuficientes. Custo: ${cost.label}.`, toastType: 'danger' };
    }
  }
  return { ok: true, message: '' };
}

export function registerForTournament(gs: any, tournament: ScheduledTournament): ColiseumOpResult {
  const check = canRegister(gs, tournament);
  if (!check.ok) return check;
  const col = getColiseum(gs);
  const key = getTournamentKey(tournament.type, tournament.eventDay);
  const m = gs.monster;
  // v0.36.1: Cobra o custo de inscrição
  const cost = tournament.def.entryCost;
  if (cost.type === 'gold') {
    gs.gold -= cost.amount;
  } else if (cost.type === 'guildTokens') {
    gs.guild.tokens -= cost.amount;
  } else if (cost.type === 'championInvite') {
    gs.inventory.stackable['champion_invite'] = (gs.inventory.stackable['champion_invite'] || 0) - cost.amount;
  }
  col.registrations[key] = {
    registered: true,
    registeredDay: gs.day,
    monsterName: m.name,
    monsterTier: getMonsterTier(m).id,
    monsterStatPoints: getMonsterStatPoints(m),
  };
  return {
    ok: true,
    message: `Inscrito no ${tournament.def.name}! Custo: ${cost.label}. (Dia ${tournament.eventDay})`,
    toastType: 'success',
  };
}

export function isRegistered(gs: any, type: TournamentType, eventDay: number): boolean {
  const col = getColiseum(gs);
  const key = getTournamentKey(type, eventDay);
  return !!col.registrations[key]?.registered;
}

// ===== v0.44.4: Torneio do dia em MODO ESPECTADOR (jogador NÃO inscrito) =====
// Gera a chave 100% NPC (8 rancheiros, sem o jogador), simula TODAS as rodadas
// e devolve a visão completa (chave + vencedores + classificação).
// NÃO grava nada no gs — o bracket é efêmero e determinístico por eventDay
// (reabrir o modal sempre mostra o mesmo torneio do dia).
export interface SpectatorTournamentView {
  bracket: TournamentBracket;
  participants: any[];
  defName: string;
  defIcon: string;
  defColor: string;
  eventDay: number;
}

export function generateSpectatorBracket(gs: any, tournament: ScheduledTournament): SpectatorTournamentView | null {
  const def = TOURNAMENT_DEFS[tournament.type];
  if (!def) return null;
  // Oponentes são calibrados pela CATEGORIA do torneio (não pelo jogador) —
  // o monstro do jogador só entra no seed. Sem monstro, usa seed do dia.
  const seedMonster = gs.monster ?? { seed: tournament.eventDay };
  // v0.44.9: conta derivada da def (todos os torneios agora têm chave real;
  //   v0.45: Ascensão tem 16) — o bracket é gerado com o tamanho da def.
  const opponents = generateTournamentOpponents(tournament.type, tournament.eventDay, seedMonster as any, def.participants);
  const participants = opponents.map((o) => ({
    name: o.name,
    element: o.element,
    form: o.form,
    tier: o.tier,
    level: o.level,
    statPoints: o.statPoints,
    isPlayer: false,
  }));
  // playerIdx = -1: nenhum slot é do jogador (todos os matches são AI vs AI).
  const bracket = buildBracket(def.participants, participants, -1);
  // v0.44.7: inclui a disputa de 3º lugar (última rodada) na simulação do espectador
  // v0.45: rodadas dinâmicas — 16 participantes simulam até o round 4 (bronze)
  const spectatorBronzeRound = getTitleRoundCount(def.participants);
  for (let round = 0; round <= spectatorBronzeRound; round++) {
    simulateRound(bracket, round, participants, tournament.eventDay);
  }
  bracket.finished = true;
  return {
    bracket,
    participants,
    defName: def.name,
    defIcon: def.icon,
    defColor: def.color,
    eventDay: tournament.eventDay,
  };
}

// ===== Iniciar torneio (quando o jogador entra no coliseu no dia do evento) =====
// Gera o bracket completo com oponentes e simula os matches que não envolvem
// o jogador. O jogador começa na primeira rodada.
export function startTournament(gs: any, tournament: ScheduledTournament): ColiseumOpResult {
  const col = getColiseum(gs);
  if (!gs.monster) {
    return { ok: false, message: 'Nenhum monstro ativo!', toastType: 'danger' };
  }
  if (gs.monster.hp <= 0) {
    return { ok: false, message: 'Seu monstro está derrotado!', toastType: 'danger' };
  }
  if (!isRegistered(gs, tournament.type, tournament.eventDay)) {
    return { ok: false, message: 'Você não está inscrito neste torneio.', toastType: 'danger' };
  }
  if (col.activeTournament) {
    return { ok: false, message: 'Você já tem um torneio em andamento.', toastType: 'info' };
  }
  const def = TOURNAMENT_DEFS[tournament.type];
  const m = gs.monster;
  const playerTier = getMonsterTier(m);
  const playerPoints = getMonsterStatPoints(m);
  // Gera oponentes (N-1 oponentes, o jogador é o N-ésimo)
  const opponents = generateTournamentOpponents(
    tournament.type,
    tournament.eventDay,
    m,
    def.participants - 1,
  );
  // Lista de participantes: oponentes + jogador
  const participants = [
    ...opponents.map((o) => ({
      name: o.name,
      element: o.element,
      form: o.form,
      tier: o.tier,
      level: o.level,
      statPoints: o.statPoints,
      isPlayer: false,
    })),
    {
      name: m.name,
      element: m.element,
      form: m.form,
      tier: playerTier.id,
      level: m.level,
      statPoints: playerPoints,
      isPlayer: true,
    },
  ];
  // Embaralha participantes (seed determinístico por eventDay)
  let seed = tournament.eventDay * 31 + 7;
  const shuffleRng = (): number => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = participants.length - 1; i > 0; i--) {
    const j = Math.floor(shuffleRng() * (i + 1));
    [participants[i], participants[j]] = [participants[j], participants[i]];
  }
  const playerIdx = participants.findIndex((p) => p.isPlayer);
  // Preenche com byes até o tamanho da chave (igual ao buildBracket).
  // v0.44.9+: com os torneios em participantes reais (8/16) este loop é um
  //   no-op para torneios novos — permanece apenas como rede de segurança.
  while (participants.length < getBracketSize(def.participants)) {
    participants.push(makeByeParticipant());
  }
  // Gera o bracket (eliminação direta)
  const bracket = buildBracket(def.participants, participants, playerIdx);
  // Simula matches da rodada 0 que NÃO envolvem o jogador
  simulateRound(bracket, 0, participants, tournament.eventDay);
  col.activeTournament = {
    type: tournament.type,
    eventDay: tournament.eventDay,
    bracket,
    opponents: opponents.map((o) => ({ name: o.name, element: o.element, form: o.form as 0 | 1 | 2, tier: o.tier, level: o.level, statPoints: o.statPoints, archetype: o.archetype })),
    // v0.35.5: Salva a lista completa de participantes (8 slots, ordem embaralhada)
    // para que advanceWinners/simulateRound possam acessar dados corretos.
    participants,
  };
  // v0.39: Reseta a bebida energética (uma vez por torneio).
  col.energyDrinkUsed = false;
  return {
    ok: true,
    message: `Torneio iniciado! ${def.participants} participantes. Boa sorte!`,
    toastType: 'gold',
  };
}

// ===== Geração do bracket (eliminação direta) =====
// v0.45: tamanho DINÂMICO — a chave tem getTitleRoundCount(N) rodadas do
// título + 1 disputa de 3º (round titleRounds). A rodada inicial tem
// bracketSize/2 matches; cada rodada seguinte metade:
//   8  → quartas(4) → semis(2) → final(1) + bronze
//   16 → oitavas(8) → quartas(4) → semis(2) → final(1) + bronze
// LEGADO: torneios no formato de 6 participantes (pré-v0.44.9) preenchiam
// 2 slots com "byes" num bracket de 8 — getBracketSize(6)=8 reproduz isso.
// O padding é rede de segurança e nunca dispara em torneios novos.
function buildBracket(numParticipants: number, participants: any[], playerIdx: number): TournamentBracket {
  const matches: BracketMatch[] = [];
  const titleRounds = getTitleRoundCount(numParticipants);
  const bracketSize = getBracketSize(numParticipants);
  // Preenche até a potência de 2 com "byes" (dummy participants que perdem automaticamente)
  const slots: any[] = [...participants];
  while (slots.length < bracketSize) {
    slots.push(makeByeParticipant());
  }
  // Rodadas do título: round r tem bracketSize / 2^(r+1) matches
  for (let r = 0; r < titleRounds; r++) {
    const matchCount = bracketSize >> (r + 1);
    for (let i = 0; i < matchCount; i++) {
      if (r === 0) {
        // Rodada inicial: participantes conhecidos (slots embaralhados)
        const a = i * 2;
        const b = i * 2 + 1;
        matches.push({
          round: 0,
          matchIdx: i,
          participantA: a,
          participantB: b,
          nameA: slots[a].name,
          nameB: slots[b].name,
          elementA: slots[a].element,
          elementB: slots[b].element,
          tierA: slots[a].tier,
          tierB: slots[b].tier,
          isPlayerMatch: slots[a].isPlayer || slots[b].isPlayer,
          played: false,
        });
      } else {
        // Rodadas seguintes: participantes TBD (preenchidos por advanceWinners)
        matches.push({ round: r, matchIdx: i, isPlayerMatch: false, played: false });
      }
    }
  }
  // v0.44.7: Rodada extra — DISPUTA DE 3º LUGAR (bronze). Preenchida com os
  //   DOIS perdedores das semis assim que ambas resolvem (setupBronzeMatch,
  //   chamado pelo advanceWinners após as semis). O vencedor fica em 3º
  //   (pódio!), o perdedor em 4º (sem prêmio).
  matches.push({ round: titleRounds, matchIdx: 0, isPlayerMatch: false, played: false });
  return {
    type: 'regional', // será setado pelo caller
    participants: numParticipants,
    matches,
    playerParticipantIdx: playerIdx,
    currentRound: 0,
    playerEliminated: false,
    playerPlacement: 0,
    finished: false,
  };
}

// ===== Simulação de matches AI vs AI =====
// Resolve TODOS os matches de um round que NÃO envolvem o jogador.
// Usa RNG determinístico por (eventDay, round, matchIdx) para resultado consistente.
function simulateRound(bracket: TournamentBracket, round: number, participants: any[], eventDay: number) {
  const matches = bracket.matches.filter((m) => m.round === round);
  for (const match of matches) {
    if (match.played) continue;
    if (match.participantA == null || match.participantB == null) continue; // TBD ainda
    const aIdx = match.participantA;
    const bIdx = match.participantB;
    const aP = participants[aIdx];
    const bP = participants[bIdx];
    if (!aP || !bP) continue; // safety: participante indefinido
    // v0.39: Bye vs jogador — jogador avança automaticamente (não precisa "lutar" o bye).
    //   Antes, o match do jogador era pulado (isPlayerMatch), deixando o bye não-resolvido.
    //   O jogador tinha que clicar "LUTAR" contra um bye, o que confundia a chave.
    if (match.isPlayerMatch) {
      if (aP.isBye) { match.winner = bIdx; match.played = true; continue; }
      if (bP.isBye) { match.winner = aIdx; match.played = true; continue; }
      continue; // jogador vs oponente real — não simula, deixa o jogador lutar
    }
    // Bye: o participante com isBye perde automaticamente
    if (aP.isBye && bP.isBye) { match.winner = aIdx; match.played = true; continue; }
    if (aP.isBye) { match.winner = bIdx; match.played = true; continue; }
    if (bP.isBye) { match.winner = aIdx; match.played = true; continue; }
    // Resolve: compara statPoints + RNG (50% base + 50% stats)
    let seed = (eventDay * 1000 + round * 100 + match.matchIdx * 10 + 3) | 0;
    const rng = (): number => {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
    const aPoints = aP.statPoints || 50;
    const bPoints = bP.statPoints || 50;
    const totalPoints = aPoints + bPoints;
    const aWinChance = totalPoints > 0 ? aPoints / totalPoints : 0.5;
    const aWins = rng() < aWinChance;
    match.winner = aWins ? aIdx : bIdx;
    match.played = true;
    // v0.44.7: HP remanescente do vencedor AI — usado na DISPUTA DE 3º LUGAR
    //   (o perdedor da semi entra na bronze com o HP que tinha ANTES dela,
    //   ou seja, o valor pós-quartas). Quanto mais equilibrada a luta, mais HP
    //   sobra. Determinístico pelo seed da partida.
    const winnerP = participants[match.winner];
    if (winnerP && !winnerP.isPlayer && !winnerP.isBye) {
      const ratio = totalPoints > 0 ? Math.min(aPoints, bPoints) / Math.max(aPoints, bPoints) : 0.5;
      winnerP.hpPct = Math.max(0.25, Math.min(0.85, 0.55 + ratio * 0.3 - rng() * 0.1));
    }
  }
  // Avança vencedores para o próximo round
  advanceWinners(bracket, round, participants);
}

// ===== Avança vencedores de um round para o próximo =====
// v0.45: rodadas dinâmicas — alimenta a progressão do TÍTULO (round r → r+1,
// até a final em titleRounds-1). A disputa de 3º lugar (round titleRounds)
// NÃO é alimentada pela final — ela recebe os PERDEDORES das semis
// (setupBronzeMatch), chamado quando as semis (titleRounds-2) resolvem.
function advanceWinners(bracket: TournamentBracket, round: number, participants: any[]) {
  const titleRounds = getTitleRoundCount(bracket.participants);
  const semiRound = titleRounds - 2;
  if (round < titleRounds - 1) {
    const currentMatches = bracket.matches.filter((m) => m.round === round);
    const nextMatches = bracket.matches.filter((m) => m.round === round + 1);
    for (let i = 0; i < nextMatches.length; i++) {
      const nextMatch = nextMatches[i];
      const matchA = currentMatches[2 * i];
      const matchB = currentMatches[2 * i + 1];
      if (matchA?.winner != null && participants[matchA.winner]) {
        nextMatch.participantA = matchA.winner;
        nextMatch.nameA = participants[matchA.winner].name;
        nextMatch.elementA = participants[matchA.winner].element;
        nextMatch.tierA = participants[matchA.winner].tier;
        if (matchA.winner === bracket.playerParticipantIdx) nextMatch.isPlayerMatch = true;
      }
      if (matchB?.winner != null && participants[matchB.winner]) {
        nextMatch.participantB = matchB.winner;
        nextMatch.nameB = participants[matchB.winner].name;
        nextMatch.elementB = participants[matchB.winner].element;
        nextMatch.tierB = participants[matchB.winner].tier;
        if (matchB.winner === bracket.playerParticipantIdx) nextMatch.isPlayerMatch = true;
      }
    }
  }
  // v0.44.7: semis resolvidas → monta a disputa de 3º lugar (bronze)
  if (round === semiRound) setupBronzeMatch(bracket, participants);
}

// ===== v0.44.7: Monta a DISPUTA DE 3º LUGAR com os perdedores das semis =====
// Só popula quando AMBAS as semis têm vencedor (a bronze precisa dos 2 perdedores).
// Idempotente: não mexe numa bronze já populada/jogada. Em saves antigos (sem o
// match de bronze) o find retorna undefined e nada acontece — fluxo legado intacto.
// v0.45: rodada da bronze e das semis derivadas do tamanho da chave.
function setupBronzeMatch(bracket: TournamentBracket, participants: any[]) {
  const titleRounds = getTitleRoundCount(bracket.participants);
  const bronze = bracket.matches.find((m) => m.round === titleRounds && m.matchIdx === 0);
  if (!bronze || bronze.played || bronze.participantA != null) return;
  const semis = bracket.matches
    .filter((m) => m.round === titleRounds - 2)
    .sort((a, b) => a.matchIdx - b.matchIdx);
  if (semis.length < 2) return;
  if (semis.some((m) => m.winner == null || m.participantA == null || m.participantB == null)) return;
  const losers = semis.map(
    (m) => (m.winner === m.participantA ? m.participantB! : m.participantA!),
  );
  const pA = participants[losers[0]];
  const pB = participants[losers[1]];
  if (!pA || !pB) return;
  bronze.participantA = losers[0];
  bronze.participantB = losers[1];
  bronze.nameA = pA.name;
  bronze.nameB = pB.name;
  bronze.elementA = pA.element;
  bronze.elementB = pB.element;
  bronze.tierA = pA.tier;
  bronze.tierB = pB.tier;
  bronze.isPlayerMatch =
    losers[0] === bracket.playerParticipantIdx || losers[1] === bracket.playerParticipantIdx;
  // v0.44.7: BYE na bronze — mesma regra das quartas: o bye perde
  //   automaticamente. Acontece quando os 2 byes se encontram nas quartas
  //   (um avança) e depois perde a semi: a bronze teria um "fantasma".
  //   Se o jogador é o outro lado, ele É o 3º colocado sem lutar.
  if (pA.isBye || pB.isBye) {
    bronze.winner = pA.isBye ? losers[1] : losers[0];
    bronze.played = true;
    if (bronze.winner === bracket.playerParticipantIdx) {
      bracket.playerPlacement = 3;
      bracket.playerEliminated = true;
    }
  }
}

// ===== Encontra o próximo match do jogador =====
export function getPlayerNextMatch(gs: any): BracketMatch | null {
  const col = getColiseum(gs);
  if (!col.activeTournament) return null;
  const bracket = col.activeTournament.bracket;
  if (bracket.playerEliminated || bracket.finished) return null;
  // Encontra o match não-jogado que envolve o jogador
  const match = bracket.matches.find(
    (m) => m.isPlayerMatch && !m.played && m.participantA != null && m.participantB != null,
  );
  return match || null;
}

// ===== Resolve a batalha do jogador =====
// Chamado APÓS a batalha terminar. playerWon = true se o jogador venceu.
// v0.45: opts.wo = true resolve a partida como W.O. (walkover) — usado quando
//   o jogador FUGE da arena no meio de uma partida do torneio. A colocação
//   segue as regras normais de derrota: semi → cai para a bronze; final →
//   vice; rodada inicial → eliminado na metade inferior da chave.
export function resolvePlayerMatch(gs: any, playerWon: boolean, opts?: { wo?: boolean }): ColiseumOpResult {
  const col = getColiseum(gs);
  if (!col.activeTournament) {
    return { ok: false, message: 'Nenhum torneio ativo.', toastType: 'danger' };
  }
  const bracket = col.activeTournament.bracket;
  const wo = !!opts?.wo;
  // v0.45: rodadas derivadas do tamanho da chave (8 = quartas→final; 16 = oitavas→final)
  const titleRounds = getTitleRoundCount(bracket.participants);
  const semiRound = titleRounds - 2;
  const finalRound = titleRounds - 1;
  const bronzeRound = titleRounds;
  const match = bracket.matches.find(
    (m) => m.isPlayerMatch && !m.played && m.participantA != null && m.participantB != null,
  );
  if (!match) {
    return { ok: false, message: 'Nenhum match pendente para o jogador.', toastType: 'danger' };
  }
  // Resolve o match do jogador
  match.winner = playerWon
    ? bracket.playerParticipantIdx
    : (match.participantA === bracket.playerParticipantIdx ? match.participantB! : match.participantA!);
  match.played = true;
  // ===== v0.44.7: DISPUTA DE 3º LUGAR (bronze) — última rodada =====
  // Quem perde a semi não é eliminado do torneio: cai para a bronze contra o
  //   perdedor da OUTRA semi, com o HP que tinha ANTES da semi (regra do 3º).
  //   Venceu a bronze = 3º (pódio, prêmio); perdeu = 4º (nada).
  if (match.round === bronzeRound) {
    bracket.playerPlacement = playerWon ? 3 : 4;
    bracket.playerEliminated = true;
    // A final pode já ter sido resolvida (não deveria neste fluxo, mas por
    //   segurança): só marca finished se o título já saiu.
    const finalMatch = bracket.matches.find((m) => m.round === finalRound);
    if (finalMatch && finalMatch.winner != null) bracket.finished = true;
    return {
      ok: true,
      message: playerWon
        ? '🥉 3º lugar! Você venceu a disputa de bronze.'
        : wo
          ? 'W.O. na disputa de 3º lugar — 4º lugar.'
          : '4º lugar — derrota na disputa de bronze.',
      toastType: playerWon ? 'gold' : 'info',
    };
  }
  if (!playerWon) {
    if (match.round === semiRound) {
      // v0.44.7: perdeu a SEMI → cai para a disputa de 3º lugar. Resolve a
      //   OUTRA semi agora (AI vs AI) para que o advanceWinners popule a
      //   bronze com o jogador + o perdedor dela. playerEliminated continua
      //   FALSE — o jogador ainda tem a bronze por jogar (getPlayerNextMatch).
      const semiParticipants = buildParticipantsList(gs);
      if (semiParticipants) {
        simulateRound(bracket, semiRound, semiParticipants, col.activeTournament.eventDay);
      }
      // Caso raro: o perdedor da outra semi é um BYE (2 byes pareados na
      //   rodada inicial) — a bronze já se auto-resolveu com o jogador em 3º (WO).
      const bronzeWO = bracket.matches.find((m) => m.round === bronzeRound && m.matchIdx === 0);
      if (bronzeWO?.played && bronzeWO.winner === bracket.playerParticipantIdx) {
        return {
          ok: true,
          message: '🥉 3º lugar! O oponente da disputa de bronze não compareceu.',
          toastType: 'gold',
        };
      }
      return {
        ok: true,
        message: wo
          ? 'W.O. na semifinal — você caiu para a disputa de 3º lugar!'
          : 'Você caiu para a disputa de 3º lugar!',
        toastType: 'info',
      };
    }
    // Jogador eliminado de vez (rodada inicial ou final) — determina colocação
    bracket.playerEliminated = true;
    // v0.35.2: NÃO finaliza ainda — permite ao jogador assistir o resto do torneio.
    // finishTournament será chamado após simulateRestOfTournament (quando o jogador
    // confirmar no modal de resultado que quer ver o desfecho) via handleContinue →
    // finalizeTournamentAfterSpectating.
    // v0.42: Mesmo na final NÃO chamamos finishTournament aqui — antes isto
    //   limpava activeTournament imediatamente, fazendo o TournamentLiveModal
    //   retornar null (sem fogos/celebração). Agora mantemos activeTournament
    //   vivo com bracket.finished=true para o modal exibir resultado/fogos e
    //   só finalizar ao clicar Continuar.
    if (match.round === finalRound) {
      // Final: o torneio acabou (a final foi disputada) — VICE-CAMPEÃO.
      //   Marca finished=true para o modal exibir o botão "Continuar"
      //   imediatamente (não há nada a assistir).
      bracket.playerPlacement = 2;
      bracket.finished = true;
      // v0.44.7: vice-campeão — resolve a bronze (AI vs AI) junto, para o modal
      //   final já mostrar o 3º colocado na chave.
      const finParticipants = buildParticipantsList(gs);
      if (finParticipants) {
        simulateRound(bracket, bronzeRound, finParticipants, col.activeTournament.eventDay);
      }
      return {
        ok: true,
        message: wo
          ? 'W.O. na final — você é o vice-campeão. Colocação: 2º'
          : 'Você foi eliminado! Colocação: 2º',
        toastType: 'info',
      };
    }
    // Rodada inicial (oitavas/quartas): colocação = metade inferior da chave.
    //   8 jogadores, quartas → 5º-8º (5); 16 jogadores: oitavas → 9º-16º (9),
    //   quartas → 5º-8º (5).
    bracket.playerPlacement = Math.floor(getBracketSize(bracket.participants) / Math.pow(2, match.round + 1)) + 1;
    return {
      ok: true,
      message: wo
        ? `W.O. — você foi eliminado! Colocação: ${bracket.playerPlacement}º`
        : `Você foi eliminado! Colocação: ${bracket.playerPlacement}º`,
      toastType: 'info',
    };
  }
  // Jogador venceu — avança para o próximo round
  // Simula os outros matches do round atual (se ainda não foram)
  const participants = buildParticipantsList(gs);
  if (participants) {
    simulateRound(bracket, match.round, participants, col.activeTournament.eventDay);
    advanceWinners(bracket, match.round, participants);
  }
  // Verifica se o torneio terminou (jogador venceu a final)
  const nextMatch = getPlayerNextMatch(gs);
  if (!nextMatch) {
    // Não há próximo match — jogador venceu o torneio
    bracket.playerPlacement = 1;
    bracket.finished = true;
    // v0.44.7: CAMPEÃO — resolve também a disputa de 3º lugar (AI vs AI) para
    //   a chave do modal final já exibir o 3º colocado completo.
    const champParticipants = buildParticipantsList(gs);
    if (champParticipants) {
      simulateRound(bracket, bronzeRound, champParticipants, col.activeTournament.eventDay);
    }
    // v0.42: NÃO chama finishTournament aqui. Antes, isto limpava activeTournament
    //   imediatamente após a vitória — fazendo o TournamentLiveModal retornar null
    //   e os fogos de comemoração (pixelEffects.spawn('fireworkBurst', ...)) nunca
    //   dispararem. Agora mantemos activeTournament vivo com finished=true para o
    //   modal detectar _isChampion e disparar a celebração. A finalização real
    //   (distribuição de recompensas pendentes) ocorre em handleContinue →
    //   finalizeTournamentAfterSpectating(gs).
    return {
      ok: true,
      message: `🏆 VOCÊ VENCEU O TORNEIO! Colocação: 1º`,
      toastType: 'gold',
    };
  }
  bracket.currentRound = nextMatch.round;
  return {
    ok: true,
    message: `Vitória! Próximo adversário: ${nextMatch.nameA === gs.monster?.name ? nextMatch.nameB : nextMatch.nameA}`,
    toastType: 'success',
  };
}

// ===== v0.35.2: Simula o resto do torneio (após o jogador ser eliminado) =====
// Resolve TODOS os matches restantes (AI vs AI) até a final, determinando o
// vencedor do torneio. Usado quando o jogador é eliminado e quer "assistir" o
// desfecho. Retorna o vencedor (nome) para exibição no modal.
// v0.45: rodadas dinâmicas — percorre até a disputa de 3º (titleRounds).
export function simulateRestOfTournament(gs: any): { winnerName: string; winnerElement: any } | null {
  const col = getColiseum(gs);
  if (!col.activeTournament) return null;
  const bracket = col.activeTournament.bracket;
  const participants = buildParticipantsList(gs);
  if (!participants) return null;
  // Simula todos os rounds restantes (até a final + disputa de 3º)
  const titleRounds = getTitleRoundCount(bracket.participants);
  const startRound = Math.max(0, Math.min(bracket.currentRound, titleRounds));
  for (let round = startRound; round <= titleRounds; round++) {
    simulateRound(bracket, round, participants, col.activeTournament.eventDay);
    advanceWinners(bracket, round, participants);
  }
  // Encontra o vencedor da final
  const finalMatch = bracket.matches.find((m) => m.round === titleRounds - 1);
  if (finalMatch?.winner != null) {
    const winner = participants[finalMatch.winner];
    return { winnerName: winner.name, winnerElement: winner.element };
  }
  return null;
}

// ===== v0.35.2: Finaliza o torneio após o jogador assistir (ou pular) =====
// Chamado pelo modal de resultado quando o jogador fecha ou clica em "Continuar".
export function finalizeTournamentAfterSpectating(gs: any) {
  const col = getColiseum(gs);
  if (!col.activeTournament) return;
  // Se o torneio ainda não terminou (jogador eliminado mas não assistiu),
  // simula o resto primeiro.
  if (!col.activeTournament.bracket.finished) {
    simulateRestOfTournament(gs);
  }
  finishTournament(gs);
}

// Helper: retorna a lista de participantes do torneio ativo.
// v0.35.5: Agora usa os participantes salvos em activeTournament.participants
// (que incluem a ordem embaralhada + byes). Antes reconstruía a lista em ordem
// diferente, causando bug de índices incorretos em advanceWinners.
function buildParticipantsList(gs: any): any[] | null {
  const col = getColiseum(gs);
  if (!col.activeTournament) return null;
  // Usa os participantes salvos (incluem ordem embaralhada + byes)
  if (col.activeTournament.participants && col.activeTournament.participants.length > 0) {
    return col.activeTournament.participants;
  }
  // Fallback: reconstrói (para saves legados sem o campo participants)
  if (!gs.monster) return null;
  const m = gs.monster;
  const playerTier = getMonsterTier(m);
  const playerPoints = getMonsterStatPoints(m);
  const opponents = col.activeTournament.opponents;
  const participants = [
    ...opponents.map((o) => ({
      name: o.name, element: o.element, form: o.form, tier: o.tier, level: o.level,
      statPoints: 50 + Math.floor(Math.random() * 50), isPlayer: false,
    })),
    { name: m.name, element: m.element, form: m.form, tier: playerTier.id, level: m.level, statPoints: playerPoints, isPlayer: true },
  ];
  while (participants.length < 8) {
    participants.push(makeByeParticipant());
  }
  return participants;
}

// ===== Finaliza torneio: registra histórico + adiciona recompensas a pendingRewards =====
// v0.39: Recompensas NÃO são mais aplicadas automaticamente. Vão para pendingRewards,
//   e o jogador deve resgatá-las via botão (no modal de resultado ou na aba Resultados
//   da administração, até 1 semana após o evento).
function finishTournament(gs: any) {
  const col = getColiseum(gs);
  if (!col.activeTournament) return;
  const bracket = col.activeTournament.bracket;
  const type = col.activeTournament.type;
  const placement = bracket.playerPlacement;
  const eventDay = col.activeTournament.eventDay;
  // Recompensas
  const rewards = getTournamentRewards(type, placement);
  // v0.36.1: Vencer Grand ou Ascension tem chance de dropar Convite de Campeão
  //   (incluído nas recompensas pendentes como item extra)
  let bonusInvite = 0;
  if (placement === 1 && (type === 'grand' || type === 'ascension')) {
    const dropChance = type === 'ascension' ? 0.50 : 0.30;
    if (Math.random() < dropChance) bonusInvite = 1;
  }
  const fullRewards: TournamentReward = {
    ...rewards,
    items: bonusInvite > 0
      ? [...rewards.items, { itemId: 'champion_invite', quantity: bonusInvite }]
      : rewards.items,
  };
  // v0.44.7: APENAS O PÓDIO recebe prêmio (1º/2º/3º). Fora do pódio não entra
  //   em pendingRewards — o jogador não tem nada para resgatar na administração.
  //   Histórico/estatísticas continuam registrados para qualquer colocação.
  if (placement >= 1 && placement <= 3) {
    // v0.39: Adiciona a pendingRewards (não aplica automaticamente)
    if (!col.pendingRewards) col.pendingRewards = [];
    col.pendingRewards.push({
      type,
      eventDay,
      placement,
      rewards: fullRewards,
      claimed: false,
    });
  }
  // Registra histórico
  col.history.push({
    type,
    eventDay,
    placement,
    rewards: fullRewards,
  });
  col.totalTournaments++;
  if (placement === 1) col.totalWins++;
  if (col.bestPlacement === 0 || placement < col.bestPlacement) {
    col.bestPlacement = placement;
  }
  // Limpa torneio ativo
  col.activeTournament = null;
  // v0.35.4: Remove a inscrição do torneio finalizado (evita re-entrada).
  const key = getTournamentKey(type, eventDay);
  if (col.registrations[key]) {
    col.registrations[key].registered = false;
  }
  // v0.39: Limpa recompensas pendentes expiradas (mais de 7 dias)
  const expireBefore = gs.day - 7;
  col.pendingRewards = col.pendingRewards.filter((r: any) => r.eventDay >= expireBefore || r.claimed);
}

// ===== v0.39: Resgatar recompensa pendente =====
export function claimPendingReward(gs: any, idx: number): ColiseumOpResult {
  const col = getColiseum(gs);
  if (!col.pendingRewards || !col.pendingRewards[idx]) {
    return { ok: false, message: 'Recompensa não encontrada.', toastType: 'danger' };
  }
  const pending = col.pendingRewards[idx];
  if (pending.claimed) {
    return { ok: false, message: 'Recompensa já resgatada.', toastType: 'info' };
  }
  // Verifica expiração (7 dias)
  if (gs.day - pending.eventDay > 7) {
    pending.claimed = true;
    return { ok: false, message: 'Recompensa expirada (mais de 7 dias).', toastType: 'danger' };
  }
  const rewards = pending.rewards;
  // Aplica recompensas
  gs.gold += rewards.gold;
  if (gs.guild) {
    gs.guild.tokens += rewards.guildTokens;
    if (rewards.pr) {
      gs.guild.reputation += rewards.pr;
      gs.guild.totalPR += rewards.pr;
    }
  }
  if (!gs.inventory) {
    gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
  }
  for (const item of rewards.items) {
    const def = getItemDef(item.itemId);
    if (!def) continue;
    if (def.category === 'equipment' || def.category === 'fusion_catalyst') {
      for (let i = 0; i < item.quantity; i++) {
        gs.inventory.equipments.push({ uid: generateItemUid(), itemId: item.itemId });
      }
    } else {
      gs.inventory.stackable[item.itemId] = (gs.inventory.stackable[item.itemId] || 0) + item.quantity;
    }
  }
  pending.claimed = true;
  return {
    ok: true,
    message: `Recompensa resgatada! +${rewards.gold} ouro${rewards.guildTokens > 0 ? `, ${rewards.guildTokens} tokens` : ''}${rewards.pr ? `, ${rewards.pr} PR` : ''}.`,
    toastType: 'gold',
  };
}

// ===== v0.39: Bebida energética — recupera 40 energia, uma vez por torneio =====
export function applyTournamentEnergyDrink(gs: any): ColiseumOpResult {
  const col = getColiseum(gs);
  if (!col.activeTournament) {
    return { ok: false, message: 'Nenhum torneio ativo.', toastType: 'danger' };
  }
  if (col.energyDrinkUsed) {
    return { ok: false, message: 'Você já usou a bebida energética neste torneio.', toastType: 'info' };
  }
  if (!gs.monster) {
    return { ok: false, message: 'Nenhum monstro ativo.', toastType: 'danger' };
  }
  const m = gs.monster;
  const maxEnergy = (m as any).maxEnergy || 100;
  m.energy = Math.min(maxEnergy, m.energy + 40);
  col.energyDrinkUsed = true;
  return {
    ok: true,
    message: `Bebida energética! +40 energia. (Energia: ${m.energy}/${maxEnergy})`,
    toastType: 'success',
  };
}

// ===== Desistir do torneio =====
// v0.45: desistir = W.O. geral (abandono do torneio inteiro). A colocação é
//   o ÚLTIMO lugar da chave (8 ou 16, conforme o torneio) — sem recompensas.
export function forfeitTournament(gs: any): ColiseumOpResult {
  const col = getColiseum(gs);
  if (!col.activeTournament) {
    return { ok: false, message: 'Nenhum torneio ativo.', toastType: 'danger' };
  }
  col.activeTournament.bracket.playerEliminated = true;
  col.activeTournament.bracket.playerPlacement = getBracketSize(col.activeTournament.bracket.participants); // último
  finishTournament(gs);
  return {
    ok: true,
    message: 'W.O. — você desistiu do torneio. Sem recompensas.',
    toastType: 'info',
  };
}

// ===== Helper: retorna ranchSeed e playerRankIdx do estado do jogo =====
// ranchSeed vem de gs (definido ao iniciar o jogo). playerRankIdx é o índice
// do rank atual na lista GUILD_RANKS (0=Recreta ... 5=Lenda).
function getRanchSeed(gs: any): number {
  return gs.ranchSeed ?? 1;
}
function getPlayerRankIdx(gs: any): number {
  if (!gs.guild) return 0;
  const rank = getRankForPR(gs.guild.reputation);
  return GUILD_RANKS.findIndex((r) => r.id === rank.id);
}

// ===== Verifica se há torneio acontecendo hoje em que o jogador está inscrito =====
// Verifica tanto torneios do calendário normal quanto inscrições manuais (debug).
export function getActiveTournamentForToday(gs: any): ScheduledTournament | null {
  // Primeiro verifica o calendário normal (com ranchSeed e rank)
  const today = getTodayTournament(gs.day, getRanchSeed(gs), getPlayerRankIdx(gs));
  if (today && isRegistered(gs, today.type, today.eventDay)) return today;
  // Depois verifica inscrições manuais com eventDay = gs.day (debug rr.tournament)
  const col = getColiseum(gs);
  for (const [key, reg] of Object.entries(col.registrations)) {
    if (!reg.registered) continue;
    const [type, eventDayStr] = key.split('_');
    const eventDay = parseInt(eventDayStr);
    if (eventDay === gs.day) {
      const tType = type as TournamentType;
      const def = TOURNAMENT_DEFS[tType];
      if (def) {
        return {
          type: tType,
          def,
          eventDay,
          eventWeek: Math.floor(eventDay / 7),
          registrationOpenDay: eventDay - def.registrationWeeks * 7,
          registrationOpen: false,
          isToday: true,
          daysUntilEvent: 0,
          daysUntilRegistration: -1,
          status: 'today' as const,
        };
      }
    }
  }
  return null;
}

// ===== v0.44.4: Torneio AGENDADO para HOJE (calendário) — independente de inscrição =====
// Usado pelo portão/botão "Entrar no Torneio" e pela tag HOJE!: dias com torneio
// contam para TODOS (inscrito entra pela porta; não-inscrito sobe na ARQUIBANCADA
// e acompanha a chave). O getActiveTournamentForToday acima continua sendo usado
// nos fluxos que EXIGEM inscrição (iniciar batalha, footer do admin).
export function getTodayScheduledTournament(gs: any): ScheduledTournament | null {
  // Calendário real de hoje (com ranchSeed e rank).
  const today = getTodayTournament(gs.day, getRanchSeed(gs), getPlayerRankIdx(gs));
  if (today) return today;
  // Fallback: torneio de debug com eventDay=hoje (rr.tournament) — vale para
  // inscrito (o esperado) ou não (limpou a inscrição de teste).
  const col = getColiseum(gs);
  for (const [key, reg] of Object.entries(col.registrations)) {
    if (!reg.registered) continue;
    const [type, eventDayStr] = key.split('_');
    const eventDay = parseInt(eventDayStr);
    if (eventDay === gs.day) {
      const tType = type as TournamentType;
      const def = TOURNAMENT_DEFS[tType];
      if (def) {
        return {
          type: tType,
          def,
          eventDay,
          eventWeek: Math.floor(eventDay / 7),
          registrationOpenDay: eventDay - def.registrationWeeks * 7,
          registrationOpen: false,
          isToday: true,
          daysUntilEvent: 0,
          daysUntilRegistration: -1,
          status: 'today' as const,
        };
      }
    }
  }
  return null;
}

// ===== Calendário para exibição (4 semanas) =====
export function getCalendar(gs: any): ScheduledTournament[] {
  return getTournamentCalendar(gs.day, 28, getRanchSeed(gs), getPlayerRankIdx(gs));
}

// ===== Estatísticas para exibição =====
export function getColiseumStats(gs: any) {
  const col = getColiseum(gs);
  return {
    totalTournaments: col.totalTournaments,
    totalWins: col.totalWins,
    bestPlacement: col.bestPlacement,
    friendlyWins: col.friendlyStats.wins,
    friendlyLosses: col.friendlyStats.losses,
  };
}
