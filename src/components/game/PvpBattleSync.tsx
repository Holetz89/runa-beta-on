'use client';

// =============================================================================
// PvpBattleSync — sincroniza o BattleState com o estado PvP do servidor
// =============================================================================
// Renderizado pelo RunaRancher quando pvpSessionCode está definido.
// Faz polling do estado da batalha a cada 2.5s e atualiza o BattleState
// (gs.battle) com os dados mais recentes (HP, energia, turnos, log, vencedor).
//
// v0.44.4 (Bloco A — overhaul do lifecycle):
//   - Os callbacks (onMutate/onBattleEnd) agora vivem em REFS: antes eles eram
//     lambdas novas a cada render do RunaRancher e estavam nas dependências do
//     useEffect — o efeito desmontava/remontava a cada render, criando um loop
//     de polling em velocidade máxima (spam de rede + glitches visuais que
//     faziam a tela oscilar entre estados).
//   - O onBattleEnd agora executa o endBattle COMPLETO no RunaRancher
//     (limpa gs.battle, para o heartbeat e TROCA A MÚSICA de combate).
// =============================================================================

import { useEffect, useRef } from 'react';
import { authFetch } from '@/lib/auth-context';
import { pvpSnapshotToEnemy, type PvpBattleState, type PvpVisualEvent } from '@/lib/pvpBattleResolver';

// v0.45 (fix PVP "Perdedor nao ve as acoes finais"): payload entregue ao
// handler onEvents — os eventos visuais do último turno resolvido no servidor,
// o lado do jogador local (para mapear 'A'/'B' → 'player'/'enemy') e a versão
// do log que os originou.
export interface PvpPlaybackPayload {
  events: PvpVisualEvent[];
  mySide: 'A' | 'B';
  version: number;
}

export interface PvpBattleSyncProps {
  gsRef: React.MutableRefObject<any>;
  sessionCode: string;
  isHost: boolean; // true = jogador é A (criador), false = B (entrante)
  onMutate: () => void;
  onBattleEnd: () => void; // chamado quando a batalha termina (executa endBattle)
  // v0.45: reproduz os eventos visuais do turno (números de dano, tremida, SFX)
  onEvents?: (payload: PvpPlaybackPayload) => void;
}

