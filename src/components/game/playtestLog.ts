// Sistema de Playtest Log — captura dados de gameplay para análise de balanceamento.
//
// USO (via DevTools console):
//   rr.testmode()        -> liga/desliga a captura (toggle). NÃO liga god mode.
//   rr.testlog()         -> retorna o log acumulado como string formatada (para copiar/colar)
//   rr.testlog('clear')  -> limpa o log acumulado (começar um teste novo)
//   rr.testlog('status') -> retorna status do modo (ON/OFF + contadores)
//
// DESIGN:
// - Captura AUTOMÁTICA quando testmode ON — jogador não precisa logar manualmente.
// - Zero overhead quando testmode OFF (guard `if (active)` em cada ponto).
// - Não persiste em save — só em memória da sessão (window.__playtestLog).
// - Não altera fluxo de jogo — só observa e registra.
//
// O QUE CAPTURA:
// - Dia: dia/estação/clima/arco-íris + snapshot do monstro + ações do dia (treino/compra/fusão/cryo/invocação)
// - Combate: rota/dificuldade/streak/inimigo/boss/resultado/recompensas
// - Turno: nº/ator/ação/dano/HP após/energia/debuffs/cooldowns/crítico/eficácia elemental
// - Resumo final: skills usadas vs nunca usadas, dias jogados, combates, turnos médios

import { GAME_VERSION } from './data';

export interface PlaytestDayEntry {
  type: 'day';
  day: number;
  season: string;
  timeOfDay: string;
  weather: string;
  rainbow: boolean;
  monster: MonsterSnapshot | null;
  gold: number;
  actions: DayAction[];
}

export interface PlaytestCombatEntry {
  type: 'combat';
  startISO: string;
  route: string;
  difficultyMult: number;
  streak: number;
  isBoss: boolean;
  isElementalBoss: boolean;
  enemy: EnemySnapshot;
  monsterBefore: MonsterSnapshot;
  turns: TurnEntry[];
  result: 'win' | 'lose' | 'flee' | 'ongoing';
  turnsTotal: number;
  rewards: { gold: number; exp: number; leveledUp: boolean; newLevel?: number } | null;
  monsterAfter: MonsterSnapshot | null;
  skillsUsed: string[]; // ids das skills usadas neste combate
}

export interface TurnEntry {
  turn: number;
  actor: 'player' | 'enemy';
  action: string; // 'attack' | 'skill:IgnisSlash' | 'item:Erva' | 'flee' | 'charge' | etc
  skillName?: string;
  damageDealt?: number;
  damageReceived?: number;
  isCrit?: boolean;
  elementalEfficacy?: 'super' | 'normal' | 'weak'; // eficácia do ataque (player视角)
  debuffsApplied?: string[]; // ex: ['stun(2)', 'burn(3)']
  debuffsSuffered?: string[];
  hpPlayerAfter: number;
  hpEnemyAfter: number;
  energyAfter: number;
  cooldownsActive?: string[]; // skills em cooldown após a ação
}

export interface MonsterSnapshot {
  name: string;
  element: string;
  form: number;
  level: number;
  hp: number;
  maxHp: number;
  energy: number;
  attack: number;
  defense: number;
  speed: number;
  magic: number;
  age: number;
  rarity: string;
  shiny: boolean;
}

export interface EnemySnapshot {
  name: string;
  element: string;
  level: number;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  speed: number;
}

export interface DayAction {
  kind: 'train' | 'buy' | 'fusion' | 'cryo' | 'summon' | 'feed' | 'rest' | 'advanceDay' | 'battle' | 'other';
  detail: string;
}

type LogEntry = PlaytestDayEntry | PlaytestCombatEntry;

// ===== Estado do módulo (não-exportado, só acessível via funções) =====
let active = false;
let entries: LogEntry[] = [];
let currentCombat: PlaytestCombatEntry | null = null;
let skillsUsedThisSession: Set<string> = new Set();
let allAvailableSkills: Set<string> = new Set();
let testStartISO: string | null = null;
let daysCaptured = 0;
let combatsCaptured = 0;

