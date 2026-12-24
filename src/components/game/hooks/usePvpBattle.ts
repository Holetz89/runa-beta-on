'use client';

// =============================================================================
// usePvpBattle — hook React para batalhas PvP (amistosos)
// =============================================================================
// Gerencia:
//   - Criação/entrada em sessões via API
//   - Polling de estado a cada 2.5s (quando não é meu turno)
//   - Envio de ações (attack/magic/skill/defend/flee) via API
//   - Detecção de fim de batalha (KO/flee/timeout)
//   - Aplicação de aposta no save local
// =============================================================================

import { useState,useEffect,useRef,useCallback } from 'react';
import { authFetch } from '@/lib/auth-context';
import { createPvpSkillDefs } from '../pvpSkillDefs';
import type {
  PvpBattleState,
  PvpAction,
  PvpMonsterSnapshot,
  PvpSkillDef,
} from '@/lib/pvpBattleResolver';

export interface PvpSession {
  code: string;
  isHost: boolean; // true = criador (A), false = oponente (B)
  state: PvpBattleState | null;
  isMyTurn: boolean;
  opponentName: string | null;
  wager: number;
  status: 'waiting' | 'active' | 'finished';
  winner: 'A' | 'B' | null;
  endReason: string | null;
}

export interface PvpLobbySession {
  code: string;
  hostName: string;
  wager: number;
  createdAt: string;
}

export interface UsePvpBattleResult {
  session: PvpSession | null;
  loading: boolean;
  error: string | null;
  lobby: PvpLobbySession[];
  fetchLobby: () => Promise<void>;
  createSession: (monster: PvpMonsterSnapshot, skillDefs: Record<string, PvpSkillDef>, wager: number) => Promise<{ ok: boolean; error?: string }>;
  joinSession: (code: string, monster: PvpMonsterSnapshot) => Promise<{ ok: boolean; error?: string }>;
  sendAction: (action: PvpAction) => Promise<{ ok: boolean; error?: string }>;
  cancelSession: () => Promise<{ ok: boolean; error?: string }>;
  // v0.42: retoma a sessão ao vivo do servidor (waiting/active) — usado no mount
  //   do RunaRancher para reconectar o jogador após refresh/navegação.
  resumeSession: () => Promise<PvpResumeInfo | null>;
  clearError: () => void;
}

// v0.42: persistência local da sessão — sobrevive a refresh. A fonte da verdade
//   é o SERVIDOR (/api/pvp/active); o localStorage é só um hint para UX instantânea.
const PVP_LS_KEY = 'rr_pvp_session';

// v0.42: dados devolvidos por resumeSession (o chamador decide o UX da retomada).
export interface PvpResumeInfo {
  code: string;
  status: 'waiting' | 'active';
  isHost: boolean;
  wager: number;
  opponentName: string | null;
}

function saveSessionHint(code: string, isHost: boolean): void {
  try {
    localStorage.setItem(PVP_LS_KEY, JSON.stringify({ code, isHost }));
  } catch { /* ignore */ }
}

function clearSessionHint(): void {
  try {
    localStorage.removeItem(PVP_LS_KEY);
  } catch { /* ignore */ }
}

