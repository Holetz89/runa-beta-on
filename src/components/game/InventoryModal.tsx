'use client';

// v0.16.0 — Modal de Inventário do RunaRancher.
// Exibe todos os itens do jogador (consumíveis, materiais, equipamentos, catalisadores).
// Permite: usar itens, equipar/desequipar amuletos, vender, destruir, e fabricar via crafting.
// v0.44.8 — Moedas da guilda: TK/EP consultados como Materiais; PR (Pontos de Rank)
//   não é moeda e não aparece no inventário (sua casa é o modal da Guilda).
//
// Estrutura:
// - Header com ouro + botão Craft + fechar
// - Tabs por categoria
// - Grid de itens (cards clicáveis)
// - Painel de detalhes ao selecionar item (descrição, lore, botões de ação)
// - Painel de crafting (sub-modal dentro do inventário)

import { useState } from 'react';
import type { InventoryState, ItemDef, Monster } from './types';
import { ALL_ITEMS, getItemDef, CRAFTING_RECIPES, RARITY_COLORS, RARITY_LABELS, CATEGORY_LABELS, countStackable, hasMaterialsForRecipe, maxCraftable } from './itemsData';
import { formatGold } from './data';
import { SFX } from './sound';

export interface InventoryModalProps {
  inventory: InventoryState;
  gold: number;
  monster: Monster | null;
  initialTab?: TabId;  // v0.16.1: permite abrir direto numa aba específica (ex: 'equipment')
  onUseItem: (itemId: string) => void;           // usar consumível no rancho
  onEquipItem: (uid: string) => void;            // equipar amuleto no monstro ativo
  onUnequipItem: () => void;                     // desequipar amuleto do monstro ativo
  onEquipFusionCatalyst: (uid: string) => void;  // vincular catalyst ao monstro
  onUnequipFusionCatalyst: () => void;           // remover catalyst do monstro
  onSellItem: (itemId: string, qty: number) => void;  // vender stackável
  onSellEquipment: (uid: string) => void;        // vender equipamento
  onDestroyItem: (itemId: string, qty: number) => void;
  onDestroyEquipment: (uid: string) => void;
  onCraft: (recipeId: string, quantity: number) => void;
  onLearnRecipe?: (recipeId: string) => void;     // opcional — se houver sistema de aprendizado
  onClose: () => void;
  // v0.44.8 — TK consultado como Material (entrada sintética na aba Materiais);
  //   PR não aparece no inventário. Opcional — sem guilda, TK não é exibido.
  guildTokens?: number;
  // v0.39: z-index customizável — permite abrir o inventário SOBRE outros modais
  // (ex: TournamentLiveModal). Default 125; passar 150+ para sobrepor o torneio.
  zIndex?: number;
}

type TabId = 'all' | 'consumable' | 'material' | 'equipment' | 'fusion_catalyst';

const FILTERS: { id: TabId; label: string; icon: string }[] = [
  { id: 'all', label: 'Todos', icon: 'fa-list' },
  { id: 'consumable', label: 'Consumíveis', icon: 'fa-flask' },
  { id: 'material', label: 'Materiais', icon: 'fa-gem' },
  { id: 'equipment', label: 'Equipamentos', icon: 'fa-shield-halved' },
  { id: 'fusion_catalyst', label: 'Catalisadores', icon: 'fa-atom' },
];

