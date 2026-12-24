// ===== Registry — mapa EffectKind → EffectModule =====
// Ponto único de registro. Para adicionar um novo efeito:
// 1. Criar effects/effects/meuEfeito.ts implementando EffectModule
// 2. Importar aqui e adicionar ao Map
// 3. Adicionar o kind em types.ts (EffectKind)
// 4. Chamar spawnEffect('meuEfeito', side, ctx) no useBattle.ts

import type { EffectKind, EffectModule } from './types';
import { attackHit } from './effects/attackHit';
import { magicHit } from './effects/magicHit';
import { healEffect } from './effects/heal';
import { shieldCast } from './effects/shieldCast';
import { buffEffect } from './effects/buff';
import { defendEffect } from './effects/defend';
import { missEffect } from './effects/miss';
import { defeatEffect } from './effects/defeat';
import { itemUseEffect } from './effects/itemUse';
import { debuffEffect } from './effects/debuff';

let _registry: Map<EffectKind, EffectModule> | null = null;

export function getRegistry(): Map<EffectKind, EffectModule> {
  if (_registry) return _registry;
  _registry = new Map();
  // Registrar todos os efeitos aqui
  _registry.set('attackHit', attackHit);
  _registry.set('magicHit', magicHit);
  _registry.set('heal', healEffect);
  _registry.set('shieldCast', shieldCast);
  _registry.set('buff', buffEffect);
  _registry.set('defend', defendEffect);
  _registry.set('miss', missEffect);
  _registry.set('defeat', defeatEffect);
  _registry.set('itemUse', itemUseEffect);
  _registry.set('debuff', debuffEffect);
  return _registry;
}
