import { NextRequest,NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken,extractToken } from '@/lib/auth';
import { createPvpBattleState,type PvpMonsterSnapshot } from '@/lib/pvpBattleResolver';
import { gcPvpSessions } from '@/lib/pvpGc';

export const runtime = 'nodejs';

// POST /api/pvp/join — entra em uma sessão de amistoso
// Body: { code: string, monster: PvpMonsterSnapshot, skillDefs?: Record<string, PvpSkillDef> }
// Retorna: { battleId, battleState }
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

    const { code, monster, skillDefs } = await req.json();

    if (!code || code.length < 4) {
      return NextResponse.json({ error: 'Código de sessão inválido.' }, { status: 400 });
    }
    if (!monster || !monster.name || !monster.element) {
      return NextResponse.json({ error: 'Snapshot do monstro inválido.' }, { status: 400 });
    }

    const battle = await db.pvpBattle.findUnique({ where: { code: code.toUpperCase() } });
    if (!battle) {
      return NextResponse.json({ error: 'Sessão não encontrada.' }, { status: 404 });
    }
    if (battle.status !== 'waiting') {
      return NextResponse.json({ error: 'Sessão não está aguardando oponente.' }, { status: 400 });
    }
    if (battle.playerAId === payload.userId) {
      return NextResponse.json({ error: 'Você não pode entrar na própria sessão.' }, { status: 400 });
    }

    // v0.44.4 (Bloco A): GC do ENTRANTE antes de ingressar — sessões waiting
    //   antigas dele são deletadas; nunca fica com duas vivas.
    await gcPvpSessions(payload.userId);

    // Cria o estado inicial de batalha
    const monsterA: PvpMonsterSnapshot = JSON.parse(battle.monsterA);
    const monsterB: PvpMonsterSnapshot = monster;
    const battleState = createPvpBattleState(monsterA, monsterB);

    // v0.45 (fix PVP "Skill invalida."): MERGE das skillDefs do entrante por
    //   cima das já persistidas do host. Antes o join NUNCA aceitava defs do
    //   jogador B — toda skill dele era rejeitada pelo resolveTurn com
    //   "Skill invalida.". Validação defensiva: só mergeia objetos simples;
    //   payload inválido é ignorado graciosamente e NUNCA sobrescreve as
    //   defs existentes do host (spread preserva as chaves antigas).
    let mergedSkillDefs: Record<string, unknown> = {};
    try {
      if (battle.skillDefs) {
        const parsed = JSON.parse(battle.skillDefs);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          mergedSkillDefs = parsed as Record<string, unknown>;
        }
      }
    } catch {
      // JSON legado corrompido — recomeça o mapa do zero
    }
    if (skillDefs && typeof skillDefs === 'object' && !Array.isArray(skillDefs)) {
      mergedSkillDefs = { ...skillDefs, ...mergedSkillDefs };
    }

    const updated = await db.pvpBattle.update({
      where: { id: battle.id },
      data: {
        status: 'active',
        playerBId: payload.userId,
        playerBName: payload.username,
        monsterB: JSON.stringify(monster),
        skillDefs: JSON.stringify(mergedSkillDefs),
        battleState: JSON.stringify(battleState),
      },
    });

    return NextResponse.json({
      battleId: updated.id,
      battleState,
      wager: updated.wager,
    });
  } catch (e: any) {
    console.error('PvP join error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
