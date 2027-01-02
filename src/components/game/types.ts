// Tipos centrais do jogo Runa Rancher

// ===== Task 1A: Reescrita do Pool de Desafios =====
// Re-exporta QuestType de quests.ts para que novos tipos 'gold_seed_max' e
// 'level_up' fiquem acessíveis a partir de types.ts também (ponto central de tipos).
// A definição oficial continua em quests.ts (que é onde é consumida pelos hooks).
export type QuestType = import('./quests').QuestType;

// ===== v0.34: Sistema da Guilda =====
// Re-exporta GuildState e relacionados de guild.ts para SaveSlotData.
// A definição oficial continua em guild.ts (que é onde é consumida pelos hooks/modals).
export type RankId = import('./guild').RankId;
export type GuildMissionType = import('./guild').GuildMissionType;
export type GuildMission = import('./guild').GuildMission;
export type GuildCounterOffer = import('./guild').GuildCounterOffer;
export type GuildState = import('./guild').GuildState;

// ===== v0.35: Sistema do Coliseu =====
// Re-exporta ColiseumState de coliseum.ts para SaveSlotData.
export type ColiseumState = import('./coliseum').ColiseumState;
export type TournamentType = import('./coliseum').TournamentType;
export type ScheduledTournament = import('./coliseum').ScheduledTournament;
export type TournamentBracket = import('./coliseum').TournamentBracket;
export type MonsterTier = import('./coliseum').MonsterTier;

export type ElementKey =
  | 'ignis'
  | 'terra'
  | 'aqua'
  | 'ventus'
  | 'umbra'
  | 'lux';

export type FormIndex = 0 | 1 | 2 | 3;

export interface ElementInfo {
  name: string;
  icon: string;
  color: string;
  color2: string;
  color3: string;
}

export interface FusionData extends ElementInfo {
  isFusion: boolean;
  swapped?: boolean; // nasceu com a cor inteira do segundo pai
}

export interface MonsterStats {
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
  magic: number;
}

