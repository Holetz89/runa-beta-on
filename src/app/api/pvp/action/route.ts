import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken, extractToken } from '@/lib/auth';
import { resolveTurn, checkTimeout, type PvpAction, type PvpBattleState, type PvpSkillDef } from '@/lib/pvpBattleResolver';

export const runtime = 'nodejs';

// POST /api/pvp/action — executa uma ação na batalha
// Body: { code: string, action: PvpAction }
// Retorna: { battleState, events, ok, error? }
export async function POST(req: NextRequest) {
  try {
    const token = extractToken(req);
    if (!token) {
      return NextResponse.json({ error: 'Nao autenticado.' }, { status: 401 });
    }
    const payload = verifyToken(token);
    if (!payload) {
      return NextResponse.json({ error: 'Token invalido ou expirado.' }, { status: 401 });
    }

    const { code, action } = await req.json() as { code: string; action: PvpAction };

    if (!code || !action || !action.type) {
      return NextResponse.json({ error: 'Parametros invalidos.' }, { status: 400 });
    }

    const battle = await db.pvpBattle.findUnique({ where: { code: code.toUpperCase() } });
    if (!battle) {
      return NextResponse.json({ error: 'Batalha nao encontrada.' }, { status: 404 });
    }
    if (battle.status !== 'active') {
      return NextResponse.json({ error: 'Batalha nao esta ativa.' }, { status: 400 });
    }

    // Determina se o jogador é A ou B
    const isPlayerA = battle.playerAId === payload.userId;
    const isPlayerB = battle.playerBId === payload.userId;
    if (!isPlayerA && !isPlayerB) {
      return NextResponse.json({ error: 'Voce nao esta nesta batalha.' }, { status: 403 });
    }
    const actor = isPlayerA ? 'A' : 'B';

    let state: PvpBattleState = JSON.parse(battle.battleState || '{}');

    // v0.40: Verifica timeout ANTES de processar a ação
    const timeout = checkTimeout(state);
    if (timeout.timedOut && timeout.winner) {
      state.status = 'finished';
      state.winner = timeout.winner;
      state.endReason = 'timeout';
      // v0.45 (fix PVP "Perdedor nao ve as acoes finais"): registra o WO no log
      //   (mesma mensagem do /api/pvp/state) e versiona — sem isso, o oponente
      //   via a batalha terminar sem NENHUMA explicação no log. lastEvents é
      //   limpo para o cliente não replayar eventos do turno anterior.
      state.log.push({
        turn: state.turnNumber,
        actor: 'system',
        msg: `Tempo esgotado! ${timeout.winner === 'A' ? battle.playerAName : battle.playerBName} venceu por WO.`,
        color: '#e74c3c',
      });
      state.logVersion = (state.logVersion ?? 0) + 1;
      state.lastEvents = [];
      await db.pvpBattle.update({
        where: { id: battle.id },
        data: {
          status: 'finished',
          winner: timeout.winner,
          endReason: 'timeout',
          battleState: JSON.stringify(state),
        },
      });
      return NextResponse.json({
        battleState: state,
        events: [],
        ok: false,
        error: 'Tempo esgotado! Voce perdeu por WO.',
      });
    }

    // Carrega skillDefs (necessário para resolver skills)
    const skillDefs: Record<string, PvpSkillDef> = battle.skillDefs ? JSON.parse(battle.skillDefs) : {};

    // Resolve o turno
    const result = resolveTurn(state, actor, action, skillDefs);

    if (!result.ok) {
      return NextResponse.json({ battleState: state, events: [], ok: false, error: result.error });
    }

    // Salva o novo estado
    await db.pvpBattle.update({
      where: { id: battle.id },
      data: { battleState: JSON.stringify(result.state) },
    });
    if (result.state.status === 'finished') {
      await db.pvpBattle.update({
        where: { id: battle.id },
        data: {
          status: 'finished',
          winner: result.state.winner,
          endReason: result.state.endReason,
        },
      });
    }

    return NextResponse.json({
      battleState: result.state,
      events: result.events,
      ok: true,
    });
  } catch (e: any) {
    console.error('PvP action error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}

// v0.46: resolveWager REMOVIDO — fim do sistema de aposta nos amistosos.
//   (A função era um no-op: o resultado era aplicado pelo cliente via wager
//   do snapshot — agora o recorde é por monstro e não há transferência de ouro.)
