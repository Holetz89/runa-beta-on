import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyToken, extractToken } from '@/lib/auth';

export const runtime = 'nodejs';

// GET /api/save/sync — baixa o save online do usuário autenticado.
// Auth via header Authorization: Bearer <token> (evita problemas de SameSite/cookie em iframes).
// Retorna: { username, save: { data, version, updatedAt } | null }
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

    const save = await db.rancherSave.findUnique({
      where: { userId: payload.userId },
    });

    return NextResponse.json({
      username: payload.username,
      save: save ? { data: save.data, version: save.version, updatedAt: save.updatedAt } : null,
    });
  } catch (e: any) {
    console.error('Get save error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}

// POST /api/save/sync — faz upload do save online (upsert).
// Body: { data: SaveSlotData, version: number }
// Retorna: { success: true, updatedAt }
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

    const { data, version } = await req.json();

    if (!data) {
      return NextResponse.json({ error: 'Dados do save sao obrigatorios.' }, { status: 400 });
    }

    // Upsert: cria se não existe, atualiza se existe
    const save = await db.rancherSave.upsert({
      where: { userId: payload.userId },
      create: {
        userId: payload.userId,
        data: JSON.stringify(data),
        version: version || 1,
      },
      update: {
        data: JSON.stringify(data),
        version: version || 1,
      },
    });

    return NextResponse.json({
      success: true,
      updatedAt: save.updatedAt,
    });
  } catch (e: any) {
    console.error('Sync save error:', e);
    return NextResponse.json({ error: 'Erro interno do servidor.' }, { status: 500 });
  }
}
