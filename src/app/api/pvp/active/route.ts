import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken, extractToken } from '@/lib/auth';
import { gcPvpSessions } from '@/lib/pvpGc';

export const runtime = 'nodejs';

// GET /api/pvp/active — v0.42: retorna a sessão AO VIVA do usuário (waiting ou active).
// Usado na retomada pós-refresh: o jogador que recarrega a página (ou volta ao jogo)
// descobre que ainda tem um duelo em andamento e retoma de onde parou.
// Retorna: { session: null } ou
//   { session: { code, status, isHost, opponentName, createdAt } }
// v0.46: sem wager — fim da aposta nos amistosos.
// v0.44.4 (Bloco A): GC ANTES da consulta — sessões velhas/duplicadas são limpas,
//   garantindo que sempre exista no máximo UMA sessão viva por jogador (o GC já
//   deleta waiting >30min e abandona active >2h; o filtro de 1h abaixo é só
//   mais uma proteção).
export async function GET(req: NextRequest) {
  try {
    const token = extractToken(req);
    if (!token) {
      return NextResponse.json({ error: 'Nao autenticado.' }, { status: 401 });
    }
    const payload = verifyToken(token);
    if (!payload) {
      return NextResponse.json({ error: 'Token invalido ou expirado.' }, { status: 401 });
    }

    // v0.44.4: garbage collection antes de localizar a sessão
    await gcPvpSessions(payload.userId);

    // Sessão mais recente em que o usuário é host (A) ou oponente (B) e que
    // ainda não terminou.
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const battles = await db.pvpBattle.findMany({
      where: {
        OR: [
          { playerAId: payload.userId },
          { playerBId: payload.userId },
        ],
        status: { in: ['waiting', 'active'] },
        createdAt: { gte: oneHourAgo },
      },
      orderBy: { createdAt: 'desc' },
      take: 1,
    });

    const battle = battles[0];
    if (!battle) {
      return NextResponse.json({ session: null });
    }

    const isHost = battle.playerAId === payload.userId;
    return NextResponse.json({
      session: {
        code: battle.code,
        status: battle.status,
        isHost,
        opponentName: isHost ? battle.playerBName : battle.playerAName,
        createdAt: battle.createdAt.toISOString(),
      },
    });
  } catch (e: any) {
    console.error('PvP active error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