// ===== Funções de controle =====
export function isActive(): boolean {
  return active;
}

export function toggle(): { active: boolean; message: string } {
  active = !active;
  if (active) {
    if (!testStartISO) testStartISO = new Date().toISOString();
    return {
      active: true,
      message: '🎮 TESTMODE ON — captura iniciada. Jogue normalmente. Use rr.testlog() para ver o log acumulado, rr.testlog(\'clear\') para limpar. (God mode NÃO é ativado — teste com jogo real para dados válidos.)',
    };
  }
  return {
    active: false,
    message: '⏸ TESTMODE OFF — captura pausada. O log acumulado foi mantido. Use rr.testlog() para exportar, ou rr.testlog(\'clear\') para limpar antes de um novo teste.',
  };
}

export function clearLog(): string {
  entries = [];
  currentCombat = null;
  skillsUsedThisSession = new Set();
  allAvailableSkills = new Set();
  testStartISO = null;
  daysCaptured = 0;
  combatsCaptured = 0;
  return '🧹 Log limpo. Pronto para um novo teste (lembre de rr.testmode() para reativar a captura).';
}

export function status(): string {
  const combats = entries.filter((e) => e.type === 'combat');
  const wins = combats.filter((c) => c.result === 'win').length;
  const losses = combats.filter((c) => c.result === 'lose').length;
  const flees = combats.filter((c) => c.result === 'flee').length;
  const totalTurns = combats.reduce((s, c) => s + c.turnsTotal, 0);
  const avgTurns = combats.length > 0 ? (totalTurns / combats.length).toFixed(1) : '0';
  return JSON.stringify({
    active,
    testStartISO,
    daysCaptured,
    combatsCaptured: combats.length,
    wins,
    losses,
    flees,
    avgTurnsPerCombat: avgTurns,
    skillsUsedCount: skillsUsedThisSession.size,
    skillsAvailableCount: allAvailableSkills.size,
  }, null, 2);
}

// ===== Helpers de snapshot =====
function snapshotMonster(m: any): MonsterSnapshot | null {
  if (!m) return null;
  // FIX 0809-74: se o monstro está debuffado (defReduced/atkReduced/slowed), o snapshot
  // deve mostrar os stats REAIS (originais), não os debuffados. Antes, o monsterAfter
  // capturava m.defense = 43 (debuff 60%) em vez de 72 (real). Isso confundia o tester.
  const mp = m as any;
  const realAttack = mp.origAttack != null ? mp.origAttack : m.attack;
  const realDefense = mp.origDefense != null ? mp.origDefense : m.defense;
  const realSpeed = mp.origSpeed != null ? mp.origSpeed : m.speed;
  return {
    name: m.name ?? '?',
    element: m.element ?? '?',
    form: m.form ?? 0,
    level: m.level ?? 1,
    hp: Math.round(m.hp ?? 0),
    maxHp: Math.round(m.maxHp ?? 0),
    energy: Math.round(m.energy ?? 0),
    attack: Math.round(realAttack ?? 0),
    defense: Math.round(realDefense ?? 0),
    speed: Math.round(realSpeed ?? 0),
    magic: Math.round(m.magic ?? 0),
    age: m.activeDays ?? 0,
    rarity: m.rarity ?? 'common',
    shiny: m.shiny === true,
  };
}

function snapshotEnemy(e: any): EnemySnapshot {
  return {
    name: e.name ?? '?',
    element: e.element ?? '?',
    level: e.level ?? 1,
    hp: Math.round(e.hp ?? 0),
    maxHp: Math.round(e.maxHp ?? 0),
    attack: Math.round(e.attack ?? 0),
    defense: Math.round(e.defense ?? 0),
    speed: Math.round(e.speed ?? 0),
  };
}