export interface Monster extends MonsterStats {
  name: string;
  element: ElementKey;
  bodyElement: ElementKey | null;
  colorElement: ElementKey | null;
  fusionData: FusionData | null;
  form: FormIndex;
  // ===== Task 2-a: Variantes visuais A/B para formas 0 e 1 =====
  // 'a' = forma original (default quando undefined). 'b' = variante visualmente distinta.
  // Aplicado APENAS a formas 0 e 1 — formas 2 (fusão) e 3 (lendária) são single-variant.
  // Determinístico por seed (makeMonsterFromRune / fuseMonsters atribuem via seed).
  // migrateMonster garante default 'a' para saves legados sem o campo.
  variant?: 'a' | 'b';
  level: number;
  exp: number;
  expNext: number;
  hp: number;
  hunger: number;
  happiness: number;
  energy: number;
  defending: boolean;
  // Novos campos
  maxLevel: number; // nível máximo aleatório por seed
  birthDay: number; // dia de nascimento (legado — ainda usado para fallback)
  activeDays?: number; // contador de dias ATIVOS (só incrementa quando não está no CRYO)
  lastPetDay: number; // último dia que recebeu carinho
  lastFeedDay?: number; // último dia que comeu (felicidade só no 1º alimento do dia)
  // Contador de alimentações no dia atual (TODAS as comidas, com ou sem stat).
  // Limite de 2/dia. Resetado quando muda o dia (applyDailyEffects). -1 ou undefined = legado.
  statFeedsToday?: number;
  statFeedDay?: number; // dia do último reset do contador (para detectar mudança de dia)
  frozenDay?: number; // dia em que foi congelado no CRYO (idade congelada enquanto no freezer)
  // ===== Task 10: Malnutrition + starvation =====
  // Flag interna que indica que o monstro já recebeu aviso de desnutrição
  // (HP≤1 + fome=0). No dia seguinte com fome=0 ainda, ele morre de inanição.
  // Resetada para false sempre que o monstro come (qualquer comida).
  _malnutritionWarned?: boolean;
  seed: number; // seed aleatória para variação
  // Comida favorita individual (aleatória por monstro, 0-5 = índice em FOODS).
  // Determinística por seed (migração em saveManager gera baseado na seed se faltar).
  // Define qual comida dá 2x stat + bônus de felicidade extra (antes era fixo +5).
  favoriteFoodIdx?: number;
  // Segunda comida favorita (opcional, ~30% dos monstros têm 2 favoritas).
  favoriteFoodIdx2?: number;
  // Bônus de felicidade da comida favorita — variável por monstro (3 a 8),
  // determinístico por seed. Substitui o bônus fixo de +5 anterior.
  // Default 5 para saves legados (migrado em saveManager).
  favHappyBonus?: number;
  rarity?: import('./rarity').Rarity; // raridade do monstro (common/rare/epic/legendary)
  // Stat caps — limites máximos que cada stat pode atingir via treino/level up.
  // Definidos na criação do monstro (invocação ou fusão) com base na seed.
  maxAttack?: number;
  maxDefense?: number;
  maxSpeed?: number;
  maxMagic?: number;
  // Buffs temporários duradouros: camada SEPARADA de stats que calcula APÓS o cap.
  // Permite dar força extra a monstros no nível máximo (que já atingiram o cap de base).
  // Não sujeitos a applyStatCap — somam direto sobre o stat efetivo em batalha.
  // Máximo +20 por stat (configurado em MAX_TEMP_BUFF_PER_STAT no gameLogic).
  // Tônicos duram 1 semana (7 dias): tempBuffExpires = dia em que expiram.
  tempBuffs?: TempBuffs;
  tempBuffExpires?: number;
  // Biofruto de Sobrecarga: teto de energia ampliado até o dia overloadExpires.
  maxEnergy?: number;
  overloadExpires?: number;
  // FIX 0809-63: elixirPerMonster agora vive DENTRO do monstro (não em GS).
  // Persiste ao congelar/descongelar — o contador acompanha o monstro.
  // Anti-abuso: não pode resetar congelando e descongelando.
  elixirPerMonster?: Record<string, number>;
  // Geração: G1 = invocado, G2 = primeira fusão, G3 = fundido de G2, etc.
  // G3+ sofre diluição de stats para evitar power creep infinito.
  generation?: number;
  // ===== Task 1E: Shiny =====
  // 1% de chance ao invocar/fundir — cores invertidas + faíscas no drawMonster.
  // Persistido no save (migrateMonster garante default false para saves legados).
  shiny?: boolean;
  ebano?: boolean; // bênção do altar; não passa na fusão
  guildTonics?: string[]; // tônicos permanentes já tomados
  // ===== Task 2C: Skills/Magias de combate =====
  // IDs das habilidades aprendidas pelo monstro (em skills.ts). Aprendidas
  // automaticamente: 1 básica no Lvl 1 (ao invocar/fundir), +1 geral no Lvl 5,
  // +1 elemental no Lvl 10, +1 elemental/super no Lvl 15. Máx 4 skills.
  // migrateMonster inicializa como [] em saves legados (skills serão adicionadas
  // conforme o monstro sobe de nível, ou re-aplicadas retroativamente em applySave).
  skills?: string[];
  // ===== 0809-78b: Ultimate Instável (Phase 4) =====
  // ID da habilidade Ultimate Instável aprendida via Fragmento Elemental (drop
  // em boss de T2 RAID). NÃO é aprendida por level-up — apenas via fragmento.
  // Limite de 1 Ultimate por monstro. Se já tiver uma, o fragmento oferece
  // substituir (com aviso). Skill usável apenas no Lvl 20+ e com HP >= 15%.
  // Persistido no save (migrateMonster garante null default).
  unstableSkill?: string | null;
  // ===== v0.16.0: Sistema de Inventário + Equipamentos =====
  // equippedItemId: uid da instância de equipamento (amuleto/accessório) equipada.
  // Referencia InventoryState.equipments[uid]. null/undefined = sem acessório.
  // Ao equipar, o item é "movido" do inventário para o monstro (não conta no inventário).
  // Ao desequipar, volta para o inventário.
  equippedItemId?: string | null;
  // v0.34.2: equippedItemDefId — itemId (definição) do amuleto equipado.
  // FIX CRÍTICO: antes este campo era runtime-only (_equippedItemDefId) e era perdido
  // ao salvar/reloadar. Agora é persistido, garantindo que o bônus de HP seja
  // revertido corretamente ao desequipar, e que critBonus/dodgeBonus funcionem
  // após reload. Também permite aplicar atkBonus/defBonus/spdBonus/magicBonus em batalha.
  equippedItemDefId?: string | null;
  // fusionItemId: uid da instância de fusion_catalyst equipada. Vincula o catalyst
  // a este monstro — necessário para fundir espécies especiais. O catalyst NÃO
  // pode estar no inventário e no monstro ao mesmo tempo (anti-duplicação).
  fusionItemId?: string | null;
  // v0.34.2: fusionItemDefId — itemId (definição) do catalyst equipado (persistido).
  fusionItemDefId?: string | null;
  // ===== v0.44.5: flag de fusão exclusiva REAL =====
  // true  = a fusão sorteou/catalisou a forma exclusiva (arte/nome/skills exclusivos).
  // false = forma 2 obtida só pela progressão (F3+F3 etc.) — híbrido comum.
  // undefined = monstro de save antigo (pré-v0.44.5) — mantém o comportamento
  // legado (aparência exclusiva preservada, nada muda para saves existentes).
  isExclusiveFusion?: boolean;
  // ===== v0.46: Recorde PvP POR MONSTRO (amistosos online) =====
  // Vitórias/derrotas contabilizadas para ESTE monstro — o recorde pertence a
  // quem lutou (trocar o monstro ativo mostra o recorde do novo, começando do
  // zero). Substitui o antigo friendlyStats GLOBAL do coliseu (removido junto
  // com a aposta). migrateMonster garante 0 para saves legados.
  pvpWins?: number;
  pvpLosses?: number;
}

