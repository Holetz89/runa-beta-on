import { NextRequest,NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken,extractToken } from '@/lib/auth';
import { checkTimeout,type PvpBattleState } from '@/lib/pvpBattleResolver';

export const runtime = 'nodejs';

// GET /api/pvp/state?code=XXXXXX — retorna o estado atual da batalha (para polling)
// Retorna: { battleState, status, winner, endReason, isMyTurn, wager, opponentName }
export async function GET(req: NextRequest) {
  try {
    const token = extractToken(req);
    if (!token) {
      return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
    }
    const payload = verifyToken(token);
    if (!payload) {
      return NextResponse.json({ error: 'Token inválido ou expirado.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const code = searchParams.get('code');
    if (!code) {
      return NextResponse.json({ error: 'Código não fornecido.' }, { status: 400 });
    }

    const battle = await db.pvpBattle.findUnique({ where: { code: code.toUpperCase() } });
    if (!battle) {
      return NextResponse.json({ error: 'Batalha não encontrada.' }, { status: 404 });
    }

    const isPlayerA = battle.playerAId === payload.userId;
    const isPlayerB = battle.playerBId === payload.userId;
    if (!isPlayerA && !isPlayerB) {
      return NextResponse.json({ error: 'Você não está nesta batalha.' }, { status: 403 });
    }
    const mySide = isPlayerA ? 'A' : 'B';

    let battleState: PvpBattleState | null = battle.battleState ? JSON.parse(battle.battleState) : null;

    // v0.40: Verifica timeout (aplica se passou de 5 min)
    if (battleState && battleState.status === 'active') {
      const timeout = checkTimeout(battleState);
      if (timeout.timedOut && timeout.winner) {
        battleState.status = 'finished';
        battleState.winner = timeout.winner;
        battleState.endReason = 'timeout';
        battleState.log.push({
          turn: battleState.turnNumber,
          actor: 'system',
          msg: `Tempo esgotado! ${timeout.winner === 'A' ? battle.playerAName : battle.playerBName} venceu por WO.`,
          color: '#e74c3c',
        });
        // v0.45 (fix PVP "Perdedor nao ve as acoes finais"): o WO acrescenta
        //   entrada ao log — bumpe logVersion para o gate de sincronização do
        //   cliente entregar a mensagem, e LIMPE lastEvents para não replayar
        //   eventos visuais do turno anterior.
        battleState.logVersion = (battleState.logVersion ?? 0) + 1;
        battleState.lastEvents = [];
        await db.pvpBattle.update({
          where: { id: battle.id },
          data: {
            status: 'finished',
            winner: timeout.winner,
            endReason: 'timeout',
            battleState: JSON.stringify(battleState),
          },
        });
      }
    }

    const isMyTurn = battleState ? (battleState.turn === mySide && battleState.status === 'active') : false;
    const opponentName = isPlayerA ? battle.playerBName : battle.playerAName;

    return NextResponse.json({
      battleState,
      status: battle.status,
      winner: battle.winner,
      endReason: battle.endReason,
      isMyTurn,
      wager: battle.wager,
      opponentName: opponentName || null,
      mySide,
    });
  } catch (e: any) {
    console.error('PvP state error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
