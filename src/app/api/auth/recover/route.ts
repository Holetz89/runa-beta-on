import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  hashPassword,
  verifyPassword,
  generateToken,
  validateUsername,
  validatePassword,
  validateBirthday,
  normalizeBirthday,
} from '@/lib/auth';

export const runtime = 'nodejs';

// POST /api/auth/recover
// Recuperação de senha validando username + data de aniversário.
// Body: { username, birthday (yyyy-mm-dd), newPassword }
// Se aniversário bater, redefine a senha e retorna token (auto-login).
export async function POST(req: NextRequest) {
  try {
    const { username, birthday, newPassword } = await req.json();

    const usernameErr = validateUsername(username || '');
    if (usernameErr) {
      return NextResponse.json({ error: usernameErr }, { status: 400 });
    }
    const birthdayErr = validateBirthday(birthday || '');
    if (birthdayErr) {
      return NextResponse.json({ error: birthdayErr }, { status: 400 });
    }
    const passwordErr = validatePassword(newPassword || '');
    if (passwordErr) {
      return NextResponse.json({ error: passwordErr }, { status: 400 });
    }

    const cleanUsername = (username as string).trim();
    const normalizedBirthday = normalizeBirthday(birthday);

    // Busca case-insensitive (consistente com login/register).
    const user = await db.rancherUser.findFirst({
      where: { username: { equals: cleanUsername, mode: 'insensitive' } },
    });
    if (!user) {
      // Mensagem genérica para não vazar existência.
      return NextResponse.json(
        { error: 'Usuário ou data de aniversário incorretos.' },
        { status: 401 },
      );
    }

    if (user.birthday !== normalizedBirthday) {
      return NextResponse.json(
        { error: 'Usuário ou data de aniversário incorretos.' },
        { status: 401 },
      );
    }

    // Anti-abuso: se a nova senha for idêntica à atual, bloqueia (evita no-op spam).
    if (verifyPassword(newPassword, user.passwordHash)) {
      return NextResponse.json(
        { error: 'A nova senha deve ser diferente da atual.' },
        { status: 400 },
      );
    }

    const newHash = hashPassword(newPassword);
    await db.rancherUser.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });

    const token = generateToken({ userId: user.id, username: user.username });
    return NextResponse.json({
      user: { id: user.id, username: user.username, createdAt: user.createdAt.toISOString() },
      token,
      message: 'Senha redefinida com sucesso.',
    });
  } catch (e: any) {
    console.error('Recover error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
