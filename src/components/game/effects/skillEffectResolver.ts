// skillEffectResolver — resolve qual efeito usar baseado no skill (não no elemento genérico)
// Cada skill tem um efeito único baseado em: effect type + element + skill.color
// Para adicionar um efeito customizado por skill: adicionar no map SKILL_OVERRIDES.
import type { EffectKind, EffectContext } from './types';
import type { Skill } from '../skills';
import type { ElementKey } from '../types';

// Overrides: skills específicas que têm efeitos totalmente customizados
// (chave = skill.id, valor = EffectKind do registry)
const SKILL_OVERRIDES: Record<string, EffectKind> = {
  // Ignis — cada skill de fogo tem visual diferente
  'ig_fireball': 'magicHit',        // orbe explosivo
  'ig_inferno': 'magicHit',         // orbe maior
  'ig_eruption': 'attackHit',       // slash + partículas
  'ig_thorns': 'attackHit',         // slash
  'ig_shield': 'shieldCast',        // escudo
  'ig_apocalypse': 'magicHit',      // orbe massivo
  // Terra
  'te_quake': 'attackHit',          // impacto físico
  'te_barrier': 'shieldCast',       // barreira
  'te_monolith': 'shieldCast',      // monolito
  'te_bulwark': 'shieldCast',       // fortaleza
  'te_tremor': 'attackHit',         // tremor
  // Aqua
  'aq_heal': 'heal',               // cura
  'aq_whirlpool': 'magicHit',       // redemoinho
  'aq_tsunami': 'magicHit',         // tsunami
  'aq_tsunami2': 'magicHit',        // maremoto
  'aq_maelstrom': 'magicHit',       // maelstrom
  // Ventus
  've_gust': 'attackHit',           // golpe de vento
  've_cyclone': 'magicHit',         // ciclone
  've_cyclone2': 'magicHit',        // ciclone maior
  've_tempestade': 'magicHit',      // tempestade
  // Umbra
  'um_curse': 'debuff',             // maldição
  'um_drain': 'debuff',             // dreno
  'um_nightmare': 'magicHit',       // pesadelo
  'um_nightmare2': 'magicHit',      // pesadelo maior
  'um_annihilation': 'magicHit',    // aniquilação
  // Lux
  'lu_blessing': 'heal',            // bênção
  'lu_flash': 'magicHit',           // flash
  'lu_seraph': 'heal',              // seraph
  'lu_judgment': 'magicHit',        // julgamento
  'lu_judgement': 'magicHit',      // julgamento (ult)
  // General
  'g_guard': 'defend',              // guarda
  'g_focus': 'buff',                // foco
  'g_recover': 'heal',              // recuperação
  'g_steady': 'shieldCast',         // firmeza
  'g_swift': 'buff',                // velocidade
};

// Resolve o EffectKind baseado no skill
export function resolveSkillEffect(skill: Skill): EffectKind {
  // 1. Verificar override específico da skill
  if (SKILL_OVERRIDES[skill.id]) {
    return SKILL_OVERRIDES[skill.id];
  }
  // 2. Fallback baseado no effect type
  const eff = skill.effect;
  if (eff.damage) return 'magicHit';
  if (eff.heal || eff.selfHeal) return 'heal';
  if (eff.shield) return 'shieldCast';
  if (eff.buff) return 'buff';
  if (eff.debuff) return 'debuff';
  if (eff.cureDebuff) return 'heal';
  if (eff.reflectDamage) return 'shieldCast';
  if (eff.stealStat) return 'debuff';
  // Default: magicHit para ofensivas, buff para outras
  return skill.category === 'offensive' ? 'magicHit' : 'buff';
}

// Resolve o contexto do efeito baseado no skill
export function resolveSkillEffectCtx(skill: Skill): Partial<EffectContext> {
  return {
    element: skill.element,
    skillColor: skill.color,  // cada skill tem sua cor única
  };
}
