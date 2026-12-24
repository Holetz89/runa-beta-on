export type BattleSide = 'player' | 'enemy';
export interface Strike {
  victim: BattleSide;
  at: number; // performance.now()
}

const LUNGE = 260;
const RECOIL = 420;

/** Deslocamento horizontal: quem bate avança, quem apanha recua. */
export function strikeOffset(strike: Strike | null, side: BattleSide, now: number): number {
  if (!strike) return 0;
  const forward = side === 'player' ? 1 : -1;
  const elapsed = now - strike.at;
  if (side !== strike.victim) {
    return elapsed < LUNGE ? forward * 34 * Math.sin((elapsed / LUNGE) * Math.PI) : 0;
  }
  if (elapsed >= RECOIL) return 0;
  const p = elapsed / RECOIL;
  return -forward * 18 * (1 - p) * Math.cos(p * 14);
}
