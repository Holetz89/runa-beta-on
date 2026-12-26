'use client';
// Chave do torneio. No celular mostra a rodada atual e a próxima (com setas);
// em telas largas mostra todas. A disputa de 3º fica abaixo da final.
import { useState } from 'react';
import { getRoundName, getTitleRoundCount } from './coliseum';

interface Props {
  bracket: any;
  playerIdx: number; // índice do jogador nos participantes (-1 = espectador)
  currentRound?: number;
}

function MatchCard({ match, playerIdx }: { match: any; playerIdx: number }) {
  const mine = playerIdx >= 0 && (match.participantA === playerIdx || match.participantB === playerIdx);
  const lost = mine && match.played && match.winner !== playerIdx;
  const side = (id: number | null, name?: string) => {
    const won = match.played && match.winner === id;
    const isPlayer = playerIdx >= 0 && id === playerIdx;
    return (
      <div className="flex items-center justify-between gap-1">
        <span className="truncate" style={{ color: won ? '#2ecc71' : isPlayer ? '#fff' : 'var(--rr-m)', fontWeight: isPlayer ? 700 : 400 }}>
          {isPlayer && '👤 '}{name || 'A definir'}
        </span>
        {won && <i className="fas fa-check shrink-0" style={{ color: '#2ecc71', fontSize: 9 }}></i>}
      </div>
    );
  };
  return (
    <div className="rr-card" style={{
      padding: '6px 8px', fontSize: 12, minWidth: 0,
      borderColor: mine ? (lost ? '#e74c3c' : match.played ? '#2ecc71' : '#daa520') : 'var(--rr-br)',
      background: mine ? 'rgba(218,165,32,0.1)' : 'transparent',
      opacity: match.played || (match.nameA && match.nameB) ? 1 : 0.45,
    }}>
      {side(match.participantA, match.nameA)}
      <div style={{ height: 1, background: 'rgba(90,74,42,0.35)', margin: '4px 0' }} />
      {side(match.participantB, match.nameB)}
    </div>
  );
}

export function TournamentBracket({ bracket, playerIdx, currentRound = 0 }: Props) {
  const titleRounds = getTitleRoundCount(bracket.participants);
  const wide = typeof window !== 'undefined' && window.innerWidth >= 640;
  const visible = wide ? titleRounds : 2;
  const last = titleRounds - visible; // maior primeira coluna possível
  const auto = Math.max(0, Math.min(currentRound, last));
  const [picked, setPicked] = useState<{ auto: number; start: number } | null>(null);
  // A escolha manual vale até a rodada atual mudar.
  const start = picked && picked.auto === auto ? picked.start : auto;
  const rounds = Array.from({ length: visible }, (_, i) => start + i);
  const of = (round: number) => bracket.matches.filter((m: any) => m.round === round);
  const bronze = of(titleRounds);
  const arrow = (delta: number, icon: string, label: string) => (
    <button
      className="rr-btn rr-btn-sm shrink-0"
      style={{ padding: '4px 12px', visibility: last > 0 ? 'visible' : 'hidden' }}
      disabled={start + delta < 0 || start + delta > last}
      onClick={() => setPicked({ auto, start: start + delta })}
      aria-label={label}
    >
      <i className={`fas ${icon}`}></i>
    </button>
  );

  return (
    <div className="mb-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        {arrow(-1, 'fa-chevron-left', 'Rodada anterior')}
        <span className="text-xs font-semibold" style={{ color: 'var(--rr-al)' }}>
          <i className="fas fa-sitemap mr-1"></i>Chave do Torneio
        </span>
        {arrow(1, 'fa-chevron-right', 'Próxima rodada')}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${visible}, minmax(0, 1fr))`, gap: 10 }}>
        {rounds.map((round) => (
          <div key={round} style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <div className="text-xs font-bold text-center mb-2" style={{ color: '#daa520' }}>{getRoundName(round, bracket.participants)}</div>
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-around', flex: 1, gap: 8 }}>
              {of(round).map((match: any, i: number) => <MatchCard key={i} match={match} playerIdx={playerIdx} />)}
              {round === titleRounds - 1 && bronze.length > 0 && (
                <div>
                  <div className="text-xs font-bold text-center mb-1" style={{ color: '#cd7f32' }}>3º Lugar</div>
                  <MatchCard match={bronze[0]} playerIdx={playerIdx} />
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
