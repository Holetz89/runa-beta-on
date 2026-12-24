import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  hashPassword,
  generateToken,
  validateUsername,
  validatePassword,
  validateBirthday,
  normalizeBirthday,
} from '@/lib/auth';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const { username, password, birthday } = await req.json();

    // Validação de inputs
    const usernameErr = validateUsername(username || '');
    if (usernameErr) {
      return NextResponse.json({ error: usernameErr }, { status: 400 });
    }
    const passwordErr = validatePassword(password || '');
    if (passwordErr) {
      return NextResponse.json({ error: passwordErr }, { status: 400 });
    }
    const birthdayErr = validateBirthday(birthday || '');
    if (birthdayErr) {
      return NextResponse.json({ error: birthdayErr }, { status: 400 });
    }

    const cleanUsername = (username as string).trim();

    // Verifica se já existe (case-insensitive): "Neon", "neon", "NEON" são o mesmo usuário.
    // PostgreSQL suporta mode:'insensitive' em findFirst.
    const existing = await db.rancherUser.findFirst({
      where: { username: { equals: cleanUsername, mode: 'insensitive' } },
    });
    if (existing) {
      // Informa qual o formato já cadastrado para o usuário entender.
      return NextResponse.json(
        { error: `Usuário já existe (cadastrado como "${existing.username}").` },
        { status: 409 },
      );
    }

    const passwordHash = hashPassword(password);
    const user = await db.rancherUser.create({
      data: {
        username: cleanUsername,
        passwordHash,
        birthday: normalizeBirthday(birthday),
      },
    });

    const token = generateToken({ userId: user.id, username: user.username });

    // Retorna token no body — cliente armazena em localStorage e envia via header Authorization.
    return NextResponse.json({
      user: { id: user.id, username: user.username, createdAt: user.createdAt.toISOString() },
      token,
    });
  } catch (e: any) {
    console.error('Register error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
