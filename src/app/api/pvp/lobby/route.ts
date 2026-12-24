import { NextRequest,NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken,extractToken } from '@/lib/auth';
import { gcPvpSessionsGlobal } from '@/lib/pvpGc';

export const runtime = 'nodejs';

// GET /api/pvp/lobby — lista sessões abertas (status='waiting') para o lobby
// Retorna: { sessions: [{ code, hostName, wager, createdAt }] }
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

    // Busca sessões waiting (não criadas pelo próprio usuário)
    // v0.42: só sessões criadas nos últimos 30 min — evita lobby cheio de
    //   sessões abandonadas de dias atrás (lifecycle do servidor).
    // v0.44.4: GC global antes de listar (waiting >30min deletada, active >2h abandonada).
    await gcPvpSessionsGlobal();
    const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000);
    const sessions = await db.pvpBattle.findMany({
      where: {
        status: 'waiting',
        playerAId: { not: payload.userId },
        createdAt: { gte: thirtyMinAgo },
      },
      select: {
        code: true,
        playerAName: true,
        wager: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 20, // máximo 20 sessões no lobby
    });

    return NextResponse.json({
      sessions: sessions.map(s => ({
        code: s.code,
        hostName: s.playerAName,
        wager: s.wager,
        createdAt: s.createdAt.toISOString(),
      })),
    });
  } catch (e: any) {
    console.error('PvP lobby error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
