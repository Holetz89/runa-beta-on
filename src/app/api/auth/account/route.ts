import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken, extractToken } from '@/lib/auth';

export const runtime = 'nodejs';

// DELETE /api/auth/account — apaga a conta do usuário e todos os seus saves.
// Atende ao direito de exclusão (LGPD Art. 18).
// O cascade onDelete no schema já remove os RancherSave automaticamente.
export async function DELETE(req: NextRequest) {
  try {
    const token = extractToken(req);
    if (!token) {
      return NextResponse.json({ error: 'Nao autenticado.' }, { status: 401 });
    }
    const payload = verifyToken(token);
    if (!payload) {
      return NextResponse.json({ error: 'Token invalido ou expirado.' }, { status: 401 });
    }
    // Deleta o usuário — cascade remove os saves associados.
    await db.rancherUser.delete({ where: { id: payload.userId } });
    return NextResponse.json({ ok: true, message: 'Conta e dados excluidos com sucesso.' });
  } catch (e: any) {
    // Se o usuário já não existe (ex: double-delete), considera sucesso.
    if (e?.code === 'P2025') {
      return NextResponse.json({ ok: true, message: 'Conta ja nao existe.' });
    }
    console.error('Delete account error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