// Buffs temporários duradouros — camada de stats que bypassa o cap.
// Usada por Tônicos da loja (mais baratos que Elixires permanentes).
// Soma direto via getEffAttack/Defense/Speed/Magic para cálculos de batalha e display.
export interface TempBuffs {
  attack?: number;
  defense?: number;
  speed?: number;
  magic?: number;
}

export interface Enemy {
  name: string;
  element: ElementKey;
  bodyElement: ElementKey | null;
  colorElement: ElementKey | null;
  fusionData: FusionData | null;
  form: FormIndex;
  // ===== Task 2-a: Variantes visuais A/B para formas 0 e 1 =====
  // Inimigos também podem ter variante (generateEnemy atribui baseado em seed).
  // 'a' default. Aplicado apenas a formas 0 e 1.
  variant?: 'a' | 'b';
  level: number;
  maxHp: number;
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  magic: number;
  defending: boolean;
  isBossMonster?: boolean; // true se for um Boss de Runa (para galeria)
  // ===== LIST-0609-BATCH2: Defender rework =====
  // stunned: inimigo perde o próximo turno (defender counter ou charged defend).
  // stunTurns: contador de turnos restantes (decrementado em processDebuffs).
  // Historicamente já usado via cast `as any`, agora explicitado na interface.
  stunned?: boolean;
  stunTurns?: number;
  origAttack?: number | null;
  // ===== v0.44.5: flag de fusão exclusiva REAL (mesma semântica do Monster) =====
  // Inimigos selvagens não são fundidos (bodyElement=null), mas monstros de
  // oponentes (PvP/Coliseu) trafegam como Monster serializado — o campo viaja
  // junto para preservar arte/nome exclusivos entre clientes.
  isExclusiveFusion?: boolean;
}

// ===== LIST-0609-BATCH2: Battle log color coding =====
// Cada entrada do log pode ter uma cor opcional aplicada ao texto quando
// renderizada pelo BattleLog. Cores hex usadas:
// - default: var(--rr-al) (sem color definido)
// - gold (#ff6b35): críticos / super-efetivo (já existente, agora explícito)
// - blue (#5dade2): aviso de ataque carregado (player ou inimigo)
// - red  (#e74c3c): dano de ataque carregado desferido
// - green (#2ecc71): defesa / stun / cura / vitória
// A cor é apenas uma dica visual — o componente pode manter fallback por string match.
export interface BattleLogEntry {
  msg: string;
  color?: string;
}

