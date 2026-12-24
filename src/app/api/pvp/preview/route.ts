import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken, extractToken } from '@/lib/auth';
import { GUILD_RANKS, getRankForPR } from '@/components/game/guild';
import type { PvpMonsterSnapshot } from '@/lib/pvpBattleResolver';

export const runtime = 'nodejs';

// GET /api/pvp/preview?code=XXXXXX — dados da sessão para pré-visualização
// Retorna: { code, hostName, hostRankName, hostRankColor, hostRankIdx, monster }
// NÃO entra na sessão — apenas consulta. (v0.46: sem wager — fim da aposta)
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

    const { searchParams } = new URL(req.url);
    const code = searchParams.get('code');
    if (!code) {
      return NextResponse.json({ error: 'Codigo nao fornecido.' }, { status: 400 });
    }

    const battle = await db.pvpBattle.findUnique({ where: { code: code.toUpperCase() } });
    if (!battle) {
      return NextResponse.json({ error: 'Sessao nao encontrada.' }, { status: 404 });
    }
    if (battle.status !== 'waiting') {
      return NextResponse.json({ error: 'Sessao nao esta mais aguardando oponente.' }, { status: 400 });
    }
    if (battle.playerAId === payload.userId) {
      return NextResponse.json({ error: 'Voce nao pode entrar na propria sessao.' }, { status: 400 });
    }

    // Rank do host (estimado pelo save online — se disponível, usa PR salvo)
    // O snapshot do monstro tem os dados; o rank vem do save do host.
    // Por simplicidade, usa um rank estimado pela força do monstro (statPoints).
    let monster: PvpMonsterSnapshot | null = null;
    try {
      monster = JSON.parse(battle.monsterA);
    } catch { /* ignore */ }

    // Estima o rank do host pela força do monstro (statPoints):
    // < 200 = recruta/aprendiz, 200-400 = cacador, 400-550 = veterano, 550-700 = elite, > 700 = lenda
    let hostRankIdx = 0;
    if (monster) {
      const sp = monster.attack + monster.defense + monster.speed + monster.magic + Math.floor(monster.maxHp / 10);
      if (sp >= 700) hostRankIdx = 5;
      else if (sp >= 550) hostRankIdx = 4;
      else if (sp >= 400) hostRankIdx = 3;
      else if (sp >= 200) hostRankIdx = 2;
      else hostRankIdx = 0;
    }
    const hostRank = GUILD_RANKS[hostRankIdx];

    return NextResponse.json({
      code: battle.code,
      hostName: battle.playerAName,
      hostRankName: hostRank.name,
      hostRankColor: hostRank.color,
      hostRankIdx,
      monster,
    });
  } catch (e: any) {
    console.error('PvP preview error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