type SortId = 'category' | 'name' | 'qty' | 'rarity';
const SORTS: { id: SortId; label: string }[] = [
  { id: 'category', label: 'Categoria' },
  { id: 'name', label: 'Nome (A-Z)' },
  { id: 'qty', label: 'Quantidade' },
  { id: 'rarity', label: 'Raridade' },
];
const RARITY_RANK: Record<string, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
const CATEGORY_RANK: Record<string, number> = { consumable: 0, material: 1, equipment: 2, fusion_catalyst: 3 };
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function InventoryModal(props: InventoryModalProps) {
  const {
    inventory, gold, monster, initialTab,
    onUseItem, onEquipItem, onUnequipItem, onEquipFusionCatalyst, onUnequipFusionCatalyst,
    onSellItem, onSellEquipment, onDestroyItem, onDestroyEquipment,
    onCraft, onClose, zIndex, guildTokens,
  } = props;
  const overlayZ = zIndex ?? 125;

  const [activeTab, setActiveTab] = useState<TabId>(initialTab || 'all');
  const [filterDropdownOpen, setFilterDropdownOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);  // itemId (stackable) or uid (equipment)
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortId>('category');
  const [craftOpen, setCraftOpen] = useState(false);
  const [sellQty, setSellQty] = useState(1);
  const [craftQty, setCraftQty] = useState(1);
  const [selectedRecipe, setSelectedRecipe] = useState<string | null>(null);

  // Constrói lista de itens visíveis conforme o filtro ativo
  // 'all' mostra todas as categorias. Caso contrário filtra por categoria.
  // Task: tipagem explícita com `uid?` opcional para evitar erro TS2339 (.uid em stackables).
  const visibleItems: { def: ItemDef; qty: number; key: string; uid?: string }[] = (() => {
    const collect = (category: string): { def: ItemDef; qty: number; key: string; uid?: string }[] => {
      if (category === 'consumable' || category === 'material') {
        const items: { def: ItemDef; qty: number }[] = [];
        for (const itemDef of ALL_ITEMS) {
          if (itemDef.category !== category) continue;
          const qty = countStackable(inventory, itemDef.id);
          if (qty > 0) items.push({ def: itemDef, qty });
        }
        // v0.44.8: Tokens da Guilda consultados como MATERIAL — o saldo vive no estado
        // da guilda (não no stackable), então entra como item sintético na aba Materiais
        // e em "Todos". PR (Pontos de Rank) não é moeda: não aparece no inventário.
        if (category === 'material' && guildTokens !== undefined && guildTokens > 0) {
          const tkDef = getItemDef('guild_token');
          if (tkDef) items.push({ def: tkDef, qty: guildTokens });
        }
        return items.map((i) => ({ ...i, key: i.def.id }));
      } else {
        const items: { def: ItemDef; uid: string }[] = [];
        for (const eq of inventory.equipments) {
          const def = getItemDef(eq.itemId);
          if (!def || def.category !== category) continue;
          items.push({ def, uid: eq.uid });
        }
        return items.map((i) => ({ ...i, key: i.uid, qty: 1 }));
      }
    };
    if (activeTab === 'all') {
      return [
        ...collect('consumable'),
        ...collect('material'),
        ...collect('equipment'),
        ...collect('fusion_catalyst'),
      ];
    }
    return collect(activeTab);
  })();

  // Busca por nome (sem ligar para acentos) e ordenação, depois do filtro de categoria.
  // Empates sempre se resolvem pelo nome. Equipamentos repetidos contam juntos na quantidade.
  const copies = new Map<string, number>();
  for (const v of visibleItems) copies.set(v.def.id, (copies.get(v.def.id) || 0) + v.qty);
  const query = plain(search.trim());
  const shownItems = visibleItems
    .filter((v) => !query || plain(v.def.name).includes(query))
    .sort((a, b) => {
      const by = sortBy === 'qty' ? copies.get(b.def.id)! - copies.get(a.def.id)!
        : sortBy === 'rarity' ? RARITY_RANK[b.def.rarity] - RARITY_RANK[a.def.rarity]
        : sortBy === 'category' ? CATEGORY_RANK[a.def.category] - CATEGORY_RANK[b.def.category]
        : 0;
      return by || a.def.name.localeCompare(b.def.name, 'pt-BR');
    });

  // Item selecionado atual (def + dados extras) — sem useMemo (mesma razão acima)
  const selectedItem = (() => {
    if (!selectedKey) return null;
    const vis = visibleItems.find((v) => v.key === selectedKey);
    if (!vis) return null;
    return vis;
  })();

  // Equipamento do monstro ativo (para mostrar status de equipado)
  // v0.16.2: slot único — amuleto OU catalisador (mutuamente exclusivos)
  const monsterEquippedAmulet = monster?.equippedItemId || null;
  const monsterFusionCatalyst = monster?.fusionItemId || null;
  // O item equipado atual (seja amuleto ou catalisador)
  const monsterEquippedUid = monsterEquippedAmulet || monsterFusionCatalyst;

  // Encontra o def do item equipado (para mostrar no painel do monstro) — sem useMemo
  // v0.16.2: o item equipado não está no inventário (foi removido ao equipar).
  // Procuramos pelo itemId guardado no monster (via _equippedItemDefId ou _fusionItemDefId).
  const equippedAmuletDef = (() => {
    if (!monsterEquippedAmulet) return null;
    const itemId = (monster as any)?.equippedItemDefId as string | undefined;
    return itemId ? getItemDef(itemId) : null;
  })();

  const equippedCatalystDef = (() => {
    if (!monsterFusionCatalyst) return null;
    const itemId = (monster as any)?.fusionItemDefId as string | undefined;
    return itemId ? getItemDef(itemId) : null;
  })();

  // Item equipado atual (amuleto OU catalisador)
  const equippedItemDef = equippedAmuletDef || equippedCatalystDef;

  // Verifica compatibilidade de catalyst com o monstro ativo
  const canEquipCatalyst = (def: ItemDef): boolean => {
    if (def.category !== 'fusion_catalyst') return false;
    if (!monster) return false;
    if (!def.fusionCompatibleElements) return false;
    // O monstro ativo deve ter um dos elementos compatíveis
    return def.fusionCompatibleElements.includes(monster.element);
  };

  // Reset da seleção ao trocar de filtro
  const switchFilter = (filter: TabId) => {
    setActiveTab(filter);
    setFilterDropdownOpen(false);
    setSelectedKey(null);
    setSellQty(1);
  };

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: overlayZ }}>
      <div
        className="rr-card anim-slide"
        style={{ maxWidth: 680, width: '95%', height: '75vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex justify-between items-center mb-2 sticky top-0" style={{ background: 'var(--rr-c)', zIndex: 10, padding: '4px 0' }}>
          <div className="flex items-center gap-3">
            <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
              <i className="fas fa-bag-shopping mr-2"></i>Inventário
            </h3>
            <span className="text-xs" style={{ color: '#f0c040' }}>
              <i className="fas fa-coins mr-1"></i>{formatGold(gold)}
            </span>
          </div>
          <div className="flex gap-2">
            <button
              className="rr-btn rr-btn-sm"
              style={{ borderColor: 'var(--rr-a)', color: 'var(--rr-a)' }}
              onClick={() => { setCraftOpen(true); SFX.click(); }}
              title="Fabricar itens com materiais"
            >
              <i className="fas fa-hammer mr-1"></i>Craft
            </button>
            <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
              <i className="fas fa-xmark"></i>
            </button>
          </div>
        </div>

        {/* v0.17.7: Monster bar full width, filtro abaixo alinhado com descrição */}
        {monster && (
          <div className="w-full p-2 rounded flex items-center justify-between gap-2 flex-wrap mb-2" style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid var(--rr-br)', flexShrink: 0 }}>
            <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
              <i className="fas fa-paw mr-1"></i>Monstro ativo: <strong style={{ color: 'var(--rr-t)' }}>{monster.name}</strong> (Nv.{monster.level})
            </span>
            <span style={{ color: equippedItemDef ? RARITY_COLORS[equippedItemDef.rarity] : 'var(--rr-br)' }}>
              <i className={`fas ${equippedItemDef?.icon || 'fa-circle'} mr-1`}></i>
              {equippedItemDef ? equippedItemDef.name : 'Sem acessório'}
            </span>
          </div>
        )}

        {/* Busca por nome + ordenação */}
        <div className="flex gap-2 mb-2" style={{ flexShrink: 0 }}>
          <input
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setSelectedKey(null); }}
            placeholder="Buscar por nome"
            aria-label="Buscar item por nome"
            className="rounded px-2 py-1"
            style={{ flex: 1, minWidth: 0, fontSize: 16, background: 'rgba(0,0,0,0.3)', border: '1px solid var(--rr-br)', color: 'var(--rr-t)' }}
          />
          <select
            value={sortBy}
            onChange={(e) => { setSortBy(e.target.value as SortId); SFX.click(); }}
            aria-label="Ordenar itens"
            className="rounded px-1 py-1"
            style={{ flexShrink: 0, fontSize: 16, background: 'var(--rr-c)', border: '1px solid var(--rr-br)', color: 'var(--rr-t)' }}
          >
            {SORTS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </div>

        {/* Content: grid (esquerda) + filtro+descrição (direita) */}
        <div className="flex gap-2 flex-1 overflow-hidden" style={{ minHeight: 0 }}>
          {/* Esquerda: grid de itens */}
          <div className="flex-1 overflow-y-auto" style={{ minHeight: 200 }}>
            {shownItems.length === 0 ? (
              <div className="text-center py-8 text-xs" style={{ color: 'var(--rr-m)' }}>
                <i className="fas fa-box-open text-2xl mb-2 block" style={{ opacity: 0.3 }}></i>
                {query ? 'Nenhum item com esse nome.' : 'Nenhum item nesta categoria.'}
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(70px, 1fr))', gap: 6, padding: 2 }}>
                {shownItems.map((item) => {
                  const isEquipped = item.uid === monsterEquippedUid;
                  const rarityColor = RARITY_COLORS[item.def.rarity] || '#888';
                  return (
                    <button
                      key={item.key}
                      className="rr-inv-item-card"
                      onClick={() => { setSelectedKey(item.key); SFX.click(); }}
                      style={{
                        position: 'relative',
                        padding: '6px 4px',
                        borderRadius: 8,
                        border: `2px solid ${selectedKey === item.key ? rarityColor : `${rarityColor}66`}`,
                        background: selectedKey === item.key ? `${rarityColor}22` : 'rgba(0,0,0,0.25)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 2,
                        transition: 'all 0.15s',
                        overflow: 'visible',
                      }}
                      title={item.def.name}
                    >
                      <i className={`fas ${item.def.icon}`} style={{ fontSize: 18, color: item.def.color, filter: 'drop-shadow(0 0 4px currentColor)' }}></i>
                      <span className="text-[10px] font-bold text-center leading-tight" style={{ color: 'var(--rr-t)', lineHeight: 1.1, wordBreak: 'break-word' }}>
                        {item.def.name}
                      </span>
                      {item.qty > 1 && (
                        <span style={{
                          position: 'absolute', top: 2, right: 2,
                          background: 'var(--rr-a)', color: '#fff', borderRadius: 8,
                          fontSize: 10, fontWeight: 700, padding: '1px 5px', minWidth: 16, textAlign: 'center',
                          lineHeight: 1.2,
                        }}>
                          {item.qty}
                        </span>
                      )}
                      {isEquipped && (
                        <span style={{
                          position: 'absolute', bottom: -2, left: '50%', transform: 'translateX(-50%)',
                          background: '#2ecc71', color: '#fff', borderRadius: 6,
                          fontSize: 8, fontWeight: 700, padding: '0 4px',
                        }}>
                          EQUIP
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Direita: filtro + painel de descrição empilhados */}
          <div className="flex flex-col gap-2" style={{ width: 176, flexShrink: 0 }}>
            {/* Dropdown Filtros */}
            <div className="relative" style={{ flexShrink: 0 }}>
              <button
                className="rr-btn rr-btn-sm w-full flex items-center justify-between"
                onClick={() => { setFilterDropdownOpen((v) => !v); SFX.click(); }}
                title="Filtrar por categoria"
                style={{ fontSize: 11 }}
              >
                <span>
                  <i className={`fas ${FILTERS.find((f) => f.id === activeTab)?.icon || 'fa-list'} mr-2`}></i>
                  {FILTERS.find((f) => f.id === activeTab)?.label || 'Todos'}
                </span>
                <i className={`fas ${filterDropdownOpen ? 'fa-chevron-up' : 'fa-chevron-down'}`}></i>
              </button>
              {filterDropdownOpen && (
                <div
                  className="rr-card"
                  style={{
                    position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 10,
                    padding: 4, marginTop: 2, background: 'var(--rr-c)',
                  }}
                >
                  {FILTERS.map((f) => (
                    <button
                      key={f.id}
                      className="rr-btn rr-btn-sm w-full flex items-center"
                      style={{
                        justifyContent: 'flex-start',
                        fontSize: 11,
                        borderColor: activeTab === f.id ? 'var(--rr-a)' : 'transparent',
                        color: activeTab === f.id ? 'var(--rr-a)' : 'var(--rr-t)',
                        background: activeTab === f.id ? 'rgba(91,192,222,0.1)' : 'transparent',
                        marginBottom: 2,
                      }}
                      onClick={() => { switchFilter(f.id); SFX.click(); }}
                    >
                      <i className={`fas ${f.icon} mr-2`} style={{ width: 16 }}></i>{f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Detail panel — sempre visível */}
            <div className="flex-1 overflow-y-auto" style={{ minHeight: 100 }}>
              {selectedItem ? (
                <ItemDetailPanel
                  item={selectedItem.def}
                  qty={selectedItem.qty || 1}
                  uid={selectedItem.uid}
                  rarityColor={RARITY_COLORS[selectedItem.def.rarity] || '#888'}
                  isEquipped={selectedItem.uid === monsterEquippedUid}
                  isEquippedAmulet={selectedItem.uid === monsterEquippedAmulet}
                  isEquippedCatalyst={selectedItem.uid === monsterFusionCatalyst}
                  hasMonster={!!monster}
                  canEquipCatalyst={canEquipCatalyst(selectedItem.def)}
                  sellQty={sellQty}
                  setSellQty={setSellQty}
                  onUse={() => { onUseItem(selectedItem.def.id); }}
                  onEquip={() => { if (selectedItem.uid) onEquipItem(selectedItem.uid); }}
                  onUnequipAmulet={() => { onUnequipItem(); }}
                  onEquipCatalyst={() => { if (selectedItem.uid) onEquipFusionCatalyst(selectedItem.uid); }}
                  onUnequipCatalyst={() => { onUnequipFusionCatalyst(); }}
                  onSellStackable={(qty) => { onSellItem(selectedItem.def.id, qty); }}
                  onSellEquipment={() => { if (selectedItem.uid) onSellEquipment(selectedItem.uid); }}
                  onDestroyStackable={(qty) => { onDestroyItem(selectedItem.def.id, qty); }}
                  onDestroyEquipment={() => { if (selectedItem.uid) onDestroyEquipment(selectedItem.uid); }}
                />
              ) : (
                <div className="rr-card p-3" style={{ borderColor: 'var(--rr-br)', opacity: 0.5 }}>
                  <div className="text-center py-6">
                    <i className="fas fa-hand-pointer text-2xl mb-2 block" style={{ color: 'var(--rr-br)' }}></i>
                    <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
                      Selecione um item para ver os detalhes.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Crafting sub-modal */}
      {craftOpen && (
        <CraftingPanel
          inventory={inventory}
          gold={gold}
          learnedRecipes={inventory.learnedRecipes}
          onCraft={(recipeId, qty) => { onCraft(recipeId, qty); }}
          onClose={() => { setCraftOpen(false); setSelectedRecipe(null); setCraftQty(1); }}
        />
      )}
    </div>
  );
}

// ===== Painel de detalhes do item selecionado =====
function ItemDetailPanel({
  item, qty, uid, rarityColor, isEquipped, isEquippedAmulet, isEquippedCatalyst,
  hasMonster, canEquipCatalyst, sellQty, setSellQty,
  onUse, onEquip, onUnequipAmulet, onEquipCatalyst, onUnequipCatalyst,
  onSellStackable, onSellEquipment, onDestroyStackable, onDestroyEquipment,
}: {
  item: ItemDef;
  qty: number;
  uid?: string;
  rarityColor: string;
  isEquipped: boolean;
  isEquippedAmulet: boolean;
  isEquippedCatalyst: boolean;
  hasMonster: boolean;
  canEquipCatalyst: boolean;
  sellQty: number;
  setSellQty: (n: number) => void;
  onUse: () => void;
  onEquip: () => void;
  onUnequipAmulet: () => void;
  onEquipCatalyst: () => void;
  onUnequipCatalyst: () => void;
  onSellStackable: (qty: number) => void;
  onSellEquipment: () => void;
  onDestroyStackable: (qty: number) => void;
  onDestroyEquipment: () => void;
}) {
  return (
    <div className="rr-card p-3" style={{ borderColor: `${rarityColor}66`, boxShadow: `0 0 12px ${rarityColor}33` }}>
      {/* Icon + name */}
      <div className="text-center mb-2">
        <div style={{ fontSize: 28, marginBottom: 4, color: item.color, filter: 'drop-shadow(0 0 6px currentColor)' }}>
          <i className={`fas ${item.icon}`}></i>
        </div>
        <p className="rr-font-cinzel text-xs font-bold" style={{ color: 'var(--rr-t)' }}>{item.name}</p>
        <p className="text-[10px] font-bold" style={{ color: rarityColor }}>
          {RARITY_LABELS[item.rarity]} · {CATEGORY_LABELS[item.category]}
        </p>
        {qty > 1 && (
          <p className="text-[10px] mt-1" style={{ color: 'var(--rr-m)' }}>
            Quantidade: <strong style={{ color: 'var(--rr-t)' }}>{qty}</strong>
          </p>
        )}
        {isEquipped && (
          <p className="text-[10px] mt-1 font-bold" style={{ color: '#2ecc71' }}>
            <i className="fas fa-check-circle mr-1"></i>EQUIPADO
          </p>
        )}
      </div>

      {/* Description (texto descritivo — única fonte de informação sobre o que o item faz) */}
      <p className="text-[11px] mb-2" style={{ color: 'var(--rr-t)', lineHeight: 1.4 }}>{item.description}</p>

      {/* Lore (for fusion catalysts) */}
      {item.lore && (
        <div className="mb-2 p-2 rounded" style={{ background: 'rgba(0,0,0,0.3)', border: '1px dashed var(--rr-br)' }}>
          <p className="text-[10px] italic" style={{ color: 'var(--rr-m)', lineHeight: 1.4 }}>
            <i className="fas fa-quote-left mr-1" style={{ opacity: 0.5 }}></i>{item.lore}
          </p>
        </div>
      )}

      {/* Stat bonus tags (para equipamentos — tags visuais dos bônus) */}
      {item.statBonus && (
        <div className="flex flex-wrap gap-1 mb-2">
          {item.statBonus.hpBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(233,30,99,.15)', color: '#e91e63', border: '1px solid rgba(233,30,99,.3)' }}>+{item.statBonus.hpBonus} HP</span>}
          {item.statBonus.atkBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(231,76,60,.15)', color: '#e74c3c', border: '1px solid rgba(231,76,60,.3)' }}>+{item.statBonus.atkBonus} ATK</span>}
          {item.statBonus.defBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(52,152,219,.15)', color: '#3498db', border: '1px solid rgba(52,152,219,.3)' }}>+{item.statBonus.defBonus} DEF</span>}
          {item.statBonus.speedBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(243,156,18,.15)', color: '#f39c12', border: '1px solid rgba(243,156,18,.3)' }}>+{item.statBonus.speedBonus} SPD</span>}
          {item.statBonus.magicBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(155,89,182,.15)', color: '#9b59b6', border: '1px solid rgba(155,89,182,.3)' }}>+{item.statBonus.magicBonus} MAG</span>}
          {item.statBonus.critBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(46,204,113,.15)', color: '#2ecc71', border: '1px solid rgba(46,204,113,.3)' }}>+{Math.round(item.statBonus.critBonus * 100)}% Crit</span>}
          {item.statBonus.dodgeBonus && <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(46,204,113,.15)', color: '#2ecc71', border: '1px solid rgba(46,204,113,.3)' }}>+{Math.round(item.statBonus.dodgeBonus * 100)}% Esquiva</span>}
        </div>
      )}

      {/* v0.17.2: Pingente — efeito passivo como tag (não caixa separada) */}
      {item.battleStartShieldPct && (
        <div className="flex flex-wrap gap-1 mb-2">
          <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(52,152,219,.15)', color: '#3498db', border: '1px solid rgba(52,152,219,.3)' }}>
            <i className="fas fa-shield mr-1"></i>Escudo {Math.round(item.battleStartShieldPct * 100)}% HP/batalha
          </span>
        </div>
      )}
      {item.doubleShadowPct && (
        <div className="flex flex-wrap gap-1 mb-2">
          <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(155,89,182,.15)', color: '#9b59b6', border: '1px solid rgba(155,89,182,.3)' }}>
            <i className="fas fa-clone mr-1"></i>+{Math.round(item.doubleShadowPct * 100)}% dano extra
          </span>
        </div>
      )}
      {item.returnMagicPct && (
        <div className="flex flex-wrap gap-1 mb-2">
          <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(230,126,34,.15)', color: '#e67e22', border: '1px solid rgba(230,126,34,.3)' }}>
            <i className="fas fa-rotate mr-1"></i>Reflete {Math.round(item.returnMagicPct * 100)}% dano mágico
          </span>
        </div>
      )}

      {/* Sell price */}
      {item.sellable && item.sellPrice > 0 && (
        <p className="text-[10px] mb-2" style={{ color: '#f0c040' }}>
          <i className="fas fa-coins mr-1"></i>Vende por: {item.sellPrice}g cada
        </p>
      )}

      {/* Action buttons */}
      <div className="flex flex-col gap-1 mt-2">
        {/* Usar (consumable) */}
        {item.category === 'consumable' && item.usableInRanch && hasMonster && (
          <button className="rr-btn rr-btn-sm" style={{ borderColor: '#2ecc71', color: '#2ecc71' }} onClick={onUse}>
            <i className="fas fa-hand-holding-droplet mr-1"></i>Usar
          </button>
        )}

        {/* Equipar/Desequipar amuleto */}
        {item.category === 'equipment' && hasMonster && !isEquippedAmulet && (
          <button className="rr-btn rr-btn-sm" style={{ borderColor: 'var(--rr-a)', color: 'var(--rr-a)' }} onClick={onEquip}>
            <i className="fas fa-link mr-1"></i>Equipar
          </button>
        )}
        {item.category === 'equipment' && isEquippedAmulet && (
          <button className="rr-btn rr-btn-sm" style={{ borderColor: '#e67e22', color: '#e67e22' }} onClick={onUnequipAmulet}>
            <i className="fas fa-unlink mr-1"></i>Desequipar
          </button>
        )}

        {/* Equipar/Desequipar catalyst */}
        {item.category === 'fusion_catalyst' && hasMonster && !isEquippedCatalyst && (
          <>
            {canEquipCatalyst ? (
              <button className="rr-btn rr-btn-sm" style={{ borderColor: '#9b59b6', color: '#9b59b6' }} onClick={onEquipCatalyst}>
                <i className="fas fa-link mr-1"></i>Vincular
              </button>
            ) : (
              <p className="text-[10px] text-center" style={{ color: '#e74c3c' }}>
                <i className="fas fa-ban mr-1"></i>Incompatível com este monstro
              </p>
            )}
          </>
        )}
        {item.category === 'fusion_catalyst' && isEquippedCatalyst && (
          <button className="rr-btn rr-btn-sm" style={{ borderColor: '#e67e22', color: '#e67e22' }} onClick={onUnequipCatalyst}>
            <i className="fas fa-unlink mr-1"></i>Desvincular
          </button>
        )}

        {/* Vender (stackable) */}
        {item.sellable && item.category !== 'equipment' && item.category !== 'fusion_catalyst' && qty > 0 && (
          <>
            {qty > 1 && (
              <div className="flex items-center gap-1">
                <button className="rr-btn rr-btn-sm" style={{ padding: '2px 6px', fontSize: 10 }} onClick={() => setSellQty(Math.max(1, sellQty - 1))}>-</button>
                <input
                  type="number"
                  value={sellQty}
                  min={1}
                  max={qty}
                  onChange={(e) => setSellQty(Math.max(1, Math.min(qty, parseInt(e.target.value) || 1)))}
                  style={{ width: 36, textAlign: 'center', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--rr-br)', borderRadius: 4, color: 'var(--rr-t)', fontSize: 10, padding: '2px' }}
                />
                <button className="rr-btn rr-btn-sm" style={{ padding: '2px 6px', fontSize: 10 }} onClick={() => setSellQty(Math.min(qty, sellQty + 1))}>+</button>
              </div>
            )}
            <button className="rr-btn rr-btn-sm" style={{ borderColor: '#f0c040', color: '#f0c040', fontSize: 10 }} onClick={() => onSellStackable(Math.min(sellQty, qty))}>
              <i className="fas fa-coins mr-1"></i>Vender {qty > 1 ? `${Math.min(sellQty, qty)}x` : ''} ({item.sellPrice * Math.min(sellQty, qty)}g)
            </button>
          </>
        )}

        {/* Vender (equipment) */}
        {item.sellable && item.category === 'equipment' && uid && (
          <button className="rr-btn rr-btn-sm" style={{ borderColor: '#f0c040', color: '#f0c040', fontSize: 10 }} onClick={onSellEquipment} disabled={isEquipped}>
            <i className="fas fa-coins mr-1"></i>Vender ({item.sellPrice}g)
            {isEquipped && <span className="ml-1" style={{ opacity: 0.6 }}>(desequipar 1º)</span>}
          </button>
        )}

        {/* Destruir (stackable) — apenas ícone de lixeira, sem texto */}
        {item.destroyable && item.category !== 'equipment' && item.category !== 'fusion_catalyst' && qty > 0 && (
          <button className="rr-btn rr-btn-sm" style={{ borderColor: '#e74c3c', color: '#e74c3c', padding: '4px 8px' }} onClick={() => onDestroyStackable(Math.min(sellQty, qty))} title={`Destruir ${qty > 1 ? `${Math.min(sellQty, qty)}x` : ''}`}>
            <i className="fas fa-trash"></i>
          </button>
        )}

        {/* Destruir (equipment) — apenas ícone de lixeira, sem texto */}
        {item.destroyable && item.category === 'equipment' && uid && (
          <button className="rr-btn rr-btn-sm" style={{ borderColor: '#e74c3c', color: '#e74c3c', padding: '4px 8px' }} onClick={onDestroyEquipment} disabled={isEquipped} title="Destruir">
            <i className="fas fa-trash"></i>
          </button>
        )}
      </div>
    </div>
  );
}

// ===== Painel de Crafting =====
function CraftingPanel({
  inventory, gold, learnedRecipes, onCraft, onClose,
}: {
  inventory: InventoryState;
  gold: number;
  learnedRecipes: string[];
  onCraft: (recipeId: string, quantity: number) => void;
  onClose: () => void;
}) {
  const [selectedRecipe, setSelectedRecipe] = useState<string | null>(null);
  const [craftQty, setCraftQty] = useState(1);

  // Receitas visíveis: não-aprendíveis (sempre disponíveis) + aprendidas — sem useMemo
  const visibleRecipes = (() => {
    return CRAFTING_RECIPES.filter((r) => {
      if (!r.learnable) return true;
      return learnedRecipes.includes(r.id);
    });
  })();

  const selectedRec = CRAFTING_RECIPES.find((r) => r.id === selectedRecipe);
  const selectedResultDef = selectedRec ? getItemDef(selectedRec.resultItemId) : null;

  const maxCraft = selectedRec ? maxCraftable(inventory, selectedRec) : 0;
  const canAfford = selectedRec ? (gold >= selectedRec.goldCost * craftQty && maxCraft >= craftQty) : false;

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 130 }}>
      <div className="rr-card anim-slide" style={{ maxWidth: 520, width: '95%', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex justify-between items-center mb-3">
          <h3 className="rr-font-cinzel text-base font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-hammer mr-2"></i>Crafting
          </h3>
          <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
            <i className="fas fa-xmark"></i>
          </button>
        </div>

        <div className="flex gap-3 flex-1 overflow-hidden" style={{ minHeight: 0 }}>
          {/* Recipe list */}
          <div className="overflow-y-auto flex-shrink-0" style={{ width: '42%', maxHeight: '60vh', minHeight: 180 }}>
            {visibleRecipes.length === 0 ? (
              <p className="text-center text-xs py-6" style={{ color: 'var(--rr-m)' }}>
                Nenhuma receita disponível ainda.
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                {visibleRecipes.map((recipe) => {
                  const resultDef = getItemDef(recipe.resultItemId);
                  if (!resultDef) return null;
                  const hasMats = hasMaterialsForRecipe(inventory, recipe);
                  const canAffordGold = gold >= recipe.goldCost;
                  return (
                    <button
                      key={recipe.id}
                      className="rr-recipe-row"
                      onClick={() => { setSelectedRecipe(recipe.id); setCraftQty(1); SFX.click(); }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px',
                        borderRadius: 6, cursor: 'pointer', textAlign: 'left',
                        border: `1px solid ${selectedRecipe === recipe.id ? 'var(--rr-a)' : 'var(--rr-br)'}`,
                        background: selectedRecipe === recipe.id ? 'rgba(91,192,222,0.1)' : 'rgba(0,0,0,0.2)',
                        opacity: (hasMats && canAffordGold) ? 1 : 0.5,
                      }}
                    >
                      <i className={`fas ${resultDef.icon}`} style={{ fontSize: 16, color: resultDef.color, width: 20, textAlign: 'center' }}></i>
                      <p className="flex-1 min-w-0 text-xs font-bold" style={{ color: 'var(--rr-t)' }}>
                        {resultDef.name}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detail / craft panel — sempre visível (mesmo sem receita selecionada) */}
          <div className="flex-1 min-w-0 overflow-y-auto" style={{ maxHeight: '60vh' }}>
            {selectedRec && selectedResultDef ? (
              <div className="rr-card p-3" style={{ borderColor: `${RARITY_COLORS[selectedResultDef.rarity]}66` }}>
                <div className="text-center mb-2">
                  <div style={{ fontSize: 24, color: selectedResultDef.color, filter: 'drop-shadow(0 0 4px currentColor)' }}>
                    <i className={`fas ${selectedResultDef.icon}`}></i>
                  </div>
                  <p className="text-xs font-bold" style={{ color: 'var(--rr-t)' }}>{selectedResultDef.name}{selectedRec.resultQuantity > 1 && ` ×${selectedRec.resultQuantity}`}</p>
                  <p className="text-[10px]" style={{ color: RARITY_COLORS[selectedResultDef.rarity] }}>
                    {RARITY_LABELS[selectedResultDef.rarity]}
                  </p>
                </div>
                <p className="text-[10px] mb-2" style={{ color: 'var(--rr-t)', lineHeight: 1.4 }}>{selectedResultDef.description}</p>

                {/* Materials needed */}
                <p className="text-[10px] font-bold mb-1" style={{ color: 'var(--rr-m)' }}>MATERIAIS ({craftQty}x):</p>
                {Object.entries(selectedRec.materials).map(([matId, n]) => {
                  const matDef = getItemDef(matId);
                  const need = n * craftQty;
                  const have = countStackable(inventory, matId);
                  return (
                    <p key={matId} className="text-[10px]" style={{ color: have >= need ? 'var(--rr-t)' : '#e74c3c' }}>
                      <i className={`fas ${matDef?.icon || 'fa-circle'} mr-1`}></i>{matDef?.name}: {have}/{need}
                    </p>
                  );
                })}

                <p className="text-[10px] mt-1 mb-2" style={{ color: gold >= selectedRec.goldCost * craftQty ? '#f0c040' : '#e74c3c' }}>
                  <i className="fas fa-coins mr-1"></i>Custo: {selectedRec.goldCost * craftQty}g · Dá para fazer: {maxCraft}
                </p>

                {/* Quantity selector */}
                <div className="flex items-center gap-1 mb-2">
                  <button className="rr-btn rr-btn-sm" style={{ padding: '2px 8px' }} onClick={() => setCraftQty(Math.max(1, craftQty - 1))}>-</button>
                  <input
                    type="number"
                    value={craftQty}
                    min={1}
                    max={Math.max(1, maxCraft)}
                    onChange={(e) => setCraftQty(Math.max(1, Math.min(maxCraft || 1, parseInt(e.target.value) || 1)))}
                    style={{ width: 40, textAlign: 'center', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--rr-br)', borderRadius: 4, color: 'var(--rr-t)', fontSize: 11, padding: '2px' }}
                  />
                  <button className="rr-btn rr-btn-sm" style={{ padding: '2px 8px' }} onClick={() => setCraftQty(Math.min(maxCraft, craftQty + 1))}>+</button>
                  {maxCraft > 1 && (
                    <button className="rr-btn rr-btn-sm" style={{ padding: '2px 6px', fontSize: 10 }} onClick={() => setCraftQty(maxCraft)}>
                      Max ({maxCraft})
                    </button>
                  )}
                </div>

                {/* Craft button */}
                <button
                  className="rr-btn rr-btn-sm w-full"
                  style={{ borderColor: canAfford ? '#2ecc71' : 'var(--rr-br)', color: canAfford ? '#2ecc71' : 'var(--rr-br)', cursor: canAfford ? 'pointer' : 'not-allowed' }}
                  disabled={!canAfford}
                  onClick={() => { onCraft(selectedRec.id, craftQty); }}
                >
                  <i className="fas fa-hammer mr-1"></i>Fabricar {craftQty}x
                </button>
              </div>
            ) : (
              // Placeholder quando nenhuma receita está selecionada
              <div className="rr-card p-3" style={{ borderColor: 'var(--rr-br)', opacity: 0.5 }}>
                <div className="text-center py-6">
                  <i className="fas fa-hand-pointer text-2xl mb-2 block" style={{ color: 'var(--rr-br)' }}></i>
                  <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
                    Selecione uma receita para ver os detalhes.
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

