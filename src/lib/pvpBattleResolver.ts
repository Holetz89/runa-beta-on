// =============================================================================
// pvpBattleResolver.ts — Resolvedor puro de turnos de batalha PvP
// =============================================================================
// Função PURA (sem side-effects, sem React, sem DOM) que resolve um turno de
// batalha PvP. Usada tanto pelo servidor (API routes) quanto pelo cliente.
//
// Estado da batalha (PvpBattleState) é serializado em JSON e armazenado no banco.
// Cada ação (attack/magic/skill/defend/flee) é resolvida por esta função, que
// retorna o novo estado + log do turno + evento visual para o cliente animar.
//
// Regras PvP:
//   - Turnos intercalados (estilo Pokémon): A joga, depois B, depois A...
//   - Sem modo auto (controlado pelo cliente — botão Auto escondido em isPvP)
//   - Timeout de 5 min por turno (controlado pela API via timestamp)
//   - Sem recompensas de XP/gold normais (v0.46: sem aposta — só recorde por monstro)
// =============================================================================

export type PvpElement = 'ignis' | 'terra' | 'aqua' | 'ventus' | 'umbra' | 'lux';

export interface PvpMonsterSnapshot {
  name: string;
  element: PvpElement;
  // v0.40: Dados visuais completos para renderizar o monstro no BattleScreen
  bodyElement: PvpElement | null;
  colorElement: PvpElement | null;
  fusionData: {
    name: string;
    icon: string;
    color: string;
    color2: string;
    color3: string;
    isFusion: boolean;
  } | null;
  form: number; // 0, 1, 2, 3
  variant: 'a' | 'b';
  seed: number; // seed para variação visual
  level: number;
  maxHp: number;
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  magic: number;
  energy: number;
  maxEnergy: number;
  maxLevel: number; // nível máximo (para cálculo de idade/apex)
  birthDay: number; // dia de nascimento (para cálculo de idade)
  activeDays: number; // dias ativos (para idade)
  happiness: number;
  hunger: number;
  skills: string[]; // IDs de skills
  // v0.45 (fix PVP "Skill invalida."): Ultimate Instável — precisa viajar no
  // snapshot para que as skillDefs do cliente (createPvpSkillDefs) a incluam.
  unstableSkill?: string;
  defending: boolean;
  // Debuffs (simplificado para PvP)
  stunned?: boolean;
  stunTurns?: number;
  defReduced?: boolean;
  defReduceTurns?: number;
  atkReduced?: boolean;
  atkReduceTurns?: number;
  // Charge (skills carregadas)
  isCharging?: boolean;
  chargingSkill?: string | null;
  // Cooldowns de skills
  skillCooldowns?: Record<string, number>;
}

export type PvpActionType = 'attack' | 'magic' | 'skill' | 'defend' | 'flee';

export interface PvpAction {
  type: PvpActionType;
  skillId?: string;
}

export interface PvpBattleState {
  status: 'active' | 'finished';
  turn: 'A' | 'B'; // de quem é a vez
  turnNumber: number;
  monsterA: PvpMonsterSnapshot;
  monsterB: PvpMonsterSnapshot;
  log: PvpLogEntry[];
  // v0.45 (fix PVP "Perdedor nao ve as acoes finais"): versionamento do log.
  //   O turnNumber NÃO incrementa nos paths de encerramento (KO/fuga bem-
  //   sucedida), e o gate de sincronização do cliente usava só ele — a ação
  //   final ("usou X! N de dano", "Z foi derrotado!") nunca chegava ao
  //   oponente. logVersion bumpa em TODA ação bem-sucedida. OPCIONAL para
  //   manter retrocompat com estados serializados antigos no banco.
  logVersion?: number;
  // v0.45: eventos visuais do último turno resolvido (dano/crit/cura/etc.) —
  //   o cliente do oponente os reproduz (números de dano, tremida, SFX).
  //   Também opcional por retrocompat.
  lastEvents?: PvpVisualEvent[];
  // Controle de fim
  winner: 'A' | 'B' | null;
  endReason: 'ko' | 'flee' | 'timeout' | null;
  // Timestamp do último turno (para timeout de 5 min)
  lastActionAt: number;
}

