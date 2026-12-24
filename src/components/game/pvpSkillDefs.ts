// =============================================================================
// pvpSkillDefs.ts — skillDefs PvP compartilhadas (client-side)
// =============================================================================
// Constrói o mapa de PvpSkillDef (subset serializável de Skill) a partir das
// skills de um monstro. Usado tanto no create (host envia as próprias defs)
// quanto no join (oponente envia as defs dele, que o servidor mergeia).
// Roda no client — o servidor apenas persiste o JSON e o consulta no
// resolveTurn para validar/resolver ações do tipo 'skill'.
//
// v0.45 (fix PVP "Skill invalida."):
//   - Inclui a Ultimate Instável (m.unstableSkill) no conjunto de IDs — antes
//     só m.skills era considerado e a Ultimate do host era rejeitada.
//   - Lógica centralizada aqui (antes vivia só no ColiseumModal) para que o
//     joinSession também consiga construir as defs do monstro local.
// =============================================================================

import { SKILLS } from './skills';
import type { PvpSkillDef } from '@/lib/pvpBattleResolver';

// Aceita tanto o Monster local quanto um PvpMonsterSnapshot — ambos carregam
// skills + unstableSkill (o snapshot inclui a Ultimate desde a v0.45).
export function createPvpSkillDefs(
  monster: { skills?: string[] | null; unstableSkill?: string | null },
): Record<string, PvpSkillDef> {
  const defs: Record<string, PvpSkillDef> = {};
  const allSkillIds = new Set<string>(monster.skills || []);
  // v0.45: a Ultimate Instável também precisa de def no servidor
  if (monster.unstableSkill) allSkillIds.add(monster.unstableSkill);
  for (const id of allSkillIds) {
    const s = SKILLS[id];
    if (s) {
      defs[id] = {
        id: s.id,
        name: s.name,
        energyCost: s.energyCost,
        damage: s.effect.damage as any,
        damageType: s.effect.damageType,
        heal: s.effect.heal,
        shield: s.effect.shield as any,
        buff: s.effect.buff as any,
        debuff: s.effect.debuff as any,
        chargeTurns: s.chargeTurns,
        ignoreDefense: s.effect.ignoreDefense,
        extraAttack: s.effect.extraAttack,
        lifeLeech: s.effect.lifeLeech,
        color: s.color,
      };
    }
  }
  return defs;
}