export interface BattleState {
  player: {
    monster: Monster;
    hp: number;
    maxHp: number;
    happiness: number;
    energy: number;
  };
  enemy: Enemy;
  turn: 'player' | 'enemy';
  log: BattleLogEntry[];
  done: boolean;
  won: boolean;
  animTime: number;
  streak: number; // sequência de vitórias consecutivas
  playerDied: boolean;
  isBoss: boolean; // true se o inimigo é um chefe/alfa (não depende do nível)
  routeMaxLevel?: number; // teto de nível da rota atual (para limitar inimigos contínuos)
  // BUG FIX 0809-48: difficultyMult da rota, armazenado para aplicar em TODOS os inimigos
  // do streak (não apenas o primeiro). Antes, só o primeiro inimigo recebia o multiplicador
  // — inimigos subsequentes tinham stats base, resultando em HP ~metade do esperado.
  difficultyMult?: number;
  routeName?: string; // Playtest log: nome da rota atual (para o log)
  sceneryAlt?: boolean;
  scenery?: string; // cenário do bioma; sem ele, vale o elemento do inimigo
  isWildVisit?: boolean; // true se é combate de criatura visitante (sem streak, fundo do rancho)
  // Rastreamento de turnos para o battle-log: turnNumber incrementa a cada ação do jogador,
  // currentTurnStart é o índice no log onde o turno atual começou.
  // Entradas antes de currentTurnStart = turnos anteriores (dimmed), depois = turno atual (destaque).
  turnNumber?: number;
  currentTurnStart?: number;
  // ===== LIST-0609-BATCH2: Charged attacks system =====
  // isCharging: player gastou 1 turno carregando — próximo dano causado pelo player
  // recebe +50% (multiplicador 1.5). Resetado após qualquer ação de dano do player.
  // chargingSkill: ID da skill que disparou o charge (ou null se foi o botão "Carregar"
  // básico). Usado apenas para logging/clareza — não restringe qual ação desferirá o charge.
  isCharging?: boolean;
  chargingSkill?: string | null;
  // enemyCharging: inimigo está preparando um ataque carregado. No próximo turno do
  // inimigo, ele desferirá o ataque com +30% de dano (sempre ataque básico físico).
  // Aviso é exibido em azul no log. Resetado após desferir.
  enemyCharging?: boolean;
  // ===== Task 2C: Skills/Magias de combate =====
  // Mapa skillId → turnos restantes de cooldown. Decrementado a cada turno do
  // jogador. Inicializado como {} no startBattle; migrateMonster garante default
  // para saves legados. Não é persistido (reseta a cada batalha).
  skillCooldowns?: Record<string, number>;
  masterSkillCooldowns?: Record<string, number>; // cooldowns de skills Mestre que persistem entre batalhas do streak
  // LIST-0609-BATCH3: Rota elemental conquistada
  // Flag que indica que a batalha atual é a 6ª (boss) de uma rota elemental.
  // Setada quando a batalha 6 é forçada com o boss elemental da rota.
  // Usada em onBattleWin para disparar o modal "Rota Conquistada!" + 300 ouro.
  isElementalBoss?: boolean;
  // LIST-0609-BATCH3: Rota elemental em andamento
  // currentRouteId: ID da rota elemental ativa (ou null/undefined p/ rotas normais).
  // currentRouteBattleCount: nº de vitórias consecutivas nesta rota elemental
  // (0 = primeira batalha, 1 = após 1 vitória, ..., 5 = após 5 vitórias →
  // próxima batalha = boss). Resetado em startBattle quando não é rota elemental.
  currentRouteId?: string | null;
  currentRouteBattleCount?: number;
  // v0.34: Batalha de PREY (missão da guilda "Caca de Presa").
  // Setado apenas em startPreyBattle. Inimigo é gerado via buildPreyEnemy().
  // Vitória conta para o progresso da missão de presa ativa (trackGuildKill('prey')).
  // Não conta streak nem dropa itens normais — recompensas sao apenas da missão.
  isPrey?: boolean;
  // v0.35: Batalha do Coliseu (torneio ou amistoso).
  // Setado apenas em startTournamentBattle. Inimigo é gerado via buildColiseumEnemy().
  // Vitória/derrota chama resolvePlayerMatch no onBattleWin — avança bracket ou elimina.
  // Não conta streak nem dropa itens normais — recompensas são do torneio.
  isColiseum?: boolean;
  // ===== Buffs/escudos de skills no jogador (battle-local, não persistido) =====
  // Aplicados por skills defensivas/úteis (g_guard, g_focus, ig_shield, etc.).
  // Decrementados a cada turno do jogador; resetados ao iniciar nova batalha.
  // Cada stat tem um multiplicador (1.0 = +0%) e um contador de turnos restantes.
  playerBuffs?: {
    attack?: { mult: number; turns: number };
    defense?: { mult: number; turns: number };
    speed?: { mult: number; turns: number };
    magic?: { mult: number; turns: number };
    shield?: number; // absorve X de dano (subtraído do dano recebido)
    shieldTurns?: number; // turnos restantes do escudo (LIST-0609-BATCH2: bulwark)
    reflectDamage?: number; // % do dano refletido (0.5 = 50%)
    reflectTurns?: number;
    reflectStat?: number; // base numérica opcional para cálculo de reflect (mixed-stat)
    debuffImmune?: number; // turnos restantes de imunidade a debuffs
    fleeGuaranteed?: boolean; // próxima fuga sempre funciona
    // v0.16.5 Fase 6: Buffs expandidos
    regen?: { amount: number; turns: number }; // cura X% do HP max por turno
    haste?: { mult: number; turns: number }; // +X% velocidade (alias de speed, mas separado para stacking)
  };
  // v0.40: Batalha PvP (amistoso). O oponente é controlado por outro jogador
  // via API. As ações do oponente chegam via polling do usePvpBattle.
  // O jogador local sempre fica à esquerda; o oponente à direita (visual only).
  isPvP?: boolean;
  // Session code da batalha PvP ativa (para polling/envio de ações)
  pvpSessionCode?: string;
  // Indica se é a vez do jogador local no PvP (espelha battleState.turn do servidor)
  pvpIsMyTurn?: boolean;
  // v0.40.6: Nome do rancheiro local e oponente (para exibir acima do nome do monstro)
  pvpLocalName?: string;
  pvpOpponentName?: string;
  // v0.45 (fix PVP): lado do jogador local na sessão ('A' host / 'B' entrante) —
  // usado para mapear os alvos dos eventos visuais do servidor ('A'/'B') em
  // 'player'/'enemy' e para decidir vitória/derrota na resposta da própria ação.
  pvpMySide?: 'A' | 'B';
  // v0.45 (fix PVP): última logVersion do servidor cujos eventos visuais já
  // foram reproduzidos NESTE cliente — evita duplo playback quando o ator já
  // assistiu aos próprios eventos e o PvpBattleSync polla o mesmo estado.
  pvpPlayedEventsVersion?: number;
  // v0.45 (fix PVP): true enquanto o POST /api/pvp/action está em voo — evita
  // ações duplicadas no intervalo entre o clique e a resposta do servidor
  // (o turno local agora só vira depois da resposta).
  pvpActionInFlight?: boolean;
}

// ===== Histórico de Batalhas (Task 12) =====
// Entrada do histórico de batalhas. Os campos enemyElement, goldEarned e
// expEarned são opcionais por compatibilidade com saves antigos (legado).
// - enemyElement: usado para o breakdown de elementos enfrentados.
// - goldEarned/expEarned: usados para calcular totais de ouro/EXP das últimas
//   20 batalhas (somados client-side no modal de Estatísticas).
// Entradas legadas (sem esses campos) são simplesmente ignoradas nas estatísticas.
export interface BattleHistoryEntry {
  day: number;
  result: string; // 'win' | 'lose' | 'flee'
  enemyName: string;
  enemyLevel: number;
  streak: number;
  enemyElement?: ElementKey;
  goldEarned?: number;
  expEarned?: number;
  // v0.18.1: seed do monstro do player na batalha (ID único, não nome)
  monsterSeed?: number;
}

