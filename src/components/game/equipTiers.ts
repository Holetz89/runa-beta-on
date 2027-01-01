// Amuletos em níveis: o base (sem requisito), do Caçador (Nv.15) e da Elite (Nv.25).
export const TIERED_AMULETS = ['amulet_hp', 'amulet_atk', 'amulet_def', 'amulet_spd', 'amulet_mag', 'amult_balanced'];

export const tieredAmuletIds = (level: 15 | 25): string[] => TIERED_AMULETS.map((id) => `${id}_${level}`);

// Troca um amuleto achado por uma versão mais forte conforme o nível da masmorra.
export function tierDrop(itemId: string, dungeonLevel: number, rng: () => number): string {
  if (!TIERED_AMULETS.includes(itemId) || dungeonLevel < 15) return itemId;
  const roll = rng();
  if (dungeonLevel >= 25) return roll < 0.4 ? `${itemId}_25` : roll < 0.8 ? `${itemId}_15` : itemId;
  return roll < 0.5 ? `${itemId}_15` : itemId;
}