// ===== Registro de skills disponíveis (para listar as nunca usadas) =====
export function registerAvailableSkill(skillName: string): void {
  if (!active) return;
  allAvailableSkills.add(skillName);
}

// ===== Captura: Dia =====
export function logDay(gs: any, actions: DayAction[]): void {
  if (!active) return;
  const season = getSeasonForDay(gs.day);
  const timeOfDay = getTimeOfDay(gs.day);
  const weather = gs.weather === 'rain' ? `rain (${gs.weatherDaysLeft}d left)` : 'clear';
  const rainbow = Array.isArray(gs.rainbowBlessedStats) && gs.rainbowBlessedStats.length > 0;
  entries.push({
    type: 'day',
    day: gs.day,
    season,
    timeOfDay,
    weather,
    rainbow,
    monster: snapshotMonster(gs.monster),
    gold: gs.gold ?? 0,
    actions,
  });
  daysCaptured++;
}

// ===== Captura: início de combate =====
export function logCombatStart(gs: any, b: any): void {
  if (!active) return;
  const route = b.routeName ?? b.route ?? 'unknown';
  currentCombat = {
    type: 'combat',
    startISO: new Date().toISOString(),
    route,
    difficultyMult: b.difficultyMult ?? 1.0,
    streak: b.streak ?? 0,
    isBoss: b.isBoss === true,
    isElementalBoss: b.isElementalBoss === true,
    enemy: snapshotEnemy(b.enemy),
    monsterBefore: snapshotMonster(gs.monster)!,
    turns: [],
    result: 'ongoing',
    turnsTotal: 0,
    rewards: null,
    monsterAfter: null,
    skillsUsed: [],
  };
}

// ===== Captura: turno de combate =====
export function logTurn(data: {
  b: any;
  m: any;
  actor: 'player' | 'enemy';
  action: string;
  skillName?: string;
  damageDealt?: number;
  damageReceived?: number;
  isCrit?: boolean;
  elementalEfficacy?: 'super' | 'normal' | 'weak';
  debuffsApplied?: string[];
  debuffsSuffered?: string[];
}): void {
  if (!active || !currentCombat) return;
  const { b, m, actor, action } = data;
  const turnNum = (b.turnCount ?? currentCombat.turns.length + 1);
  const cooldowns: string[] = [];
  if (b.skillCooldowns) {
    for (const [id, cd] of Object.entries(b.skillCooldowns)) {
      if (cd && (cd as number) > 0) cooldowns.push(`${id}(${cd})`);
    }
  }
  currentCombat.turns.push({
    turn: turnNum,
    actor,
    action,
    skillName: data.skillName,
    damageDealt: data.damageDealt,
    damageReceived: data.damageReceived,
    isCrit: data.isCrit,
    elementalEfficacy: data.elementalEfficacy,
    debuffsApplied: data.debuffsApplied,
    debuffsSuffered: data.debuffsSuffered,
    hpPlayerAfter: Math.round(b.player?.hp ?? m?.hp ?? 0),
    hpEnemyAfter: Math.round(b.enemy?.hp ?? 0),
    energyAfter: Math.round(b.player?.energy ?? m?.energy ?? 0),
    cooldownsActive: cooldowns.length > 0 ? cooldowns : undefined,
  });
  if (data.skillName) {
    skillsUsedThisSession.add(data.skillName);
    currentCombat.skillsUsed.push(data.skillName);
  }
}