export interface SaveSlotData {
  version: number;
  day: number;
  gold: number;
  wins: number;
  monster: Monster | null;
  freezer: Monster[];
  gallery: string[]; // chaves de formas descobertas
  achievements: string[]; // ids de conquistas desbloqueadas
  totalSummons: number;
  summonWeek?: number;  // semana das invocações contadas
  summonUses?: number;  // invocações usadas nessa semana
  totalFusions: number;
  totalWins: number;
  maxStreak: number;
  goldSeedPlantDay?: number; // dia em que a semente de ouro foi plantada (-1 = nenhuma)
  goldSeedKills?: number; // inimigos derrotados desde o plantio da semente
  dailyQuests: { day: number; quests: { id: string; type: string; target: number; progress: number; rewardGold: number; rewardExp: number; claimed: boolean; label: string; name?: string; description?: string; icon: string }[]; previousQuests?: any[] } | null;
  weeklyQuests: { week: number; quests: { id: string; type: string; target: number; progress: number; rewardGold: number; rewardExp: number; claimed: boolean; label: string; name?: string; description?: string; icon: string }[]; previousQuests?: any[] } | null;
  monthlyQuests: { month: number; quests: { id: string; type: string; target: number; progress: number; rewardGold: number; rewardExp: number; claimed: boolean; label: string; name?: string; description?: string; icon: string }[]; previousQuests?: any[] } | null;
  lastGoldSeedWeek: number;
  happinessDaysAbove80: number;
  hungerDaysAbove80: number;
  maxBattleStreak: number;
  pendingEvent: { type: string; day: number } | null;
  battleHistory: BattleHistoryEntry[];
  savedAt: number;
  tutorialStep?: number; // -1=concluído, 0=não iniciado, 1-8=passo atual
  mapTutorialSeen?: boolean; // Task: tutorial do mapa-mundi já visto (não repete)
  slotName: string;
  // Anti-abuso de fusão: limite de 2 fusões por dia
  fusionsToday: number;
  lastFusionDay: number;
  // Anti-abuso de elixires/tônicos/poção de energia — persistidos no save
  // (respeitados ao recarregar outro save, ao sair e voltar pro jogo)
  elixirUses: Record<string, number>;
  elixirWeek?: number; // semana em que elixirUses foi resetado
  elixirPerMonster?: Record<string, number>;
  tonicUses: number;
  tonicWeek?: number; // semana em que tonicUses foi resetado
  lastEnergyPotionWeek: number;
  // Anti-abuso Banquete Real (feast): 1 uso por semana (-1 = nunca usado).
  // Opcional por compatibilidade com saves antigos (applySave faz fallback para -1).
  lastFeastWeek?: number;
  expCrystalUses: number;
  expCrystalWeek: number; // semana em que expCrystalUses foi resetado
  // Pity system lendário (persistido): contador de invocações desde o último lendário.
  // Ao atingir 50, a próxima invocação tem 20% de chance de ser lendária (vs 2% base).
  // Resetado para 0 quando um lendário é obtido (invocação OU fusão).
  // Opcional por compatibilidade com saves antigos (applySave faz fallback para 0).
  summonsSinceLegendary?: number;
  // Contador de "vistas" por forma (chave = makeFormKey(m)).
  // Usado pela galeria para exibir quantas vezes cada forma foi invocada/fundida.
  // Opcional por compatibilidade com saves antigos (applySave faz fallback para {}).
  formCounts?: Record<string, number>;
  // ===== Reino Esquecido (Task 8) =====
  // Contador de alfas/bosses derrotados em batalha. Ao atingir 5
  // (FORGOTTEN_REALM_ALPHA_REQUIREMENT em battleRoutes.ts), desbloqueia a rota
  // lendária "Reino Esquecido" no modal de seleção de rotas.
  // Incrementado em `onBattleWin` quando o inimigo era um boss
  // (detectado via `b.isBoss` ou `e.isBossMonster`).
  // Opcional por compatibilidade com saves antigos (applySave faz fallback para 0).
  chaptersRead?: number; // páginas do diário já lidas
  alphaKills?: number;
  cosmicProgress?: number;
  cosmicCharges?: number;
  // ===== UI-ACHIEVEMENTS-BATCH =====
  // Contador de "Tratar" (medicamento) — usado para a conquista treat_100 (Pronto socorro).
  // Opcional por compatibilidade com saves antigos (applySave faz fallback para 0).
  treatCount?: number;
  // ===== Clima de chuva (Task 11) =====
  // weather: 'rain' = chuva ativa, null/undefined = céu limpo.
  // weatherDaysLeft: dias restantes de chuva (decrementado em applyDailyEffects).
  weather?: 'rain' | null;
  weatherDaysLeft?: number;
  // ===== Bônus de arco-íris (chuva) =====
  // Rework 0809-31: quando começa a chover, 10% de chance de aparecer arco-íris.
  // Se aparecer, 1-4 stats aleatórios são "abençoados" (+2 base ao treinar).
  // O arco-íris persiste enquanto durar a chuva (visual no rancho + bônus ativos).
  // rainbowWeek: semana em que foi rolado (para re-rolar se a semana mudar).
  // Migration: campo legacy `rainbowUsed: boolean` → `rainbowBlessedStats: []`.
  rainbowBlessedStats?: string[];
  rainbowWeek?: number;
  // ===== LIST-0609-BATCH3: Rotas elementais conquistadas =====
  // IDs das rotas elementais que o jogador derrotou o boss nesta semana.
  // Resetado quando a semana muda (novo sorteio de 3 rotas elementais).
  // Renderiza como "CONCLUÍDA" (tag dourada) no modal de seleção de rotas.
  // Opcional por compatibilidade com saves antigos (applySave faz fallback para []).
  completedElementalRoutes?: string[];
  // ===== Badge de novas conquistas (0809 fix) =====
  // Contador de conquistas vistas. O badge no botão de Conquistas só aparece
  // quando achievements.size > lastSeenAchievementsCount (conquistas não vistas).
  // Atualizado ao abrir o modal de Conquistas.
  lastSeenAchievementsCount?: number;
  // Set de IDs de conquistas já vistas no modal (para destacar as novas com borda)
  seenAchievements?: string[];
  // ===== 0809-78b: RAID Tier 2 (Phase 2) =====
  // Progresso persistido por rota RAID. Cada entrada rastreia:
  // - defeatedEnemies: nº de inimigos derrotados (0..9). 10 = boss derrotado = raid completa.
  // - weekOpened: semana (getWeekNumber) em que a T1 foi concluída e abriu este RAID.
  // - expiresWeek: weekOpened + 2 — raid fica indisponível após esta semana.
  // - openedDay: dia em que o RAID foi aberto pela primeira vez (para timeout de 10 dias).
  // Opcional por compatibilidade com saves antigos (applySave faz fallback para {}).
  raidProgress?: Record<string, {
    defeatedEnemies: number;
    weekOpened: number;
    expiresWeek: number;
    openedDay: number;
  }>;
  // ===== 0809-78b: Fragmento Elemental (Phase 3) =====
  // Contador de boss kills por elemento — usado para bad luck protection
  // na rolagem de drop de Fragmento Elemental. Cap em 5 kills (15% max chance).
  // Opcional por compatibilidade com saves antigos (applySave faz fallback para {}).
  bossKillCounts?: Record<string, number>;
  // ===== 0809-78b: Dia em que um RAID foi aberto (Phase 2) =====
  // Usado para o timeout de 10 dias sem completion — se passou, RAID expira.
  // -1 = nenhum RAID aberto ainda. Opcional por compatibilidade.
  raidOpenedDay?: number;
  // ===== v0.16.0: Sistema de Inventário =====
  // Estado completo do inventário: itens empilháveis (consumíveis/materiais),
  // instâncias de equipamentos (amuletos, fusion_catalysts), e receitas aprendidas.
  // Opcional por compatibilidade com saves antigos (applySave faz fallback para vazio).
  inventory?: InventoryState;
  // ===== v0.34: Sistema da Guilda =====
  // Estado da guilda do jogador: rank (via reputation), tokens, missão ativa,
  // cooldowns por categoria, ofertas do balcão quinzenal e contadores de missões completadas.
  // Opcional por compatibilidade com saves antigos (applySave faz fallback para createInitialGuildState).
  guild?: GuildState;
  // ===== v0.35: Sistema do Coliseu =====
  // Estado do coliseu: inscrições em torneios, torneio ativo (bracket), histórico,
  // estatísticas e amistosos. Opcional por compatibilidade com saves antigos.
  coliseum?: ColiseumState;
  // ===== v0.41: Sistema de Masmorras / Derrelitos / Cavernas =====
  // Masmorra ativa no mapa (só 1 por vez). Descoberta via evento de streak de combate.
  // Validade de 30 dias corridos; progresso mantido ao entrar/sair. Opcional p/ saves antigos.
  dungeon?: DungeonState;
  // v0.41.7: Contador oculto de favor do Deus esquecido (pedestal da masmorra).
  pedestalFavor?: number;
  championTheme?: boolean; // runtime: mantém o tema da final até sair do coliseu
  trainingTier?: number; // treino avançado comprado (0 = só o básico)
  trainingPick?: number; // nível escolhido no menu
  dungeonStreak?: number; // runtime: vitórias seguidas nesta visita à masmorra
  ebanoMark?: boolean; // visco do altar: a próxima invocação nasce Ébano
}