export interface PvpLogEntry {
  turn: number;
  actor: 'A' | 'B' | 'system';
  msg: string;
  color?: string;
}

export interface PvpResolveResult {
  state: PvpBattleState;
  // Evento visual para o cliente animar (dano, cura, etc.)
  events: PvpVisualEvent[];
  ok: boolean;
  error?: string;
}

export interface PvpVisualEvent {
  type: 'damage' | 'heal' | 'shield' | 'buff' | 'debuff' | 'flee' | 'charge' | 'crit';
  target: 'A' | 'B';
  amount?: number;
  skillName?: string;
}

// ===== Constantes (espelham gameLogic.ts, mas isoladas para o resolvedor) =====
const BATTLE_ACTION_ENERGY = 2;
const CRIT_CHANCE = 0.12; // 12% base
const CRIT_MULT = 1.5;
const STRENGTH_MULT = 1.3;
const WEAKNESS_MULT = 0.8;
const SKILL_STRENGTH_MULT = 1.8;
const SKILL_WEAKNESS_MULT = 0.5;

// ===== Multiplicador elemental (réplica isolada de elementTypes.ts) =====
const ELEMENT_STRENGTHS: Record<PvpElement, PvpElement[]> = {
  ignis: ['terra', 'ventus'],
  terra: ['aqua', 'lux'],
  aqua: ['ignis', 'umbra'],
  ventus: ['aqua', 'umbra'],
  umbra: ['lux', 'terra'],
  lux: ['umbra', 'ignis'],
};
const ELEMENT_WEAKNESSES: Record<PvpElement, PvpElement[]> = {
  ignis: ['aqua', 'lux'],
  terra: ['ignis', 'umbra'],
  aqua: ['terra', 'ventus'],
  ventus: ['ignis', 'terra'],
  umbra: ['aqua', 'lux'],
  lux: ['umbra', 'terra'],
};

function getElementMultiplier(atk: PvpElement, def: PvpElement): number {
  if (ELEMENT_STRENGTHS[atk]?.includes(def)) return STRENGTH_MULT;
  if (ELEMENT_WEAKNESSES[atk]?.includes(def)) return WEAKNESS_MULT;
  return 1.0;
}

function getSkillElementMultiplier(atk: PvpElement, def: PvpElement): number {
  if (ELEMENT_STRENGTHS[atk]?.includes(def)) return SKILL_STRENGTH_MULT;
  if (ELEMENT_WEAKNESSES[atk]?.includes(def)) return SKILL_WEAKNESS_MULT;
  return 1.0;
}

// ===== Definição mínima de Skill (serializada do skills.ts) =====
// O servidor não importa skills.ts (pesado); em vez disso, usa um subset
// serializado enviado pelo cliente no snapshot. Mas para resolver dano,
// precisamos do effect. Solução: o resolvedor recebe a skill no snapshot.
export interface PvpSkillDef {
  id: string;
  name: string;
  energyCost: number;
  damage?: number | string;
  damageType?: 'physical' | 'magical' | 'speed';
  heal?: number;
  shield?: number | string;
  buff?: { stat: 'attack' | 'defense' | 'speed' | 'magic'; amount: number; turns: number };
  debuff?: { type: string; chance: number; turns: number; potency: number };
  chargeTurns?: number;
  ignoreDefense?: number;
  extraAttack?: boolean;
  lifeLeech?: number;
  color?: string;
}

// ===== Helper: stat efetivo (aplica redução de debuff) =====
function getEffStat(m: PvpMonsterSnapshot, stat: 'attack' | 'defense' | 'speed' | 'magic'): number {
  let val = m[stat];
  if (stat === 'attack' && m.atkReduced) val = Math.floor(val * 0.7);
  if (stat === 'defense' && m.defReduced) val = Math.floor(val * 0.7);
  return val;
}

