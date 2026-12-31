// Sistema de conquistas/badges do Runa Rancher

export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: string; // classe FontAwesome
  color: string;
  // hidden: se true, exibe "???" no modal de conquistas até ser desbloqueada.
  // Usado para esconder spoilers de mecânicas (CAP, fusão exclusiva, morte natural, etc.).
  hidden?: boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  // ============================================================
  // CONQUISTAS SIMPLES (topo do modal — sempre visíveis com nome/descrição)
  // Marcos triviais e estatísticas básicas que o jogador descobre naturalmente.
  // ============================================================
  { id: 'first_summon', name: 'Primeira Invocação', description: 'Invoque seu primeiro monstro', icon: 'fa-hat-wizard', color: '#d4a017' },
  { id: 'first_battle', name: 'Primeiro Combate', description: 'Vença sua primeira batalha', icon: 'fa-bolt', color: '#e74c3c' },
  { id: 'first_fusion', name: 'Alquimista', description: 'Funda dois monstros pela primeira vez', icon: 'fa-atom', color: '#9b59b6' },
  { id: 'first_cryo', name: 'Criogenia', description: 'Congele um monstro no CRYO', icon: 'fa-snowflake', color: '#48d1cc' },
  { id: 'first_pet', name: 'Coração Manso', description: 'Dê carinho a um monstro pela primeira vez', icon: 'fa-heart', color: '#ff5a7a' },
  // Estatísticas básicas
  { id: 'summon_10', name: 'Invocador', description: 'Invoque 10 monstros no total', icon: 'fa-hat-wizard', color: '#d4a017' },
  { id: 'fusion_5', name: 'Alquimista Mestre', description: 'Faça 5 fusões no total', icon: 'fa-flask', color: '#9b59b6' },
  { id: 'wins_20', name: 'Guerreiro', description: 'Vença 20 batalhas no total', icon: 'fa-shield', color: '#e74c3c' },
  // Sequências de vitória
  { id: 'streak_3', name: 'Imbatível', description: 'Vença 3 batalhas em sequência', icon: 'fa-fire', color: '#ff6b35' },
  { id: 'streak_5', name: 'Lendário', description: 'Vença 5 batalhas em sequência', icon: 'fa-crown', color: '#ffd700' },
  { id: 'streak_10', name: 'Imparável', description: 'Vença 10 batalhas em sequência', icon: 'fa-fire-flame-curved', color: '#ff4500' },
  // Marcos de nível (básicos)
  { id: 'level_5', name: 'Em Ascensão', description: 'Alcance o nível 5 com qualquer monstro', icon: 'fa-arrow-up', color: '#5dade2' },
  { id: 'level_10', name: 'Veterano', description: 'Alcance o nível 10 com qualquer monstro', icon: 'fa-star', color: '#f0c040' },
  { id: 'level_15', name: 'Experiente', description: 'Alcance o nível 15 com qualquer monstro', icon: 'fa-arrow-up-right-dots', color: '#2ecc71' },
  { id: 'level_25', name: 'Mestre', description: 'Alcance o nível 25 com qualquer monstro', icon: 'fa-medal', color: '#f0c040' },
  // Marcos de idade (básicos)
  { id: 'age_30', name: 'Sobrevivente', description: 'Mantenha um monstro vivo por 30 dias', icon: 'fa-calendar-check', color: '#48d1cc' },
  { id: 'age_50', name: 'Resiliente', description: 'Mantenha um monstro vivo por 50 dias', icon: 'fa-calendar-plus', color: '#27ae60' },
  { id: 'age_100', name: 'Lenda Imortal', description: 'Mantenha um monstro vivo por 100 dias', icon: 'fa-infinity', color: '#ffd700' },
  // Ouro
  { id: 'gold_500', name: 'Mercador', description: 'Acumule 500 ouros', icon: 'fa-coins', color: '#f0c040' },
  { id: 'gold_1000', name: 'Magnata', description: 'Acumule 1000 ouros', icon: 'fa-sack-dollar', color: '#ffd700' },
  // Dias
  { id: 'day_10', name: 'Dedicado', description: 'Sobreviva 10 dias no rancho', icon: 'fa-sun', color: '#f39c12' },
  { id: 'day_30', name: 'Veterano do Rancho', description: 'Sobreviva 30 dias no rancho', icon: 'fa-calendar', color: '#e67e22' },
  { id: 'day_100', name: 'Centenário', description: 'Sobreviva 100 dias', icon: 'fa-mountain-sun', color: '#e67e22' },
  // Galeria básica (contagem baixa — não spoileriza o total)
  { id: 'gallery_3', name: 'Colecionador', description: 'Descubra 3 formas diferentes', icon: 'fa-book', color: '#b388ff' },
  { id: 'gallery_9', name: 'Zoólogo', description: 'Descubra 9 formas diferentes', icon: 'fa-book-open', color: '#7c4dff' },
  // Raridade
  { id: 'rare_monster', name: 'Encontrinho Raro', description: 'Invoque um monstro Raro', icon: 'fa-circle-dot', color: '#3b82f6' },
  { id: 'epic_monster', name: 'Descoberta Épica', description: 'Invoque um monstro Épico', icon: 'fa-star', color: '#a855f7' },
  { id: 'legendary_monster', name: 'Lenda Viva', description: 'Invoque um monstro Lendário', icon: 'fa-crown', color: '#f59e0b' },
  // Mestre Elemental — invocou monstros de todos os 6 elementos (conceito simples)
  { id: 'all_elements', name: 'Mestre Elemental', description: 'Invoque monstros de todos os 6 elementos', icon: 'fa-burst', color: '#2ecc71' },
  // Estatísticas de uso
  { id: 'treat_100', name: 'Pronto socorro', description: 'Use Tratar 100 vezes', icon: 'fa-kit-medical', color: '#2ecc71' },
  { id: 'cryo_6', name: 'Colecionador de Gelo', description: 'Congele 6 monstros simultaneamente', icon: 'fa-snowflake', color: '#48d1cc' },

  // ============================================================
  // CONQUISTAS COMPLEXAS (rodapé do modal — "??? Bloqueado" até desbloquear)
  // Spoilers de mecânicas avançadas, marcos de alto nível, eventos especiais.
  // ============================================================
  // Marcos de alto nível (spoiler — revela que existe conteúdo além de nv 25)
  { id: 'level_40', name: 'Lendário Real', description: 'Alcance nível 40', icon: 'fa-crown', color: '#ffd700', hidden: true },
  { id: 'level_max', name: 'Auge do Poder', description: 'Alcance o nível máximo de um monstro', icon: 'fa-trophy', color: '#ffd700', hidden: true },
  // Galeria completa (spoiler — revela o total de formas: 32)
  { id: 'gallery_all', name: 'Mestre Rúnico', description: 'Descubra todas as 32 formas', icon: 'fa-infinity', color: '#ffd700', hidden: true },
  // Ouro extremo
  { id: 'gold_5000', name: 'Tesouro', description: 'Acumule 5000 ouros', icon: 'fa-gem', color: '#ffd700', hidden: true },
  // Morte (spoiler — revela que monstros podem morrer)
  { id: 'death', name: 'Ciclo da Vida', description: 'Perca um monstro em batalha', icon: 'fa-skull', color: '#888888', hidden: true },
  // Fusões avançadas (spoiler — revela hibridos/lendarios via fusão)
  { id: 'fuse_exclusive', name: 'Híbrido Raro', description: 'Crie um híbrido exclusivo via fusão', icon: 'fa-gem', color: '#9b59b6', hidden: true },
  { id: 'fuse_legendary', name: 'Forjador de Lendas', description: 'Crie um Lendário via fusão', icon: 'fa-hammer', color: '#fbbf24', hidden: true },
  // ===== UI-ACHIEVEMENTS-BATCH — momentos de gameplay (todos spoilers) =====
  { id: 'died_oldage', name: 'Juntos até o fim', description: 'Um monstro morreu de velhice no seu rancho', icon: 'fa-heart-crack', color: '#888888', hidden: true },
  { id: 'fuse_min_level', name: 'Puberdade Precoce', description: 'Funda dois monstros no nível mínimo (5 e 5)', icon: 'fa-egg', color: '#ff6b6b', hidden: true },
  { id: 'survive_defend', name: 'Proteção Divina', description: 'Sobreviva a um ataque fatal usando defesa', icon: 'fa-shield-heart', color: '#3498db', hidden: true },
  { id: 'overkill', name: 'Overkill', description: 'Mate um monstro em um único golpe', icon: 'fa-skull-crossbones', color: '#e74c3c', hidden: true },
  { id: 'used_cosmic', name: 'Salvo pelas estrelas', description: 'Use a Energia Cósmica para retroceder o tempo', icon: 'fa-hourglass-half', color: '#b388ff', hidden: true },
  { id: 'train_at_cap', name: 'Monstro Enjaulado', description: 'Tente treinar um stat que já está no CAP', icon: 'fa-lock', color: '#e67e22', hidden: true },
  { id: 'temp_buff_past_cap', name: 'O Brócolis é o segredo', description: 'Tenha status temporários somados ao CAP', icon: 'fa-flask-vial', color: '#9b59b6', hidden: true },
  // ===== Task 2A — novas conquistas (todas spoilers) =====
  { id: 'alpha_kill_1', name: 'Caçador', description: 'Derrote 1 Alfa (chefe)', icon: 'fa-skull-crossbones', color: '#e74c3c', hidden: true },
  { id: 'alpha_kill_5', name: 'Exterminador', description: 'Derrote 5 Alfas', icon: 'fa-skull', color: '#c0392b', hidden: true },
  { id: 'forgotten_realm', name: 'Reino Esquecido', description: 'Entre na rota Reino Esquecido', icon: 'fa-dungeon', color: '#9b59b6', hidden: true },
  { id: 'gold_seed_max', name: 'Colheita Dourada', description: 'Colha semente com recompensa máxima', icon: 'fa-seedling', color: '#f0c040', hidden: true },
  { id: 'died_level_1', name: 'Ele era tão jovem', description: 'Perca um monstro de nível 1 em batalha', icon: 'fa-heart-crack', color: '#888888', hidden: true },
  { id: 'found_cromatico', name: 'Raridade Cromática', description: 'Encontre um monstro Cromático na natureza', icon: 'fa-palette', color: '#b388ff', hidden: true },
  // ===== Task 10: morte por inanição =====
  // Ocorre quando o monstro fica 2 dias seguidos com fome=0 e HP≤1.
  // Primeiro dia: aviso de desnutrição. Segundo dia: morte.
  { id: 'starvation_death', name: 'Cuidador Negligente', description: 'Um monstro morreu de inanição no seu rancho', icon: 'fa-bone', color: '#c0392b', hidden: true },
  // ===== Novas conquistas 0609 =====
  { id: 'legendary_shiny', name: 'Um em um milhao', description: 'Invoque um monstro Lendário e Cromático ao mesmo tempo', icon: 'fa-star', color: '#ffd700', hidden: true },
  { id: 'alpha_kill_50', name: 'Matador de aluguel', description: 'Derrote 50 Alfas', icon: 'fa-skull-crossbones', color: '#c0392b', hidden: true },
  { id: 'alpha_kill_500', name: 'Os deuses tremem', description: 'Derrote 500 Alfas', icon: 'fa-skull', color: '#8b0000', hidden: true },
  { id: 'cap_300', name: 'Quebrando os limites', description: 'Tenha um monstro com algum CAP de stat acima de 300', icon: 'fa-explosion', color: '#ff4500', hidden: true },
  { id: 'all_caps_300', name: 'Que limites?', description: 'Tenha um monstro com quatro stats acima de 300', icon: 'fa-infinity', color: '#ffd700', hidden: true },
  { id: 'hp_800', name: 'Boss?', description: 'Tenha um monstro com HP acima de 800', icon: 'fa-heart-pulse', color: '#e74c3c', hidden: true },
  { id: 'defend_charged', name: 'Agora eu entendi!', description: 'Defenda um ataque carregado', icon: 'fa-shield-halved', color: '#3498db' },
  { id: 'day_365', name: 'Ano Fiscal', description: 'Jogue por 365 dias', icon: 'fa-calendar-days', color: '#27ae60' },
  { id: 'fusion_g3', name: 'Árvore Genealógica', description: 'Crie uma fusão de Geração 3', icon: 'fa-sitemap', color: '#9b59b6' },
  { id: 'fusion_g5', name: 'Meu Tatataravo', description: 'Crie uma fusão de Geração 5', icon: 'fa-tree', color: '#27ae60' },
  { id: 'streak_10plus', name: 'Power Overwhelming', description: 'Alcance sequência de 10+ vitórias', icon: 'fa-bolt', color: '#f0c040', hidden: true },
  { id: 'overheal', name: 'Homeopatia', description: 'Cure o monstro acima de 100% em combate', icon: 'fa-vial', color: '#2ecc71', hidden: true },
  { id: 'all_achievements', name: 'Dominando o Jogo', description: 'Conquiste todas as conquistas normais (não secretas)', icon: 'fa-crown', color: '#ffd700', hidden: true },
  // ===== v0.39: Conquistas do Coliseu =====
  { id: 'coliseum_first_win', name: 'Estreante Vítima', description: 'Vença sua primeira batalha no Coliseu', icon: 'fa-shield-halved', color: '#daa520' },
  { id: 'coliseum_10_wins', name: 'Gladiador', description: 'Vença 10 batalhas no Coliseu', icon: 'fa-swords', color: '#e74c3c' },
  { id: 'coliseum_100_wins', name: 'Lenda da Arena', description: 'Vença 100 batalhas no Coliseu', icon: 'fa-trophy', color: '#ffd700', hidden: true },
  { id: 'coliseum_20_same', name: 'Parceria Lendária', description: 'Vença 20 batalhas no Coliseu com o mesmo monstro', icon: 'fa-handshake-angle', color: '#2ecc71', hidden: true },
  { id: 'coliseum_regional_champ', name: 'Campeão Regional', description: 'Vença um Torneio Regional', icon: 'fa-shield-halved', color: '#cd7f32' },
  { id: 'coliseum_grand_champ', name: 'Campeão do Grande Torneio', description: 'Vença um Grande Torneio', icon: 'fa-crown', color: '#daa520' },
  { id: 'coliseum_ascension_champ', name: 'Ascensão Triunfal', description: 'Vença um Torneio de Ascensão', icon: 'fa-star', color: '#9b59b6', hidden: true },
  { id: 'coliseum_champion_champ', name: 'Dos Campeões', description: 'Vença o Torneio dos Campeões', icon: 'fa-trophy', color: '#e74c3c', hidden: true },
  { id: 'coliseum_no_energy', name: 'Puro Talento', description: 'Vença um torneio sem usar a bebida energética', icon: 'fa-bolt', color: '#f1c40f', hidden: true },
  { id: 'coliseum_fresh_summon', name: 'Salto de Fé', description: 'Participe de um torneio com um monstro recém-invocado (dia 0)', icon: 'fa-egg', color: '#ff6b6b', hidden: true },
  // PvP (amistosos)
  { id: 'pvp_first_win', name: 'Primeiro Duelo', description: 'Vença seu primeiro amistoso (PvP)', icon: 'fa-hand-fist', color: '#5dade2' },
  { id: 'pvp_10_wins', name: 'Duelista', description: 'Vença 10 amistosos (PvP)', icon: 'fa-swords', color: '#3498db', hidden: true },
  { id: 'pvp_50_wins', name: 'Senhor da Arena', description: 'Vença 50 amistosos (PvP)', icon: 'fa-medal', color: '#daa520', hidden: true },
];

