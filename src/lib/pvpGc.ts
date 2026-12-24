import { db } from '@/lib/db';

// =============================================================================
// pvpGc.ts — Garbage collection do lifecycle das sessões PvP (v0.44.4 — Bloco A)
// =============================================================================
// Sintomas que isto elimina:
//   - "sessões não finalizadas (lixo de registro) fazem falhar ao localizar
//     sessão" — o /active e o lobby voltam a ver apenas UMA sessão viva.
//   - Duplicatas: um jogador nunca fica com duas sessões waiting/active ao mesmo
//     tempo (era a causa da oscilação entre estados na 2ª luta seguida).
//
// Regras (executadas de forma barata em create/join/active/lobby):
//   1. waiting com mais de 30 min  → DELETADA (ninguém entrou; host sumiu).
//   2. active  com mais de 2 h      → finalizada como 'abandoned' (winner null —
//                                     nenhuma aposta é resolvida).
//   3. Duplicatas vivas do jogador → mantém SOMENTE a mais recente; as outras
//     waiting (criadas por ele) são deletadas, as outras active são abandoned.
// =============================================================================

const WAITING_TTL_MS = 30 * 60 * 1000;   // 30 min
const ACTIVE_TTL_MS = 2 * 60 * 60 * 1000; // 2 h

/** GC focado num usuário — chame nas rotas create/join/active. */
export async function gcPvpSessions(userId: string): Promise<void> {
  const now = Date.now();
  const staleWaiting = new Date(now - WAITING_TTL_MS);
  const staleActive = new Date(now - ACTIVE_TTL_MS);

  // 1. waiting antigas criadas pelo usuário → deleta
  await db.pvpBattle.deleteMany({
    where: { playerAId: userId, status: 'waiting', createdAt: { lt: staleWaiting } },
  });

  // 2. active antigas (host ou entrante) → abandoned (sem vencedor/aposta)
  await db.pvpBattle.updateMany({
    where: {
      OR: [{ playerAId: userId }, { playerBId: userId }],
      status: 'active',
      createdAt: { lt: staleActive },
    },
    data: { status: 'finished', winner: null, endReason: 'abandoned' },
  });

  // 3. Duplicatas vivas — mantém apenas a mais recente
  const alive = await db.pvpBattle.findMany({
    where: {
      OR: [{ playerAId: userId }, { playerBId: userId }],
      status: { in: ['waiting', 'active'] },
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true, status: true, playerAId: true },
  });
  for (let i = 1; i < alive.length; i++) {
    const dup = alive[i];
    if (dup.status === 'waiting') {
      // Só deleta se o duplicado é uma waiting DELE (host) — waiting de outro
      // host não existe (entrante muda status para active imediatamente no join).
      if (dup.playerAId === userId) {
        await db.pvpBattle.deleteMany({ where: { id: dup.id, status: 'waiting' } });
      }
    } else {
      await db.pvpBattle.updateMany({
        where: { id: dup.id, status: 'active' },
        data: { status: 'finished', winner: null, endReason: 'abandoned' },
      });
    }
  }
}

/** GC global (leve) — chame na rota lobby para limpar a lista pública. */
export async function gcPvpSessionsGlobal(): Promise<void> {
  const now = Date.now();
  const staleWaiting = new Date(now - WAITING_TTL_MS);
  const staleActive = new Date(now - ACTIVE_TTL_MS);

  await db.pvpBattle.deleteMany({
    where: { status: 'waiting', createdAt: { lt: staleWaiting } },
  });
  await db.pvpBattle.updateMany({
    where: { status: 'active', createdAt: { lt: staleActive } },
    data: { status: 'finished', winner: null, endReason: 'abandoned' },
  });
}