// ===== Helper: calcula chance de crítico =====
function calcCritChance(m: PvpMonsterSnapshot): number {
  // Crítico base + bônus por speed alta (a cada 50 speed, +5%)
  return Math.min(0.4, CRIT_CHANCE + Math.floor(m.speed / 50) * 0.05);
}

// ===== Helper: aplica dano a um monstro =====
function applyDamage(m: PvpMonsterSnapshot, dmg: number): void {
  m.hp = Math.max(0, m.hp - dmg);
}

// ===== Helper: processa debuffs no início do turno (decrementa duração) =====
function processDebuffs(m: PvpMonsterSnapshot): void {
  if (m.stunTurns && m.stunTurns > 0) {
    m.stunTurns--;
    if (m.stunTurns <= 0) { m.stunned = false; m.stunTurns = undefined; }
  }
  if (m.defReduceTurns && m.defReduceTurns > 0) {
    m.defReduceTurns--;
    if (m.defReduceTurns <= 0) { m.defReduced = false; m.defReduceTurns = undefined; }
  }
  if (m.atkReduceTurns && m.atkReduceTurns > 0) {
    m.atkReduceTurns--;
    if (m.atkReduceTurns <= 0) { m.atkReduced = false; m.atkReduceTurns = undefined; }
  }
  // Decrementa cooldowns de skills
  if (m.skillCooldowns) {
    for (const id of Object.keys(m.skillCooldowns)) {
      if (m.skillCooldowns[id] > 0) m.skillCooldowns[id]--;
    }
  }
}

// =============================================================================
// resolveTurn — Função principal. Resolve a ação de um jogador.
// =============================================================================
// Wrapper v0.45 (fix PVP "Perdedor nao ve as acoes finais"): TODA ação bem-
// sucedida (stun pass, fuga, defesa, carga, turno normal, KO) versiona o log
// e publica os eventos do turno em um ÚNICO ponto de choke. Paths de erro/
// rejeição (skill inválida, cooldown, energia, turno errado) NÃO bumpam.
// O turnNumber mantém a semântica original (não incrementa em KO/fuga) — o
// versionamento novo é feito exclusivamente via logVersion.
export function resolveTurn(
  state: PvpBattleState,
  actor: 'A' | 'B',
  action: PvpAction,
  skillDefs?: Record<string, PvpSkillDef>,
): PvpResolveResult {
  const result = resolveTurnInner(state, actor, action, skillDefs);
  if (result.ok) {
    state.logVersion = (state.logVersion ?? 0) + 1;
    state.lastEvents = result.events;
  }
  return result;
}

