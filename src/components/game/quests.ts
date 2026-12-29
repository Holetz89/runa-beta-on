// Sistema de Quests Semanais/Mensais do Runa Rancher
// Missões que resetam por semana/mês e dão recompensas (ouro + EXP)
// Cada quest tem: name (curto), description (explicação), label (texto de progresso)
// Grace period: quests completas e não resgatadas permanecem resgatáveis por 1 período extra.
//
// ===== Task 1A — Reescrita do Pool de Desafios =====
// As quests DIÁRIAS foram removidas do jogo. A função `generateDailyQuests`
// foi mantida apenas para compatibilidade com saves antigos — agora retorna [].
// Pool semanal: 14 quests (3 tiers: Natural / Esforço / Dedicado), 3 sorteadas por semana.
// Pool mensal: 10 quests, 3 sorteadas por mês.
// Novos tipos adicionados: 'gold_seed_max' (colher Semente de Ouro com recompensa máxima)
// e 'level_up' (subir de nível com o monstro).

export type QuestType =
  | 'battle_wins'
  | 'feed'
  | 'train'
  | 'pet'
  | 'spend_gold'
  | 'fuse'
  | 'summon'
  | 'cryo'
  | 'streak_max'
  | 'alpha_kills'
  | 'boss_kills'
  | 'happiness_days'
  | 'hunger_days'
  | 'battle_events'
  | 'chests_found'
  | 'fusion_upgrade'
  | 'fusion_rare'
  | 'shop_buys'
  | 'treat'
  | 'play'
  // ===== Task 1A: novos tipos =====
  // gold_seed_max: colher Semente de Ouro com recompensa máxima (20 kills).
  // Trackeado em useMonsterActions.harvestGoldSeed quando reward >= 400.
  | 'gold_seed_max'
  // level_up: subir de nível com o monstro ativo.
  // Trackeado em useBattle.closeLevelUp (a cada level up efetivo).
  | 'level_up'
  // ===== Task 15: plant_gold_seed — plantar Semente de Ouro (não apenas colher) =====
  // Trackeado em RunaRancher.buyItem quando o jogador compra e planta a semente.
  // Diferente de 'spend_gold' (que conta o ouro gasto), 'plant_gold_seed' conta
  // o evento de plantio (1 por plantio) — reflita a ação de plantar, não o gasto.
  | 'plant_gold_seed'
  // ===== v0.39: coliseum — participar/vencer torneios do coliseu =====
  // Trackeado em useBattle.onBattleWin e resolvePlayerMatch.
  | 'coliseum_battles'
  | 'coliseum_wins';

export interface Quest {
  id: string;
  type: QuestType;
  target: number;
  progress: number;
  rewardGold: number;
  rewardExp: number;
  claimed: boolean;
  label: string; // texto curto de progresso (ex: "Treinar 1 vez")
  name: string; // nome curto da quest (ex: "Puxando Ferro")
  description: string; // descrição/explicação (ex: "Treine seu monstro uma vez")
  icon: string;
}

// Task: tipo de retorno das claim functions — inclui itemId/recipeId opcionais
// para futuras recompensas de item/receita (atualmente não populados, mas o
// consumer em RunaRancher.tsx já lê esses campos de forma segura).
export interface QuestReward {
  gold: number;
  exp: number;
  itemId?: string;
  recipeId?: string;
}

export interface DailyQuestState {
  day: number;
  quests: Quest[];
  // Grace period: quests do dia anterior (completas e não resgatadas) ficam aqui
  // e permanecem resgatáveis até o dia seguinte à rotação.
  previousQuests: Quest[];
}

// (Task 1A) As quests diárias foram removidas do jogo.
// Esta função agora retorna [] para compatibilidade com saves antigos
// (state.dailyQuests ainda é inicializado por maybeResetQuests, mas com array vazio).
export function generateDailyQuests(_day: number): Quest[] {
  return [];
}