export function usePvpBattle(): UsePvpBattleResult {
  const [session, setSession] = useState<PvpSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lobby, setLobby] = useState<PvpLobbySession[]>([]);
  const pollingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionCodeRef = useRef<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  // v0.42: clearSession — limpa estado local + hint do localStorage + polling.
  const clearSession = useCallback(() => {
    if (pollingRef.current) {
      clearTimeout(pollingRef.current);
      pollingRef.current = null;
    }
    sessionCodeRef.current = null;
    clearSessionHint();
    setSession(null);
  }, []);

  // v0.40.6: fetchLobby — busca sessões abertas para o lobby
  const fetchLobby = useCallback(async () => {
    try {
      const res = await authFetch('/api/pvp/lobby');
      if (!res.ok) return;
      const data = await res.json();
      setLobby(data.sessions || []);
    } catch {
      // Erro silencioso — lobby é opcional
    }
  }, []);

  // ===== v0.44.4 (Bloco A): Polling — UMA única chain, sempre viva =====
  // O pollState é o ÚNICO dono do agendamento: ao fim de cada ciclo ele agenda
  // o próximo (exceto quando a batalha termina). O useEffect abaixo dá apenas
  // o KICK inicial quando uma sessão viva aparece sem polling ativo. Antes,
  // o efeito re-agendava/cancelava a cada setSession — várias chains concorrendo
  // faziam o estado oscilar entre a sessão atual e a anterior.
  const pollState = useCallback(async () => {
    if (!sessionCodeRef.current) return;
    let scheduleNext = true;
    try {
      const res = await authFetch(`/api/pvp/state?code=${sessionCodeRef.current}`);
      if (res.ok) {
        const data = await res.json();
        setSession((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            state: data.battleState,
            isMyTurn: data.isMyTurn,
            status: data.status,
            winner: data.winner,
            endReason: data.endReason,
            opponentName: data.opponentName ?? prev.opponentName,
            wager: data.wager ?? prev.wager,
          };
        });
        // Batalha terminou: para o polling e libera o slot. A session FICA com o
        // resultado (finished/winner) para o efeito de aposta do RunaRancher —
        // a próxima create/join a sobrescreve.
        if (data.status === 'finished') {
          scheduleNext = false;
          sessionCodeRef.current = null;
          clearSessionHint();
          if (pollingRef.current) {
            clearTimeout(pollingRef.current);
            pollingRef.current = null;
          }
        }
      } else if (res.status === 404) {
        // Sessão sumiu do servidor (cancelada por GC) — encerra o polling
        scheduleNext = false;
        sessionCodeRef.current = null;
        clearSessionHint();
        if (pollingRef.current) {
          clearTimeout(pollingRef.current);
          pollingRef.current = null;
        }
        setSession((prev) => prev && prev.status !== 'finished'
          ? { ...prev, status: 'finished', winner: null, endReason: 'abandoned' }
          : prev);
      }
    } catch {
      // Erro de rede — continua tentando
    }
    if (scheduleNext && sessionCodeRef.current) {
      pollingRef.current = setTimeout(pollState, 2500);
    }
  }, [clearSessionHint]);

  // v0.44.7: KICK apenas — se há sessão viva e nenhum polling ativo, liga o
  //   primeiro ciclo. SEM cleanup (o pollState controla a própria vida).
  useEffect(() => {
    if (session && (session.status === 'active' || session.status === 'waiting') && !pollingRef.current) {
      pollingRef.current = setTimeout(pollState, 1000);
    }
  }, [session, pollState]);

  // v0.44.7: kickPolling — SEMPRE troca o polling por um novo ciclo único.
  //   Antes, create/join sobrescreviam pollingRef sem clearTimeout — se uma
  //   chain antiga ainda estivesse viva, duas chains concorrentes faziam o
  //   estado oscilar (a antiga lia sessionCodeRef.current já atualizado).
  //   (Declarado APÓS pollState — o corpo e as deps referenciam o callback.)
  const kickPolling = useCallback((delayMs: number) => {
    if (pollingRef.current) {
      clearTimeout(pollingRef.current);
      pollingRef.current = null;
    }
    pollingRef.current = setTimeout(pollState, delayMs);
  }, [pollState]);

  // v0.42: resumeSession — consulta /api/pvp/active e reconecta à sessão ao vivo.
  //   Cobre: refresh no meio da batalha, modal fechado enquanto waiting, volta ao
  //   jogo dias depois (a sessão expira sozinha após 1h no servidor).
  //   Retorna os dados da sessão resumida (ou null) para o chamador decidir o UX.
  const resumeSession = useCallback(async (): Promise<PvpResumeInfo | null> => {
    try {
      const res = await authFetch('/api/pvp/active');
      if (!res.ok) return null; // não autenticado / erro — segue sem sessão
      const data = await res.json();
      if (!data.session || !data.session.code) {
        // Nada ao vivo — garante que o hint antigo não vire fantasma
        clearSessionHint();
        return null;
      }
      const s = data.session;
      if (sessionCodeRef.current === s.code) return null; // já conectado a esta sessão
      sessionCodeRef.current = s.code;
      saveSessionHint(s.code, s.isHost);
      setSession({
        code: s.code,
        isHost: s.isHost,
        state: null, // preenchido pelo primeiro poll
        isMyTurn: false,
        opponentName: s.opponentName ?? null,
        wager: s.wager ?? 0,
        status: s.status,
        winner: null,
        endReason: null,
      });
      // Conecta o polling (waiting: detecta entrada do oponente; active: turnos).
      // v0.44.7: kickPolling garante chain única mesmo se existir ciclo antigo.
      kickPolling(1000);
      return {
        code: s.code,
        status: s.status,
        isHost: s.isHost,
        wager: s.wager ?? 0,
        opponentName: s.opponentName ?? null,
      };
    } catch {
      // Erro de rede — sem sessão retomada (jogador offline pode jogar solo)
      return null;
    }
  }, [pollState, kickPolling]);

  // ===== Criar sessão =====
  const createSession = useCallback(async (
    monster: PvpMonsterSnapshot,
    skillDefs: Record<string, PvpSkillDef>,
    wager: number,
  ): Promise<{ ok: boolean; error?: string }> => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/pvp/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ monster, skillDefs, wager }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erro ao criar sessão.');
        return { ok: false, error: data.error };
      }
      sessionCodeRef.current = data.code;
      saveSessionHint(data.code, true);
      // (kickPolling abaixo — depois de setSession)
      setSession({
        code: data.code,
        isHost: true,
        state: null,
        isMyTurn: false,
        opponentName: null,
        wager,
        status: 'waiting',
        winner: null,
        endReason: null,
      });
      // Inicia polling para detectar quando o oponente entra (chain única)
      kickPolling(2500);
      return { ok: true };
    } catch (e: any) {
      setError('Erro de conexão.');
      return { ok: false, error: 'Erro de conexão.' };
    } finally {
      setLoading(false);
    }
  }, [pollState, kickPolling]);

  // ===== Entrar em sessão =====
  const joinSession = useCallback(async (
    code: string,
    monster: PvpMonsterSnapshot,
  ): Promise<{ ok: boolean; error?: string }> => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/pvp/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // v0.45 (fix PVP "Skill invalida."): o entrante envia as próprias
        //   skillDefs (skills + Ultimate Instável) — o servidor faz MERGE com
        //   as do host. Antes só { code, monster } era enviado e TODA skill do
        //   jogador B era rejeitada pelo resolveTurn.
        body: JSON.stringify({ code, monster, skillDefs: createPvpSkillDefs(monster) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erro ao entrar na sessão.');
        return { ok: false, error: data.error };
      }
      sessionCodeRef.current = code.toUpperCase();
      saveSessionHint(code.toUpperCase(), false);
      setSession({
        code: code.toUpperCase(),
        isHost: false,
        state: data.battleState,
        isMyTurn: data.battleState?.turn === 'B',
        opponentName: null, // será preenchido pelo poll
        wager: data.wager || 0,
        status: 'active',
        winner: null,
        endReason: null,
      });
      // Inicia polling para detectar ações do oponente (chain única)
      kickPolling(2500);
      return { ok: true };
    } catch (e: any) {
      setError('Erro de conexão.');
      return { ok: false, error: 'Erro de conexão.' };
    } finally {
      setLoading(false);
    }
  }, [pollState, kickPolling]);

  // ===== Enviar ação =====
  const sendAction = useCallback(async (
    action: PvpAction,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!sessionCodeRef.current) {
      return { ok: false, error: 'Nenhuma sessão ativa.' };
    }
    try {
      const res = await authFetch('/api/pvp/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: sessionCodeRef.current, action }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Erro ao enviar ação.' };
      }
      // Atualiza estado local imediatamente
      setSession((prev) => prev ? {
        ...prev,
        state: data.battleState,
        isMyTurn: data.battleState?.turn !== (prev.isHost ? 'A' : 'B') && data.battleState?.status === 'active',
        status: data.battleState?.status || prev.status,
        winner: data.battleState?.winner || prev.winner,
        endReason: data.battleState?.endReason || prev.endReason,
      } : null);
      // Se terminou, para o polling e limpa o hint
      if (data.battleState?.status === 'finished') {
        if (pollingRef.current) {
          clearTimeout(pollingRef.current);
          pollingRef.current = null;
        }
        clearSessionHint();
      }
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: 'Erro de conexão.' };
    }
  }, []);

  // ===== Cancelar sessão =====
  // v0.44.7: se sessionCodeRef já é null (batalha terminou — o poll limpa o ref),
  //   o "Fechar" do resultado deve apenas dispensar a UI local: sem servidor para
  //   chamar, limpa polling/hint e seta session=null. Antes retornava erro e o
  //   cartão de resultado ficava travado para sempre.
  const cancelSession = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!sessionCodeRef.current) {
      clearSession();
      return { ok: true };
    }
    try {
      const res = await authFetch('/api/pvp/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: sessionCodeRef.current }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Erro ao cancelar.' };
      }
      clearSession();
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: 'Erro de conexão.' };
    }
  }, [clearSession]);

  return {
    session,
    loading,
    error,
    lobby,
    fetchLobby,
    createSession,
    joinSession,
    sendAction,
    cancelSession,
    resumeSession,
    clearError,
  };
}