// ===== v0.41: Masmorras / Derrelitos / Cavernas =====
// Mecânica de exploração roguelike no mapa: estrutura antiga descoberta durante
// streak de combate, com labirinto BSP de 10-20 salas interconectadas.
export type DungeonType = 'caverna' | 'derrelito' | 'masmorra';

// Conteúdo de uma sala da masmorra.
export type DungeonRoomContent =
  | 'empty'        // sala vazia (segura)
  | 'monster'      // 1 monstro (nível da masmorra ± tolerância)
  | 'treasure'     // ouro ou itens (até 4x itens simples, equip médios, 2% catalisador)
  | 'boss'         // boss (sala mais ao fundo)
  | 'guild_relic'  // relíquia da guilda (em sala oculta)
  | 'hidden'       // sala oculta (só revelada após busca bem-sucedida)
  | 'trap'         // v0.42: armadilha OCULTA (parece sala vazia; dispara ao entrar)
  | 'pedestal';    // v0.41.6: pedestal misterioso (oferenda de gold → buff/cura/energia/nada)

// Subtipo de armadilha (NUNCA revelado ao jogador — nem no mapa, nem no modal).
export type TrapType = 'damage' | 'energy_drain' | 'debuff';
// v0.42: Como o jogador pode lidar com a armadilha ao acioná-la.
//   Cada escolha usa um stat do monstro (Velocidade/Defesa/Mágica).
export type TrapAction = 'escape' | 'defend' | 'disarm';