function resolveTurnInner(
  state: PvpBattleState,
  actor: 'A' | 'B',
  action: PvpAction,
  skillDefs?: Record<string, PvpSkillDef>,
): PvpResolveResult {
  if (state.status === 'finished') {
    return { state, events: [], ok: false, error: 'Batalha já finalizada.' };
  }
  if (state.turn !== actor) {
    return { state, events: [], ok: false, error: 'Não é seu turno.' };
  }
  const attacker = actor === 'A' ? state.monsterA : state.monsterB;
  const defender = actor === 'A' ? state.monsterB : state.monsterA;
  const events: PvpVisualEvent[] = [];
  const log: PvpLogEntry[] = [];

  // Processa debuffs do atacante no início do turno
  processDebuffs(attacker);

  // Stun: perde o turno
  if (attacker.stunned) {
    log.push({ turn: state.turnNumber, actor: 'system', msg: `${attacker.name} está atordoado e perdeu o turno!`, color: '#e74c3c' });
    // Passa o turno
    state.turn = actor === 'A' ? 'B' : 'A';
    state.turnNumber++;
    state.lastActionAt = Date.now();
    state.log.push(...log);
    return { state, events, ok: true };
  }

  // Reset defending flag
  attacker.defending = false;

  // ===== Resolve ação =====
  if (action.type === 'flee') {
    // Fuga: 30% base + (speed diff) * 2%
    const speedDiff = attacker.speed - defender.speed;
    const fleeChance = Math.max(0.1, Math.min(0.8, 0.3 + speedDiff * 0.02));
    if (Math.random() < fleeChance) {
      log.push({ turn: state.turnNumber, actor, msg: `${attacker.name} fugiu da batalha!`, color: '#e74c3c' });
      state.status = 'finished';
      state.winner = actor === 'A' ? 'B' : 'A';
      state.endReason = 'flee';
      state.log.push(...log);
      return { state, events: [{ type: 'flee', target: actor }], ok: true };
    } else {
      log.push({ turn: state.turnNumber, actor, msg: `${attacker.name} tentou fugir mas falhou!`, color: '#e74c3c' });
      // Passa o turno
      state.turn = actor === 'A' ? 'B' : 'A';
      state.turnNumber++;
      state.lastActionAt = Date.now();
      state.log.push(...log);
      return { state, events, ok: true };
    }
  }

  if (action.type === 'defend') {
    attacker.defending = true;
    // Defesa recupera 2 de energia
    attacker.energy = Math.min(attacker.maxEnergy, attacker.energy + 2);
    log.push({ turn: state.turnNumber, actor, msg: `${attacker.name} se defendeu! (+2 energia)`, color: '#5dade2' });
    events.push({ type: 'shield', target: actor });
    // Passa o turno
    state.turn = actor === 'A' ? 'B' : 'A';
    state.turnNumber++;
    state.lastActionAt = Date.now();
    state.log.push(...log);
    return { state, events, ok: true };
  }

  // ===== Ações com custo de energia: attack, magic, skill =====
  let energyCost = BATTLE_ACTION_ENERGY;
  let skill: PvpSkillDef | undefined;

  if (action.type === 'skill' && action.skillId) {
    skill = skillDefs?.[action.skillId];
    if (!skill) {
      return { state, events: [], ok: false, error: 'Skill inválida.' };
    }
    // Verifica cooldown
    const cd = attacker.skillCooldowns?.[action.skillId] || 0;
    if (cd > 0) {
      return { state, events: [], ok: false, error: `Skill em cooldown (${cd} turno(s)).` };
    }
    // Verifica energia
    if (attacker.energy < skill.energyCost) {
      return { state, events: [], ok: false, error: `Energia insuficiente (${skill.energyCost}).` };
    }
    energyCost = skill.energyCost;
  }

  // Charge skill (primeira utilização)
  const isChargeFirstUse = !!(action.type === 'skill' && skill && skill.chargeTurns === 1 && !attacker.isCharging);
  if (!isChargeFirstUse) {
    attacker.energy = Math.max(0, attacker.energy - energyCost);
  }

  // ===== Charge: primeira utilização não causa dano =====
  if (isChargeFirstUse && skill) {
    attacker.isCharging = true;
    attacker.chargingSkill = skill.id;
    log.push({ turn: state.turnNumber, actor, msg: `${attacker.name} está preparando ${skill.name}...`, color: '#5dade2' });
    events.push({ type: 'charge', target: actor, skillName: skill.name });
    // Passa o turno
    state.turn = actor === 'A' ? 'B' : 'A';
    state.turnNumber++;
    state.lastActionAt = Date.now();
    state.log.push(...log);
    return { state, events, ok: true };
  }

  // ===== Charge bonus (se estava carregando) =====
  const chargeMult = attacker.isCharging ? 1.5 : 1.0;
  attacker.isCharging = false;
  attacker.chargingSkill = null;

  // ===== ATTACK =====
  if (action.type === 'attack') {
    const elMult = getElementMultiplier(attacker.element, defender.element);
    let dmg = Math.max(1, Math.floor((getEffStat(attacker, 'attack') - Math.floor(defender.defense * 0.6) + Math.floor(Math.random() * 4) - 2) * elMult));
    if (chargeMult > 1) dmg = Math.floor(dmg * chargeMult);
    const isCrit = Math.random() < calcCritChance(attacker);
    if (isCrit) dmg = Math.floor(dmg * CRIT_MULT);
    if (defender.defending) dmg = Math.floor(dmg * 0.5);
    applyDamage(defender, dmg);
    const rel = elMult > 1 ? ' (SUPER EFETIVO!)' : elMult < 1 ? ' (pouco efetivo)' : '';
    const critTag = isCrit ? ' (CRÍTICO!)' : '';
    log.push({ turn: state.turnNumber, actor, msg: `${attacker.name} atacou! ${dmg} de dano${rel}${critTag}.`, color: isCrit ? '#ff6b35' : undefined });
    events.push({ type: isCrit ? 'crit' : 'damage', target: actor === 'A' ? 'B' : 'A', amount: dmg });
  }

  // ===== MAGIC =====
  if (action.type === 'magic') {
    const elMult = getElementMultiplier(attacker.element, defender.element);
    let dmg = Math.max(1, Math.floor((getEffStat(attacker, 'magic') - Math.floor(defender.defense * 0.4) + Math.floor(Math.random() * 5) - 2) * elMult));
    if (chargeMult > 1) dmg = Math.floor(dmg * chargeMult);
    const isCrit = Math.random() < calcCritChance(attacker);
    if (isCrit) dmg = Math.floor(dmg * CRIT_MULT);
    if (defender.defending) dmg = Math.floor(dmg * 0.6);
    applyDamage(defender, dmg);
    const rel = elMult > 1 ? ' (SUPER EFETIVO!)' : elMult < 1 ? ' (pouco efetivo)' : '';
    const critTag = isCrit ? ' (CRÍTICO!)' : '';
    log.push({ turn: state.turnNumber, actor, msg: `${attacker.name} usou magia! ${dmg} de dano${rel}${critTag}.`, color: '#5dade2' });
    events.push({ type: isCrit ? 'crit' : 'damage', target: actor === 'A' ? 'B' : 'A', amount: dmg });
  }

  // ===== SKILL =====
  if (action.type === 'skill' && skill) {
    // Aplica cooldown
    const cd = getSkillCooldown(skill);
    if (cd > 0) {
      if (!attacker.skillCooldowns) attacker.skillCooldowns = {};
      attacker.skillCooldowns[skill.id] = cd;
    }

    // Dano da skill
    if (skill.damage != null) {
      const elMult = getSkillElementMultiplier(attacker.element, defender.element);
      const baseStat = skill.damageType === 'physical' ? getEffStat(attacker, 'attack')
        : skill.damageType === 'speed' ? getEffStat(attacker, 'speed')
        : getEffStat(attacker, 'magic');
      const dmgMult = typeof skill.damage === 'number' ? skill.damage : 1.0;
      const ignoreFactor = skill.ignoreDefense ? (1 - skill.ignoreDefense) : 1;
      const effDef = Math.floor(defender.defense * (skill.damageType === 'physical' ? 0.6 : 0.4) * ignoreFactor);
      let dmg = Math.max(1, Math.floor((baseStat * dmgMult - effDef + Math.floor(Math.random() * 5) - 2) * elMult));
      if (chargeMult > 1) dmg = Math.floor(dmg * chargeMult);
      const isCrit = Math.random() < calcCritChance(attacker);
      if (isCrit) dmg = Math.floor(dmg * CRIT_MULT);
      if (defender.defending) dmg = Math.floor(dmg * 0.6);
      applyDamage(defender, dmg);
      const rel = elMult > 1 ? ' (SUPER EFETIVO!)' : elMult < 1 ? ' (pouco efetivo)' : '';
      const critTag = isCrit ? ' (CRÍTICO!)' : '';
      log.push({ turn: state.turnNumber, actor, msg: `${attacker.name} usou ${skill.name}! ${dmg} de dano${rel}${critTag}.`, color: skill.color || '#9b59b6' });
      events.push({ type: isCrit ? 'crit' : 'damage', target: actor === 'A' ? 'B' : 'A', amount: dmg, skillName: skill.name });

      // Life leech
      if (skill.lifeLeech) {
        const heal = Math.floor(dmg * skill.lifeLeech);
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
        log.push({ turn: state.turnNumber, actor, msg: `${attacker.name} drenou ${heal} HP.`, color: '#2ecc71' });
        events.push({ type: 'heal', target: actor, amount: heal });
      }

      // Extra attack
      if (skill.extraAttack && defender.hp > 0) {
        const dmg2 = Math.max(1, Math.floor(dmg * 0.8));
        applyDamage(defender, dmg2);
        log.push({ turn: state.turnNumber, actor, msg: `${skill.name} atingiu 2x! Segundo golpe: ${dmg2} de dano.`, color: '#9b59b6' });
        events.push({ type: 'damage', target: actor === 'A' ? 'B' : 'A', amount: dmg2 });
      }
    }

    // Cura
    if (skill.heal) {
      const heal = Math.floor(attacker.maxHp * skill.heal);
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
      log.push({ turn: state.turnNumber, actor, msg: `${attacker.name} recuperou ${heal} HP.`, color: '#2ecc71' });
      events.push({ type: 'heal', target: actor, amount: heal });
    }

    // Buff
    if (skill.buff) {
      log.push({ turn: state.turnNumber, actor, msg: `${attacker.name} aumentou ${skill.buff.stat}! (+${skill.buff.amount} por ${skill.buff.turns} turnos)`, color: '#2ecc71' });
      events.push({ type: 'buff', target: actor, skillName: skill.buff.stat });
      // Simplificado: buff aplicado como aumento direto (duração rastreada)
      (attacker as any)[skill.buff.stat] = Math.floor((attacker as any)[skill.buff.stat] * (1 + skill.buff.amount / 100));
    }

    // Debuff
    if (skill.debuff) {
      const applies = Math.random() < skill.debuff.chance;
      if (applies) {
        if (skill.debuff.type === 'stun') {
          defender.stunned = true;
          defender.stunTurns = skill.debuff.turns;
          log.push({ turn: state.turnNumber, actor, msg: `${defender.name} foi atordoado!`, color: '#e74c3c' });
        } else if (skill.debuff.type === 'def_reduce') {
          defender.defReduced = true;
          defender.defReduceTurns = skill.debuff.turns;
          log.push({ turn: state.turnNumber, actor, msg: `Defesa de ${defender.name} reduzida!`, color: '#e74c3c' });
        } else if (skill.debuff.type === 'atk_reduce') {
          defender.atkReduced = true;
          defender.atkReduceTurns = skill.debuff.turns;
          log.push({ turn: state.turnNumber, actor, msg: `Ataque de ${defender.name} reduzido!`, color: '#e74c3c' });
        }
        events.push({ type: 'debuff', target: actor === 'A' ? 'B' : 'A' });
      }
    }
  }

  // ===== Verifica fim da batalha (KO) =====
  if (defender.hp <= 0) {
    state.status = 'finished';
    state.winner = actor;
    state.endReason = 'ko';
    log.push({ turn: state.turnNumber, actor: 'system', msg: `${defender.name} foi derrotado!`, color: '#e74c3c' });
    state.log.push(...log);
    state.lastActionAt = Date.now();
    return { state, events, ok: true };
  }

  // ===== Passa o turno =====
  state.turn = actor === 'A' ? 'B' : 'A';
  state.turnNumber++;
  state.lastActionAt = Date.now();
  state.log.push(...log);
  return { state, events, ok: true };
}

