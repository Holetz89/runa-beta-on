import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken, extractToken } from '@/lib/auth';
import type { PvpBattleState } from '@/lib/pvpBattleResolver';

export const runtime = 'nodejs';

// POST /api/pvp/cancel — cancela uma sessão de amistoso (apenas se status='waiting')
// Body: { code: string }
// Retorna: { success: true }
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

    const { code } = await req.json();
    if (!code) {
      return NextResponse.json({ error: 'Codigo nao fornecido.' }, { status: 400 });
    }

    const battle = await db.pvpBattle.findUnique({ where: { code: code.toUpperCase() } });
    if (!battle) {
      return NextResponse.json({ error: 'Batalha nao encontrada.' }, { status: 404 });
    }
    if (battle.playerAId !== payload.userId && battle.playerBId !== payload.userId) {
      return NextResponse.json({ error: 'Voce nao esta nesta batalha.' }, { status: 403 });
    }
    if (battle.status === 'active') {
      // Se a batalha já começou, cancelar = desistir (perde a aposta)
      const winner = battle.playerAId === payload.userId ? 'B' : 'A';
      const desisterName = battle.playerAId === payload.userId ? battle.playerAName : battle.playerBName;
      // v0.45 (fix PVP "toda acao deve ser registrada para ambos os jogadores"):
      //   a desistência agora também é gravada no battleState (antes só as
      //   colunas da linha mudavam — o battleState ficava 'active' para sempre
      //   e o oponente só descobria via WO por timeout, ~5 min depois, sem
      //   nenhuma mensagem no log). Log versionado + lastEvents limpo para o
      //   cliente não replayar eventos do turno anterior.
      let state: PvpBattleState | null = null;
      try {
        state = battle.battleState ? JSON.parse(battle.battleState) : null;
      } catch {
        state = null; // JSON legado corrompido — grava apenas as colunas
      }
      const stateData = state
        ? (() => {
            state.status = 'finished';
            state.winner = winner;
            state.endReason = 'flee';
            state.log.push({
              turn: state.turnNumber,
              actor: 'system',
              msg: `${desisterName} desistiu da batalha! Vitoria por WO.`,
              color: '#e74c3c',
            });
            state.logVersion = (state.logVersion ?? 0) + 1;
            state.lastEvents = [];
            return { battleState: JSON.stringify(state) };
          })()
        : {};
      await db.pvpBattle.update({
        where: { id: battle.id },
        data: { status: 'finished', winner, endReason: 'flee', ...stateData },
      });
      return NextResponse.json({ success: true, winner });
    }
    if (battle.status === 'waiting') {
      // Se ainda aguardando, apenas deleta
      await db.pvpBattle.delete({ where: { id: battle.id } });
      return NextResponse.json({ success: true });
    }
    // Já finalizada — apenas retorna
    return NextResponse.json({ success: true, alreadyFinished: true });
  } catch (e: any) {
    console.error('PvP cancel error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
