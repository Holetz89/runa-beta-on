'use client';

// v0.16.3 — Modal de Equipamento do monstro ativo.
// Layout: slot à esquerda (com botão Equipar/Remover abaixo) + caixa de descrição à direita.
// Comportamento:
// - Se vazio: clicar Equipar fecha este modal e abre o inventário.
// - Se ocupado: clicar Equipar fecha este modal e abre o inventário para trocar.
// - Após equipar no inventário: este modal reabre automaticamente.
// - Se já tem item equipado e o jogador equipa outro: o item antigo volta ao inventário.

import type { Monster, InventoryState, ItemDef } from './types';
import { getItemDef, RARITY_COLORS, RARITY_LABELS } from './itemsData';
import { SFX } from './sound';

export interface EquipmentModalProps {
  monster: Monster | null;
  inventory: InventoryState;
  onUnequipAmulet: () => void;
  onUnequipCatalyst: () => void;
  // v0.44.7: informa qual aba abrir no inventário — catalisador equipado →
  //   'fusion_catalyst'; amuleto/vazio → 'equipment'. Assim o jogador nunca vê
  //   consumíveis listados como opções equipáveis.
  onOpenInventory: (tab?: 'equipment' | 'fusion_catalyst') => void;
  onClose: () => void;
}

export function EquipmentModal({
  monster, inventory, onUnequipAmulet, onUnequipCatalyst, onOpenInventory, onClose,
}: EquipmentModalProps) {
  if (!monster) {
    return (
      <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 120 }}>
        <div className="rr-card anim-slide text-center" style={{ maxWidth: 360, width: '90%', padding: 20 }} onClick={(e) => e.stopPropagation()}>
          <i className="fas fa-paw text-3xl mb-3" style={{ color: 'var(--rr-br)' }}></i>
          <p className="text-sm mb-3" style={{ color: 'var(--rr-t)' }}>Nenhum monstro ativo.</p>
          <button className="rr-btn rr-btn-sm" onClick={onClose}>Fechar</button>
        </div>
      </div>
    );
  }

  // Encontra o item equipado (amuleto OU catalisador — slot único)
  const m = monster as any;
  const amuletItemId = m.equippedItemDefId as string | undefined;
  const amuletDef = amuletItemId ? getItemDef(amuletItemId) : null;
  const catalystItemId = m.fusionItemDefId as string | undefined;
  const catalystDef = catalystItemId ? getItemDef(catalystItemId) : null;
  const equippedDef = amuletDef || catalystDef;
  const isCatalyst = !!catalystDef;
  const onRemove = isCatalyst ? onUnequipCatalyst : onUnequipAmulet;

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 120 }}>
      <div
        className="rr-card anim-slide"
        style={{ maxWidth: 480, width: '95%', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex justify-between items-center mb-3 sticky top-0" style={{ background: 'var(--rr-c)', zIndex: 10, padding: '4px 0' }}>
          <div className="flex items-center gap-2">
            <h3 className="rr-font-cinzel text-base font-bold" style={{ color: 'var(--rr-al)' }}>
              <i className="fas fa-shield-halved mr-2"></i>Equipamento
            </h3>
            <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
              {monster.name} (Nv.{monster.level})
            </span>
          </div>
          <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
            <i className="fas fa-xmark"></i>
          </button>
        </div>

        {/* Layout: slot à esquerda + descrição à direita */}
        <div className="flex gap-3" style={{ minHeight: 180 }}>
          {/* Coluna esquerda: slot + botão */}
          <div className="flex flex-col items-center gap-2" style={{ width: 120, flexShrink: 0 }}>
            {/* Slot do item */}
            <div
              style={{
                width: 96, height: 96,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: equippedDef ? `${RARITY_COLORS[equippedDef.rarity]}22` : 'rgba(0,0,0,0.3)',
                borderRadius: 10,
                border: `2px solid ${equippedDef ? RARITY_COLORS[equippedDef.rarity] : 'var(--rr-br)'}`,
                position: 'relative',
              }}
            >
              <i
                className={`fas ${equippedDef?.icon || 'fa-shield-halved'}`}
                style={{
                  fontSize: 36,
                  color: equippedDef ? equippedDef.color : 'var(--rr-br)',
                  filter: equippedDef ? 'drop-shadow(0 0 6px currentColor)' : 'none',
                }}
              ></i>
              {equippedDef && (
                <span style={{
                  position: 'absolute', bottom: -6, left: '50%', transform: 'translateX(-50%)',
                  background: RARITY_COLORS[equippedDef.rarity], color: '#fff', borderRadius: 8,
                  fontSize: 8, fontWeight: 700, padding: '1px 6px', whiteSpace: 'nowrap',
                }}>
                  {isCatalyst ? 'CATALISADOR' : 'AMULETO'}
                </span>
              )}
            </div>

            {/* Botão Equipar/Remover abaixo do slot */}
            {/* v0.44.7: Equipar/Trocar abre o inventário JÁ FILTRADO (aba de
              equipáveis — amuletos, ou catalisadores se o slot tem catalisador) */}
            {equippedDef ? (
              <>
                <button
                  className="rr-btn rr-btn-sm w-full"
                  style={{ borderColor: 'var(--rr-a)', color: 'var(--rr-a)', fontSize: 10 }}
                  onClick={() => { onOpenInventory(isCatalyst ? 'fusion_catalyst' : 'equipment'); SFX.click(); }}
                  title="Trocar por outro item"
                >
                  <i className="fas fa-exchange-alt mr-1"></i>Trocar
                </button>
                <button
                  className="rr-btn rr-btn-sm w-full"
                  style={{ borderColor: '#e67e22', color: '#e67e22', fontSize: 10 }}
                  onClick={() => { onRemove(); SFX.click(); }}
                >
                  <i className="fas fa-unlink mr-1"></i>Remover
                </button>
              </>
            ) : (
              <button
                className="rr-btn rr-btn-sm w-full"
                style={{ borderColor: 'var(--rr-a)', color: 'var(--rr-a)', fontSize: 10 }}
                onClick={() => { onOpenInventory('equipment'); SFX.click(); }}
              >
                <i className="fas fa-link mr-1"></i>Equipar
              </button>
            )}
          </div>

          {/* Coluna direita: caixa de descrição (sempre visível) */}
          <div className="flex-1 min-w-0">
            {equippedDef ? (
              <DescriptionBox def={equippedDef} />
            ) : (
              // Placeholder quando vazio
              <div className="rr-card p-3 h-full flex items-center justify-center" style={{ borderColor: 'var(--rr-br)', opacity: 0.5, minHeight: 160 }}>
                <div className="text-center">
                  <i className="fas fa-hand-pointer text-2xl mb-2 block" style={{ color: 'var(--rr-br)' }}></i>
                  <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
                    Nenhum item equipado.<br/>Clique em "Equipar" para escolher um acessorio.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ===== Caixa de descrição do item equipado =====
function DescriptionBox({ def }: { def: ItemDef }) {
  const rarityColor = RARITY_COLORS[def.rarity] || '#888';
  return (
    <div
      className="rr-card p-3 h-full overflow-y-auto"
      style={{ borderColor: `${rarityColor}66`, boxShadow: `0 0 12px ${rarityColor}33`, minHeight: 160 }}
    >
      {/* Nome + raridade */}
      <p className="rr-font-cinzel text-sm font-bold mb-1" style={{ color: 'var(--rr-t)' }}>{def.name}</p>
      <p className="text-[10px] font-bold mb-2" style={{ color: rarityColor }}>
        {RARITY_LABELS[def.rarity]}
      </p>

      {/* Descrição (texto descritivo — única fonte de informação sobre o que o item faz) */}
      <p className="text-[11px] mb-2" style={{ color: 'var(--rr-t)', lineHeight: 1.4 }}>{def.description}</p>

      {/* Tags de bônus (equipamentos) */}
      {def.statBonus && (
        <div className="flex flex-wrap gap-1 mb-2">
          {def.statBonus.hpBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(233,30,99,.15)', color: '#e91e63', border: '1px solid rgba(233,30,99,.3)' }}>+{def.statBonus.hpBonus} HP</span>}
          {def.statBonus.atkBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(231,76,60,.15)', color: '#e74c3c', border: '1px solid rgba(231,76,60,.3)' }}>+{def.statBonus.atkBonus} ATK</span>}
          {def.statBonus.defBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(52,152,219,.15)', color: '#3498db', border: '1px solid rgba(52,152,219,.3)' }}>+{def.statBonus.defBonus} DEF</span>}
          {def.statBonus.speedBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(243,156,18,.15)', color: '#f39c12', border: '1px solid rgba(243,156,18,.3)' }}>+{def.statBonus.speedBonus} SPD</span>}
          {def.statBonus.magicBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(155,89,182,.15)', color: '#9b59b6', border: '1px solid rgba(155,89,182,.3)' }}>+{def.statBonus.magicBonus} MAG</span>}
          {def.statBonus.critBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(46,204,113,.15)', color: '#2ecc71', border: '1px solid rgba(46,204,113,.3)' }}>+{Math.round(def.statBonus.critBonus * 100)}% Crit</span>}
          {def.statBonus.dodgeBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(46,204,113,.15)', color: '#2ecc71', border: '1px solid rgba(46,204,113,.3)' }}>+{Math.round(def.statBonus.dodgeBonus * 100)}% Esquiva</span>}
        </div>
      )}

      {/* Tag de efeito passivo (pingente) */}
      {def.battleStartShieldPct && (
        <div className="flex flex-wrap gap-1 mb-2">
          <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(52,152,219,.15)', color: '#3498db', border: '1px solid rgba(52,152,219,.3)' }}>
            <i className="fas fa-shield mr-1"></i>Escudo {Math.round(def.battleStartShieldPct * 100)}% HP/batalha
          </span>
        </div>
      )}
      {def.doubleShadowPct && (
        <div className="flex flex-wrap gap-1 mb-2">
          <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(155,89,182,.15)', color: '#9b59b6', border: '1px solid rgba(155,89,182,.3)' }}>
            <i className="fas fa-clone mr-1"></i>+{Math.round(def.doubleShadowPct * 100)}% dano extra
          </span>
        </div>
      )}
      {def.returnMagicPct && (
        <div className="flex flex-wrap gap-1 mb-2">
          <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(230,126,34,.15)', color: '#e67e22', border: '1px solid rgba(230,126,34,.3)' }}>
            <i className="fas fa-rotate mr-1"></i>Reflete {Math.round(def.returnMagicPct * 100)}% dano magico
          </span>
        </div>
      )}

      {/* Lore (catalyst) */}
      {def.lore && (
        <div className="p-2 rounded" style={{ background: 'rgba(0,0,0,0.3)', border: '1px dashed var(--rr-br)' }}>
          <p className="text-[10px] italic" style={{ color: 'var(--rr-m)', lineHeight: 1.4 }}>
            <i className="fas fa-quote-left mr-1" style={{ opacity: 0.5 }}></i>{def.lore}
          </p>
        </div>
      )}
    </div>
  );
}