// ===== Helper: cooldown de skill (réplica de skills.ts) =====
function getSkillCooldown(skill: PvpSkillDef): number {
  // Skills de nível 25 = 4 turnos, 20 = 3, 15 = 2, 10 = 1, 5 = 0, 1 = 0
  // Simplificado para PvP: chargeTurns = 1 já tem custo de turno; cooldown base 2
  if (skill.chargeTurns) return 3;
  if (skill.damage && typeof skill.damage === 'number' && skill.damage >= 2) return 3;
  return 2;
}

// ===== Cria estado inicial de batalha =====
export function createPvpBattleState(
  monsterA: PvpMonsterSnapshot,
  monsterB: PvpMonsterSnapshot,
): PvpBattleState {
  // Quem começa? O de maior speed (desempate por level, depois A)
  const turn: 'A' | 'B' = monsterA.speed > monsterB.speed ? 'A'
    : monsterB.speed > monsterA.speed ? 'B'
    : monsterA.level >= monsterB.level ? 'A' : 'B';
  return {
    status: 'active',
    turn,
    turnNumber: 1,
    monsterA,
    monsterB,
    log: [{ turn: 0, actor: 'system', msg: `Batalha iniciada! ${turn === 'A' ? monsterA.name : monsterB.name} começa.`, color: '#daa520' }],
    // v0.45: log começa versionado; a entrada inicial não gera evento visual
    logVersion: 0,
    lastEvents: [],
    winner: null,
    endReason: null,
    lastActionAt: Date.now(),
  };
}