// Relíquias perdidas da guilda — entregues na guilda para PR + tickets.
export type RelicType = 'longa' | 'pequena' | 'fraturada' | 'delicada';

export interface DungeonRoom {
  id: number;
  // Retângulo BSP (coords em pixels do labirinto, para renderização).
  x: number; y: number; w: number; h: number;
  cx: number; cy: number;          // centro (para conectar corredores)
  connections: number[];           // IDs das salas conectadas por corredor
  content: DungeonRoomContent;
  monster?: Enemy;                 // para 'monster' e 'boss'
  treasure?: { gold?: number; itemId?: string; itemCount?: number };
  relicType?: RelicType;           // para 'guild_relic'
  searched: boolean;               // jogador já buscou nesta sala
  searchedOut?: boolean;           // v0.41.6: sala esgotada (buscas não encontram mais nada)
  revealed: boolean;               // salas ocultas tornam-se revealed após busca
  explored: boolean;               // jogador já visitou esta sala
  cleared: boolean;                // monstro/tesouro/boss já resolvido
  monsterSpotted?: boolean;        // avistado (modal Lutar/Recuar): o mapa marca a sala
  repopulated?: boolean;           // v0.41.1: sala ganhou novo monstro ao sair — mostra "?" (bloqueio misterioso)
  // v0.42: Armadilhas ficam OCULTAS no mapa (parecem salas vazias). Uma Busca pode
  //   identificá-la numa sala adjacente (mostra um marcador laranja — o TIPO nunca
  //   é revelado). Identificada, a armadilha está ATIVA: dispara em qualquer
  //   entrada, por qualquer caminho — volta, atalho, tanto faz.
  trapType?: TrapType;             // subtipo de armadilha (damage/energy_drain/debuff)
  trapIdentified?: boolean;        // v0.42: identificada via Busca (jogador avistou a tempo — bônus)
  trapResolved?: boolean;          // armadilha já foi acionada/resolvida (one-shot)
  pedestalUsed?: boolean;          // v0.41.6: pedestal já recebeu oferenda
  seen?: boolean;                  // v0.42: sala já foi VISTA (atual/adjacente em algum momento) —
                                    //   permanece no mapa com tom escuro mesmo se o jogador se afastar
}

export interface DungeonState {
  id: string;
  type: DungeonType;
  discoveredDay: number;
  expiresDay: number;              // discoveredDay + 30 (validade 1 mês corrido)
  level: number;                   // nível base (playerLevel ± 2)
  dark?: boolean;                  // masmorra sombria (mais difícil, prêmios maiores)
  levelRevealed: boolean;          // false = "??" no mapa; true após primeiro combate
  rooms: DungeonRoom[];
  entranceRoomId: number;
  currentRoomId: number;
  bossRoomId: number;
  hasGuildRelic: boolean;
  relicType?: RelicType;
  relicDelivered: boolean;         // true após entregar na guilda
  seed: number;                    // seed determinística (para regeneração estável)
  position: { x: number; y: number };  // posição no mapa-mundi (0..1, normalizada)
  // v0.43: condições ativas do monstro dentro da masmorra (ex.: maldição de
  // armadilha "Apavorado"). Zeradas ao sair — não cruzam a porta da caverna.
  conditions?: string[];
}

export type ToastType = 'info' | 'success' | 'danger' | 'gold';

export interface ToastMsg {
  id: number;
  message: string;
  type: ToastType;
}

// ===== v0.16.0 — Sistema de Inventário + Crafting + Equipamentos =====
// ItemCategory: categoria do item para organização no inventário.
// - consumable: usado em batalha ou no rancho (poções, bombas, etc.)
// - material: ingrediente para crafting (fragmentos, essências, cristais)
// - equipment: equipável por monstro (amuletos, talismãs) — instância única
// - fusion_catalyst: item especial que catalisa fusão de espécie especial — vinculado ao monstro
// - special: itens de evento/quest (não vendíveis, não destruíveis)
export type ItemCategory = 'consumable' | 'material' | 'equipment' | 'fusion_catalyst' | 'special';