// ===== Captura: fim de combate =====
export function logCombatEnd(gs: any, b: any, result: 'win' | 'lose' | 'flee', rewards?: { gold: number; exp: number; leveledUp: boolean; newLevel?: number }): void {
  if (!active || !currentCombat) return;
  currentCombat.result = result;
  currentCombat.turnsTotal = currentCombat.turns.length;
  currentCombat.rewards = rewards ?? null;
  // FIX 0809-79: captura o HP real do battle state (b.player.hp), não gs.monster.hp
  // que pode ter sido restaurado por Energia Cósmica (revive) antes do logCombatEnd.
  // Para o snapshot, criamos uma cópia com o HP real do combate.
  const monsterSnapshot = snapshotMonster(gs.monster);
  if (monsterSnapshot && b?.player) {
    monsterSnapshot.hp = Math.round(b.player.hp); // HP real do combate (pode ser 0 se morreu)
  }
  currentCombat.monsterAfter = monsterSnapshot;
  entries.push(currentCombat);
  combatsCaptured++;
  currentCombat = null;
}

// ===== Captura: ação de dia (treino, compra, etc) — logged retroativamente =====
// Como logDay captura no início do dia, ações que ocorrem durante o dia
// devem ser registradas via um buffer que a próxima chamada de logDay inclui.
let pendingDayActions: DayAction[] = [];

export function logDayAction(action: DayAction): void {
  if (!active) return;
  pendingDayActions.push(action);
}

export function flushDayActions(gs: any): void {
  if (!active) return;
  if (pendingDayActions.length === 0) return;
  logDay(gs, pendingDayActions);
  pendingDayActions = [];
}

// ===== Helpers de formatação =====
function getSeasonForDay(day: number): string {
  // Espelja a lógica do calendar.ts — ciclo de 28 dias (7 por estação)
  const seasonIdx = Math.floor(((day - 1) % 28) / 7);
  return ['Primavera', 'Verão', 'Outono', 'Inverno'][seasonIdx] ?? '?';
}

function getTimeOfDay(day: number): string {
  // Dia/noite alterna a cada dia
  return day % 2 === 1 ? 'Dia' : 'Noite';
}

function fmtMonster(m: MonsterSnapshot): string {
  return `${m.name} (${m.element}, F${m.form}, Lvl ${m.level}, HP ${m.hp}/${m.maxHp}, EN ${m.energy}, ATK ${m.attack} DEF ${m.defense} SPD ${m.speed} MAG ${m.magic}, ${m.rarity}${m.shiny ? ' ★' : ''})`;
}

function fmtEnemy(e: EnemySnapshot): string {
  return `${e.name} (${e.element}, Lvl ${e.level}, HP ${e.hp}/${e.maxHp}, ATK ${e.attack} DEF ${e.defense} SPD ${e.speed})`;
}

function fmtTurn(t: TurnEntry): string {
  const parts: string[] = [`  [T${t.turn}] ${t.actor.toUpperCase()}`];
  let action = t.action;
  if (t.skillName) action += `: ${t.skillName}`;
  parts.push(action);
  if (t.damageDealt != null) parts.push(`→ ${t.damageDealt} dano${t.isCrit ? ' (CRÍTICO!)' : ''}${t.elementalEfficacy === 'super' ? ' (super eficaz!)' : t.elementalEfficacy === 'weak' ? ' (pouco eficaz)' : ''}`);
  if (t.damageReceived != null) parts.push(`← ${t.damageReceived} dano recebido`);
  if (t.debuffsApplied && t.debuffsApplied.length) parts.push(`debuffs aplicados: ${t.debuffsApplied.join(', ')}`);
  if (t.debuffsSuffered && t.debuffsSuffered.length) parts.push(`debuffs sofridos: ${t.debuffsSuffered.join(', ')}`);
  parts.push(`[HP player: ${t.hpPlayerAfter}, HP ini: ${t.hpEnemyAfter}, EN: ${t.energyAfter}]`);
  if (t.cooldownsActive && t.cooldownsActive.length) parts.push(`cooldowns: ${t.cooldownsActive.join(', ')}`);
  return parts.join(' ');
}