export interface AchievementState {
  unlocked: Set<string>;
  // contadores para achievements progressivos
  maxStreak: number;
  totalWins: number;
  totalSummons: number;
  totalFusions: number;
}

// Verifica e desbloqueia achievements com base no estado do jogo
export interface AchievementContext {
  unlocked: Set<string>;
  streak: number;
  monsterLevel: number;
  monsterMaxLevel: number;
  gallerySize: number;
  gold: number;
  day: number;
  totalWins: number;
  totalSummons: number;
  totalFusions: number;
  // Novos campos Fase 4
  monsterRarity?: string;
  hasFusedExclusive?: boolean;
  hasFusedLegendary?: boolean;
  hasDied?: boolean;
  hasPetted?: boolean;
  hasCryoed?: boolean;
  // Idade do monstro ativo em dias ATIVOS (incrementa só quando fora do CRYO).
  // Usada para os milestones de idade (age_30, age_50, age_100).
  monsterAgeDays?: number;
  // ===== Task 2A — novos campos para tracking =====
  // Contador absoluto de alfas/bosses derrotados (alpha_kill_1, alpha_kill_5).
  alphaKills?: number;
  // Tamanho atual do freezer (cryo_6 — 6+ monstros congelados simultaneamente).
  freezerSize?: number;
  // Conjunto de elementos já invocados (all_elements — deve conter os 6 elementos).
  // Computado em RunaRancher.tsx a partir das chaves da galeria (gs.gallery).
  summonedElements?: Set<string>;
  // ===== Novas conquistas 0609 =====
  // (monsterMaxLevel já declarado acima como number — não duplicar)
  monsterAttack?: number;       // stat atual
  monsterDefense?: number;
  monsterSpeed?: number;
  monsterMagic?: number;
  monsterMaxAttack?: number;    // CAP de stat
  monsterMaxDefense?: number;
  monsterMaxSpeed?: number;
  monsterMaxMagic?: number;
  monsterMaxHp?: number;
  monsterIsShiny?: boolean;
  monsterGeneration?: number;   // para G3/G5
  battleStreak?: number;        // para streak_10plus
  // v0.46: vitórias em amistosos (PvP) do MONSTRO ATIVO — para pvp_first_win/
  //   pvp_10_wins/pvp_50_wins (recorde por monstro; a conquista é permanente
  //   uma vez desbloqueada, mesmo trocando de monstro ativo).
  pvpWins?: number;
  // ===== Task: campos de inventário (para futuras conquistas de milestone) =====
  equipmentCount?: number;
  catalystCount?: number;
  totalItemCount?: number;
}

