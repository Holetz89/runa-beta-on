'use client';

import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { TOKEN_STORAGE_KEY } from './auth';

export interface AuthUser {
  id: string;
  username: string;
  createdAt?: string; // ISO date da criação da conta (para o perfil)
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  register: (
    username: string,
    password: string,
    birthday: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  recover: (
    username: string,
    birthday: string,
    newPassword: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<{ ok: boolean; error?: string }>;
  checkAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// ===== Helpers de token (localStorage) =====

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function setToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch { /* noop */ }
}

function removeToken(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch { /* noop */ }
}

// Helper para fazer fetch autenticado (inclui header Authorization se houver token).
function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return fetch(url, { ...options, headers });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const checkAuth = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await authFetch('/api/auth/me', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          setUser({
            id: data.user.id,
            username: data.user.username,
            createdAt: data.user.createdAt,
          });
        } else {
          // Token inválido — remove do localStorage.
          removeToken();
          setUser(null);
        }
      } else {
        removeToken();
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Falha ao entrar.' };
      }
      // Armazena token no localStorage para usar em todas as requisições futuras.
      if (data.token) setToken(data.token);
      setUser({ id: data.user.id, username: data.user.username, createdAt: data.user.createdAt });
      return { ok: true };
    } catch {
      return { ok: false, error: 'Erro de conexão.' };
    }
  }, []);

  const register = useCallback(
    async (username: string, password: string, birthday: string) => {
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, birthday }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Falha ao registrar.' };
        }
        if (data.token) setToken(data.token);
        setUser({ id: data.user.id, username: data.user.username, createdAt: data.user.createdAt });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Erro de conexão.' };
      }
    },
    [],
  );

  const recover = useCallback(
    async (username: string, birthday: string, newPassword: string) => {
      try {
        const res = await fetch('/api/auth/recover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, birthday, newPassword }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Falha na recuperação.' };
        }
        // Recuperação retorna token — armazena e faz login automático.
        if (data.token) setToken(data.token);
        setUser({ id: data.user.id, username: data.user.username, createdAt: data.user.createdAt });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Erro de conexão.' };
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    removeToken();
    setUser(null);
  }, []);

  // deleteAccount — LGPD: direito de exclusão. Apaga conta + saves do servidor.
  // Após deletar, limpa token e state local.
  const deleteAccount = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/account', { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data.error || 'Falha ao excluir conta.' };
      }
      removeToken();
      setUser(null);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Erro de conexão.' };
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, recover, logout, deleteAccount, checkAuth }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}

// Exporta authFetch para uso em componentes que precisam de requisições autenticadas
// (ex: downloadOnlineSave, onSaveOnline no RunaRancher).
export { authFetch };