// ItemRarity: raridade do item (afeta cor do ícone e preço de venda)
export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

// ItemEffect: efeito aplicado ao usar o item (consumíveis de batalha/rancho).
// kind determina o tipo de efeito; os campos numéricos são opcionais conforme o kind.
export interface ItemEffect {
  kind: 'heal_hp' | 'heal_hp_pct' | 'heal_energy' | 'heal_happiness' | 'heal_hunger'
    | 'cure_debuff' | 'cure_all_debuffs' | 'damage_enemy' | 'damage_enemy_pct'
    | 'buff_atk' | 'buff_def' | 'buff_spd' | 'buff_mag' | 'buff_shield'
    | 'grant_exp' | 'grant_gold' | 'boost_max_energy' | 'temp_stat';
  stat?: 'attack' | 'defense' | 'speed' | 'magic'; // para temp_stat
  amount?: number;          // valor base (HP, energia, dano, etc.)
  debuffType?: string;      // para cure_debuff: 'burn' | 'stun' | 'petrify' | 'blind' | 'defReduced' | 'atkReduced' | 'slow' | 'skipNextTurn'
  buffTurns?: number;       // turnos de duração do buff (batalha)
  element?: ElementKey;     // para damage_enemy: elemento do dano
}

// ItemStatBonus: bônus de stats para equipamentos (amuletos).
// Aplicado ao monstro enquanto equipado.
export interface ItemStatBonus {
  hpBonus?: number;
  atkBonus?: number;
  defBonus?: number;
  speedBonus?: number;
  magicBonus?: number;
  critBonus?: number;       // % de crítico (0.1 = +10%)
  dodgeBonus?: number;      // % de esquiva (0.05 = +5%)
}

// ItemDef: definição estática de um item (em itemsData.ts).
// id é único e referenciado pelo inventário/equipamentos.
export interface ItemDef {
  id: string;
  name: string;
  description: string;       // descrição curta (tooltip)
  lore?: string;             // descrição longa/flavor (para itens de fusão)
  icon: string;              // Font Awesome class
  category: ItemCategory;
  rarity: ItemRarity;
  color: string;             // cor hex para o ícone/borda
  sellable: boolean;         // pode ser vendido?
  destroyable: boolean;      // pode ser destruído?
  sellPrice: number;         // ouro recebido ao vender (0 se não vendível)
  // Para consumíveis de batalha/rancho:
  effect?: ItemEffect;
  levelReq?: number; // nível mínimo do monstro para equipar
  // Para equipamentos (amuletos):
  statBonus?: ItemStatBonus;
  // v0.16.7: Pingente de Proteção — escudo automático no início de toda batalha.
  // battleStartShieldPct: fração do maxHp (0.05 = 5%) concedida como shield no startBattle.
  battleStartShieldPct?: number;
  // v0.18: Sombra Duplicada — causa dano extra ao inimigo = X% do dano causado pelo player.
  doubleShadowPct?: number;
  // v0.18: Return Magic — reflete X% do dano mágico recebido de volta ao inimigo.
  returnMagicPct?: number;
  // Para fusion_catalyst: elementos compatíveis (indireto — usado para validar equip)
  fusionCompatibleElements?: ElementKey[];
  // Para fusion_catalyst: resultado da fusão (chave da espécie especial, ex: 'ignis_ventus')
  fusionResult?: string;
  usableInBattle?: boolean;  // pode ser usado no menu de batalha?
  usableInRanch?: boolean;   // pode ser usado na tela do rancho?
}

// EquipmentInstance: instância única de um item equipável (amuleto ou fusion_catalyst).
// Cada instância tem um uid único — permite que o item seja "movido" para um monstro
// (equippedItemId / fusionItemId no Monster) e de volta ao inventário.
export interface EquipmentInstance {
  uid: string;               // ID único da instância (gerado ao criar/dropar)
  itemId: string;            // referencia ItemDef.id
}

// CraftingRecipe: receita para fabricar um item.
// Aprendida via progressão (quests, bosses, eventos) ou disponível desde o início.
export interface CraftingRecipe {
  id: string;                // = itemId do resultado
  resultItemId: string;      // item produzido
  resultQuantity: number;    // quantidade produzida por craft
  materials: Record<string, number>;  // itemId → quantidade necessária
  goldCost: number;           // custo em ouro
  learnable: boolean;         // true se precisa ser aprendida (false = sempre disponível)
}

// InventoryState: estado do inventário persistido no save.
// stackable: itens empilháveis (consumíveis, materiais) — Record<itemId, quantidade>
// equipments: instâncias únicas de equipamentos (amuletos, catalysts)
// learnedRecipes: IDs de receitas de crafting aprendidas (apenas as com learnable=true)
export interface InventoryState {
  stackable: Record<string, number>;
  equipments: EquipmentInstance[];
  learnedRecipes: string[];
}
