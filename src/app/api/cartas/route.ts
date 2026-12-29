import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { db } from '@/lib/db';
import { extractToken, verifyToken } from '@/lib/auth';
import { montarCarta } from '@/components/game/openCard';
import type { Monster } from '@/components/game/types';

// Deixa o jogo de cartas ver os monstros de um jogador. Só leitura: nada aqui grava no banco.
//
// POST  chamado por public/conectar.html, com o login do Runa. Devolve um "passe" de 30 dias.
// GET   chamado pelo jogo de cartas, com o passe. Devolve o monstro ativo, os do CRYO e os que morreram.
//
// O passe não tem userId nem username, então verifyToken o recusa: ele não abre o save nem o PVP.

export const runtime = 'nodejs';

/** Único site de fora que pode ler as cartas. */
const JOGO_DE_CARTAS = 'https://runa-deck.vercel.app';
const PUBLICO = 'cartas';

const segredo = process.env.JWT_SECRET;
const cabecalhos = {
  'Access-Control-Allow-Origin': JOGO_DE_CARTAS,
  'Access-Control-Allow-Methods': 'GET',
  'Access-Control-Allow-Headers': 'Authorization',
  'Cache-Control': 'no-store',
  Vary: 'Origin',
};
const erro = (status: number, error: string) => NextResponse.json({ error }, { status, headers: cabecalhos });

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cabecalhos });
}

export async function POST(req: NextRequest) {
  if (!segredo) return erro(503, 'Falta configurar JWT_SECRET na Vercel.');
  const token = extractToken(req);
  const login = token && verifyToken(token);
  if (!login) return erro(401, 'Entre na sua conta do Runa Rancher primeiro.');
  const passe = jwt.sign({}, segredo, { subject: login.userId, audience: PUBLICO, expiresIn: '30d' });
  return NextResponse.json({ passe }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(req: NextRequest) {
  if (!segredo) return erro(503, 'Falta configurar JWT_SECRET na Vercel.');
  const jogador = lerPasse(extractToken(req), segredo);
  if (!jogador) return erro(401, 'Passe inválido ou vencido. Conecte de novo.');
  try {
    const conta = await db.rancherUser.findUnique({
      where: { id: jogador },
      select: { username: true, saves: { select: { data: true, updatedAt: true }, take: 1 } },
    });
    if (!conta) return erro(404, 'Esta conta não existe mais.');
    const [save] = conta.saves;
    const dados = save ? JSON.parse(save.data) : {};
    const dia = Number(dados.day) || 1;
    return NextResponse.json({
      jogador: conta.username,
      salvoEm: save?.updatedAt ?? null, // null: ainda não salvou online
      dia,
      ativo: paraCarta(dados.monster, dia),
      cryo: (Array.isArray(dados.freezer) ? dados.freezer : []).map((m: Monster) => paraCarta(m, dia)).filter(Boolean),
      mortos: Array.isArray(dados.mortos) ? dados.mortos : [], // vazio até instalar a parte 3
    }, { headers: cabecalhos });
  } catch (e) {
    console.error('Cartas error:', e);
    return erro(500, 'Erro interno do servidor.');
  }
}

function lerPasse(token: string | null, chave: string): string | null {
  if (!token) return null;
  try {
    const { sub } = jwt.verify(token, chave, { audience: PUBLICO }) as jwt.JwtPayload;
    return sub ?? null;
  } catch {
    return null;
  }
}

/** `id` é a seed, que acompanha o monstro a vida toda: a carta evolui, o id não muda. */
function paraCarta(m: Monster | null | undefined, dia: number) {
  if (!m) return null;
  try {
    return { id: m.seed, ...montarCarta(m, dia) };
  } catch {
    return null; // monstro com dados quebrados no save não derruba os outros
  }
}
