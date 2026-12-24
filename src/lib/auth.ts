import { scryptSync,randomBytes,timingSafeEqual } from 'crypto';
import jwt from 'jsonwebtoken';
import type { NextRequest } from 'next/server';

// Sem JWT_SECRET o servidor recusa login em produção: um segredo padrão no código
// deixaria qualquer um forjar o token de outro jogador.
function getJwtSecret(): string {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET não configurado.');
  return 'dev-local';
}
const JWT_EXPIRES_IN = '30d';

// Chave do token no localStorage (cliente).
export const TOKEN_STORAGE_KEY = 'rr_token';

export interface AuthPayload {
  userId: string;
  username: string;
}

// ===== Hashing de senha (scrypt nativo do Node, sem libs externas) =====

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const hashBuf = Buffer.from(hash, 'hex');
  const testBuf = scryptSync(password, salt, 64);
  // timingSafeEqual previne timing attacks — comparação de tempo constante.
  if (hashBuf.length !== testBuf.length) return false;
  return timingSafeEqual(hashBuf, testBuf);
}

// ===== JWT =====

export function generateToken(payload: AuthPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: JWT_EXPIRES_IN } as jwt.SignOptions);
}

export function verifyToken(token: string): AuthPayload | null {
  const secret = getJwtSecret();
  try {
    const decoded = jwt.verify(token, secret) as AuthPayload;
    if (!decoded || !decoded.userId || !decoded.username) return null;
    return { userId: decoded.userId, username: decoded.username };
  } catch {
    return null;
  }
}

// ===== Extração de token de requisições (server-side) =====
// Lê do header Authorization: Bearer <token> (evita problemas de SameSite/cookie em iframes).

export function extractToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return null;
  return match[1].trim();
}

// ===== Validação de inputs =====

export function validateUsername(username: string): string | null {
  if (!username || typeof username !== 'string') return 'Usuário é obrigatório.';
  const trimmed = username.trim();
  if (trimmed.length < 3) return 'Usuário deve ter ao menos 3 caracteres.';
  if (trimmed.length > 20) return 'Usuário deve ter no máximo 20 caracteres.';
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return 'Usuário deve conter apenas letras, números, _ ou -.';
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password || typeof password !== 'string') return 'Senha é obrigatória.';
  if (password.length < 6) return 'Senha deve ter ao menos 6 caracteres.';
  if (password.length > 100) return 'Senha muito longa.';
  return null;
}

// ===== Aniversário (recuperação de senha) =====
// Formato esperado: yyyy-mm-dd (input type="date").
// Valida data real e idade mínima razoável (não exige maioridade — é só anti-spam).

export function validateBirthday(birthday: string): string | null {
  if (!birthday || typeof birthday !== 'string') return 'Data de aniversário é obrigatória.';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday.trim());
  if (!match) return 'Use o formato AAAA-MM-DD.';
  const [, y, m, d] = match;
  const year = parseInt(y, 10);
  const month = parseInt(m, 10);
  const day = parseInt(d, 10);
  const date = new Date(year, month - 1, day);
  if (
    isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return 'Data inválida.';
  }
  const now = new Date();
  if (date > now) return 'Data não pode estar no futuro.';
  // Não impede maiores de 120 anos — apenas sanity check.
  const minYear = now.getFullYear() - 120;
  if (year < minYear) return 'Data muito antiga.';
  return null;
}

// Normaliza para armazenar (remove espaços, garante formato).
export function normalizeBirthday(birthday: string): string {
  return birthday.trim();
}