export function PvpBattleSync({ gsRef, sessionCode, isHost, onMutate, onBattleEnd, onEvents }: PvpBattleSyncProps) {
  const pollingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // v0.45 (fix PVP): gate de sincronização do log por logVersion (o turnNumber
  //   NÃO incrementa em KO/fuga — o gate antigo perdia a ação final). Inicia -1
  //   para sincronizar já no primeiro poll.
  const lastLogVersionRef = useRef<number>(-1);
  const endedRef = useRef<boolean>(false);
  // v0.44.7: contador de ciclos "vazios" (estado/batalha ainda não existe).
  //   O efeito deste componente (filho) roda ANTES do efeito [pvpSessionCode]
  //   do RunaRancher (pai) chamar startPvpBattle — se o primeiro poll chegar
  //   antes do gs.battle existir, ele deve TENTAR DE NOVO em vez de morrer em
  //   silêncio (antes: return sem re-agendar → sync morto → turnos nunca chegavam).
  const missRef = useRef<number>(0);

  // v0.44.4: callbacks via ref — o efeito abaixo só depende de [sessionCode, isHost].
  const onMutateRef = useRef(onMutate);
  const onBattleEndRef = useRef(onBattleEnd);
  const onEventsRef = useRef(onEvents);
  useEffect(() => { onMutateRef.current = onMutate; }, [onMutate]);
  useEffect(() => { onBattleEndRef.current = onBattleEnd; }, [onBattleEnd]);
  useEffect(() => { onEventsRef.current = onEvents; }, [onEvents]);

  // ===== Polling: busca estado da batalha a cada 2.5s =====
  useEffect(() => {
    const MAX_MISSES = 12; // ~10s esperando o gs.battle nascer; depois desiste
    const poll = async () => {
      try {
        const res = await authFetch(`/api/pvp/state?code=${sessionCode}`);
        if (!res.ok) {
          // v0.44.4: 404/403 = sessão deixou de existir (cancelada ou GC do
          //   servidor). Encerra a batalha local de forma limpa em vez de deixar
          //   o polling morrer em silêncio com a tela congelada.
          if (res.status === 404 || res.status === 403) {
            const gs = gsRef.current;
            const b = gs.battle;
            if (b && b.isPvP && !endedRef.current) {
              endedRef.current = true;
              b.done = true;
              b.won = false;
              b.playerDied = false;
              onMutateRef.current();
              setTimeout(() => onBattleEndRef.current(), 1200);
            }
            return; // encerra: não agenda novo poll
          }
          // Outros erros (401/5xx/rede): tenta de novo no próximo ciclo
          pollingRef.current = setTimeout(poll, 2500);
          return;
        }
        const data = await res.json();
        const state: PvpBattleState | null = data.battleState;
        // v0.44.7: estado ainda nulo (sessão waiting / race do join) → retry curto
        if (!state) {
          if (++missRef.current <= MAX_MISSES) {
            pollingRef.current = setTimeout(poll, 800);
          }
          return;
        }

        const gs = gsRef.current;
        const b = gs.battle;
        // v0.44.7: batalha local ainda não criada (startPvpBattle é efeito do PAI,
        //   roda depois deste) → retry curto até nascer. Depois de MAX_MISSES,
        //   para (não fica pollando para sempre se a batalha foi cancelada).
        if (!b || !b.isPvP) {
          if (++missRef.current <= MAX_MISSES) {
            pollingRef.current = setTimeout(poll, 800);
          }
          return;
        }
        missRef.current = 0; // batalha viva — reseta o contador

        const mySide = isHost ? 'A' : 'B';
        const enemySide = isHost ? 'B' : 'A';
        const mySnapshot = mySide === 'A' ? state.monsterA : state.monsterB;
        const enemySnapshot = enemySide === 'A' ? state.monsterA : state.monsterB;

        // v0.45 (fix PVP): registra o lado local no battle state — o useBattle
        //   usa pvpMySide para mapear alvos de eventos e o resultado da
        //   resposta da própria ação.
        b.pvpMySide = mySide;

        // Atualiza HP/energia do jogador local
        b.player.hp = mySnapshot.hp;
        b.player.energy = mySnapshot.energy;
        // v0.44.7: também sincroniza o HP MÁXIMO (o placeholder nasce com os stats
        //   do monstro local; snapshots do servidor são a fonte da verdade).
        if (mySnapshot.maxHp) b.player.maxHp = mySnapshot.maxHp;
        // v0.45 (fix PVP "Skill invalida."): cooldowns de skill do servidor — o
        //   painel de skills local exibia tudo sempre pronto em PvP.
        b.skillCooldowns = mySnapshot.skillCooldowns ?? {};
        if (gs.monster) {
          gs.monster.hp = mySnapshot.hp;
          gs.monster.energy = mySnapshot.energy;
          gs.monster.defending = mySnapshot.defending;
        }

        // Atualiza o inimigo (oponente) com dados completos do snapshot
        const enemy = pvpSnapshotToEnemy(enemySnapshot);
        b.enemy = enemy;

        // Define o nome do rancheiro oponente (para exibir na BattleScreen)
        if (data.opponentName) {
          b.pvpOpponentName = data.opponentName;
        }

        // Atualiza de quem é o turno
        const isMyTurn = state.turn === mySide && state.status === 'active';
        b.pvpIsMyTurn = isMyTurn;
        b.turn = isMyTurn ? 'player' : 'enemy';

        // v0.45 (fix PVP "Perdedor nao ve as acoes finais"): gate de log por
        //   logVersion — estados legados (sem o campo) caem no turnNumber como
        //   antes. O KO/fuga não incrementa turnNumber, mas agora bumpa
        //   logVersion, então a ação final chega ao oponente.
        const v = state.logVersion ?? state.turnNumber;

        // Sincroniza log (adiciona novas entradas)
        if (state.log && state.log.length > 0) {
          const newLogs = state.log.map((entry) => ({
            msg: entry.msg,
            color: entry.color,
          }));
          if (v !== lastLogVersionRef.current) {
            lastLogVersionRef.current = v;
            b.log = newLogs.slice(-20); // mantém últimas 20 entradas
            b.currentTurnStart = Math.max(0, b.log.length - 3);
          }
        }

        // v0.45: reproduz os eventos visuais do último turno (número de dano,
        //   tremida, SFX). Só reproduce versões ainda não reproduzidas aqui —
        //   o ATOR já assistiu aos próprios eventos pela resposta imediata do
        //   /api/pvp/action (que marca b.pvpPlayedEventsVersion), então este
        //   path fica de fato para as ações do OPONENTE.
        if (state.lastEvents && state.lastEvents.length > 0 && b.pvpPlayedEventsVersion !== v) {
          b.pvpPlayedEventsVersion = v;
          onEventsRef.current?.({ events: state.lastEvents, mySide, version: v });
        }

        // Verifica fim da batalha
        if (state.status === 'finished' && !endedRef.current) {
          // v0.45 (fix PVP): sincroniza o log INCONDICIONALMENTE antes de marcar
          //   o fim — cinto e suspensório para estados legados (KO gravado sem
          //   bump de logVersion): o perdedor vê o golpe final mesmo que a
          //   versão não tenha mudado desde o último sync.
          if (state.log && state.log.length > 0) {
            const newLogs = state.log.map((entry) => ({
              msg: entry.msg,
              color: entry.color,
            }));
            b.log = newLogs.slice(-20); // mantém últimas 20 entradas
            b.currentTurnStart = Math.max(0, b.log.length - 3);
            lastLogVersionRef.current = v;
          }
          endedRef.current = true;
          b.done = true;
          b.won = state.winner === mySide;
          b.playerDied = state.winner !== mySide;
          if (pollingRef.current) {
            clearTimeout(pollingRef.current);
            pollingRef.current = null;
          }
          onMutateRef.current();
          // Aguarda um momento antes de encerrar (o jogador vê o golpe final)
          setTimeout(() => onBattleEndRef.current(), 3000);
          return;
        }

        onMutateRef.current();
      } catch {
        // Erro de rede — continua tentando
      }
      // Agenda próximo poll (2.5s)
      pollingRef.current = setTimeout(poll, 2500);
    };

    // Poll imediato + agenda próximos
    poll();

    return () => {
      if (pollingRef.current) {
        clearTimeout(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [sessionCode, isHost, gsRef]);

  // Não renderiza nada — é um componente invisível de sincronização
  return null;
}
