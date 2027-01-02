// =============================================================================
// dungeonConfig.ts — ARQUIVO DE AJUSTES (TUNING) DA MASMORRA
// -----------------------------------------------------------------------------
// Todas as probabilidades e custos da masmorra ficam AQUI, num único lugar.
// Para ajustar o jogo, basta editar os valores abaixo e salvar — o servidor de
// desenvolvimento recarrega automaticamente. NÃO é preciso tocar em mais nada.
//
// Valores de 0 a 1 representam probabilidade (0.15 = 15%).
// Valores inteiros representam quantidades fixas (energia, ouro, dias).
// =============================================================================

// ===== DESCOBERTA DA MASMORRA (após sequência de vitórias em combate) =====
// Chance de achar a entrada de uma masmorra a cada vitória, uma vez atingido
// o streak mínimo. v0.44.3: 15% (era 10%).
export const DUNGEON_DISCOVERY_CHANCE = 0.15;
// Quantas vitórias seguidas são necessárias antes de poder descobrir.
export const DUNGEON_MIN_STREAK = 3;
// Validade da masmorra, em dias corridos (colapsa após esse prazo).
export const DUNGEON_DURATION_DAYS = 30;

// ===== CAMINHADA =====
// Energia gasta ao mudar de sala. Cada combate custa o mesmo que nas rotas.
export const DUNGEON_MOVE_ENERGY_COST = 2;

// ===== BUSCA (dentro da masmorra) =====
// Energia gasta por busca.
export const DUNGEON_SEARCH_ENERGY_COST = 8;
// Chance de achar uma sala OCULTA adjacente por busca.
export const DUNGEON_HIDDEN_FIND_CHANCE = 0.50;
// Chance de IDENTIFICAR uma armadilha em sala adjacente por busca
// (armadilha identificada continua ativa, mas dá bônus de "preparado").
export const DUNGEON_TRAP_IDENTIFY_CHANCE = 0.40;

// ===== ARMADILHAS =====
// Bônus de chance em Escapar/Desarmar quando a armadilha foi identificada.
export const TRAP_PREPARED_BONUS = 15;
// Defender: SEMPRE ocorre. Multiplicador do dano à vida e à energia (0.5 = metade).
export const TRAP_DEFEND_DAMAGE_MULT = 0.5;
export const TRAP_DEFEND_ENERGY_MULT = 0.5;
// Desarmar malfeito: a armadilha morde mais forte (1.2 = efeito +20%).
export const TRAP_DISARM_FAIL_MULT = 1.2;
// Maldição (armadilha de debuff): perda de felicidade sorteada entre
// TRAP_CURSE_HAPPINESS_MIN e MIN + SPAN - 1 (15..30 com os valores atuais).
export const TRAP_CURSE_HAPPINESS_MIN = 15;
export const TRAP_CURSE_HAPPINESS_SPAN = 16;

// Dano da armadilha de ferimento: fração da vida máxima (x DARK_TRAP_MULT na sombria).
export const TRAP_HP_PCT = 0.25;

// ===== INIMIGOS =====
// Chefe: bem mais forte que um monstro comum do mesmo nível.
export const BOSS_HP_MULT = 1.8;
export const BOSS_ATTACK_MULT = 1.2;
export const BOSS_GUARD_MULT = 1.1;
// Monstros comuns batem um pouco mais forte que os da caçada.
export const DUNGEON_ATTACK_MULT = 1.15;

// ===== GERAÇÃO DO LABIRINTO =====
// Proporção de salas extras que fecham loops sobre a árvore mínima (0.15 = 15%).
export const DUNGEON_LOOP_RATIO = 0.15;
// Chance de a masmorra possuir uma relíquia da guilda (0.35 = 35%).
export const DUNGEON_RELIC_CHANCE = 0.35;

// ===== PEDESTAL DO DEUS ESQUECIDO =====
// Chance inicial de "nada" (0.80 = 80%), caindo 5% por ponto de apreço até o mínimo de 30%.
export const PEDESTAL_NOTHING_CHANCE_START = 0.80;
export const PEDESTAL_NOTHING_CHANCE_MIN = 0.30;
export const PEDESTAL_NOTHING_STEP = 0.05;
export const PEDESTAL_MAX_FAVOR = 10;

// ===== REPOVOAMENTO =====
// Ao sair da masmorra, chance de cada sala de monstro derrotado ganhar um novo
// ocupante misterioso (0.30 = 30%).
export const DUNGEON_REPOPULATE_CHANCE = 0.30;

// ===== MASMORRA SOMBRIA =====
// Chance de uma masmorra nova ser sombria.
export const EBANO_CHANCE_DARK = 0.10; // visco no pedestal, só em masmorra sombria
export const DARK_DUNGEON_CHANCE = 0.30;
// Multiplicadores dos monstros: vida 1.5x, golpes 1.3x, defesa e velocidade 1.15x.
export const DARK_HP_MULT = 1.5;
export const DARK_ATTACK_MULT = 1.3;
export const DARK_GUARD_MULT = 1.15;
// Armadilhas mais fortes e prêmios maiores.
export const DARK_TRAP_MULT = 1.5;
export const DARK_REWARD_MULT = 1.5;