function pseudoRandom(seed: number): number {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

// Verifica se precisa resetar as quests (mudou o dia).
// Grace period: quests completas e não resgatadas do dia anterior viram previousQuests
// e permanecem resgatáveis por 1 dia extra.
// (Task 1A) Como generateDailyQuests retorna [], quests sempre será [] —
// mas a função mantém a lógica de previousQuests por compatibilidade.
export function maybeResetQuests(state: DailyQuestState | null, currentDay: number): DailyQuestState {
  if (!state || state.day !== currentDay) {
    // Rotação: quests atuais (completas, não resgatadas) viram previousQuests
    const carryable = state ? state.quests.filter(q => !q.claimed && q.progress >= q.target) : [];
    return { day: currentDay, quests: generateDailyQuests(currentDay), previousQuests: carryable };
  }
  return state;
}

// Atualiza progresso de uma quest (ativas + previousQuests)
// (Task 1A) Como generateDailyQuests retorna [], este loop não faz nada na prática.
export function updateQuestProgress(state: DailyQuestState, type: QuestType, amount: number): Quest[] {
  let changed = false;
  for (const q of [...state.quests, ...state.previousQuests]) {
    if (q.type === type && !q.claimed) {
      q.progress = Math.min(q.target, q.progress + amount);
      changed = true;
    }
  }
  return changed ? state.quests : [];
}

export function isQuestComplete(q: Quest): boolean {
  return !q.claimed && q.progress >= q.target;
}

// Marca como claimada e retorna recompensas (funciona para ativas e previousQuests)
export function claimQuest(state: DailyQuestState, questId: string): QuestReward | null {
  const q = [...state.quests, ...state.previousQuests].find((x) => x.id === questId);
  if (!q || q.claimed || q.progress < q.target) return null;
  q.claimed = true;
  return { gold: q.rewardGold, exp: q.rewardExp };
}

// ===== Quests Semanais =====
// Resetam a cada 7 dias (semana = floor((day-1) / 7))
// (Task 1A) Pool de 14 quests divididas em 3 tiers (Natural / Esforço / Dedicado),
// 3 sorteadas por semana (era 2).
// Recompensas escalonadas por tier.

export interface WeeklyQuestState {
  week: number;
  quests: Quest[];
  previousQuests: Quest[]; // grace period: quests da semana anterior resgatáveis por 1 semana extra
}

const WEEKLY_QUEST_POOL: Omit<Quest, 'id' | 'progress' | 'claimed'>[] = [
  // ===== Tier 1 — Natural (recompensa pequena) =====
  { type: 'battle_wins', target: 5, rewardGold: 50, rewardExp: 30, name: 'Punhos Falantes', description: 'Vença 5 batalhas na semana.', label: 'Vença 5 batalhas', icon: 'fa-bolt' },
  { type: 'feed', target: 3, rewardGold: 40, rewardExp: 20, name: 'Mesa Posta', description: 'Alimente seu monstro 3 vezes.', label: 'Alimente 3 vezes', icon: 'fa-drumstick-bite' },
  { type: 'spend_gold', target: 150, rewardGold: 60, rewardExp: 30, name: 'Gestão do Rancho', description: 'Gaste 150 ouros na loja ou em serviços.', label: 'Gaste 150 ouros', icon: 'fa-coins' },
  // ===== Tier 2 — Esforço (recompensa média) =====
  { type: 'battle_wins', target: 15, rewardGold: 150, rewardExp: 100, name: 'Veterano de Guerra', description: 'Vença 15 batalhas na semana.', label: 'Vença 15 batalhas', icon: 'fa-shield' },
  { type: 'train', target: 3, rewardGold: 100, rewardExp: 80, name: 'Disciplina', description: 'Treine 3 vezes.', label: 'Treine 3 vezes', icon: 'fa-dumbbell' },
  { type: 'pet', target: 5, rewardGold: 60, rewardExp: 30, name: 'Bem-Estar', description: 'Dê carinho 5 vezes.', label: 'Dê carinho 5 vezes', icon: 'fa-heart' },
  { type: 'shop_buys', target: 4, rewardGold: 80, rewardExp: 50, name: 'Farmacêutico', description: 'Compre 4 itens da loja.', label: 'Compre 4 itens', icon: 'fa-sack-dollar' },
  { type: 'streak_max', target: 4, rewardGold: 120, rewardExp: 80, name: 'Investida', description: 'Alcance sequência de 4 vitórias.', label: 'Sequência de 4', icon: 'fa-fire' },
  // ===== Task 15: Semeador agora usa o tipo 'plant_gold_seed' (era 'spend_gold' 100) =====
  // Antes: contava 100 ouro gasto (qualquer gasto valia). Agora: conta o evento de
  // plantio da Semente de Ouro (1 vez por plantio) — reflita a ação específica.
  // Recompensa ajustada para refletir o esforço (1 plantio vs 100 ouro genérico).
  { type: 'plant_gold_seed', target: 1, rewardGold: 70, rewardExp: 40, name: 'Semeador', description: 'Plante uma Semente de Ouro.', label: 'Plante Semente de Ouro', icon: 'fa-seedling' },
  // ===== Tier 3 — Dedicado (recompensa alta) =====
  { type: 'battle_wins', target: 30, rewardGold: 300, rewardExp: 200, name: 'Gladiador', description: 'Vença 30 batalhas na semana.', label: 'Vença 30 batalhas', icon: 'fa-fire-flame-curved' },
  { type: 'fuse', target: 2, rewardGold: 250, rewardExp: 200, name: 'Alquimista', description: 'Fundir 2 monstros.', label: 'Funda 2 monstros', icon: 'fa-atom' },
  { type: 'alpha_kills', target: 1, rewardGold: 400, rewardExp: 300, name: 'Caçador de Alfas', description: 'Derrote 1 Alfa.', label: 'Derrote 1 Alfa', icon: 'fa-crown' },
  { type: 'gold_seed_max', target: 1, rewardGold: 200, rewardExp: 150, name: 'Colheita Dourada', description: 'Colha Semente de Ouro com recompensa máxima.', label: 'Colheita máxima', icon: 'fa-coins' },
  { type: 'level_up', target: 3, rewardGold: 150, rewardExp: 120, name: 'Evolução', description: 'Suba 3 níveis com seu monstro.', label: 'Suba 3 níveis', icon: 'fa-arrow-up' },
];

export function getWeekNumber(day: number): number {
  return Math.floor((day - 1) / 7);
}

export function generateWeeklyQuests(week: number): Quest[] {
  const seed = week * 104729;
  const shuffled = [...WEEKLY_QUEST_POOL].sort((a, b) => {
    const ra = pseudoRandom(seed + a.label.length);
    const rb = pseudoRandom(seed + b.label.length + 1);
    return ra - rb;
  });
  // (Task 1A) Sorteia 3 quests semanais (era 2).
  const picked = shuffled.slice(0, 3);
  return picked.map((q, i) => ({
    ...q,
    id: `wq_${week}_${i}`,
    progress: 0,
    claimed: false,
  }));
}

export function maybeResetWeeklyQuests(state: WeeklyQuestState | null, currentDay: number): WeeklyQuestState {
  const currentWeek = getWeekNumber(currentDay);
  if (!state || state.week !== currentWeek) {
    // Grace period: quests completas e não resgatadas viram previousQuests
    const carryable = state ? state.quests.filter(q => !q.claimed && q.progress >= q.target) : [];
    return { week: currentWeek, quests: generateWeeklyQuests(currentWeek), previousQuests: carryable };
  }
  return state;
}

export function updateWeeklyQuestProgress(state: WeeklyQuestState, type: QuestType, amount: number): Quest[] {
  let changed = false;
  for (const q of [...state.quests, ...state.previousQuests]) {
    if (q.type === type && !q.claimed) {
      q.progress = Math.min(q.target, q.progress + amount);
      changed = true;
    }
  }
  return changed ? state.quests : [];
}

export function claimWeeklyQuest(state: WeeklyQuestState, questId: string): QuestReward | null {
  const q = [...state.quests, ...state.previousQuests].find((x) => x.id === questId);
  if (!q || q.claimed || q.progress < q.target) return null;
  q.claimed = true;
  return { gold: q.rewardGold, exp: q.rewardExp };
}

// ===== Quests Mensais =====
// Resetam a cada 30 dias (mês = floor((day-1) / 30))
// (Task 1A) Pool de 10 quests, 3 sorteadas por mês (era 2).
// Recompensas muito maiores que as semanais.

export interface MonthlyQuestState {
  month: number;
  quests: Quest[];
  previousQuests: Quest[]; // grace period
}

const MONTHLY_QUEST_POOL: Omit<Quest, 'id' | 'progress' | 'claimed'>[] = [
  { type: 'battle_wins', target: 50, rewardGold: 500, rewardExp: 400, name: 'Lenda Viva', description: 'Vença 50 batalhas no mês.', label: 'Vença 50 batalhas', icon: 'fa-shield' },
  { type: 'train', target: 15, rewardGold: 600, rewardExp: 500, name: 'Forjador de Campeões', description: 'Treine 15 vezes no mês.', label: 'Treine 15 vezes', icon: 'fa-dumbbell' },
  { type: 'fuse', target: 5, rewardGold: 800, rewardExp: 600, name: 'Laboratório Arcano', description: 'Fundir 5 monstros no mês.', label: 'Funda 5 monstros', icon: 'fa-atom' },
  { type: 'alpha_kills', target: 4, rewardGold: 1000, rewardExp: 800, name: 'Exterminador', description: 'Derrote 4 Alfas no mês.', label: 'Derrote 4 Alfas', icon: 'fa-crown' },
  { type: 'boss_kills', target: 2, rewardGold: 1000, rewardExp: 800, name: 'Exterminador de Monstros', description: 'Derrote 2 chefes de RAID no mês.', label: 'Derrote 2 chefes de RAID', icon: 'fa-skull' },
  { type: 'streak_max', target: 8, rewardGold: 600, rewardExp: 500, name: 'Imparável', description: 'Alcance uma sequência de 8 vitórias.', label: 'Sequência de 8', icon: 'fa-fire-flame-curved' },
  { type: 'happiness_days', target: 15, rewardGold: 500, rewardExp: 400, name: 'Feliz Sempre', description: 'Mantenha a Felicidade acima de 90 por 15 dias.', label: 'Felicidade >= 90 por 15 dias', icon: 'fa-face-smile-beam' },
  { type: 'hunger_days', target: 15, rewardGold: 500, rewardExp: 400, name: 'Fartura', description: 'Mantenha a Fome acima de 90 por 15 dias.', label: 'Fome >= 90 por 15 dias', icon: 'fa-drumstick-bite' },
  { type: 'spend_gold', target: 2000, rewardGold: 400, rewardExp: 300, name: 'Empresário', description: 'Gaste 2000 ouros no mês.', label: 'Gaste 2000 ouros', icon: 'fa-sack-dollar' },
  { type: 'gold_seed_max', target: 3, rewardGold: 700, rewardExp: 500, name: 'Agricultor de Elite', description: 'Colha 3 Sementes de Ouro com recompensa máxima.', label: 'Colha 3 Sementes máximas', icon: 'fa-seedling' },
  { type: 'level_up', target: 10, rewardGold: 600, rewardExp: 500, name: 'Ascensão', description: 'Suba 10 níveis no mês.', label: 'Suba 10 níveis', icon: 'fa-arrow-up' },
  // v0.39: Desafios mensais do Coliseu
  { type: 'coliseum_battles', target: 5, rewardGold: 700, rewardExp: 500, name: 'Gladiador Mensal', description: 'Participe de 5 batalhas no Coliseu no mês.', label: '5 batalhas no coliseu', icon: 'fa-shield-halved' },
  { type: 'coliseum_wins', target: 3, rewardGold: 900, rewardExp: 700, name: 'Campeão Emergente', description: 'Vença 3 batalhas no Coliseu no mês.', label: 'Vença 3 no coliseu', icon: 'fa-trophy' },
];

export function getMonthNumber(day: number): number {
  return Math.floor((day - 1) / 30);
}

export function generateMonthlyQuests(month: number): Quest[] {
  // (Task 1A) Sorteia 3 quests mensais do pool de 10 (era 2).
  const seed = month * 611953;
  const shuffled = [...MONTHLY_QUEST_POOL].sort((a, b) => {
    const ra = pseudoRandom(seed + a.label.length);
    const rb = pseudoRandom(seed + b.label.length + 1);
    return ra - rb;
  });
  const picked = shuffled.slice(0, 3); // 3 quests mensais
  return picked.map((q, i) => ({ ...q, id: `mq_${month}_${i}`, progress: 0, claimed: false }));
}

export function maybeResetMonthlyQuests(state: MonthlyQuestState | null, currentDay: number): MonthlyQuestState {
  const currentMonth = getMonthNumber(currentDay);
  if (!state || state.month !== currentMonth) {
    const carryable = state ? state.quests.filter(q => !q.claimed && q.progress >= q.target) : [];
    return { month: currentMonth, quests: generateMonthlyQuests(currentMonth), previousQuests: carryable };
  }
  return state;
}

export function updateMonthlyQuestProgress(state: MonthlyQuestState, type: QuestType, amount: number): Quest[] {
  let changed = false;
  for (const q of [...state.quests, ...state.previousQuests]) {
    if (q.type === type && !q.claimed) {
      q.progress = Math.min(q.target, q.progress + amount);
      changed = true;
    }
  }
  return changed ? state.quests : [];
}

// (Task 1A) usado para streak_max e alpha_kills — define o progresso absoluto
// (em vez de somar como updateMonthlyQuestProgress).
// Necessário porque streak_max reflete o maior streak já alcançado (não cumulativo)
// e alpha_kills é uma contagem total (acumulada em gs.alphaKills, não em trackQuest).
export function setMonthlyQuestProgress(state: MonthlyQuestState, type: QuestType, value: number): Quest[] {
  let changed = false;
  for (const q of [...state.quests, ...state.previousQuests]) {
    if (q.type === type && !q.claimed && value > q.progress) {
      q.progress = Math.min(q.target, value);
      changed = true;
    }
  }
  return changed ? state.quests : [];
}

export function claimMonthlyQuest(state: MonthlyQuestState, questId: string): QuestReward | null {
  const q = [...state.quests, ...state.previousQuests].find((x) => x.id === questId);
  if (!q || q.claimed || q.progress < q.target) return null;
  q.claimed = true;
  return { gold: q.rewardGold, exp: q.rewardExp };
}
