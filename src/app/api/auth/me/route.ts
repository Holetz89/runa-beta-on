import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken, extractToken } from '@/lib/auth';

export const runtime = 'nodejs';

// GET /api/auth/me — retorna usuário autenticado pelo header Authorization: Bearer <token>.
// Usado pelo AuthProvider no mount para restaurar sessão.
// Retorna também createdAt (para o perfil do usuário) consultando o banco.
export async function GET(req: NextRequest) {
  try {
    const token = extractToken(req);
    if (!token) {
      return NextResponse.json({ user: null });
    }
    const payload = verifyToken(token);
    if (!payload) {
      return NextResponse.json({ user: null });
    }
    // Busca createdAt no banco (o JWT só tem userId/username).
    const dbUser = await db.rancherUser.findUnique({
      where: { id: payload.userId },
      select: { id: true, username: true, createdAt: true },
    });
    if (!dbUser) {
      // Usuário deletado mas token ainda válido — trata como deslogado.
      return NextResponse.json({ user: null });
    }
    return NextResponse.json({
      user: {
        id: dbUser.id,
        username: dbUser.username,
        createdAt: dbUser.createdAt.toISOString(),
      },
    });
  } catch {
    return NextResponse.json({ user: null });
  }
}
