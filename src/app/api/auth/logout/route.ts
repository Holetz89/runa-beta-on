import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

// POST /api/auth/logout — não precisa fazer nada no servidor pois o token está no localStorage.
// O cliente remove o token. Mantemos a rota para compatibilidade futura (ex: blacklist de tokens).
export async function POST() {
  return NextResponse.json({ ok: true });
}