// ===== Exportação do log formatado =====
export function getFormattedLog(): string {
  const lines: string[] = [];
  lines.push(`=== RUNA RANCHER PLAYTEST LOG ${GAME_VERSION} ===`);
  lines.push(`Início do teste: ${testStartISO ?? '(não iniciado)'}`);
  lines.push(`Modo: testmode ${active ? 'ON' : 'OFF'}, godMode separado`);
  lines.push('');

  for (const entry of entries) {
    if (entry.type === 'day') {
      lines.push(`[DIA ${entry.day} | ${entry.season} | ${entry.timeOfDay} | ${entry.weather}${entry.rainbow ? ' | 🌈 ARCO-ÍRIS' : ''}]`);
      lines.push(`Monstro: ${entry.monster ? fmtMonster(entry.monster) : '(nenhum)'}`);
      lines.push(`Ouro: ${entry.gold}`);
      if (entry.actions.length > 0) {
        lines.push(`Ações:`);
        for (const a of entry.actions) {
          lines.push(`  - ${a.kind}: ${a.detail}`);
        }
      } else {
        lines.push(`Ações: (nenhuma registrada)`);
      }
      lines.push('');
    } else if (entry.type === 'combat') {
      lines.push(`--- COMBATE #${combatsCaptured > 0 ? '(finalizado)' : ''} (${entry.route} ×${entry.difficultyMult}, streak ${entry.streak}) ---`);
      lines.push(`Início: ${entry.startISO}`);
      lines.push(`Inimigo: ${fmtEnemy(entry.enemy)}`);
      lines.push(`Boss: ${entry.isBoss ? 'SIM' : 'NÃO'}${entry.isElementalBoss ? ' (ELEMENTAL!)' : ''}`);
      lines.push(`Monstro antes: ${fmtMonster(entry.monsterBefore)}`);
      for (const t of entry.turns) {
        lines.push(fmtTurn(t));
      }
      lines.push(`Resultado: ${entry.result.toUpperCase()} em ${entry.turnsTotal} turno(s)`);
      if (entry.rewards) {
        lines.push(`Recompensa: +${entry.rewards.gold} ouro, +${entry.rewards.exp} XP${entry.rewards.leveledUp ? `, SUBIU PARA LVL ${entry.rewards.newLevel}!` : ''}`);
      }
      if (entry.monsterAfter) {
        lines.push(`Monstro depois: ${fmtMonster(entry.monsterAfter)}`);
      }
      if (entry.skillsUsed.length > 0) {
        lines.push(`Skills usadas: ${entry.skillsUsed.join(', ')}`);
      }
      lines.push('');
    }
  }

  // ===== Resumo final =====
  const combats = entries.filter((e) => e.type === 'combat') as PlaytestCombatEntry[];
  const wins = combats.filter((c) => c.result === 'win').length;
  const losses = combats.filter((c) => c.result === 'lose').length;
  const flees = combats.filter((c) => c.result === 'flee').length;
  const totalTurns = combats.reduce((s, c) => s + c.turnsTotal, 0);
  const avgTurns = combats.length > 0 ? (totalTurns / combats.length).toFixed(1) : '0';
  const skillsNeverUsed = Array.from(allAvailableSkills).filter((s) => !skillsUsedThisSession.has(s));

  lines.push(`=== RESUMO DO TESTE ===`);
  lines.push(`Dias jogados: ${daysCaptured}`);
  lines.push(`Combates: ${combats.length} (${wins} vitórias, ${losses} derrotas, ${flees} fugas)`);
  lines.push(`Turnos médios por combate: ${avgTurns}`);
  lines.push(`Skills usadas: ${skillsUsedThisSession.size} — ${Array.from(skillsUsedThisSession).join(', ') || '(nenhuma)'}`);
  if (skillsNeverUsed.length > 0) {
    lines.push(`Skills NUNCA usadas (${skillsNeverUsed.length} disponíveis): ${skillsNeverUsed.join(', ')}`);
  }

  return lines.join('\n');
}
