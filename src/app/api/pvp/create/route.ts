import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken, extractToken } from '@/lib/auth';
import { gcPvpSessions } from '@/lib/pvpGc';

export const runtime = 'nodejs';

// POST /api/pvp/create — cria uma sessão de amistoso
// Body: { monster: PvpMonsterSnapshot, skillDefs: Record<string, PvpSkillDef> }
// Retorna: { code, battleId }
// v0.46: fim da aposta — o campo wager foi removido do schema e do payload.
// v0.44.4 (Bloco A): GC antes de criar — o jogador nunca acumula sessões
//   waiting/active antigas (era a causa do lixo que quebrava a localização de
//   sessão e da oscilação entre estados na 2ª luta seguida).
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

    const { monster, skillDefs } = await req.json();

    if (!monster || !monster.name || !monster.element) {
      return NextResponse.json({ error: 'Snapshot do monstro invalido.' }, { status: 400 });
    }

    // v0.44.4: limpa sessões velhas/duplicadas do jogador ANTES de criar
    await gcPvpSessions(payload.userId);

    // Gera código único de 6 chars (com retry real contra colisão de unique)
    let battle: { id: string; code: string } | null = null;
    for (let attempt = 0; attempt < 50 && !battle; attempt++) {
      const code = Math.random().toString(36).substring(2, 8).toUpperCase();
      try {
        battle = await db.pvpBattle.create({
          data: {
            code,
            status: 'waiting',
            playerAId: payload.userId,
            playerAName: payload.username,
            monsterA: JSON.stringify(monster),
            skillDefs: JSON.stringify(skillDefs || {}),
          },
        });
      } catch (e: any) {
        // Colisão de código único → tenta de novo (P2002)
        if (e?.code !== 'P2002') throw e;
      }
    }
    if (!battle) {
      return NextResponse.json({ error: 'Nao foi possivel gerar um codigo unico. Tente de novo.' }, { status: 500 });
    }

    return NextResponse.json({ code: battle.code, battleId: battle.id });
  } catch (e: any) {
    console.error('PvP create error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
