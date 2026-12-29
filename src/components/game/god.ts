// God mode de teste (tipo IDDQD): vida, energia, fome e felicidade ficam sempre cheias
// e o monstro não morre. Força, defesa, níveis, ouro e pontuação seguem normais.
import { maxEnergy } from './loot';

let on = false;
export const isGod = () => on;

type Obj = Record<string, any>;
const LOCKED = Symbol('god');

// Trava o campo: ler devolve "cheio", escrever não faz nada. Assim nenhum dano ou custo do jogo passa.
function lock(o: Obj, keys: Record<string, () => number>) {
  if (o[LOCKED as any]) return;
  Object.defineProperty(o, LOCKED, { value: Object.keys(keys), configurable: true });
  for (const [k, full] of Object.entries(keys)) {
    Object.defineProperty(o, k, { get: full, set: () => {}, enumerable: true, configurable: true });
  }
}
function unlock(o: Obj) {
  for (const k of (o[LOCKED as any] as string[] | undefined) || []) {
    Object.defineProperty(o, k, { value: o[k], writable: true, enumerable: true, configurable: true });
  }
  delete o[LOCKED as any];
}

// Chamado a cada renderização: pega também monstros e batalhas novos.
export function syncGod(monster: Obj | null | undefined, battle: Obj | null | undefined) {
  const player = battle?.player as Obj | undefined;
  if (!on) {
    if (monster) unlock(monster);
    if (player) unlock(player);
    return;
  }
  if (monster) lock(monster, { hp: () => monster.maxHp, energy: () => maxEnergy(monster), hunger: () => 100, happiness: () => 100 });
  if (player) lock(player, { hp: () => player.maxHp, energy: () => maxEnergy(player.monster || {}), happiness: () => 100 });
}

export function setGod(value: boolean, monster: Obj | null | undefined, battle: Obj | null | undefined) {
  on = value;
  syncGod(monster, battle);
}