// =============================================================================
// v0.40: Conversores de snapshot PvP ↔ tipos do jogo (Monster/Enemy)
// =============================================================================
// Estes conversores permitem que o BattleScreen renderize o monstro oponente
// exatamente como um monstro normal (com forma, cor, fusão, etc.).
// =============================================================================

// Converte um PvpMonsterSnapshot em um objeto Enemy (para o BattleScreen).
// O Enemy é o "oponente" na batalha — renderizado à direita.
export function pvpSnapshotToEnemy(s: PvpMonsterSnapshot): any {
  return {
    name: s.name,
    element: s.element,
    bodyElement: s.bodyElement,
    colorElement: s.colorElement,
    fusionData: s.fusionData,
    form: s.form,
    variant: s.variant,
    seed: s.seed,
    level: s.level,
    maxHp: s.maxHp,
    hp: s.hp,
    attack: s.attack,
    defense: s.defense,
    speed: s.speed,
    magic: s.magic,
    defending: s.defending,
    isBossMonster: false,
    stunned: s.stunned,
    stunTurns: s.stunTurns,
    origAttack: null,
  };
}

// Converte um Monster (do save local) em um PvpMonsterSnapshot para enviar ao servidor.
export function monsterToPvpSnapshot(m: any): PvpMonsterSnapshot {
  return {
    name: m.name,
    element: m.element,
    bodyElement: m.bodyElement ?? null,
    colorElement: m.colorElement ?? null,
    fusionData: m.fusionData ?? null,
    form: m.form ?? 0,
    variant: m.variant ?? 'a',
    seed: m.seed ?? 0,
    level: m.level,
    maxHp: m.maxHp,
    hp: m.maxHp, // PvP começa com HP cheio
    attack: m.attack,
    defense: m.defense,
    speed: m.speed,
    magic: m.magic,
    energy: m.maxEnergy || 100,
    maxEnergy: m.maxEnergy || 100,
    maxLevel: m.maxLevel ?? 25,
    birthDay: m.birthDay ?? 0,
    activeDays: m.activeDays ?? 0,
    happiness: m.happiness ?? 50,
    hunger: m.hunger ?? 50,
    skills: m.skills ?? [],
    // v0.45 (fix PVP "Skill invalida."): a Ultimate Instável viaja no snapshot
    //   para que createPvpSkillDefs consiga montar a def dela no join/retomada.
    unstableSkill: m.unstableSkill ?? undefined,
    defending: false,
    skillCooldowns: {},
  };
}

// ===== Verifica timeout (5 minutos) =====
export function checkTimeout(state: PvpBattleState): { timedOut: boolean; winner: 'A' | 'B' | null } {
  if (state.status === 'finished') return { timedOut: false, winner: null };
  const elapsed = Date.now() - state.lastActionAt;
  const TIMEOUT_MS = 5 * 60 * 1000; // 5 minutos
  if (elapsed > TIMEOUT_MS) {
    // O jogador cujo turno era perde por WO
    const winner = state.turn === 'A' ? 'B' : 'A';
    return { timedOut: true, winner };
  }
  return { timedOut: false, winner: null };
}
