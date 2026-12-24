import { NextRequest,NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken,extractToken } from '@/lib/auth';
import { resolveTurn,checkTimeout,type PvpAction,type PvpBattleState,type PvpSkillDef } from '@/lib/pvpBattleResolver';

export const runtime = 'nodejs';

// POST /api/pvp/action — executa uma ação na batalha
// Body: { code: string, action: PvpAction }
// Retorna: { battleState, events, ok, error? }
export async function POST(req: NextRequest) {
  try {
    const token = extractToken(req);
    if (!token) {
      return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    }
    const payload = verifyToken(token);
    if (!payload) {
      return NextResponse.json({ error: 'Token inválido ou expirado.' }, { status: 401 });
    }

    const { code, action } = await req.json() as { code: string; action: PvpAction };

    if (!code || !action || !action.type) {
      return NextResponse.json({ error: 'Parâmetros inválidos.' }, { status: 400 });
    }

    const battle = await db.pvpBattle.findUnique({ where: { code: code.toUpperCase() } });
    if (!battle) {
      return NextResponse.json({ error: 'Batalha não encontrada.' }, { status: 404 });
    }
    if (battle.status !== 'active') {
      return NextResponse.json({ error: 'Batalha não está ativa.' }, { status: 400 });
    }

    // Determina se o jogador é A ou B
    const isPlayerA = battle.playerAId === payload.userId;
    const isPlayerB = battle.playerBId === payload.userId;
    if (!isPlayerA && !isPlayerB) {
      return NextResponse.json({ error: 'Você não está nesta batalha.' }, { status: 403 });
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
        error: 'Tempo esgotado! Você perdeu por WO.',
      });
    }

    // Carrega skillDefs (necessário para resolver skills)
    const skillDefs: Record<string, PvpSkillDef> = battle.skillDefs ? JSON.parse(battle.skillDefs) : {};

    // Resolve o turno
    const result = resolveTurn(state, actor, action, skillDefs);

    if (!result.ok) {
      return NextResponse.json({ battleState: state, events: [], ok: false, error: result.error });
    }

    // Se a batalha terminou, resolve a aposta
    if (result.state.status === 'finished' && result.state.winner) {
      await resolveWager(battle, result.state.winner, isPlayerA ? 'A' : 'B', payload.userId);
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

// ===== Resolve a aposta: transfere gold do perdedor para o vencedor =====
// v0.40: Implementação simplificada — registra o resultado; o cliente aplica
// o gold localmente no save. Uma implementação completa transferiria gold
// entre contas via banco, mas isso requer sincronização de save online.
// Por ora, o cliente aplica +wager (vencedor) / -wager (perdedor) no save local.
async function resolveWager(battle: any, winner: 'A' | 'B', mySide: 'A' | 'B', userId: string): Promise<void> {
  // Apenas marca o resultado; o cliente lê winner/wager e aplica no save.
  // Futuro: transferir gold entre RancherUser via tabela de saldo.
  // Por ora, não há tabela de saldo de gold online separada do save.
  // O cliente aplica o resultado ao sincronizar o save.
}
