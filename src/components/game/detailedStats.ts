// Estatísticas detalhadas do Runa Rancher
// Rastreia histórico de batalhas, elementos usados, raridades obtidas

export interface BattleHistoryEntry {
  day: number;
  result: 'win' | 'lose' | 'flee';
  enemyElement: string;
  playerElement: string;
  enemyLevel: number;
  streak: number;
}

export interface DetailedStats {
  battlesWon: number;
  battlesLost: number;
  battlesFled: number;
  totalDamageDealt: number;
  totalDamageTaken: number;
  elementUsage: Record<string, number>; // quantos monstros de cada elemento você teve
  rarityObtained: Record<string, number>; // quantos de cada raridade você obteve
  fusionsPerformed: number;
  monstersCreated: number;
  monstersLost: number; // morreram
  goldEarned: number;
  goldSpent: number;
  highestStreak: number;
  longestLivedDays: number; // monstro que viveu mais dias
}

export function createDetailedStats(): DetailedStats {
  return {
    battlesWon: 0,
    battlesLost: 0,
    battlesFled: 0,
    totalDamageDealt: 0,
    totalDamageTaken: 0,
    elementUsage: {},
    rarityObtained: {},
    fusionsPerformed: 0,
    monstersCreated: 0,
    monstersLost: 0,
    goldEarned: 0,
    goldSpent: 0,
    highestStreak: 0,
    longestLivedDays: 0,
  };
}