export interface UnlockResult {
  newlyUnlocked: Achievement[];
}

export function checkAchievements(ctx: AchievementContext): UnlockResult {
  const newly: Achievement[] = [];
  const unlock = (id: string) => {
    if (!ctx.unlocked.has(id)) {
      ctx.unlocked.add(id);
      const a = ACHIEVEMENTS.find((x) => x.id === id);
      if (a) newly.push(a);
    }
  };
  if (ctx.totalSummons >= 1) unlock('first_summon');
  if (ctx.totalWins >= 1) unlock('first_battle');
  if (ctx.totalFusions >= 1) unlock('first_fusion');
  if (ctx.hasCryoed) unlock('first_cryo');
  if (ctx.hasPetted) unlock('first_pet');
  if (ctx.streak >= 3) unlock('streak_3');
  if (ctx.streak >= 5) unlock('streak_5');
  if (ctx.streak >= 10) unlock('streak_10');
  if (ctx.monsterLevel >= 10) unlock('level_10');
  if (ctx.monsterLevel >= 40) unlock('level_40');
  if (ctx.monsterLevel >= ctx.monsterMaxLevel && ctx.monsterMaxLevel > 0) unlock('level_max');
  // Milestones de nível (sem recompensa de ouro/EXP — apenas badge)
  if (ctx.monsterLevel >= 5) unlock('level_5');
  if (ctx.monsterLevel >= 15) unlock('level_15');
  if (ctx.monsterLevel >= 25) unlock('level_25');
  // Milestones de idade do monstro (dias ATIVOS, sem contar CRYO)
  if (ctx.monsterAgeDays != null && ctx.monsterAgeDays >= 30) unlock('age_30');
  if (ctx.monsterAgeDays != null && ctx.monsterAgeDays >= 50) unlock('age_50');
  if (ctx.monsterAgeDays != null && ctx.monsterAgeDays >= 100) unlock('age_100');
  if (ctx.gallerySize >= 3) unlock('gallery_3');
  if (ctx.gallerySize >= 9) unlock('gallery_9');
  if (ctx.gallerySize >= 32) unlock('gallery_all'); // 6+6+6+6+8 = 32 formas
  if (ctx.gold >= 500) unlock('gold_500');
  if (ctx.gold >= 1000) unlock('gold_1000');
  if (ctx.gold >= 5000) unlock('gold_5000');
  if (ctx.day >= 10) unlock('day_10');
  if (ctx.day >= 30) unlock('day_30');
  if (ctx.day >= 100) unlock('day_100');
  if (ctx.hasDied) unlock('death');
  if (ctx.hasFusedExclusive) unlock('fuse_exclusive');
  // Raridade — cada raridade desbloqueia apenas sua própria conquista.
  // Antes, lendário desbloqueava rare + epic + legendary em cascata (incorreto).
  if (ctx.monsterRarity === 'rare') unlock('rare_monster');
  if (ctx.monsterRarity === 'epic') unlock('epic_monster');
  if (ctx.monsterRarity === 'legendary') unlock('legendary_monster');
  if (ctx.hasFusedLegendary) unlock('fuse_legendary');
  // Estatísticas
  if (ctx.totalSummons >= 10) unlock('summon_10');
  if (ctx.totalFusions >= 5) unlock('fusion_5');
  if (ctx.totalWins >= 20) unlock('wins_20');
  // ===== Task 2A — novas conquistas baseadas em contexto =====
  // alphaKills: contador absoluto de alfas/bosses derrotados (setado em onBattleWin).
  if (ctx.alphaKills != null && ctx.alphaKills >= 1) unlock('alpha_kill_1');
  if (ctx.alphaKills != null && ctx.alphaKills >= 5) unlock('alpha_kill_5');
  // cryo_6: freezer com 6+ monstros congelados simultaneamente.
  if (ctx.freezerSize != null && ctx.freezerSize >= 6) unlock('cryo_6');
  // all_elements: jogador já invocou/fundiu formas de todos os 6 elementos.
  // O Set é computado em RunaRancher.tsx (parse das chaves da galeria).
  if (ctx.summonedElements) {
    const ALL_ELEMENTS = ['ignis', 'terra', 'aqua', 'ventus', 'umbra', 'lux'];
    if (ALL_ELEMENTS.every((e) => ctx.summonedElements!.has(e))) {
      unlock('all_elements');
    }
  }
  // ===== Novas conquistas 0609 =====
  if (ctx.day >= 365) unlock('day_365');
  if (ctx.alphaKills != null && ctx.alphaKills >= 50) unlock('alpha_kill_50');
  if (ctx.alphaKills != null && ctx.alphaKills >= 500) unlock('alpha_kill_500');
  if (ctx.battleStreak != null && ctx.battleStreak >= 10) unlock('streak_10plus');
  // v0.46: PvP (amistosos) — recorde POR MONSTRO do monstro ativo. Antes estas
  //   conquistas existiam mas NUNCA eram verificadas (dead code) — o que também
  //   travava "Dominando o Jogo" (pvp_first_win é comum e nunca desbloqueava).
  if (ctx.pvpWins != null && ctx.pvpWins >= 1) unlock('pvp_first_win');
  if (ctx.pvpWins != null && ctx.pvpWins >= 10) unlock('pvp_10_wins');
  if (ctx.pvpWins != null && ctx.pvpWins >= 50) unlock('pvp_50_wins');
  if (ctx.monsterIsShiny === true && ctx.monsterRarity === 'legendary') unlock('legendary_shiny');
  if (ctx.monsterGeneration != null && ctx.monsterGeneration >= 3) unlock('fusion_g3');
  if (ctx.monsterGeneration != null && ctx.monsterGeneration >= 5) unlock('fusion_g5');
  if (ctx.monsterMaxHp != null && ctx.monsterMaxHp >= 800) unlock('hp_800');
  // CAP checks — any stat cap above 300
  const caps = [ctx.monsterMaxAttack, ctx.monsterMaxDefense, ctx.monsterMaxSpeed, ctx.monsterMaxMagic];
  if (caps.some(c => c != null && c >= 300)) unlock('cap_300');
  // Four stats above 300 (actual stats, not caps)
  const stats = [ctx.monsterAttack, ctx.monsterDefense, ctx.monsterSpeed, ctx.monsterMagic];
  if (stats.filter(s => s != null && s >= 300).length >= 4) unlock('all_caps_300');
  // ===== "Dominando o Jogo": todas as conquistas normais (não hidden) desbloqueadas =====
  const commonAchievements = ACHIEVEMENTS.filter(a => !a.hidden);
  const allCommonUnlocked = commonAchievements.every(a => ctx.unlocked.has(a.id));
  if (allCommonUnlocked && commonAchievements.length > 0) unlock('all_achievements');
  return { newlyUnlocked: newly };
}
