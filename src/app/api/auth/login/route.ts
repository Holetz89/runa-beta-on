import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  verifyPassword,
  generateToken,
  validateUsername,
  validatePassword,
} from '@/lib/auth';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const { username, password } = await req.json();

    const usernameErr = validateUsername(username || '');
    if (usernameErr) {
      return NextResponse.json({ error: usernameErr }, { status: 400 });
    }
    const passwordErr = validatePassword(password || '');
    if (passwordErr) {
      return NextResponse.json({ error: passwordErr }, { status: 400 });
    }

    const cleanUsername = (username as string).trim();
    // Busca case-insensitive: "Neon", "neon", "NEON" encontram o mesmo usuário.
    const user = await db.rancherUser.findFirst({
      where: { username: { equals: cleanUsername, mode: 'insensitive' } },
    });
    if (!user) {
      // Mensagem genérica para não vazar quais usuários existem.
      return NextResponse.json({ error: 'Usuário ou senha incorretos.' }, { status: 401 });
    }

    if (!verifyPassword(password, user.passwordHash)) {
      return NextResponse.json({ error: 'Usuário ou senha incorretos.' }, { status: 401 });
    }

    const token = generateToken({ userId: user.id, username: user.username });

    return NextResponse.json({
      user: { id: user.id, username: user.username, createdAt: user.createdAt.toISOString() },
      token,
    });
  } catch (e: any) {
    console.error('Login error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
