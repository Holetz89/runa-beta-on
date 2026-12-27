'use client';

import { createPortal } from 'react-dom';
import { SFX } from './sound';
import { useEffect, useRef, useState, useCallback, type CSSProperties, type ReactNode } from 'react';
import type { Monster, BattleState, SaveSlotData, ToastMsg, BattleHistoryEntry, ElementKey } from './types';
import { EL, STAT_LABELS, formatGold } from './data';
import { drawMonster, getAllFormKeys, mFD } from './monsterDraw';
import { getItemDef } from './itemsData';
import { getCurableHpMax, type LevelUpResult } from './gameLogic';
import { listAllSlots } from './saveManager';
import { createInitialGuildState } from './guild';
import { createInitialColiseumState } from './coliseum';
import { ACHIEVEMENTS, type Achievement } from './achievements';
import { SHOP_ITEMS, getDynamicCost } from './shop';
import { exportItemsCsv, exportAchievementsCsv, exportSpellsCsv } from './csvExport';
import { SKILLS, getSkillCooldown, type Skill } from './skills';
import {
  getActiveEvents,
  getActiveEventItems,
  getActivePromotions,
  getItemDiscountPercent,
  type EventItem,
} from './seasonalEvents';

// ===== Estado inicial =====
const INITIAL_GS = () => ({
  screen: 'title',
  monster: null as Monster | null,
  day: 1,
  gold: 100,
  wins: 0,
  battle: null as BattleState | null,
  freezer: [] as Monster[],
  summonWeek: -1,
  summonUses: 0,
  freezerSel: [] as number[],
  lastFused: null as Monster | null,
  pendingLevelUp: false,
  gallery: new Set<string>(),
  battleStreak: 0,
  happyHopUntil: 0,
  // Novos campos
  achievements: new Set<string>(),
  lastSeenAchievementsCount: 0, // badge de "novas conquistas" só aparece quando size > este valor
  seenAchievements: new Set<string>(), // IDs de conquistas já vistas no modal (para destacar as novas)
  totalSummons: 0,
  totalFusions: 0,
  totalWins: 0,
  maxStreak: 0,
  hasPetted: false,
  hasCryoed: false,
  hasFusedExclusive: false,
  hasFusedLegendary: false,
  hasDied: false,
  soundEnabled: true,
  tutorialSeen: false,
  tutorialStep: 0, // 0=não iniciado, 1-8=passo atual, -1=concluído
  dailyQuests: null as any,
  weeklyQuests: null as any,
  monthlyQuests: null as any,
  lastGoldSeedWeek: 0,
  happinessDaysAbove80: 0,
  hungerDaysAbove80: 0,
  maxBattleStreak: 0,
  pendingEvent: null as any,
  battleHistory: [] as any,
  weekStartDismissed: {},
  // Task: tutorial do mapa-mundi (mostrado 1x na primeira vez que abre o mapa).
  // Persistido para não repetir em sessões futuras.
  mapTutorialSeen: false,
  tempStorage: [] as any[],
  // Anti-abuso de fusão: limite de 2 fusões por dia
  fusionsToday: 0,
  lastFusionDay: 0,
  // Semente de Ouro: planta que cresce em 5 dias, recompensa baseada em kills
  goldSeedPlantDay: -1, // dia em que foi plantada (-1 = nenhuma ativa)
  goldSeedKills: 0, // inimigos derrotados desde o plantio
  // FIX 0809-63: elixirPerMonster agora vive dentro do Monster, não em GS.
  // Contadores semanais (abaixo) continuam em GS.
  elixirUses: {} as Record<string, number>, // contador semanal por tipo de elixir
  elixirWeek: -1,
  // Anti-abuso de tônicos: 3 por semana (resetado semanalmente)
  tonicUses: 0,
  tonicWeek: -1,
  // Anti-abuso de poção de energia: 1 uso por semana (-1 = nunca usada)
  lastEnergyPotionWeek: -1,
  // Anti-abuso de Banquete Real (feast): 1 uso por semana (-1 = nunca usado)
  lastFeastWeek: -1,
  // Anti-abuso de cristal de EXP: 5 usos por semana
  expCrystalUses: 0,
  expCrystalWeek: -1,
  // Pity system lendário: contador de invocações desde o último lendário.
  // Ao atingir 50, a próxima invocação tem 20% de chance de ser lendária.
  // Resetado para 0 quando um lendário é obtido (invocação OU fusão).
  summonsSinceLegendary: 0,
  // Contador de quantas vezes cada forma foi vista (invocada/fundida).
  // Exibido no modal de detalhe da galeria. Persistido no save.
  formCounts: {} as Record<string, number>,
  // ===== Reino Esquecido (Task 8) =====
  // Contador de alfas/bosses derrotados em batalha. Ao atingir 5
  // (FORGOTTEN_REALM_ALPHA_REQUIREMENT), desbloqueia a rota lendária
  // "Reino Esquecido" no modal de seleção de rotas. Incrementado em
  // `onBattleWin` quando o inimigo era um boss (b.isBoss ou e.isBossMonster).
  alphaKills: 0,
  chaptersRead: 0, // páginas do diário já lidas
  // Energia Cósmica: começa carregada (5/5 progresso, 1 carga).
  cosmicProgress: 5,
  cosmicCharges: 1,
  // ===== UI-ACHIEVEMENTS-BATCH =====
  // Contador de usos de "Tratar" (medicamento) — usado pela conquista treat_100.
  treatCount: 0,
  // ===== Clima de chuva (Task 11) =====
  // weather: 'rain' = chuva ativa; null = céu limpo (default).
  // weatherDaysLeft: dias restantes de chuva (decrementado em applyDailyEffects).
  weather: null as 'rain' | null,
  weatherDaysLeft: 0,
  // ===== Bônus de arco-íris (chuva) — Rework 0809-31 =====
  // 10% de chance ao iniciar chuva → 1-4 stats abençoados (+2 base ao treinar).
  // Persiste enquanto durar a chuva. Visual: arco-íris no céu do rancho.
  rainbowBlessedStats: [] as string[],
  rainbowWeek: -1,
  // ===== LIST-0609-BATCH3: Rotas elementais conquistadas =====
  // Lista de IDs de rotas elementais já derrotadas nesta semana.
  // Resetado quando a semana muda (novo sorteio de 3 rotas elementais).
  completedElementalRoutes: [] as string[],
  // 0809-78b: RAID Tier 2 (Phase 2) + Fragmento Elemental (Phase 3)
  // raidProgress: progresso persistido por rota RAID (defeatedEnemies + week window).
  // bossKillCounts: contador de boss kills por elemento (bad luck protection p/ Fragmento).
  // raidOpenedDay: dia em que um RAID foi aberto (-1 = nenhum). Timeout 10 dias.
  raidProgress: {} as Record<string, {
    defeatedEnemies: number;
    weekOpened: number;
    expiresWeek: number;
    openedDay: number;
  }>,
  bossKillCounts: {} as Record<string, number>,
  raidOpenedDay: -1,
  // v0.16.0: Sistema de Inventário — stackable (poções/materiais), equipments (amuletos/catalysts), learnedRecipes.
  inventory: { stackable: {}, equipments: [], learnedRecipes: [] } as import('./types').InventoryState,
  // v0.20.0: Eventos Sazonais — contagem diária de uso de itens de evento (chave = item.id).
  // Reseta quando o dia muda (eventItemUseDay != gs.day).
  eventItemUsesToday: {} as Record<string, number>,
  eventItemUseDay: -1,
  // v0.34: Estado da Guilda — PR (reputação), tokens, missão ativa, cooldowns,
  // ofertas do balcão quinzenal e contadores de missões completadas.
  // Inicializado via createInitialGuildState(1); sobrescrito por preloadSaveFields ao carregar save.
  guild: createInitialGuildState(1),
  // v0.35: Estado do Coliseu — inscrições em torneios, bracket ativo, histórico,
  // estatísticas e amistosos. Inicializado vazio; sobrescrito ao carregar save.
  coliseum: createInitialColiseumState(),
  // Cosmic rewind snapshot (não persistido — runtime only)
  _battleSnapshot: null as any,
});

type GS = ReturnType<typeof INITIAL_GS>;

// Pequeno helper para forçar re-render
function useForceUpdate() {
  const [, setTick] = useState(0);
  return useCallback(() => setTick((t) => t + 1), []);
}

// ===== Componente: Toast container =====
function ToastContainer({ toasts }: { toasts: ToastMsg[] }) {
  return (
    <div className="rr-toast-container">
      {toasts.map((t) => (
        <div key={t.id} className={`rr-toast rr-toast-${t.type} show`}>
          {t.message}
        </div>
      ))}
    </div>
  );
}

// ===== Componente: Save/Load Modal (3 slots estilo videogame) =====
function SaveSlotModal({
  mode,
  onClose,
  onSelect,
  onExport,
  onImport,
  onlineUser,
  onlineSaveInfo,
  onSaveOnline,
  onLoadOnline,
}: {
  mode: 'save' | 'load';
  onClose: () => void;
  onSelect: (slot: number) => void;
  onExport?: () => void;
  onImport?: () => void;
  onlineUser?: string | null;
  onlineSaveInfo?: { updatedAt: string | null; monsterName: string | null };
  onSaveOnline?: () => void;
  onLoadOnline?: () => void;
}) {
  // Lazy initializer — lê os slots na montagem. O componente é montado/desmontado
  // a cada abertura (render condicional no parent), então os dados são sempre frescos.
  const [slots] = useState<(SaveSlotData | null)[]>(() => listAllSlots());

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div className="rr-card anim-slide" style={{ maxWidth: 480, width: '90%' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-4">
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className={`fas ${mode === 'save' ? 'fa-floppy-disk' : 'fa-folder-open'} mr-2`}></i>
            {mode === 'save' ? 'Salvar Jogo' : 'Carregar Jogo'}
          </h3>
          <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
            <i className="fas fa-xmark"></i>
          </button>
        </div>
        <p className="text-xs mb-3" style={{ color: 'var(--rr-m)' }}>
          {mode === 'save' ? 'Escolha um slot para salvar. Ele sera sobrescrito.' : 'Escolha um slot com dados para carregar.'}
        </p>
        <div className="flex flex-col gap-2">
          {slots.map((slot, i) => {
            const hasData = !!slot;
            const disabled = mode === 'load' && !hasData;
            return (
              <button
                key={i}
                className={`rr-save-slot-btn ${hasData ? 'has-data' : ''}`}
                disabled={disabled}
                onClick={() => onSelect(i)}
              >
                <div
                  className="flex items-center justify-center"
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 8,
                    background: 'rgba(0,0,0,.3)',
                    border: '1px solid var(--rr-br)',
                    flexShrink: 0,
                  }}
                >
                  {hasData && slot!.monster ? (
                    <i className={`fas ${EL[slot!.monster.element].icon}`} style={{ color: EL[slot!.monster.element].color, fontSize: 22 }}></i>
                  ) : (
                    <i className="fas fa-circle-minus" style={{ color: 'var(--rr-br)', fontSize: 20 }}></i>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }}>
                    Slot {i + 1}
                  </p>
                  {hasData ? (
                    <>
                      <p className="text-xs" style={{ color: 'var(--rr-t)' }}>
                        {slot!.monster ? slot!.monster.name : 'Sem monstro ativo'} — Dia {slot!.day}
                      </p>
                      <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
                        {slot!.monster ? `Nv.${slot!.monster.level} ` : ''}
                        {slot!.freezer?.length || 0} em CRYO — {new Date(slot!.savedAt).toLocaleDateString('pt-BR')}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs" style={{ color: 'var(--rr-br)' }}>— Vazio —</p>
                  )}
                </div>
                <i className={`fas ${mode === 'save' ? 'fa-floppy-disk' : 'fa-folder-open'}`} style={{ color: 'var(--rr-a)' }}></i>
              </button>
            );
          })}
        </div>
        {/* Botão de save online (só aparece se autenticado e modo save) */}
        {mode === 'save' && onlineUser && onSaveOnline && (
          <button
            className="rr-save-slot-btn has-data mt-2"
            style={{ borderColor: '#2ecc71', color: '#2ecc71' }}
            onClick={onSaveOnline}
          >
            <div
              className="flex items-center justify-center"
              style={{
                width: 48, height: 48, borderRadius: 8,
                background: 'rgba(46,204,113,.1)',
                border: '1px solid #2ecc71',
                flexShrink: 0,
              }}
            >
              <i className="fas fa-cloud" style={{ color: '#2ecc71', fontSize: 22 }}></i>
            </div>
            <div className="flex-1 min-w-0 text-left">
              <p className="rr-font-cinzel text-sm font-bold" style={{ color: '#2ecc71' }}>
                Save Online
              </p>
              <p className="text-xs" style={{ color: 'var(--rr-t)' }}>
                {onlineUser}
              </p>
              <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
                {onlineSaveInfo?.monsterName
                  ? onlineSaveInfo.monsterName
                  : 'Sem monstro ativo'}
              </p>
              <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
                {onlineSaveInfo?.updatedAt
                  ? new Date(onlineSaveInfo.updatedAt).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Nenhum save ainda'}
              </p>
            </div>
            <i className="fas fa-cloud-arrow-up" style={{ color: '#2ecc71' }}></i>
          </button>
        )}
        {/* Botão de carregar online (só aparece se autenticado e modo load) */}
        {mode === 'load' && onlineUser && onLoadOnline && (
          <button
            className="rr-save-slot-btn has-data mt-2"
            style={{ borderColor: '#2ecc71', color: '#2ecc71' }}
            onClick={onLoadOnline}
          >
            <div
              className="flex items-center justify-center"
              style={{
                width: 48, height: 48, borderRadius: 8,
                background: 'rgba(46,204,113,.1)',
                border: '1px solid #2ecc71',
                flexShrink: 0,
              }}
            >
              <i className="fas fa-cloud-arrow-down" style={{ color: '#2ecc71', fontSize: 22 }}></i>
            </div>
            <div className="flex-1 min-w-0 text-left">
              <p className="rr-font-cinzel text-sm font-bold" style={{ color: '#2ecc71' }}>
                Carregar Online
              </p>
              <p className="text-xs" style={{ color: 'var(--rr-t)' }}>
                {onlineUser}
              </p>
              <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
                {onlineSaveInfo?.monsterName
                  ? onlineSaveInfo.monsterName
                  : 'Sem monstro ativo'}
              </p>
              <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
                {onlineSaveInfo?.updatedAt
                  ? new Date(onlineSaveInfo.updatedAt).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Nenhum save ainda'}
              </p>
            </div>
            <i className="fas fa-cloud-arrow-down" style={{ color: '#2ecc71' }}></i>
          </button>
        )}
        {onExport && onImport && (
          <div className="rr-save-actions">
            <button className="rr-save-action-btn" onClick={onExport}>
              <i className="fas fa-download mr-1"></i>Exportar
            </button>
            <button className="rr-save-action-btn" onClick={onImport}>
              <i className="fas fa-upload mr-1"></i>Importar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ===== Componente: Galeria de Formas =====
// Clique em uma forma descoberta abre um modal de detalhe com canvas maior (200x200),
// nome, elemento e quantas vezes a forma já foi vista (formCounts).
function GalleryModal({
  gallery,
  formCounts,
  onClose,
}: {
  gallery: Set<string>;
  formCounts?: Record<string, number>;
  onClose: () => void;
}) {
  const allForms = getAllFormKeys();
  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const rafRef = useRef<number | null>(null);
  const [selectedForm, setSelectedForm] = useState<string | null>(null);
  const detailCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const detailRafRef = useRef<number | null>(null);
  // v0.16.5 Fase 8: Filtro por elemento + busca por nome
  const [filterElement, setFilterElement] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Constrói um Monster "fake" a partir de um GalleryForm (somente para desenho).
  // Formas exclusivas usam bodyElement+colorElement; formas base usam apenas form.element.
  // Task 2-a: Para formas 0 e 1, repassa a variante (a/b) para que o fake monster
  // renderize com a geometria correta via gBK (que adiciona sufixo 'a'/'b').
  const buildMonsterForForm = (form: typeof allForms[number]): Monster =>
    form.isFusion && form.bodyElement && form.colorElement
      ? {
          name: '',
          element: form.bodyElement,
          bodyElement: form.bodyElement,
          colorElement: form.colorElement,
          fusionData: mFD(form.bodyElement, form.colorElement),
          form: 2,
          level: 1,
          exp: 0,
          expNext: 25,
          hp: 55,
          maxHp: 55,
          attack: 10,
          defense: 9,
          speed: 9,
          magic: 10,
          hunger: 80,
          happiness: 70,
          energy: 90,
          defending: false,
          maxLevel: 30,
          birthDay: 1,
          lastPetDay: 0,
          seed: 1,
        }
      : {
          name: '',
          element: form.element,
          bodyElement: null,
          colorElement: null,
          fusionData: null,
          form: form.form,
          variant: form.variant,
          level: 1,
          exp: 0,
          expNext: 25,
          hp: 55,
          maxHp: 55,
          attack: 10,
          defense: 9,
          speed: 9,
          magic: 10,
          hunger: 80,
          happiness: 70,
          energy: 90,
          defending: false,
          maxLevel: 30,
          birthDay: 1,
          lastPetDay: 0,
          seed: 1,
        };

  // Loop de animação para os mini-canvases (90x90) da grade.
  useEffect(() => {
    const loop = () => {
      const t = performance.now() / 1000;
      for (const form of allForms) {
        const c = canvasRefs.current[form.key];
        if (!c) continue;
        const ctx = c.getContext('2d');
        if (!ctx) continue;
        ctx.clearRect(0, 0, c.width, c.height);
        const m = buildMonsterForForm(form);
        drawMonster(ctx, m, c.width / 2, c.height / 2 + 8, 0.45, t, { bounce: false });
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [allForms]);

  // Loop de animação dedicado para o canvas de detalhe (200x200) — maior escala.
  // Inicia quando selectedForm muda e para quando o modal fecha.
  useEffect(() => {
    if (!selectedForm) return;
    const form = allForms.find((f) => f.key === selectedForm);
    if (!form) return;
    const loop = () => {
      const c = detailCanvasRef.current;
      if (!c) {
        detailRafRef.current = requestAnimationFrame(loop);
        return;
      }
      const ctx = c.getContext('2d');
      if (!ctx) {
        detailRafRef.current = requestAnimationFrame(loop);
        return;
      }
      const t = performance.now() / 1000;
      ctx.clearRect(0, 0, c.width, c.height);
      const m = buildMonsterForForm(form);
      // Escala maior: 1.2 (vs 0.45 dos mini-canvases) — monstro bem maior no modal de detalhe.
      drawMonster(ctx, m, c.width / 2, c.height / 2 + 22, 1.2, t, { bounce: false });
      detailRafRef.current = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      if (detailRafRef.current) cancelAnimationFrame(detailRafRef.current);
    };
  }, [selectedForm, allForms]);

  // v0.16.5 Fase 8: Filtra forms por elemento + busca por nome
  const filteredForms = allForms.filter((f) => {
    // Filtro por elemento
    if (filterElement !== 'all') {
      if (f.isExclusive) {
        // Híbridos exclusivos: mostram se o filtro é 'exclusive' ou se um dos elementos casa
        if (filterElement !== 'exclusive' && f.bodyElement !== filterElement && f.colorElement !== filterElement) return false;
      } else {
        if (filterElement !== 'exclusive' && f.element !== filterElement) return false;
      }
    }
    // Busca por nome
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      if (!f.label.toLowerCase().includes(q)) return false;
    }
    return true;
  });
  const discovered = filteredForms.filter((f) => gallery.has(f.key));
  const locked = filteredForms.filter((f) => !gallery.has(f.key));

  // Resolve dados do form selecionado (nome + elemento + ícone + cor + contagem).
  const selected = selectedForm ? allForms.find((f) => f.key === selectedForm) : null;
  const selectedCount = selected && formCounts ? formCounts[selected.key] || 0 : 0;
  const selectedElInfo = selected
    ? selected.isExclusive
      ? { icon: 'fa-atom', color: '#b388ff', name: 'Hibrido Exclusivo' }
      : { icon: EL[selected.element].icon, color: EL[selected.element].color, name: EL[selected.element].name }
    : null;

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div className="rr-card anim-slide" style={{ maxWidth: 720, width: '95%', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-3 sticky top-0">
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-book mr-2"></i>Galeria de Formas
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
              {discovered.length}/{allForms.length} descobertas
            </span>
            <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
              <i className="fas fa-xmark"></i>
            </button>
          </div>
        </div>

        {/* v0.16.5 Fase 8: Filtro por elemento + busca por nome */}
        <div className="flex gap-2 mb-3 flex-wrap">
          {/* Filtro por elemento (dropdown) */}
          <select
            value={filterElement}
            onChange={(e) => setFilterElement(e.target.value)}
            style={{
              background: 'var(--rr-c)', color: 'var(--rr-t)', border: '1px solid var(--rr-br)',
              borderRadius: 6, padding: '4px 8px', fontSize: 11, cursor: 'pointer',
            }}
          >
            <option value="all">Todos os elementos</option>
            <option value="exclusive">Hibridos Exclusivos</option>
            {(Object.keys(EL) as ElementKey[]).map((el) => (
              <option key={el} value={el}>{EL[el].name}</option>
            ))}
          </select>
          {/* Busca por nome */}
          <input
            type="text"
            placeholder="Buscar por nome..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              background: 'var(--rr-c)', color: 'var(--rr-t)', border: '1px solid var(--rr-br)',
              borderRadius: 6, padding: '4px 8px', fontSize: 11, flex: 1, minWidth: 120,
            }}
          />
        </div>

        <p className="text-xs mb-2" style={{ color: 'var(--rr-m)' }}>
          <i className="fas fa-hand-pointer mr-1"></i>Clique em uma forma descoberta para ver detalhes.
        </p>
        {discovered.length === 0 ? (
          <p className="text-center text-sm py-8" style={{ color: 'var(--rr-m)' }}>
            Nenhuma forma descoberta ainda. Invoque e funda monstros para preencher a galeria!
          </p>
        ) : (
          <div className="rr-gallery-grid rr-scroll-thin">
            {discovered.map((f) => (
              <div
                key={f.key}
                className={`rr-gallery-card ${f.isExclusive ? 'rr-gallery-exclusive' : ''}`}
                style={{ cursor: 'pointer', transition: 'transform .15s' }}
                onClick={() => setSelectedForm(f.key)}
                title="Clique para ver detalhes"
              >
                <canvas ref={(el) => { canvasRefs.current[f.key] = el; }} width={90} height={90} style={{ display: 'block', margin: '0 auto' }}></canvas>
                <p className="rr-font-cinzel text-xs font-bold mt-1" style={{ color: 'var(--rr-al)' }}>
                  {f.label}
                </p>
                {f.isExclusive ? (
                  <p className="text-xs" style={{ color: '#b388ff' }}>
                    <i className="fas fa-atom mr-1"></i>Hibrido Exclusivo
                  </p>
                ) : (
                  <p className="text-xs" style={{ color: EL[f.element].color }}>
                    <i className={`fas ${EL[f.element].icon} mr-1`}></i>
                    {EL[f.element].name}
                  </p>
                )}
              </div>
            ))}
            {locked.map((f) => (
              <div key={f.key} className="rr-gallery-card locked">
                <div style={{ height: 90, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <i className={`fas ${f.isExclusive ? 'fa-atom' : 'fa-question'}`} style={{ color: 'var(--rr-br)', fontSize: f.isExclusive ? 28 : 32 }}></i>
                </div>
                <p className="rr-font-cinzel text-xs font-bold mt-1" style={{ color: 'var(--rr-m)' }}>
                  ???
                </p>
                <p className="text-xs" style={{ color: 'var(--rr-br)' }}>
                  {f.isExclusive ? 'Hibrido raro' : 'Bloqueado'}
                </p>
              </div>
            ))}
          </div>
        )}
        {selected && selectedElInfo && (
          <div className="rr-overlay rr-overlay-backdrop active" onClick={() => setSelectedForm(null)}>
            <div className="rr-card anim-slide" style={{ maxWidth: 300 }} onClick={(e) => e.stopPropagation()}>
              <div className="flex justify-between items-center mb-3">
                <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
                  {selected.label}
                </h3>
                <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={() => setSelectedForm(null)}>
                  <i className="fas fa-xmark"></i>
                </button>
              </div>
              <canvas ref={detailCanvasRef} width={260} height={260} style={{ display: 'block', margin: '0 auto' }}></canvas>
              <div className="text-center mt-3">
                <p className="text-sm" style={{ color: 'var(--rr-t)' }}>
                  <i className={`fas ${selectedElInfo.icon}`} style={{ color: selectedElInfo.color }}></i> {selectedElInfo.name}
                </p>
                <p className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>
                  <i className="fas fa-eye mr-1"></i>Visto {selectedCount} {selectedCount === 1 ? 'vez' : 'vezes'}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ===== Componente: Level Up Modal =====
function LevelUpModal({ data, onClose }: { data: LevelUpResult; onClose: () => void }) {
  const keys: (keyof typeof data.gains)[] = ['maxHp', 'attack', 'defense', 'speed', 'magic'];
  return (
    <div className="rr-overlay rr-overlay-backdrop active">
      <div className="rr-card text-center anim-slide" style={{ maxWidth: 360, width: '90%', animation: 'rr-luSlideIn .5s cubic-bezier(.17,.67,.35,1.2) both' }}>
        <div className="rr-lu-title">LEVEL UP!</div>
        <div className="rr-lu-level-change">
          Nivel <span style={{ color: 'var(--rr-t)' }}>{data.oldLevel}</span>{' '}
          <i className="fas fa-arrow-right" style={{ color: 'var(--rr-a)', fontSize: '.7rem' }}></i>{' '}
          <span style={{ color: 'var(--rr-al)', fontWeight: 900 }}>{data.newLevel}</span>
        </div>
        {data.isCrit ? (
          <div className="rr-lu-critical-banner active">
            <i className="fas fa-bolt mr-2" style={{ color: '#e74c3c' }}></i>
            <span className="rr-lu-critical-text">MELHORIA CRITICA! (x2 em {Object.values(data.critStats).filter(Boolean).length} status)</span>
          </div>
        ) : null}
        <div className="mb-3">
          {keys.map((k, i) => {
            const label = STAT_LABELS[k];
            const oldVal = data.oldStats[k];
            const newVal = oldVal + data.gains[k];
            const diff = data.gains[k];
            const isCritStat = data.critStats[k];
            const isCapped = (data as any).cappedStats?.[k] === true;
            return (
              <div key={k} className="rr-lu-stat-row" style={{ animationDelay: `${i * 0.08}s` }}>
                <span className="rr-lu-stat-name">{label}</span>
                {isCapped ? (
                  // Stat no cap: mostra valor atual + tag CAP estilizada na coluna do diff (direita).
                  // Mantém o estilo visual antigo (borda + fundo) mas alinhada na coluna do diff.
                  <>
                    <span className="rr-lu-stat-capped">{oldVal}</span>
                    <span className="rr-lu-stat-arrow"></span>
                    <span className="rr-lu-stat-new"></span>
                    <span style={{ width: 60, textAlign: 'right', color: '#888', border: '1px solid #666', borderRadius: 3, padding: '1px 6px', fontSize: 10, fontWeight: 700 }}>
                      CAP
                    </span>
                  </>
                ) : (
                  // Stat normal: old -> new + diff (crítico mostra valor em vermelho, sem "x2")
                  <>
                    <span className="rr-lu-stat-old">{oldVal}</span>
                    <span className="rr-lu-stat-arrow">
                      <i className="fas fa-arrow-right"></i>
                    </span>
                    <span className={`rr-lu-stat-new ${isCritStat ? 'crit' : ''}`}>{newVal}</span>
                    <span className={`rr-lu-stat-diff ${isCritStat ? 'crit' : 'pos'}`}>
                      +{diff}
                    </span>
                  </>
                )}
              </div>
            );
          })}
        </div>
        <div className="text-xs mb-3" style={{ color: '#2ecc71' }}>
          <i className="fas fa-heart mr-1"></i>HP totalmente restaurado!
        </div>
        {/* FIX 0809-83: Detalhes por nível (quando subiu múltiplos níveis) */}
        {data.levelsGained > 1 && data.levelDetails && data.levelDetails.length > 1 && (
          <div className="mb-3" style={{ maxHeight: 200, overflowY: 'auto' }}>
            <div className="text-xs font-bold mb-1" style={{ color: 'var(--rr-m)' }}>
              <i className="fas fa-list-ol mr-1"></i>Detalhes por nível ({data.levelsGained} níveis)
            </div>
            {data.levelDetails.map((detail, idx) => {
              const statKeys: (keyof typeof detail.gains)[] = ['maxHp', 'attack', 'defense', 'speed', 'magic'];
              const critCount = Object.values(detail.critStats).filter(Boolean).length;
              return (
                <div key={idx} className="text-[10px] mb-1" style={{ color: 'var(--rr-m)', borderBottom: '1px solid rgba(255,255,255,.05)', paddingBottom: 2 }}>
                  <span style={{ color: 'var(--rr-al)', fontWeight: 700 }}>Lvl {detail.level}</span>
                  {detail.isCrit && (
                    <span style={{ color: '#e74c3c', marginLeft: 4, fontWeight: 700 }}>⚡ CRIT</span>
                  )}
                  <span style={{ marginLeft: 6 }}>
                    {statKeys.map(k => {
                      const v = detail.gains[k];
                      if (v === 0) return null;
                      const lbl = k === 'maxHp' ? 'HP' : k.slice(0, 3).toUpperCase();
                      const isCritS = detail.critStats[k as keyof typeof detail.critStats];
                      return (
                        <span key={k} style={{ marginRight: 6, color: isCritS ? '#e74c3c' : '#2ecc71', fontWeight: isCritS ? 700 : 400 }}>
                          +{v} {lbl}{isCritS ? ' ⚡' : ''}
                        </span>
                      );
                    })}
                  </span>
                  {detail.learnedSkill && (
                    <span style={{ marginLeft: 6, color: '#f1c40f', fontWeight: 700 }}>
                      ★ {SKILLS[detail.learnedSkill]?.name || detail.learnedSkill}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {/* ===== FIX 0809-84: Skills aprendidas no level up ===== */}
        {/* 1 skill = card grande; 2+ skills = cards compactos */}
        {(() => {
          const allLearnedSkills = (data.levelDetails || [])
            .map(d => d.learnedSkill)
            .filter((s): s is string => !!s && s in SKILLS)
            .map(id => SKILLS[id]);
          if (data.learnedSkill && data.learnedSkill in SKILLS) {
            const lastSk = SKILLS[data.learnedSkill];
            if (!allLearnedSkills.find(s => s.id === lastSk.id)) {
              allLearnedSkills.push(lastSk);
            }
          }
          if (allLearnedSkills.length === 0) return null;
          const shortDesc = (desc: string): string => desc.replace(/^Causa\s+/i, '');
          const elShort = (el: string): string => {
            const map: Record<string, string> = { ignis: 'IGN', terra: 'TER', aqua: 'AQU', ventus: 'VEN', umbra: 'UMB', lux: 'LUX', general: 'GER' };
            return map[el] || el.slice(0, 3).toUpperCase();
          };
          const isSingle = allLearnedSkills.length === 1;

          // ===== MODO: card grande (1 skill) =====
          if (isSingle) {
            const sk = allLearnedSkills[0];
            return (
              <div className="mb-3"
                style={{
                  background: `${sk.color}12`,
                  border: `2px solid ${sk.color}`,
                  borderRadius: 10,
                  padding: '10px 14px',
                  animation: 'rr-luSlideIn .5s cubic-bezier(.17,.67,.35,1.2) both',
                  animationDelay: '0.4s',
                }}
              >
                <div className="text-xs font-bold mb-2" style={{ color: 'var(--rr-al)' }}>
                  <i className="fas fa-star mr-1" style={{ color: '#f1c40f' }}></i>
                  Nova habilidade aprendida!
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <i className={`fas ${sk.icon}`} style={{ color: sk.color, fontSize: 20, minWidth: 24, textAlign: 'center', marginTop: 2 }}></i>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <span className="rr-font-cinzel text-sm font-bold" style={{ color: sk.color, lineHeight: 1.2 }}>
                        {sk.name}
                      </span>
                      <span style={{
                        fontSize: 10, color: '#ffffff',
                        background: `${sk.color}30`,
                        border: `1px solid ${sk.color}80`,
                        borderRadius: 3, padding: '1px 5px', fontWeight: 800, letterSpacing: 0.5,
                      }}>
                        {elShort(sk.element)}
                      </span>
                      <span style={{ fontSize: 11, color: '#5bc0de', fontWeight: 700 }}>
                        {sk.energyCost}⚡
                      </span>
                    </div>
                    <p style={{ fontSize: 11, color: '#ddd', margin: 0, lineHeight: 1.3 }}>
                      {shortDesc(sk.description)}
                    </p>
                  </div>
                </div>
              </div>
            );
          }

          // ===== MODO: cards compactos (2+ skills) =====
          return (
            <div className="mb-3">
              <div className="text-xs font-bold mb-2" style={{ color: 'var(--rr-al)' }}>
                <i className="fas fa-book-sparkles mr-1" style={{ color: '#f1c40f' }}></i>
                {allLearnedSkills.length} novas habilidades!
              </div>
              <div className="flex flex-col gap-2" style={{ maxHeight: 200, overflowY: 'auto' }}>
                {allLearnedSkills.map((sk, idx) => (
                  <div
                    key={sk.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      background: `${sk.color}0a`,
                      border: `1px solid ${sk.color}40`,
                      borderLeft: `3px solid ${sk.color}`,
                      borderRadius: 6,
                      padding: '6px 10px',
                      animation: 'rr-luSlideIn .4s ease both',
                      animationDelay: `${0.3 + idx * 0.08}s`,
                    }}
                  >
                    <i className={`fas ${sk.icon}`} style={{ color: sk.color, fontSize: 16, minWidth: 20, textAlign: 'center', marginTop: 1 }}></i>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                        <span className="rr-font-cinzel font-bold" style={{ color: sk.color, fontSize: 12, lineHeight: 1.2 }}>
                          {sk.name}
                        </span>
                        <span style={{
                          fontSize: 10, color: '#ffffff',
                          background: `${sk.color}30`,
                          border: `1px solid ${sk.color}60`,
                          borderRadius: 3, padding: '1px 4px', fontWeight: 800, letterSpacing: 0.5,
                        }}>
                          {elShort(sk.element)}
                        </span>
                        <span style={{ fontSize: 10, color: '#5bc0de', fontWeight: 700 }}>
                          {sk.energyCost}⚡
                        </span>
                      </div>
                      <p style={{ fontSize: 10, color: '#bbb', margin: 0, lineHeight: 1.25, whiteSpace: 'normal', overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                        {shortDesc(sk.description)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
        <button className="rr-btn rr-btn-fuse" onClick={onClose}>
          <i className="fas fa-arrow-up mr-2"></i>Continuar
        </button>
      </div>
    </div>
  );
}

// ===== Componente: Erro Popup =====
function ErrorPopup({ message, onClose }: { message: string; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 6000);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div className="rr-error-popup">
      <div className="title">
        <i className="fas fa-triangle-exclamation mr-1"></i>Erro
      </div>
      <div style={{ maxWidth: 400 }}>{message}</div>
      <button className="rr-btn rr-btn-xs rr-btn-danger mt-2" onClick={onClose} style={{ float: 'right' }}>
        <i className="fas fa-xmark mr-1"></i>Fechar
      </button>
    </div>
  );
}

// ===== Componente: Achievement Unlock Popup (toast deslizante) =====
function AchievementPopup({ achievement, onClose }: { achievement: { id: string; name: string; description: string; icon: string; color: string }; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 4000);
    return () => clearTimeout(t);
  }, [onClose]);
  // v0.44.5: a celebração de LENDÁRIO usa o mesmo visual, com título próprio.
  const isLegendaryCelebration = achievement.id === '_legendary_celebration';
  return (
    <div className="rr-achievement-popup" style={isLegendaryCelebration ? { boxShadow: '0 0 18px #ffd700, 0 0 36px #ffd70080', borderColor: '#ffd700' } : undefined}>
      <div className="rr-ach-icon" style={{ color: achievement.color, borderColor: achievement.color }}>
        <i className={`fas ${achievement.icon}`}></i>
      </div>
      <div>
        <p className="rr-font-cinzel text-xs font-bold" style={{ color: 'var(--rr-a)' }}>
          {isLegendaryCelebration ? 'UMA LENDA DESPERTA!' : 'CONQUISTA DESBLOQUEADA!'}
        </p>
        <p className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-al)' }}>
          {achievement.name}
        </p>
        <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
          {achievement.description}
        </p>
      </div>
    </div>
  );
}

// ===== Componente: Achievements Modal =====
function AchievementsModal({
  unlocked,
  lastSeenAchievementsCount = 0,
  seenAchievements,
  globalStats,
  onClose,
}: {
  unlocked: Set<string>;
  lastSeenAchievementsCount?: number;
  seenAchievements: Set<string>;
  globalStats?: { totalSummons: number; totalFusions: number; totalWins: number; maxStreak: number; day: number; gold: number; gallerySize: number };
  onClose: () => void;
}) {
  // Task 0809-16: agrupar conquistas por raridade.
  // - Conquistas comuns (não-hidden) em uma seção "Conquistas"
  // - Conquistas secretas (hidden) em uma seção separada "Conquistas Secretas"
  // Cada seção mostra seu próprio progresso X/Y e usa headers estilizados.
  const commonAchievements = ACHIEVEMENTS.filter((a) => !a.hidden);
  const secretAchievements = ACHIEVEMENTS.filter((a) => !!a.hidden);
  const commonUnlocked = commonAchievements.filter((a) => unlocked.has(a.id)).length;
  const secretUnlocked = secretAchievements.filter((a) => unlocked.has(a.id)).length;
  // 0809-fix: chevrons para expandir/recolher cada seção de conquistas
  const [commonExpanded, setCommonExpanded] = useState(true);
  const [secretExpanded, setSecretExpanded] = useState(true);

  // Renderiza um card de conquista. Conquistas hidden mostram "???" até serem desbloqueadas;
  // conquistas comuns mostram nome/descrição mesmo bloqueadas.
  const renderCard = (a: Achievement) => {
    const got = unlocked.has(a.id);
    const hideDetails = !got && !!a.hidden;
    const isNew = got && !seenAchievements.has(a.id); // desbloqueada mas não vista
    return (
      <div
        key={a.id}
        className={`rr-gallery-card ${got ? '' : 'locked'}`}
        style={isNew ? {
          boxShadow: `0 0 12px ${a.color}, 0 0 24px ${a.color}80`,
          border: `2px solid ${a.color}`,
          animation: 'rr-shiny-pulse 1.5s ease-in-out infinite',
        } : undefined}
      >
        <div
          style={{
            height: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 28,
            color: got ? a.color : 'var(--rr-m)',
          }}
        >
          <i className={`fas ${a.icon}`}></i>
          {isNew && (
            <span style={{
              position: 'absolute',
              top: 2,
              right: 4,
              fontSize: 8,
              fontWeight: 800,
              color: '#000',
              background: a.color,
              borderRadius: 3,
              padding: '1px 4px',
              letterSpacing: 0.5,
              boxShadow: `0 0 6px ${a.color}`,
            }}>NOVO</span>
          )}
        </div>
        <p className="rr-font-cinzel text-xs font-bold mt-1" style={{ color: got ? 'var(--rr-al)' : 'var(--rr-m)' }}>
          {hideDetails ? '???' : a.name}
        </p>
        <p className="text-xs" style={{ color: got ? 'var(--rr-t)' : 'var(--rr-m)' }}>
          {hideDetails ? 'Bloqueado' : a.description}
        </p>
      </div>
    );
  };

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div className="rr-card anim-slide" style={{ maxWidth: 720, width: '95%', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        {/* Scroll ÚNICO do modal (maxHeight 90vh + overflowY auto aqui no container).
            Os grids internos NÃO têm scroll próprio (maxHeight:none, overflow:visible)
            — assim há apenas uma barra de rolagem geral para todas as conquistas. */}
        <div className="flex justify-between items-center mb-3 sticky top-0" style={{ background: 'var(--rr-c)', zIndex: 10, padding: '8px 0' }}>
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-trophy mr-2"></i>Conquistas
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
              Desbloqueadas: {unlocked.size}/{ACHIEVEMENTS.length}
            </span>
            <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
              <i className="fas fa-xmark"></i>
            </button>
          </div>
        </div>
        {globalStats && (
          <div className="rr-stats-global">
            <div className="rr-stat-global-card">
              <div className="rr-stat-global-value">{globalStats.totalSummons}</div>
              <div className="rr-stat-global-label">Invocacoes</div>
            </div>
            <div className="rr-stat-global-card">
              <div className="rr-stat-global-value">{globalStats.totalFusions}</div>
              <div className="rr-stat-global-label">Fusoes</div>
            </div>
            <div className="rr-stat-global-card">
              <div className="rr-stat-global-value">{globalStats.totalWins}</div>
              <div className="rr-stat-global-label">Vitorias</div>
            </div>
            <div className="rr-stat-global-card">
              <div className="rr-stat-global-value">{globalStats.maxStreak}</div>
              <div className="rr-stat-global-label">Maior Seq</div>
            </div>
            <div className="rr-stat-global-card">
              <div className="rr-stat-global-value">{globalStats.day}</div>
              <div className="rr-stat-global-label">Dia</div>
            </div>
            <div className="rr-stat-global-card">
              <div className="rr-stat-global-value">{globalStats.gallerySize}</div>
              <div className="rr-stat-global-label">Formas</div>
            </div>
          </div>
        )}

        {/* ===== Seção: Conquistas (comuns) ===== */}
        <div
          className="flex items-center gap-2 mt-3 mb-2 px-1"
          style={{ cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setCommonExpanded((v) => !v)}
        >
          <i className={`fas fa-chevron-${commonExpanded ? 'down' : 'right'}`} style={{ color: 'var(--rr-m)', fontSize: 10, width: 12 }}></i>
          <i className="fas fa-trophy" style={{ color: '#f0c040' }}></i>
          <h4 className="rr-font-cinzel text-sm font-bold" style={{ color: '#f0c040' }}>
            Conquistas
          </h4>
          <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
            {commonUnlocked}/{commonAchievements.length}
          </span>
        </div>
        {commonExpanded && (
          <div className="rr-gallery-grid" style={{ maxHeight: 'none', overflow: 'visible' }}>
            {commonAchievements.map(renderCard)}
          </div>
        )}

        {/* ===== Separador visual ===== */}
        <hr style={{ margin: '16px 0', border: 'none', borderTop: '1px solid var(--rr-br)' }} />

        {/* ===== Seção: Conquistas Secretas ===== */}
        <div
          className="flex items-center gap-2 mb-2 px-1"
          style={{ cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setSecretExpanded((v) => !v)}
        >
          <i className={`fas fa-chevron-${secretExpanded ? 'down' : 'right'}`} style={{ color: 'var(--rr-m)', fontSize: 10, width: 12 }}></i>
          <i className="fas fa-eye-slash" style={{ color: '#a855f7' }}></i>
          <h4 className="rr-font-cinzel text-sm font-bold" style={{ color: '#a855f7' }}>
            Conquistas Secretas
          </h4>
          <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
            {secretUnlocked}/{secretAchievements.length}
          </span>
        </div>
        {secretExpanded && (
          <div className="rr-gallery-grid" style={{ maxHeight: 'none', overflow: 'visible' }}>
            {secretAchievements.map(renderCard)}
          </div>
        )}
      </div>
    </div>
  );
}

// ===== Componente: Tutorial Modal =====
function TutorialModal({ onClose }: { onClose: () => void }) {
  const steps = [
    { icon: 'fa-scroll', title: 'Desenhe a Runa', text: 'Na tela de invocação, desenhe uma runa no canvas. O formato da runa determina o elemento e a forma do monstro.' },
    { icon: 'fa-hat-wizard', title: 'Invoque seu Monstro', text: 'Após desenhar, clique em Invocar. Um monstro nascerá baseado na sua runa. Dê um nome e leve-o ao rancho.' },
    { icon: 'fa-drumstick-bite', title: 'Alimente e Treine', text: 'No rancho, use Alimentar para restaurar fome/HP e Treinar para ganhar status. Cada ação custa ouro e energia.' },
    { icon: 'fa-bolt', title: 'Lute em Batalhas', text: 'Clique em Lutar para enfrentar inimigos selvagens. Vença para ganhar ouro e EXP. Continue lutando para inimigos mais fortes e recompensas maiores!' },
    { icon: 'fa-heart', title: 'Dê Carinho', text: 'Clique no seu monstro no canvas do rancho para dar carinho. Isso aumenta a felicidade (+5/dia). Monstros felizes obedecem melhor!' },
    { icon: 'fa-snowflake', title: 'CRYO e Fusão', text: 'Congele monstros no CRYO para guardar. Selecione 2 no menu de Fusão para combiná-los. O resultado herda parte dos status dos pais, mas reinicia no nível 1.' },
    { icon: 'fa-bed', title: 'Descanse', text: 'Use Descansar para avançar o dia e restaurar energia. Cuidado: felicidade e fome diminuem ao descansar.' },
    { icon: 'fa-triangle-exclamation', title: 'Cuidado com a Morte', text: 'Se o HP do seu monstro zerar em batalha, ele morre permanentemente! Monstros muito tristes podem se recusar a obedecer.' },
  ];
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div className="rr-card anim-slide" style={{ maxWidth: 560, width: '95%', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-3 sticky top-0">
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-book-open mr-2"></i>Como Jogar
          </h3>
          <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
            <i className="fas fa-xmark"></i>
          </button>
        </div>
        <div className="flex flex-col gap-2">
          {steps.map((s, i) => (
            <div key={i} className="rr-tutorial-step">
              <div className="rr-tutorial-num">{i + 1}</div>
              <div className="flex-1">
                <p className="rr-font-cinzel text-sm font-bold mb-1" style={{ color: 'var(--rr-al)' }}>
                  <i className={`fas ${s.icon} mr-2`} style={{ color: 'var(--rr-a)' }}></i>
                  {s.title}
                </p>
                <p className="text-xs" style={{ color: 'var(--rr-t)', lineHeight: 1.5 }}>
                  {s.text}
                </p>
              </div>
            </div>
          ))}
        </div>
        <button className="rr-btn rr-btn-fuse mt-3 w-full" onClick={onClose}>
          <i className="fas fa-check mr-2"></i>Entendi, vamos jogar!
        </button>
      </div>
    </div>
  );
}

// ===== Componente: Quests Diárias Modal =====
function QuestsModal({
  quests,
  previousQuests,
  weeklyQuests,
  previousWeeklyQuests,
  monthlyQuests,
  previousMonthlyQuests,
  day,
  week,
  month,
  currentDay,
  onClaim,
  onClose,
}: {
  quests?: { id: string; type: string; target: number; progress: number; rewardGold: number; rewardExp: number; claimed: boolean; label: string; name?: string; description?: string; icon: string }[];
  previousQuests?: { id: string; type: string; target: number; progress: number; rewardGold: number; rewardExp: number; claimed: boolean; label: string; name?: string; description?: string; icon: string }[];
  weeklyQuests?: { id: string; type: string; target: number; progress: number; rewardGold: number; rewardExp: number; claimed: boolean; label: string; name?: string; description?: string; icon: string }[];
  previousWeeklyQuests?: { id: string; type: string; target: number; progress: number; rewardGold: number; rewardExp: number; claimed: boolean; label: string; name?: string; description?: string; icon: string }[];
  monthlyQuests?: { id: string; type: string; target: number; progress: number; rewardGold: number; rewardExp: number; claimed: boolean; label: string; name?: string; description?: string; icon: string }[];
  previousMonthlyQuests?: { id: string; type: string; target: number; progress: number; rewardGold: number; rewardExp: number; claimed: boolean; label: string; name?: string; description?: string; icon: string }[];
  day?: number;
  week?: number;
  month?: number;
  currentDay?: number;
  onClaim: (questId: string) => void;
  onClose: () => void;
}) {
  type QuestItem = { id: string; type: string; target: number; progress: number; rewardGold: number; rewardExp: number; claimed: boolean; label: string; name?: string; description?: string; icon: string; rewardItemId?: string; rewardRecipeId?: string };
  const renderQuest = (q: QuestItem, kind: 'daily' | 'weekly' | 'monthly' = 'daily', isGracePeriod = false) => {
    const safeTarget = q.target > 0 ? q.target : 1;
    const pct = Math.min(100, (q.progress / safeTarget) * 100);
    const complete = q.progress >= q.target;
    const accent = kind === 'weekly' ? '#a855f7' : kind === 'monthly' ? '#f59e0b' : 'var(--rr-a)';
    const bgGradient =
      kind === 'weekly'
        ? 'linear-gradient(135deg, rgba(155,89,182,.05), rgba(0,0,0,.3))'
        : kind === 'monthly'
        ? 'linear-gradient(135deg, rgba(245,158,11,.05), rgba(0,0,0,.3))'
        : undefined;
    const fillGradient = complete
      ? kind === 'weekly'
        ? 'linear-gradient(90deg,#9b59b6,#a855f7)'
        : kind === 'monthly'
        ? 'linear-gradient(90deg,#d97706,#f59e0b)'
        : 'linear-gradient(90deg,#d4a017,#f0c040)'
      : 'linear-gradient(90deg,#3498db,#5dade2)';
    return (
      <div
        key={q.id}
        className="rr-quest-card"
        style={{
          opacity: q.claimed ? 0.5 : 1,
          borderColor: complete && !q.claimed ? accent : 'var(--rr-br)',
          background: bgGradient,
        }}
      >
        <div className="flex items-center gap-3">
          <div className="rr-quest-icon" style={{ color: complete ? accent : 'var(--rr-m)' }}>
            <i className={`fas ${q.icon}`}></i>
          </div>
          <div className="flex-1 min-w-0">
            {/* Nome da quest (destaque) + badge de período de carência */}
            <p className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-t)', display: 'flex', alignItems: 'center', gap: 6 }}>
              {q.name || q.label}
              {isGracePeriod && (
                <span style={{ fontSize: 9, color: '#e67e22', border: '1px solid #e67e22', borderRadius: 3, padding: '0 3px', fontWeight: 700 }}>
                  EXPIRANDO
                </span>
              )}
            </p>
            {/* Descrição explicativa */}
            {q.description && (
              <p className="text-xs mt-0.5" style={{ color: 'var(--rr-m)', lineHeight: 1.3 }}>
                {q.description}
              </p>
            )}
            {/* Saves antigos sem descrição caem no label */}
            {!q.description && (
              <p className="text-xs mt-0.5" style={{ color: 'var(--rr-br)' }}>{q.label}</p>
            )}
            <div className="rr-stat-bar mt-1" style={{ height: 6 }}>
              <div
                className="rr-stat-fill"
                style={{
                  width: `${pct}%`,
                  background: fillGradient,
                }}
              ></div>
            </div>
            <div className="flex justify-between mt-1">
              <span className="text-xs" style={{ color: 'var(--rr-m)' }}>
                {q.progress}/{q.target}
              </span>
              <span className="text-xs" style={{ color: 'var(--rr-al)' }}>
                <i className="fas fa-coins mr-1"></i>{q.rewardGold} · <i className="fas fa-star mr-1"></i>{q.rewardExp} EXP
                {q.rewardItemId && (() => {
                  const def = getItemDef(q.rewardItemId);
                  return def ? <span style={{ color: def.color }}> · <i className={`fas ${def.icon} mr-1`}></i>{def.name}</span> : null;
                })()}
                {q.rewardRecipeId && (() => {
                  const def = getItemDef(q.rewardRecipeId);
                  return def ? <span style={{ color: '#daa520' }}> · <i className="fas fa-scroll mr-1"></i>Receita: {def.name}</span> : null;
                })()}
              </span>
            </div>
          </div>
          {complete && !q.claimed ? (
            <button className="rr-btn rr-btn-sm rr-btn-fuse" onClick={() => onClaim(q.id)}>
              <i className="fas fa-gift mr-1"></i>Resgatar
            </button>
          ) : q.claimed ? (
            <span style={{ color: '#2ecc71', fontSize: 18 }}>
              <i className="fas fa-check-circle"></i>
            </span>
          ) : (
            <span style={{ color: 'var(--rr-br)', fontSize: 18 }}>
              <i className="fas fa-clock"></i>
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div className="rr-card anim-slide" style={{ maxWidth: 480, width: '95%', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-3 sticky top-0">
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-scroll mr-2"></i>Desafios
          </h3>
          <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
            <i className="fas fa-xmark"></i>
          </button>
        </div>

        {/* Daily quests — REMOVIDAS (Task 1A) */}
        {/* As quests diárias foram removidas do jogo. A seção era renderizada
            aqui antes, mas como generateDailyQuests agora retorna [],
            não há nada para mostrar. Mantida a chamada das props `quests`,
            `previousQuests` e `day` no componente para compat, mas não renderizadas. */}

        {/* Weekly quests */}
        {weeklyQuests && weeklyQuests.length > 0 && week !== undefined && (
          <div className="mb-2">
            <div className="flex items-center justify-between mb-1">
              <p className="rr-font-cinzel text-xs font-bold" style={{ color: '#a855f7' }}>
                <i className="fas fa-calendar-week mr-1"></i>DESAFIOS SEMANAIS — Semana {week + 1}
              </p>
              {currentDay != null && (
                <span className="text-[11px]" style={{ color: 'var(--rr-m)' }}>
                  Dias restantes: {7 - ((currentDay - 1) % 7)}
                </span>
              )}
            </div>
            <p className="text-xs mb-2" style={{ color: 'var(--rr-m)' }}>
              Resetam a cada 7 dias. 3 desafios por semana.
            </p>
            <div className="flex flex-col gap-2">
              {weeklyQuests.map((q) => renderQuest(q, 'weekly', false))}
            </div>
          </div>
        )}

        {/* Weekly quests grace period */}
        {previousWeeklyQuests && previousWeeklyQuests.filter(q => !q.claimed).length > 0 && (
          <div className="mb-2">
            <p className="rr-font-cinzel text-xs font-bold mb-1" style={{ color: '#e67e22' }}>
              <i className="fas fa-clock mr-1"></i>SEMANAIS EXPIRANDO — Resgate esta semana!
            </p>
            <div className="flex flex-col gap-2">
              {previousWeeklyQuests.filter(q => !q.claimed).map((q) => renderQuest(q, 'weekly', true))}
            </div>
          </div>
        )}

        {/* Monthly quests */}
        {monthlyQuests && monthlyQuests.length > 0 && month !== undefined && (
          <div className="mb-2">
            <div className="flex items-center justify-between mb-1">
              <p className="rr-font-cinzel text-xs font-bold" style={{ color: '#f59e0b' }}>
                <i className="fas fa-calendar-days mr-1"></i>DESAFIOS MENSAIS — Mês {month + 1}
              </p>
              {currentDay != null && (
                <span className="text-[11px]" style={{ color: 'var(--rr-m)' }}>
                  Dias restantes: {30 - ((currentDay - 1) % 30)}
                </span>
              )}
            </div>
            <p className="text-xs mb-2" style={{ color: 'var(--rr-m)' }}>
              Resetam a cada 30 dias. 3 desafios por mês.
            </p>
            <div className="flex flex-col gap-2">
              {monthlyQuests.map((q) => renderQuest(q, 'monthly', false))}
            </div>
          </div>
        )}

        {/* Monthly quests grace period */}
        {previousMonthlyQuests && previousMonthlyQuests.filter(q => !q.claimed).length > 0 && (
          <div className="mb-2">
            <p className="rr-font-cinzel text-xs font-bold mb-1" style={{ color: '#e67e22' }}>
              <i className="fas fa-clock mr-1"></i>MENSAIS EXPIRANDO — Resgate este mês!
            </p>
            <div className="flex flex-col gap-2">
              {previousMonthlyQuests.filter(q => !q.claimed).map((q) => renderQuest(q, 'monthly', true))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ===== Componente: Confirm Modal (para ações destrutivas) =====
function ConfirmModal({
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
  danger = true,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  danger?: boolean;
}) {
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 120 }}>
      <div className="rr-card anim-slide" style={{ maxWidth: 400, width: '90%' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-3">
          <i className={`fas ${danger ? 'fa-triangle-exclamation' : 'fa-circle-question'} text-xl`} style={{ color: danger ? '#e67e22' : 'var(--rr-a)' }}></i>
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            {title}
          </h3>
        </div>
        <p className="text-xs mb-4" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
          {message}
        </p>
        <div className="flex gap-2 justify-end">
          <button className="rr-btn rr-btn-sm" onClick={onClose}>
            <i className="fas fa-xmark mr-1"></i>{cancelLabel}
          </button>
          <button className={`rr-btn rr-btn-sm ${danger ? 'rr-btn-danger' : 'rr-btn-fuse'}`} onClick={() => { onConfirm(); onClose(); }}>
            <i className={`fas ${danger ? 'fa-check' : 'fa-check'} mr-1`}></i>{confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ===== Componente: Shop Modal =====
// Card da loja: tocar fora do botão traz o item para a frente com a descrição inteira.
function ShopCard({ className, style, children }: { className: string; style: CSSProperties; children: ReactNode }) {
  const [root, setRoot] = useState<Element | null>(null);
  return (
    <div
      className={className}
      style={style}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        SFX.click();
        setRoot(e.currentTarget.closest('.rr-root') || document.body);
      }}
    >
      {children}
      {root && createPortal(
        <div className="rr-shop-focus-backdrop" onClick={(e) => { e.stopPropagation(); setRoot(null); }}>
          <div className="rr-card anim-slide rr-shop-focus" style={{ borderColor: style.borderColor }} onClick={(e) => e.stopPropagation()}>
            {children}
          </div>
        </div>,
        root,
      )}
    </div>
  );
}

function ShopModal({
  gold,
  onBuy,
  onBuyEventItem,
  onClose,
  hasMonster,
  elixirUses,
  elixirWeek,
  elixirPerMonster,
  tonicUses,
  tonicWeek,
  currentWeek,
  lastEnergyPotionWeek,
  lastFeastWeek,
  lastGoldSeedWeek,
  goldSeedActive,
  expCrystalUses,
  monster,
  currentDay,
  eventItemUsesToday,
}: {
  gold: number;
  onBuy: (itemId: string, cost?: number) => void;
  /** Callback de compra de item sazonal. Se undefined, botões de evento ficam desabilitados. */
  onBuyEventItem?: (item: EventItem) => void;
  onClose: () => void;
  hasMonster: boolean;
  elixirUses: Record<string, number>; // semanal por tipo
  elixirWeek: number;
  elixirPerMonster: Record<string, number>; // por tipo (max 5 cada)
  tonicUses: number; // semanal (0-3)
  tonicWeek: number;
  lastEnergyPotionWeek: number;
  lastFeastWeek: number;
  currentWeek: number;
  lastGoldSeedWeek: number;
  goldSeedActive: boolean;
  expCrystalUses: number;
  monster: import('./types').Monster | null;
  currentDay: number;
  /** Contagem diária de uso de itens de evento sazonal (chave = item.id). */
  eventItemUsesToday?: Record<string, number>;
}) {
  const ELIXIR_MAX = 2; // 2 elixires por semana (todos combinados)
  const TONIC_MAX = 3; // 3 tônicos por semana
  const EXP_CRYSTAL_MAX = 5; // 5x por semana

  // ===== Eventos sazonais ativos =====
  const activeEvents = getActiveEvents(currentDay);
  const activeEventItems = getActiveEventItems(currentDay);
  const activePromotions = getActivePromotions(currentDay);
  // Mapa de shopItemId → promoção ativa (maior desconto vence, mas como cada item é
  // tipicamente promovido por um único festival por vez, pegamos o primeiro match).
  const promoByItemId = new Map<string, (typeof activePromotions)[number]>();
  for (const p of activePromotions) {
    const existing = promoByItemId.get(p.shopItemId);
    if (!existing || p.discountPercent > existing.discountPercent) {
      promoByItemId.set(p.shopItemId, p);
    }
  }
  const eventItemsSupported = !!onBuyEventItem;

  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div className="rr-card anim-slide" style={{ maxWidth: 600, width: '95%', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-3 sticky top-0" style={{ background: 'var(--rr-c)', zIndex: 10, padding: '4px 0' }}>
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-store mr-2"></i>Loja
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold" style={{ color: 'var(--rr-al)' }}>
              <i className="fas fa-coins mr-1"></i>{gold}
            </span>
            <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
              <i className="fas fa-xmark"></i>
            </button>
          </div>
        </div>
        <p className="text-xs mb-3" style={{ color: 'var(--rr-m)' }}>
          Compre pocoes e elixires permanentes. Itens permanentes afetam apenas o monstro ativo.
        </p>

        {/* ===== SEÇÃO: Evento Sazonal ===== */}
        {activeEvents.length > 0 && (
          <div className="mb-4">
            <h4
              className="rr-font-cinzel text-sm font-bold mb-2 flex items-center gap-2"
              style={{ color: 'var(--rr-al)' }}
            >
              <i className="fas fa-calendar-star"></i>
              EVENTO SAZONAL
            </h4>
            {activeEvents.map((ev) => (
              <div
                key={ev.id}
                className="mb-2"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: `linear-gradient(90deg, ${ev.color}22, transparent)`,
                  borderLeft: `3px solid ${ev.color}`,
                }}
              >
                <span style={{ fontSize: 22, lineHeight: 1 }}>{ev.themeEmoji}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="rr-font-cinzel" style={{ fontSize: 12, fontWeight: 700, color: ev.color }}>
                    {ev.name}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--rr-m)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {ev.description}
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: ev.color,
                    background: 'rgba(0,0,0,.35)',
                    border: `1px solid ${ev.color}66`,
                    borderRadius: 6,
                    padding: '2px 6px',
                    whiteSpace: 'nowrap',
                  }}
                  title="Dias restantes do festival"
                >
                  {ev.daysRemaining(currentDay)} dias
                </span>
              </div>
            ))}

            {/* Itens exclusivos do evento */}
            <div className="rr-gallery-grid rr-scroll-thin">
              {activeEventItems.map((item) => {
                const canAfford = gold >= item.cost;
                const maxPerDay = item.maxPerDay ?? 2;
                const usesToday = eventItemUsesToday?.[item.id] ?? 0;
                const reachedDailyLimit = usesToday >= maxPerDay;
                const canBuy = eventItemsSupported && canAfford && !reachedDailyLimit;
                let reason = '';
                if (!eventItemsSupported) reason = 'Em breve';
                else if (!canAfford) reason = 'Ouro insuficiente';
                else if (reachedDailyLimit) reason = `Limite ${maxPerDay}/dia`;
                return (
                  <ShopCard
                    key={item.id}
                    className={`rr-shop-card ${!canBuy ? 'rr-shop-card-disabled' : ''}`}
                    style={{
                      opacity: canBuy ? 1 : 0.6,
                      filter: canBuy ? 'none' : 'grayscale(0.7)',
                      position: 'relative',
                      display: 'flex',
                      flexDirection: 'column',
                      borderColor: item.color,
                    }}
                  >
                    {/* Badge de evento no canto superior esquerdo */}
                    <span
                      style={{
                        position: 'absolute',
                        top: 4,
                        left: 4,
                        fontSize: 9,
                        fontWeight: 800,
                        fontFamily: "'Cinzel', serif",
                        color: item.color,
                        background: 'rgba(0,0,0,.55)',
                        border: `1px solid ${item.color}`,
                        borderRadius: 4,
                        padding: '1px 4px',
                        zIndex: 2,
                      }}
                      title="Item sazonal — disponível apenas durante o festival"
                    >
                      E
                    </span>
                    {/* Contador diário no canto superior direito */}
                    <span
                      style={{
                        position: 'absolute',
                        top: 4,
                        right: 4,
                        fontSize: 10,
                        fontWeight: 700,
                        fontFamily: "'Cinzel', serif",
                        color: reachedDailyLimit ? '#888' : item.color,
                        background: 'rgba(0,0,0,.5)',
                        border: `1px solid ${reachedDailyLimit ? '#666' : item.color}`,
                        borderRadius: 6,
                        padding: '1px 5px',
                        zIndex: 2,
                      }}
                      title={`${usesToday}/${maxPerDay} por dia durante o evento`}
                    >
                      {usesToday}/{maxPerDay}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 44, fontSize: 26, color: item.color, flexShrink: 0 }}>
                      <i className={`fas ${item.icon}`}></i>
                    </div>
                    <p className="rr-font-cinzel text-xs font-bold mt-1" style={{ color: 'var(--rr-al)', minHeight: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {item.name}
                    </p>
                    <p className="text-xs" style={{ color: 'var(--rr-m)', height: 32, lineHeight: 1.3, overflow: 'hidden', display: 'flex', alignItems: 'flex-start' }}>
                      {item.description}
                    </p>
                    <div style={{ marginTop: 'auto', paddingTop: 8 }}>
                      <button
                        className="rr-btn rr-btn-xs w-full"
                        disabled={!canBuy}
                        onClick={() => onBuyEventItem && onBuyEventItem(item)}
                        style={canBuy ? { borderColor: item.color, color: item.color } : { cursor: 'not-allowed', opacity: 0.6, color: '#888', borderColor: '#666' }}
                        title={canBuy ? '' : reason}
                      >
                        {canBuy ? (
                          <><i className="fas fa-coins mr-1"></i>{item.cost}</>
                        ) : (
                          <span style={{ fontSize: 10 }}>{reason}</span>
                        )}
                      </button>
                    </div>
                  </ShopCard>
                );
              })}
            </div>

            {/* Promoções ativas (chips informativos) */}
            {activePromotions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {activePromotions.map((p, idx) => (
                  <span
                    key={`${p.shopItemId}-${idx}`}
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: '#f0c040',
                      background: 'rgba(0,0,0,.4)',
                      border: '1px solid #f0c04066',
                      borderRadius: 6,
                      padding: '2px 6px',
                    }}
                    title={p.label}
                  >
                    <i className="fas fa-tags mr-1"></i>
                    -{p.discountPercent}% · {p.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ===== SEÇÃO: Loja Geral ===== */}
        {activeEvents.length > 0 && (
          <h4 className="rr-font-cinzel text-sm font-bold mb-2 mt-1" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-bag-shopping mr-1"></i>Loja Geral
          </h4>
        )}
        <div className="rr-gallery-grid rr-scroll-thin">
          {SHOP_ITEMS.map((item) => {
            // Custo dinâmico: Elixir Maior (proporcional ao HP) e Cristal de EXP (escala semanal).
            // getDynamicCost retorna item.cost para itens sem custo variável.
            const expCrystalCostMod = item.id === 'exp_crystal' ? expCrystalUses * 15 : 0;
            const dynCost = getDynamicCost(item, monster, expCrystalCostMod);
            // Promoção sazonal ativa sobre este item?
            const promo = promoByItemId.get(item.id);
            const hasPromo = !!promo;
            const discountedCost = hasPromo
              ? Math.floor(dynCost * (1 - (promo as NonNullable<typeof promo>).discountPercent / 100))
              : dynCost;
            const discountPercent = hasPromo ? getItemDiscountPercent(item.id, currentDay) : 0;
            const effectiveCost = hasPromo ? discountedCost : dynCost;
            const canAfford = gold >= effectiveCost;
            const isTonic = !!item.effect.tempBuff;
            const isElixir = item.type === 'permanent' && !isTonic && item.id !== 'gold_seed';
            const elixirPerType = isElixir ? (elixirPerMonster[item.id] || 0) : 0;
            const ELIXIR_PER_TYPE_MAX = 5;
            // Tônicos: contador semanal (resetado quando a semana muda)
            const tonicCount = isTonic ? (tonicWeek === currentWeek ? tonicUses : 0) : 0;
            // Itens semanais (badge S no canto superior esquerdo) — tônicos são semanais, elixires não
            const isWeekly = item.id === 'potion_energy' || item.id === 'feast' || item.id === 'gold_seed' || item.id === 'exp_crystal' || isTonic;
            // Razão para estar indisponível (gray out)
            let reason = '';
            // FIX 0809-54: itens de cura (HP) não podem ser comprados com vida cheia (máx curável)
            // Exceção: Banquete Real não é bloqueado (também cura fome/felicidade/energia).
            // v0.17.3: potion_hp não é bloqueado (vai para inventário, não é uso imediato).
            if (hasMonster && monster && item.effect.hp && item.id !== 'feast' && item.id !== 'potion_hp') {
              const curableMax = getCurableHpMax(monster, currentDay);
              if (monster.hp >= curableMax) reason = 'Vida cheia';
            }
            if (!reason && !canAfford) reason = 'Ouro insuficiente';
            else if (item.type === 'permanent' && item.id !== 'gold_seed' && !hasMonster) reason = 'Sem monstro ativo';
            else if (isElixir && elixirPerType >= ELIXIR_PER_TYPE_MAX) reason = 'Limite Monstro';
            else if (isTonic && tonicCount >= TONIC_MAX) reason = 'Limite Semanal';
            else if (item.id === 'potion_energy' && lastEnergyPotionWeek === currentWeek) reason = 'Ja usada esta semana';
            else if (item.id === 'feast' && lastFeastWeek === currentWeek) reason = 'Ja usado esta semana';
            else if (item.id === 'gold_seed' && goldSeedActive) reason = 'Semente crescendo';
            else if (item.id === 'exp_crystal' && expCrystalUses >= EXP_CRYSTAL_MAX) reason = `Limite ${EXP_CRYSTAL_MAX}/semana`;

            const canBuy = !reason;
            // Texto guia que substitui o preço quando esgotado (sem caixa de texto adicional)
            let guideText = '';
            if (reason === 'Vida cheia') {
              guideText = 'Vida cheia';
            } else if (reason === 'Limite Semanal' || reason === 'Ja usada esta semana' || reason === 'Ja usado esta semana' || reason === 'Semente crescendo' || (item.id === 'exp_crystal' && expCrystalUses >= EXP_CRYSTAL_MAX)) {
              guideText = 'Limite Semanal';
            } else if (reason && (reason.includes('tonicos') || reason.includes('Elixir esgotado') || reason.includes('Buff'))) {
              guideText = 'Limite Monstro';
            }
            // Custo dinâmico do Cristal de EXP já incluído em dynCost acima.
            const displayCost = effectiveCost;
            return (
              <ShopCard key={item.id} className={`rr-shop-card ${!canBuy ? 'rr-shop-card-disabled' : ''}`} style={{ opacity: canBuy ? 1 : 0.6, filter: canBuy ? 'none' : 'grayscale(0.7)', position: 'relative', display: 'flex', flexDirection: 'column' }}>
                {/* Badge "S" semanal no canto superior esquerdo */}
                {isWeekly && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 4,
                      left: 4,
                      fontSize: 9,
                      fontWeight: 800,
                      fontFamily: "'Cinzel', serif",
                      color: '#3b82f6',
                      background: 'rgba(0,0,0,.6)',
                      border: '1px solid #3b82f6',
                      borderRadius: 4,
                      padding: '1px 4px',
                      zIndex: 2,
                    }}
                    title="Item semanal — limite de uso por semana"
                  >
                    S
                  </span>
                )}
                {/* Badge de promoção sazonal — canto inferior esquerdo (não conflita com contadores) */}
                {hasPromo && promo && (
                  <span
                    style={{
                      position: 'absolute',
                      bottom: 4,
                      left: 4,
                      fontSize: 9,
                      fontWeight: 800,
                      fontFamily: "'Cinzel', serif",
                      color: '#f0c040',
                      background: 'rgba(0,0,0,.65)',
                      border: '1px solid #f0c040',
                      borderRadius: 4,
                      padding: '1px 4px',
                      zIndex: 2,
                    }}
                    title={`${promo.label} — desconto de ${promo.discountPercent}%`}
                  >
                    -{promo.discountPercent}%
                  </span>
                )}
                {/* Contador de elixir: por tipo por monstro (0/5) no canto superior direito */}
                {isElixir && (
                  <span
                    className="rr-shop-elixir-count"
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      fontSize: 10,
                      fontWeight: 700,
                      fontFamily: "'Cinzel', serif",
                      color: elixirPerType >= ELIXIR_PER_TYPE_MAX ? '#888' : '#2ecc71',
                      background: 'rgba(0,0,0,.5)',
                      border: `1px solid ${elixirPerType >= ELIXIR_PER_TYPE_MAX ? '#666' : '#2ecc71'}`,
                      borderRadius: 6,
                      padding: '1px 5px',
                      zIndex: 2,
                    }}
                    title={`${elixirPerType}/${ELIXIR_PER_TYPE_MAX} deste tipo por monstro`}
                  >
                    {elixirPerType}/{ELIXIR_PER_TYPE_MAX}
                  </span>
                )}
                {/* Contador de Cristal de EXP (0/5 semanal) no canto superior direito */}
                {item.id === 'exp_crystal' && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      fontSize: 10,
                      fontWeight: 700,
                      fontFamily: "'Cinzel', serif",
                      color: expCrystalUses >= EXP_CRYSTAL_MAX ? '#888' : '#b388ff',
                      background: 'rgba(0,0,0,.5)',
                      border: `1px solid ${expCrystalUses >= EXP_CRYSTAL_MAX ? '#666' : '#b388ff'}`,
                      borderRadius: 6,
                      padding: '1px 5px',
                      zIndex: 2,
                    }}
                    title={`${expCrystalUses}/${EXP_CRYSTAL_MAX} por semana`}
                  >
                    {expCrystalUses}/{EXP_CRYSTAL_MAX}
                  </span>
                )}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 44, fontSize: 26, color: item.color, flexShrink: 0 }}>
                  <i className={`fas ${item.icon}`}></i>
                </div>
                <p className="rr-font-cinzel text-xs font-bold mt-1" style={{ color: 'var(--rr-al)', minHeight: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {item.name}
                </p>
                {/* Descrição alinhada: altura fixa para todos os cards (2 linhas máx) */}
                <p className="text-xs" style={{ color: 'var(--rr-m)', height: 32, lineHeight: 1.3, overflow: 'hidden', display: 'flex', alignItems: 'flex-start' }}>
                  {item.description}
                </p>
                {/* Bloco de preço justificado à parte inferior do card (mt-auto empurra para baixo) */}
                <div style={{ marginTop: 'auto', paddingTop: 8 }}>
                  <button
                    className="rr-btn rr-btn-xs w-full"
                    disabled={!canBuy}
                    onClick={() => onBuy(item.id, effectiveCost)}
                    style={canBuy ? { borderColor: item.color, color: item.color } : { cursor: 'not-allowed', opacity: 0.6, color: '#888', borderColor: '#666' }}
                    title={canBuy ? (hasPromo && promo ? promo.label : '') : reason}
                  >
                    {canBuy ? (
                      hasPromo && discountPercent > 0 ? (
                        <>
                          <s style={{ opacity: 0.55, fontSize: '0.85em', marginRight: 4 }}>{dynCost}</s>
                          <i className="fas fa-coins mr-1"></i>{displayCost}
                        </>
                      ) : (
                        <><i className="fas fa-coins mr-1"></i>{displayCost}</>
                      )
                    ) : guideText ? (
                      <span style={{ fontSize: 10 }}>{guideText}</span>
                    ) : (
                      <><i className="fas fa-coins mr-1"></i>{displayCost}</>
                    )}
                  </button>
                </div>
              </ShopCard>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ===== Componente: Event Modal (eventos aleatórios) =====
function EventModal({
  event,
  effects,
  onContinue,
  onCombat,
  disableIgnore,
}: {
  event: { type: string; title: string; description: string; icon: string; color: string; good: boolean; hasCombatOption?: boolean };
  effects: { goldDelta: number; hpDelta: number; energyDelta: number; happinessDelta: number; hungerDelta: number; expDelta: number };
  onContinue: () => void;
  onCombat?: () => void;
  disableIgnore?: boolean;
}) {
  const deltas: { label: string; value: number; color: string }[] = [];
  if (effects.goldDelta !== 0) deltas.push({ label: 'Ouro', value: effects.goldDelta, color: effects.goldDelta > 0 ? '#2ecc71' : '#e74c3c' });
  if (effects.hpDelta !== 0) deltas.push({ label: 'HP', value: effects.hpDelta, color: effects.hpDelta > 0 ? '#2ecc71' : '#e74c3c' });
  if (effects.energyDelta !== 0) deltas.push({ label: 'Energia', value: effects.energyDelta, color: effects.energyDelta > 0 ? '#2ecc71' : '#e74c3c' });
  if (effects.happinessDelta !== 0) deltas.push({ label: 'Felicidade', value: effects.happinessDelta, color: effects.happinessDelta > 0 ? '#2ecc71' : '#e74c3c' });
  if (effects.hungerDelta !== 0) deltas.push({ label: 'Fome', value: effects.hungerDelta, color: effects.hungerDelta > 0 ? '#2ecc71' : '#e74c3c' });
  if (effects.expDelta !== 0) deltas.push({ label: 'EXP', value: effects.expDelta, color: effects.expDelta > 0 ? '#2ecc71' : '#e74c3c' });

  return (
    <div className="rr-overlay rr-overlay-backdrop active" style={{ zIndex: 115 }}>
      <div className="rr-card anim-slide text-center" style={{ maxWidth: 420, width: '90%' }}>
        <div
          style={{
            width: 80,
            height: 80,
            margin: '0 auto 12px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 36,
            color: event.color,
            background: 'rgba(0,0,0,.4)',
            border: `2px solid ${event.color}`,
            boxShadow: `0 0 20px ${event.color}40`,
          }}
        >
          <i className={`fas ${event.icon}`}></i>
        </div>
        <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: event.color }}>
          {event.title}
        </h3>
        <p className="text-xs mb-3" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
          {event.description}
        </p>
        {deltas.length > 0 && (
          <div className="flex justify-center gap-2 mb-3 flex-wrap">
            {deltas.map((d) => (
              <span key={d.label} className="text-xs px-2 py-1 rounded" style={{ background: 'rgba(0,0,0,.4)', color: d.color, border: `1px solid ${d.color}40` }}>
                {d.label} {d.value > 0 ? '+' : ''}{d.value}
              </span>
            ))}
          </div>
        )}
        {event.hasCombatOption && onCombat ? (
          <div className="flex gap-2 justify-center">
            <button className="rr-btn" onClick={onContinue} disabled={disableIgnore} style={disableIgnore ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}>
              <i className="fas fa-coins mr-2"></i>Ignorar
            </button>
            <button className="rr-btn rr-btn-danger" onClick={onCombat}>
              <i className="fas fa-sword mr-2"></i>Lutar
            </button>
          </div>
        ) : (
          <button className="rr-btn rr-btn-fuse" onClick={onContinue}>
            <i className="fas fa-arrow-right mr-2"></i>Continuar
          </button>
        )}
      </div>
    </div>
  );
}

// ===== Componente: Settings Modal =====
function SettingsToggle({ label, desc, value, onChange: onToggle, icon }: { label: string; desc: string; value: boolean; onChange: () => void; icon: string }) {
  return (
    <div className="rr-settings-row" style={{ opacity: value ? 1 : 0.7 }}>
      <div className="flex items-center gap-3 flex-1">
        <i className={`fas ${icon}`} style={{ color: value ? 'var(--rr-a)' : 'var(--rr-m)', width: 20, textAlign: 'center', fontSize: 14 }}></i>
        <div className="flex-1">
          <p className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-t)' }}>{label}</p>
          <p className="text-xs" style={{ color: 'var(--rr-m)' }}>{desc}</p>
        </div>
      </div>
      <button
        className={`rr-toggle-switch ${value ? 'on' : 'off'}`}
        onClick={onToggle}
        aria-label={label}
      >
        <span className="rr-toggle-knob"></span>
      </button>
    </div>
  );
}

// Slider de volume estilizado (range input com fill colorido)
function SettingsSlider({ label, desc, value, onChange, icon, color }: { label: string; desc?: string; value: number; onChange: (v: number) => void; icon: string; color: string }) {
  const pct = Math.round(value * 100);
  return (
    <div className="rr-settings-row">
      <div className="flex items-center gap-3 flex-1">
        <i className={`fas ${icon}`} style={{ color: pct > 0 ? color : 'var(--rr-m)', width: 20, textAlign: 'center', fontSize: 14 }}></i>
        <div className="flex-1">
          <div className="flex justify-between items-baseline">
            <p className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-t)' }}>{label}</p>
            <span className="text-xs font-mono" style={{ color: pct > 0 ? color : 'var(--rr-m)' }}>{pct}%</span>
          </div>
          {desc && <p className="text-xs" style={{ color: 'var(--rr-m)' }}>{desc}</p>}
          <input
            type="range"
            min={0}
            max={100}
            value={pct}
            onChange={(e) => onChange(Number(e.target.value) / 100)}
            className="rr-volume-slider mt-1"
            style={{ accentColor: color }}
            aria-label={label}
          />
        </div>
      </div>
    </div>
  );
}

// Botão de seleção de engine de música (segmented control)
function SettingsEngineSelector({ value, onChange }: { value: 'classic' | 'tonejs' | 'adaptive'; onChange: (v: 'classic' | 'tonejs' | 'adaptive') => void }) {
  // Tone.js primeiro — é o padrão recomendado. Clássico (Web Audio puro) é a alternativa leve.
  const options: { id: 'classic' | 'tonejs' | 'adaptive'; label: string; desc: string }[] = [
    { id: 'tonejs', label: 'Tone.js', desc: 'Reverb + eco (rico)' },
    { id: 'classic', label: 'Classico', desc: 'Web Audio puro (leve)' },
    { id: 'adaptive', label: 'Adaptativo', desc: 'Em teste: reage ao monstro' },
  ];
  return (
    <div className="rr-settings-row">
      <div className="flex items-center gap-3 flex-1">
        <i className="fas fa-music" style={{ color: 'var(--rr-a)', width: 20, textAlign: 'center', fontSize: 14 }}></i>
        <div className="flex-1">
          <p className="rr-font-cinzel text-sm font-bold" style={{ color: 'var(--rr-t)' }}>Engine de Musica</p>
          <p className="text-xs" style={{ color: 'var(--rr-m)' }}>Sintetizador usado para a BGM</p>
          <div className="rr-segmented mt-1">
            {options.map((o) => (
              <button
                key={o.id}
                className={`rr-segmented-btn ${value === o.id ? 'active' : ''}`}
                onClick={() => onChange(o.id)}
                aria-pressed={value === o.id}
              >
                <span className="rr-font-cinzel text-xs font-bold">{o.label}</span>
                <span className="text-[10px]" style={{ color: value === o.id ? 'var(--rr-t)' : 'var(--rr-m)' }}>{o.desc}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface SettingsModalProps {
  onSave?: () => void;
  onLoad?: () => void;
  onExit?: () => void;
  settings: {
    soundEnabled: boolean;
    randomEventsEnabled: boolean;
    badEventsEnabled: boolean;
    animationsEnabled: boolean;
    tooltipsEnabled: boolean;
    pixelEffectsEnabled: boolean;
    musicEngine: 'classic' | 'tonejs' | 'adaptive';
    musicVolume: number;
    sfxVolume: number;
  };
  onChange: (key: string, value: boolean | number | string) => void;
  onClose: () => void;
}

function SettingsModal({
  settings,
  onChange,
  onClose,
  onSave,
  onLoad,
  onExit,
}: SettingsModalProps) {
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div className="rr-card anim-slide" style={{ maxWidth: 480, width: '95%', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-3 sticky top-0" style={{ background: 'var(--rr-c)', zIndex: 10, padding: '4px 0' }}>
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-gear mr-2"></i>Configuracoes
          </h3>
          <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
            <i className="fas fa-xmark"></i>
          </button>
        </div>
        <div className="flex flex-col gap-2">
          {(onSave || onLoad || onExit) && (
            <>
              <p className="rr-font-cinzel text-xs font-bold mt-1 mb-0" style={{ color: 'var(--rr-a)' }}>
                <i className="fas fa-floppy-disk mr-1"></i>JOGO
              </p>
              <div className="rr-save-actions">
                {onSave && (
                  <button className="rr-save-action-btn" onClick={onSave}>
                    <i className="fas fa-floppy-disk mr-1"></i>Salvar
                  </button>
                )}
                {onLoad && (
                  <button className="rr-save-action-btn" onClick={onLoad}>
                    <i className="fas fa-folder-open mr-1"></i>Carregar
                  </button>
                )}
                {onExit && (
                  <button className="rr-save-action-btn" onClick={onExit}>
                    <i className="fas fa-arrow-right-from-bracket mr-1"></i>Sair ao menu
                  </button>
                )}
              </div>
            </>
          )}
          {/* === Secao de Audio === */}
          <p className="rr-font-cinzel text-xs font-bold mt-1 mb-0" style={{ color: 'var(--rr-a)' }}>
            <i className="fas fa-headphones mr-1"></i>AUDIO
          </p>
          <SettingsToggle
            label="Efeitos Sonoros"
            desc="Ativar ou desativar todos os sons (SFX + musica)"
            value={settings.soundEnabled}
            onChange={() => onChange('soundEnabled', !settings.soundEnabled)}
            icon="fa-volume-high"
          />
          <SettingsEngineSelector
            value={settings.musicEngine}
            onChange={(v) => onChange('musicEngine', v)}
          />
          <SettingsSlider
            label="Volume da Musica"
            value={settings.musicVolume}
            onChange={(v) => onChange('musicVolume', v)}
            icon="fa-music"
            color="var(--rr-a)"
          />
          <SettingsSlider
            label="Volume dos Sons"
            value={settings.sfxVolume}
            onChange={(v) => onChange('sfxVolume', v)}
            icon="fa-bullhorn"
            color="var(--rr-al)"
          />
          {/* === Secao de Gameplay === */}
          <p className="rr-font-cinzel text-xs font-bold mt-2 mb-0" style={{ color: 'var(--rr-a)' }}>
            <i className="fas fa-gamepad mr-1"></i>GAMEPLAY
          </p>
          <SettingsToggle
            label="Eventos Aleatorios"
            desc="Eventos surpresa ao descansar (bons e ruins)"
            value={settings.randomEventsEnabled}
            onChange={() => onChange('randomEventsEnabled', !settings.randomEventsEnabled)}
            icon="fa-dice"
          />
          <SettingsToggle
            label="Eventos Ruins"
            desc="Permitir eventos negativos (perda de ouro/HP/energia)"
            value={settings.badEventsEnabled}
            onChange={() => onChange('badEventsEnabled', !settings.badEventsEnabled)}
            icon="fa-triangle-exclamation"
          />
          <SettingsToggle
            label="Animacoes"
            desc="Transicoes, pulinhos, coracoes e outros efeitos visuais"
            value={settings.animationsEnabled}
            onChange={() => onChange('animationsEnabled', !settings.animationsEnabled)}
            icon="fa-wand-magic-sparkles"
          />
          <SettingsToggle
            label="Tooltips"
            desc="Mostrar dicas ao passar o mouse nos botoes"
            value={settings.tooltipsEnabled}
            onChange={() => onChange('tooltipsEnabled', !settings.tooltipsEnabled)}
            icon="fa-circle-info"
          />
          <SettingsToggle
            label="Efeitos Pixel Art"
            desc="Fogos, numeros de dano flutuantes, cura animada e outros efeitos visuais"
            value={settings.pixelEffectsEnabled}
            onChange={() => onChange('pixelEffectsEnabled', !settings.pixelEffectsEnabled)}
            icon="fa-sparkles"
          />
          {/* === v0.40.9: Secao de export de dados (CSV para analise manual) === */}
          <p className="rr-font-cinzel text-xs font-bold mt-2 mb-0" style={{ color: 'var(--rr-a)' }}>
            <i className="fas fa-file-csv mr-1"></i>DADOS (CSV)
          </p>
          <div className="rr-save-actions">
            <button className="rr-save-action-btn" onClick={exportItemsCsv} title="Baixa runa_itens_equipamentos.csv (nome, origem, funcao)">
              <i className="fas fa-box-open mr-1"></i>Itens
            </button>
            <button className="rr-save-action-btn" onClick={exportAchievementsCsv} title="Baixa runa_conquistas.csv (todas as conquistas)">
              <i className="fas fa-trophy mr-1"></i>Conquistas
            </button>
            <button className="rr-save-action-btn" onClick={exportSpellsCsv} title="Baixa runa_magias.csv (custo, nivel e efeito)">
              <i className="fas fa-wand-sparkles mr-1"></i>Magias
            </button>
          </div>
          <p className="text-xs" style={{ color: 'var(--rr-m)' }}>
            Baixa planilhas (CSV) com todos os itens/equipamentos, conquistas e magias do jogo — para analise manual.
          </p>
        </div>
        <p className="text-xs mt-3 text-center" style={{ color: 'var(--rr-m)' }}>
          Configuracoes sao salvas no navegador, nao no save do jogo.
        </p>
      </div>
    </div>
  );
}

// ===== Componente: Element Type Table Modal =====
function ElementTableModal({ onClose }: { onClose: () => void }) {
  const elements = ['ignis', 'terra', 'aqua', 'ventus', 'umbra', 'lux'] as const;
  const strengths: Record<string, string[]> = {
    ignis: ['terra', 'ventus'],
    terra: ['aqua', 'lux'],
    aqua: ['ignis', 'umbra'],
    ventus: ['aqua', 'umbra'],
    umbra: ['lux', 'terra'],
    lux: ['umbra', 'ignis'],
  };
  const weaknesses: Record<string, string[]> = {
    ignis: ['aqua', 'lux'],
    terra: ['ignis', 'umbra'],
    aqua: ['terra', 'ventus'],
    ventus: ['ignis', 'terra'],
    umbra: ['aqua', 'lux'],
    lux: ['umbra', 'terra'],
  };
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div className="rr-card anim-slide" style={{ maxWidth: 520, width: '95%', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-3 sticky top-0">
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-table mr-2"></i>Tabela Elemental
          </h3>
          <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
            <i className="fas fa-xmark"></i>
          </button>
        </div>
        <p className="text-xs mb-3" style={{ color: 'var(--rr-m)' }}>
          Cada elemento e forte contra 2 e fraco contra 2. Dano x1.5 se forte, x0.7 se fraco.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs" style={{ borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid var(--rr-br)' }}>
                <th className="text-left p-2" style={{ color: 'var(--rr-m)' }}>Elemento</th>
                <th className="text-center p-2" style={{ color: '#2ecc71' }}>Forte vs</th>
                <th className="text-center p-2" style={{ color: '#e74c3c' }}>Fraco vs</th>
              </tr>
            </thead>
            <tbody>
              {elements.map((el) => {
                const info = EL[el];
                return (
                  <tr key={el} style={{ borderBottom: '1px solid var(--rr-br)' }}>
                    <td className="p-2">
                      <span className="rr-font-cinzel font-bold" style={{ color: info.color }}>
                        <i className={`fas ${info.icon} mr-1`}></i>{info.name}
                      </span>
                    </td>
                    <td className="p-2 text-center">
                      <div className="flex gap-1 justify-center flex-wrap">
                        {strengths[el].map((s) => (
                          <span key={s} className="rr-element-tag rr-element-strong" style={{ color: '#2ecc71', border: '1px solid rgba(46,204,113,.3)' }}>
                            <i className={`fas ${EL[s as keyof typeof EL].icon} mr-0.5`}></i>{EL[s as keyof typeof EL].name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="p-2 text-center">
                      <div className="flex gap-1 justify-center flex-wrap">
                        {weaknesses[el].map((w) => (
                          <span key={w} className="rr-element-tag rr-element-weak" style={{ color: '#e74c3c', border: '1px solid rgba(231,76,60,.3)' }}>
                            <i className={`fas ${EL[w as keyof typeof EL].icon} mr-0.5`}></i>{EL[w as keyof typeof EL].name}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs mt-3 text-center" style={{ color: 'var(--rr-m)' }}>
          Use esta tabela para escolher batalhas vantajosas!
        </p>
      </div>
    </div>
  );
}

// ===== LIST-0609-BATCH3: Componente: Skills Modal (Magias do monstro) =====
// Modal que lista todas as skills aprendidas pelo monstro (m.skills), exibindo
// ícone, nome, elemento, categoria, custo de energia, cooldown, descrição e
// tooltips com valores esperados (dano/cura/escudo) baseados nos stats atuais.
//
// Para skills com `damage`/`shield`/`selfHeal` numéricos, o valor é computado
// como `mult * statBase` (stat base depende do damageType: magical→magic,
// physical→attack, speed→speed; shield/heal/selfHeal usam as convenções existentes).
// Para skills com fórmula string (ex.: '1.5*spd+1.0*mag'), a fórmula é parseada
// e o valor absoluto é computado a partir dos stats atuais do monstro.
//
// Inspirado em parseStatFormula (useBattle.ts) mas sem dependência de BattleState
// (somente stats do monstro — não aplica buffs de skill em tempo real).
function computeDamageValue(
  formula: number | string | undefined,
  m: Monster,
  damageType?: 'physical' | 'magical' | 'speed',
): number | null {
  if (formula == null) return null;
  if (typeof formula === 'number') {
    // Dano numérico é um multiplicador (1.5 = 150% do stat base).
    const dt = damageType ?? 'magical';
    let statVal = m.magic;
    if (dt === 'physical') statVal = m.attack;
    else if (dt === 'speed') statVal = m.speed;
    return Math.floor(formula * statVal);
  }
  // String — parse igual a parseStatFormula do useBattle.ts (split em '+' e
  // cada termo `<mult>*<statKey>`).
  return parseStatString(formula, m);
}

// Shield numérico é valor absoluto (50 = absorve 50). Shield string é fórmula
// (ex.: '1.0*def+0.5*mag' → DEF + 0.5*MAG).
function computeShieldValue(formula: number | string | undefined, m: Monster): number | null {
  if (formula == null) return null;
  if (typeof formula === 'number') return Math.floor(formula);
  return parseStatString(formula, m);
}

// selfHeal é sempre uma fórmula string (ex.: '0.2*maxHp').
function computeSelfHealValue(formula: string | undefined, m: Monster): number | null {
  if (formula == null) return null;
  return parseStatString(formula, m);
}

// Parser de fórmula de stats (split em '+' e cada termo `<mult>*<statKey>`).
// Stats suportados: atk, def, spd, mag, maxHp (igual ao parseStatFormula do useBattle).
function parseStatString(formula: string, m: Monster): number {
  let total = 0;
  const terms = formula.split('+');
  for (const term of terms) {
    const trimmed = term.trim();
    const match = trimmed.match(/^(\d*\.?\d+)\*([a-zA-Z]+)$/);
    if (!match) continue;
    const mult = parseFloat(match[1]);
    const statKey = match[2].toLowerCase();
    let statVal = 0;
    if (statKey === 'atk') statVal = m.attack;
    else if (statKey === 'def') statVal = m.defense;
    else if (statKey === 'spd') statVal = m.speed;
    else if (statKey === 'mag') statVal = m.magic;
    else if (statKey === 'maxhp') statVal = m.maxHp;
    total += mult * statVal;
  }
  return Math.floor(total);
}

function SkillsModal({ monster, onClose }: { monster: Monster; onClose: () => void }) {
  const skillIds = monster.skills || [];
  // FIX 0809-86: inclui Ultimate Instável (unstableSkill) na lista de magias do rancho.
  // Antes, a skill instável só aparecia no BattleScreen (slot separado), não no modal de magias.
  const allSkillIds = monster.unstableSkill
    ? [...skillIds, monster.unstableSkill]
    : skillIds;
  // Agrupa skills por slot de nível (1/5/10/15/20/25) para exibição organizada.
  const slotLabel = (sk: Skill) =>
    sk.levelReq === 1 ? 'Básica' :
    sk.levelReq === 5 ? 'Geral' :
    sk.levelReq === 15 ? 'Super' :
    sk.levelReq === 20 ? '◈ Instável' :
    sk.levelReq === 25 ? 'Mestre' :
    sk.levelReq === 10 ? 'Elemental' : 'Skill';
  const catLabel = (sk: Skill) =>
    sk.category === 'offensive' ? 'Ofensiva' :
    sk.category === 'defensive' ? 'Defensiva' : 'Utilidade';
  const catColor = (sk: Skill) =>
    sk.category === 'offensive' ? '#e74c3c' :
    sk.category === 'defensive' ? '#2ecc71' : '#5dade2';
  const elementLabel = (sk: Skill) =>
    sk.element === 'general' ? 'Geral' : EL[sk.element as ElementKey]?.name ?? 'Geral';
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div
        className="rr-card anim-slide"
        style={{ maxWidth: 560, width: '95%', maxHeight: '90vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-3" style={{ background: 'var(--rr-b)', borderRadius: 8, padding: '8px 12px' }}>
          <h3 className="rr-font-cinzel text-base font-bold flex items-center" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-wand-sparkles mr-2"></i>Magias de {monster.name}
          </h3>
          <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px', flexShrink: 0 }} onClick={onClose} aria-label="Fechar">
            <i className="fas fa-xmark"></i>
          </button>
        </div>
        <p className="text-xs mb-3" style={{ color: 'var(--rr-m)' }}>
          Valores entre parênteses são estimativas baseadas nos stats atuais do monstro.
        </p>
        {allSkillIds.length === 0 ? (
          <p className="text-sm text-center py-4" style={{ color: 'var(--rr-m)' }}>
            <i className="fas fa-circle-info mr-1"></i>
            Nenhuma magia aprendida ainda. Suba de nível para aprender novas.
          </p>
        ) : (
          <div className="flex flex-col gap-2" style={{ maxHeight: '70vh', overflowY: 'auto', paddingRight: 4 }}>
            {allSkillIds.map((skillId) => {
              const sk = SKILLS[skillId];
              if (!sk) return null;
              const cd = getSkillCooldown(sk);
              // Computa valores esperados para o tooltip.
              const damageVal = computeDamageValue(sk.effect.damage, monster, sk.effect.damageType);
              const shieldVal = computeShieldValue(sk.effect.shield, monster);
              const selfHealVal = computeSelfHealValue(sk.effect.selfHeal, monster);
              const healFracVal = sk.effect.heal != null ? Math.floor(sk.effect.heal * monster.maxHp) : null;
              // Constrói a string de tooltip (linhas separadas por \n).
              const tipLines: string[] = [];
              if (damageVal != null) tipLines.push(`Dano: ~${damageVal}`);
              if (shieldVal != null) tipLines.push(`Escudo: ~${shieldVal}`);
              if (selfHealVal != null) tipLines.push(`Cura: ~${selfHealVal}`);
              else if (healFracVal != null) tipLines.push(`Cura: ~${healFracVal}`);
              if (sk.effect.reflectDamage != null) tipLines.push(`Reflete: ${Math.round(sk.effect.reflectDamage * 100)}% do dano`);
              if (sk.effect.lifeLeech != null) tipLines.push(`Life Leech: ${Math.round(sk.effect.lifeLeech * 100)}% do dano`);
              if (sk.chargeTurns === 1) tipLines.push('Carrega por 1 turno (+50% dano)');
              const tipStr = tipLines.join('\n');
              const isUnstable = sk.id.startsWith('unstable_');
              return (
                <div
                  key={skillId}
                  className={`rr-card flex items-start gap-2 p-2 ${isUnstable ? 'rr-skill-unstable' : ''}`}
                  style={{
                    borderColor: isUnstable ? '#9b59b6' : sk.color,
                    background: isUnstable ? 'rgba(155,89,182,.08)' : 'transparent',
                  }}
                  title={tipStr}
                >
                  <i
                    className={`fas ${sk.icon}`}
                    style={{ color: sk.color, fontSize: 20, width: 28, textAlign: 'center', flexShrink: 0, marginTop: 2 }}
                  ></i>
                  <div className="flex-1 min-w-0" style={{ minWidth: 0 }}>
                    <p className="text-sm font-bold" style={{ color: 'var(--rr-al)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {sk.name}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-0.5" style={{ fontSize: 10 }}>
                      <span style={{ color: sk.color, border: `1px solid ${sk.color}55`, borderRadius: 3, padding: '0 4px' }}>
                        {elementLabel(sk)}
                      </span>
                      <span style={{ color: catColor(sk), border: `1px solid ${catColor(sk)}55`, borderRadius: 3, padding: '0 4px' }}>
                        {catLabel(sk)}
                      </span>
                      <span style={{ color: 'var(--rr-m)', border: '1px solid var(--rr-br)', borderRadius: 3, padding: '0 4px' }}>
                        {slotLabel(sk)}
                      </span>
                    </div>
                    <p className="text-[11px] mt-1" style={{ color: 'var(--rr-m)', lineHeight: 1.4 }}>
                      {sk.description}
                    </p>
                    {/* Tooltips com valores esperados baseados nos stats atuais */}
                    {tipLines.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-1" style={{ fontSize: 10 }}>
                        {damageVal != null && (
                          <span style={{ color: '#e74c3c', fontWeight: 700 }}>
                            <i className="fas fa-burst mr-0.5"></i>Dano: ~{damageVal}
                          </span>
                        )}
                        {shieldVal != null && (
                          <span style={{ color: '#2ecc71', fontWeight: 700 }}>
                            <i className="fas fa-shield mr-0.5"></i>Escudo: ~{shieldVal}
                          </span>
                        )}
                        {selfHealVal != null && (
                          <span style={{ color: '#2ecc71', fontWeight: 700 }}>
                            <i className="fas fa-heart mr-0.5"></i>Cura: ~{selfHealVal}
                          </span>
                        )}
                        {selfHealVal == null && healFracVal != null && (
                          <span style={{ color: '#2ecc71', fontWeight: 700 }}>
                            <i className="fas fa-heart mr-0.5"></i>Cura: ~{healFracVal}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {/* Coluna direita: custo de energia + cooldown */}
                  <div className="flex flex-col items-end gap-1" style={{ flexShrink: 0, paddingLeft: 4 }}>
                    <span style={{ color: '#5dade2', fontWeight: 700, fontSize: 11, whiteSpace: 'nowrap' }} title="Custo de energia">
                      <i className="fas fa-bolt mr-0.5"></i>{sk.energyCost}
                    </span>
                    <span style={{ color: '#f0c040', fontWeight: 700, fontSize: 10, whiteSpace: 'nowrap' }} title="Cooldown (turnos)">
                      <i className="fas fa-clock-rotate-left mr-0.5"></i>CD {cd}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-3 pt-2" style={{ borderTop: '1px solid var(--rr-br)', fontSize: 10, color: 'var(--rr-m)', textAlign: 'center' }}>
          <i className="fas fa-circle-info mr-1"></i>
          Passe o mouse sobre uma magia para ver os valores esperados.
        </div>
      </div>
    </div>
  );
}

// ===== Componente: Detailed Stats Modal =====
function DetailedStatsModal({
  stats,
  battleHistory,
  monsterSeed,
  monsterName,
  onClose,
}: {
  stats: {
    totalSummons: number;
    totalFusions: number;
    totalWins: number;
    maxStreak: number;
    day: number;
    gold: number;
    gallerySize: number;
    achievementsCount: number;
    freezerSize: number;
  };
  battleHistory?: BattleHistoryEntry[];
  monsterSeed?: number;
  monsterName?: string;
  onClose: () => void;
}) {
  const statCards = [
    { label: 'Invocacoes', value: stats.totalSummons, icon: 'fa-hat-wizard', color: 'var(--rr-a)' },
    { label: 'Fusoes', value: stats.totalFusions, icon: 'fa-atom', color: '#9b59b6' },
    { label: 'Vitorias', value: stats.totalWins, icon: 'fa-shield', color: '#2ecc71' },
    { label: 'Maior Seq', value: stats.maxStreak, icon: 'fa-fire', color: '#ff6b35' },
    { label: 'Dia Atual', value: stats.day, icon: 'fa-sun', color: '#f39c12' },
    { label: 'Ouro', value: stats.gold, icon: 'fa-coins', color: 'var(--rr-al)' },
    { label: 'Formas', value: stats.gallerySize, icon: 'fa-book', color: '#b388ff' },
    { label: 'Conquistas', value: stats.achievementsCount, icon: 'fa-trophy', color: '#ffd700' },
    { label: 'CRYO', value: stats.freezerSize, icon: 'fa-snowflake', color: '#48d1cc' },
  ];
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose}>
      <div className="rr-card anim-slide" style={{ maxWidth: 480, width: '95%', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-3 sticky top-0">
          <h3 className="rr-font-cinzel text-lg font-bold" style={{ color: 'var(--rr-al)' }}>
            <i className="fas fa-chart-bar mr-2"></i>Estatisticas
          </h3>
          <button className="rr-btn rr-btn-sm" style={{ padding: '5px 10px' }} onClick={onClose}>
            <i className="fas fa-xmark"></i>
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2 mb-4">
          {statCards.map((s) => (
            <div key={s.label} className="rr-stat-global-card">
              <i className={`fas ${s.icon}`} style={{ color: s.color, fontSize: 18 }}></i>
              <div className="rr-stat-global-value" style={{ color: s.color }}>{s.value}</div>
              <div className="rr-stat-global-label">{s.label}</div>
            </div>
          ))}
        </div>
        {battleHistory && battleHistory.length > 0 && (
          <BattleHistorySection history={battleHistory} monsterSeed={monsterSeed} monsterName={monsterName} />
        )}
      </div>
    </div>
  );
}

// ===== Battle History Section (Task 12) =====
// Seção "Histórico de Batalhas" renderizada dentro do modal de Estatísticas.
// Mostra estatísticas resumidas (total, taxa de vitória, ouro/EXP ganhos,
// melhor sequência), breakdown de elementos enfrentados e a lista das últimas
// 20 batalhas com ícone de resultado colorido e linhas alternadas.
function BattleHistorySection({ history, monsterSeed, monsterName }: { history: BattleHistoryEntry[]; monsterSeed?: number; monsterName?: string }) {
  const [historyMode, setHistoryMode] = useState<'total' | 'monster'>('total');
  // Filtra histórico conforme o modo — usa seed (ID único) em vez de nome
  const filteredHistory = historyMode === 'monster' && monsterSeed != null
    ? history.filter(b => b.monsterSeed === monsterSeed)
    : history;
  const total = filteredHistory.length;
  const wins = filteredHistory.filter((b) => b.result === 'win').length;
  const losses = filteredHistory.filter((b) => b.result === 'lose').length;
  const flees = filteredHistory.filter((b) => b.result === 'flee').length;
  const winRate = total > 0 ? (wins / total) * 100 : 0;
  const totalGold = filteredHistory.reduce((sum, b) => sum + (b.goldEarned || 0), 0);
  const totalExp = filteredHistory.reduce((sum, b) => sum + (b.expEarned || 0), 0);
  // Maior sequência (streak é 0-indexado: streak 0 = 1ª vitória, então +1)
  const bestStreak = filteredHistory.reduce((max, b) => Math.max(max, (b.streak || 0) + 1), 0);

  // Cor da taxa de vitória: verde > 60%, amarelo 40-60%, vermelho < 40%
  const winRateColor = winRate > 60 ? '#2ecc71' : winRate >= 40 ? '#f1c40f' : '#e74c3c';

  // Breakdown de elementos enfrentados — pula entradas legadas sem enemyElement
  const elementCounts = new Map<ElementKey, number>();
  for (const b of filteredHistory) {
    if (b.enemyElement) {
      elementCounts.set(b.enemyElement, (elementCounts.get(b.enemyElement) || 0) + 1);
    }
  }
  const elementEntries = Array.from(elementCounts.entries()).sort((a, b) => b[1] - a[1]);

  const summaryCards = [
    { label: 'Batalhas', value: total.toString(), icon: 'fa-flag-checkered', color: 'var(--rr-t)', sub: `${wins}V ${losses}D ${flees}F` },
    { label: 'Vitorias', value: `${Math.round(winRate)}%`, icon: 'fa-percent', color: winRateColor, sub: `${wins}/${total}` },
    { label: 'Ouro', value: formatGold(totalGold), icon: 'fa-coins', color: 'var(--rr-al)', sub: 'nas batalhas' },
    { label: 'EXP', value: formatGold(totalExp), icon: 'fa-bolt', color: '#48d1cc', sub: 'nas batalhas' },
  ];

  return (
    <div className="mt-3">
      <div className="flex justify-between items-center mb-2">
        <p className="rr-font-cinzel text-xs font-bold" style={{ color: 'var(--rr-a)' }}>
          <i className="fas fa-clock-rotate-left mr-1"></i>HISTORICO DE BATALHAS
        </p>
        {/* v0.18.1: Toggle Total / Monstro (usa seed como ID único) */}
        {monsterSeed != null && (
          <div className="flex rounded overflow-hidden" style={{ border: '1px solid var(--rr-br)' }}>
            <button
              className="rr-btn rr-btn-sm"
              style={{
                fontSize: 10, padding: '2px 8px',
                borderColor: 'transparent',
                background: historyMode === 'total' ? 'var(--rr-a)' : 'transparent',
                color: historyMode === 'total' ? '#fff' : 'var(--rr-m)',
              }}
              onClick={() => setHistoryMode('total')}
            >
              Total
            </button>
            <button
              className="rr-btn rr-btn-sm"
              style={{
                fontSize: 10, padding: '2px 8px',
                borderColor: 'transparent',
                background: historyMode === 'monster' ? 'var(--rr-a)' : 'transparent',
                color: historyMode === 'monster' ? '#fff' : 'var(--rr-m)',
              }}
              onClick={() => setHistoryMode('monster')}
              title={monsterName ? `Filtrar por ${monsterName}` : 'Filtrar por monstro atual'}
            >
              Monstro
            </button>
          </div>
        )}
      </div>

      {/* Summary statistics grid: 2 colunas no mobile, 4 no desktop */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-2">
        {summaryCards.map((s) => (
          <div key={s.label} className="rr-stat-global-card">
            <i className={`fas ${s.icon}`} style={{ color: s.color, fontSize: 14 }}></i>
            <div className="rr-stat-global-value" style={{ color: s.color, fontSize: 18 }}>{s.value}</div>
            <div className="rr-stat-global-label">{s.label}</div>
            <div className="text-[9px] mt-0.5" style={{ color: 'var(--rr-m)' }}>{s.sub}</div>
          </div>
        ))}
      </div>

      {/* ===== v0.16.5 Fase 7: Gráficos de estatísticas (ACIMA do histórico) ===== */}
      {/* Winrate donut chart (CSS-based) + Element breakdown bar chart */}
      <div className="grid grid-cols-2 gap-2 mb-3">
        {/* Winrate donut — CSS conic-gradient */}
        <div className="rr-stat-global-card" style={{ textAlign: 'center', padding: '8px 4px' }}>
          <div className="rr-stat-global-label" style={{ marginBottom: 6 }}>Taxa de Vitoria</div>
          <div style={{
            width: 80, height: 80, borderRadius: '50%', margin: '0 auto 4px',
            background: `conic-gradient(#2ecc71 0% ${winRate}%, #e74c3c ${winRate}% 100%)`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <div style={{
              width: 56, height: 56, borderRadius: '50%',
              background: 'var(--rr-c)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 16, fontWeight: 800, color: winRateColor,
            }}>
              {Math.round(winRate)}%
            </div>
          </div>
          <div className="text-[10px]" style={{ color: 'var(--rr-m)' }}>{wins}V / {losses}D / {flees}F</div>
        </div>

        {/* Element breakdown bar chart */}
        <div className="rr-stat-global-card" style={{ textAlign: 'left', padding: '6px 8px' }}>
          <div className="rr-stat-global-label" style={{ marginBottom: 6 }}>Elementos Enfrentados</div>
          {elementEntries.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--rr-m)' }}>—</div>
          ) : (
            <div className="flex flex-col gap-1">
              {elementEntries.slice(0, 5).map(([elem, count]) => {
                const info = EL[elem];
                if (!info) return null;
                const pct = total > 0 ? (count / total) * 100 : 0;
                return (
                  <div key={elem} className="flex items-center gap-1">
                    <i className={`fas ${info.icon}`} style={{ color: info.color, fontSize: 10, width: 12 }}></i>
                    <div style={{ flex: 1, height: 8, background: 'rgba(0,0,0,0.3)', borderRadius: 4, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: info.color, borderRadius: 4 }}></div>
                    </div>
                    <span className="text-[9px]" style={{ color: 'var(--rr-m)', minWidth: 24 }}>{count} ({Math.round(pct)}%)</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Best streak (linha única) */}
      <div className="grid grid-cols-2 gap-2 mb-3">
        <div className="rr-stat-global-card">
          <i className="fas fa-fire" style={{ color: '#ff6b35', fontSize: 14 }}></i>
          <div className="rr-stat-global-value" style={{ color: '#ff6b35', fontSize: 18 }}>{bestStreak}</div>
          <div className="rr-stat-global-label">Melhor Seq</div>
        </div>
        <div className="rr-stat-global-card" style={{ textAlign: 'left', padding: '6px 8px' }}>
          <div className="rr-stat-global-label" style={{ marginTop: 0, marginBottom: 4 }}>Elementos Enfrentados</div>
          {elementEntries.length === 0 ? (
            <div className="text-xs" style={{ color: 'var(--rr-m)' }}>—</div>
          ) : (
            <div className="flex flex-wrap gap-1">
              {elementEntries.map(([elem, count]) => {
                const info = EL[elem];
                if (!info) return null;
                return (
                  <span
                    key={elem}
                    className="text-[10px] px-1.5 py-0.5 rounded"
                    style={{
                      color: info.color,
                      background: `${info.color}1a`,
                      border: `1px solid ${info.color}40`,
                      whiteSpace: 'nowrap',
                    }}
                    title={`${info.name} — ${count} batalha(s)`}
                  >
                    <i className={`fas ${info.icon} mr-1`}></i>{count}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent battles list (até 20) — scrollável, linhas alternadas */}
      <div className="flex flex-col gap-0.5 rr-scroll-thin" style={{ maxHeight: 300, overflowY: 'auto' }}>
        {filteredHistory.slice(0, 20).map((b, i) => {
          const won = b.result === 'win';
          const fled = b.result === 'flee';
          const icon = won ? 'fa-check' : fled ? 'fa-rotate-left' : 'fa-xmark';
          const color = won ? '#2ecc71' : fled ? '#3498db' : '#e74c3c';
          const elemInfo = b.enemyElement ? EL[b.enemyElement] : null;
          const rowBg = i % 2 === 0 ? 'rgba(0,0,0,.3)' : 'rgba(255,255,255,.04)';
          return (
            <div
              key={i}
              className="flex items-center gap-2 px-2 py-1 rounded text-xs"
              style={{ background: rowBg, borderLeft: `3px solid ${color}` }}
            >
              <i className={`fas ${icon}`} style={{ color, minWidth: 14, textAlign: 'center' }}></i>
              <span style={{ color: 'var(--rr-t)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {b.enemyName} <span style={{ color: 'var(--rr-m)' }}>(Nv.{b.enemyLevel})</span>
                {elemInfo && <i className={`fas ${elemInfo.icon} ml-1`} style={{ color: elemInfo.color }}></i>}
              </span>
              {(b.streak || 0) > 0 && (
                <span style={{ color: 'var(--rr-a)', fontSize: 10, whiteSpace: 'nowrap' }}>Seq {b.streak + 1}</span>
              )}
              <span style={{ color: 'var(--rr-m)', fontSize: 10, whiteSpace: 'nowrap' }}>Dia {b.day}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ===== Componente: Aging Warning Modal =====
// Aparece uma única vez quando um monstro cruza o limite de meia-vida.
function AgingWarningModal({ monsterName, onClose }: { monsterName: string; onClose: () => void }) {
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 125 }}>
      <div
        className="rr-card text-center anim-slide"
        style={{
          maxWidth: 420,
          width: '90%',
          borderColor: 'rgba(180,140,80,.6)',
          boxShadow: '0 0 30px rgba(180,140,80,.45), 0 0 60px rgba(120,90,50,.3)',
          animation: 'rr-luSlideIn .5s cubic-bezier(.17,.67,.35,1.2) both',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 38, marginBottom: 6, opacity: 0.85 }}>
          <i className="fas fa-hourglass-half" style={{ color: '#d4a017' }}></i>
        </div>
        <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: '#d4a017' }}>
          Envelhecimento
        </h3>
        <p className="text-xs mb-4" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
          {monsterName} esta envelhecendo... Sua mana esta se esvaindo. Considere fundi-lo para criar um descendente.
        </p>
        <button className="rr-btn rr-btn-fuse" onClick={onClose}>
          <i className="fas fa-check mr-2"></i>Entendi
        </button>
      </div>
    </div>
  );
}

function ApexWarningModal({ monsterName, onClose }: { monsterName: string; onClose: () => void }) {
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 125 }}>
      <div
        className="rr-card text-center anim-slide"
        style={{
          maxWidth: 420,
          width: '90%',
          borderColor: 'rgba(240,192,64,.6)',
          boxShadow: '0 0 30px rgba(240,192,64,.45), 0 0 60px rgba(200,160,40,.3)',
          animation: 'rr-luSlideIn .5s cubic-bezier(.17,.67,.35,1.2) both',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 38, marginBottom: 6, opacity: 0.85 }}>
          <i className="fas fa-star" style={{ color: '#f0c040' }}></i>
        </div>
        <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: '#f0c040' }}>
          Auge de Poder!
        </h3>
        <p className="text-xs mb-4" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
          {monsterName} atingiu o auge de sua maturidade! Os treinamentos agora rendem o dobro de status e experiencia. Aproveite este periodo enquanto ele durar!
        </p>
        <button className="rr-btn rr-btn-fuse" onClick={onClose}>
          <i className="fas fa-check mr-2"></i>Excelente!
        </button>
      </div>
    </div>
  );
}

// ===== Task 9: Sad Refusal Modal =====
// Modal central exibido quando o monstro se recusa a executar uma ação
// (comer, treinar) porque está triste (felicidade < 60%). Substitui o toast
// genérico por um aviso mais dramático e explicativo.
// `action` é o verbo da ação recusada (ex: 'comer', 'treinar') — aparece na mensagem.
function SadRefusalModal({ name, action, onClose }: { name: string; action: string; onClose: () => void }) {
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 125 }}>
      <div
        className="rr-card text-center anim-slide"
        style={{
          maxWidth: 420,
          width: '90%',
          borderColor: 'rgba(231,76,60,.6)',
          boxShadow: '0 0 30px rgba(231,76,60,.45), 0 0 60px rgba(180,60,50,.3)',
          animation: 'rr-luSlideIn .5s cubic-bezier(.17,.67,.35,1.2) both',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 38, marginBottom: 6, opacity: 0.85 }}>
          <i className="fas fa-face-sad-tear" style={{ color: '#e74c3c' }}></i>
        </div>
        <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: '#e74c3c' }}>
          Recusa por Tristeza
        </h3>
        <p className="text-xs mb-4" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
          {name} se recusou a {action} porque esta muito triste. Tente aumentar a felicidade do monstro antes de pedir novamente.
        </p>
        <p className="text-xs mb-4" style={{ color: 'var(--rr-m)', lineHeight: 1.5 }}>
          <i className="fas fa-lightbulb mr-1" style={{ color: '#f0c040' }}></i>
          Dica: brinque, faca carinho, ou ofereco a comida favorita (sempre e aceita, mesmo triste).
        </p>
        <button className="rr-btn rr-btn-fuse" onClick={onClose}>
          <i className="fas fa-check mr-2"></i>Entendi
        </button>
      </div>
    </div>
  );
}

// ===== Task 10: Malnutrition Warning Modal =====
// Modal de aviso exibido quando HP≤1 + fome=0 (desnutrição). No dia seguinte
// com fome=0 ainda, o monstro MORRE de inanição — este é o último aviso.
// Botão único "Entendi" — não há como negar, só alimentar o monstro.
function MalnutritionWarningModal({ name, onClose }: { name: string; onClose: () => void }) {
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 125 }}>
      <div
        className="rr-card text-center anim-slide"
        style={{
          maxWidth: 420,
          width: '90%',
          borderColor: 'rgba(231,76,60,.7)',
          boxShadow: '0 0 30px rgba(231,76,60,.55), 0 0 60px rgba(180,60,50,.4)',
          animation: 'rr-luSlideIn .5s cubic-bezier(.17,.67,.35,1.2) both',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 42, marginBottom: 6, opacity: 0.9 }}>
          <i className="fas fa-bone" style={{ color: '#c0392b' }}></i>
        </div>
        <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: '#c0392b' }}>
          Desnutricao Critica!
        </h3>
        <p className="text-xs mb-2" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
          {name} esta com a vida muito baixa e sem comida! Se nao comer amanha, morrera de inanicao.
        </p>
        <p className="text-xs mb-4" style={{ color: 'var(--rr-m)', lineHeight: 1.5 }}>
          <i className="fas fa-exclamation-triangle mr-1" style={{ color: '#e74c3c' }}></i>
          Alimente {name} IMEDIATAMENTE para evitar a morte.
        </p>
        <button className="rr-btn rr-btn-danger" onClick={onClose}>
          <i className="fas fa-check mr-2"></i>Entendi
        </button>
      </div>
    </div>
  );
}

// ===== Componente: Monster Death Modal =====
// Modal central para morte do monstro (combate, velhice ou inanição).
// Substitui o ErrorPopup (toast inferior direito) por um modal dramático e dedicado.
function MonsterDeathModal({
  monsterName,
  cause,
  age,
  level,
  maxStreak,
  totalWins,
  onSummon,
  onClose,
  onRewind,
  cosmicAvailable,
  cosmicCooldownDays,
  hideCloseButton,
}: {
  monsterName: string;
  cause: 'battle' | 'oldage' | 'starvation';
  age: number;
  level: number;
  maxStreak?: number;
  totalWins?: number;
  onSummon: () => void;
  onClose: () => void;
  onRewind?: () => void;
  cosmicAvailable?: boolean;
  cosmicCooldownDays?: number;
  hideCloseButton?: boolean;
}) {
  const isBattle = cause === 'battle';
  const isStarvation = cause === 'starvation';
  const icon = isBattle ? 'fa-skull' : isStarvation ? 'fa-bone' : 'fa-hourglass-end';
  const color = isBattle ? '#e74c3c' : isStarvation ? '#c0392b' : '#9b59b6';
  const title = isBattle ? 'Morte em Combate' : isStarvation ? 'Morte por Inanição' : 'Fim de Jornada';
  const message = isBattle
    ? `${monsterName} caiu em batalha e nao resistiu aos ferimentos. Sua jornada chega ao fim.`
    : isStarvation
    ? `${monsterName} passou dias sem se alimentar e seu corpo nao resistiu. A fome foi mais forte que sua vontade de viver.`
    : `${monsterName} viveu uma longa vida, mas sua mana se esvaiu completamente, desaparecendo no ar, deixando apenas seu legado.`;
  // Energia Cósmica só é oferecida em morte em combate (não velhice nem inanição)
  const showCosmic = isBattle && onRewind;
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 130 }}>
      <div
        className="rr-card text-center anim-slide"
        style={{
          maxWidth: 440,
          width: '90%',
          borderColor: `${color}66`,
          boxShadow: `0 0 30px ${color}55, 0 0 60px ${color}33`,
          animation: 'rr-luSlideIn .6s cubic-bezier(.17,.67,.35,1.2) both',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 48, marginBottom: 8, opacity: 0.9 }}>
          <i className={`fas ${icon}`} style={{ color }}></i>
        </div>
        <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color }}>
          {title}
        </h3>
        <p className="text-xs mb-3" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
          {message}
        </p>
        {/* Stats: idade + nível em destaque; em combate, maior streak + vitórias */}
        <div className="flex justify-center gap-3 mb-4 text-xs flex-wrap">
          <span style={{ color: 'var(--rr-t)', fontWeight: 700 }}>
            <i className="fas fa-cake-candles mr-1"></i>{age} dias
          </span>
          <span style={{ color: 'var(--rr-t)', fontWeight: 700 }}>
            <i className="fas fa-star mr-1"></i>Nv.{level}
          </span>
          {isBattle && maxStreak != null && (
            <span style={{ color: '#f0c040', fontWeight: 700 }}>
              <i className="fas fa-fire mr-1"></i>Maior sequencia: {maxStreak}
            </span>
          )}
          {isBattle && totalWins != null && (
            <span style={{ color: '#2ecc71', fontWeight: 700 }}>
              <i className="fas fa-trophy mr-1"></i>Vitorias: {totalWins}
            </span>
          )}
        </div>
        {/* Energia Cósmica — oferecida APENAS em morte em combate, acima dos botões */}
        {showCosmic && (
          <div className="mb-3" style={{ background: 'rgba(155,89,182,.08)', border: '1px solid rgba(155,89,182,.3)', borderRadius: 8, padding: '8px 12px' }}>
            <button
              className="rr-btn w-full"
              style={{
                borderColor: cosmicAvailable ? '#9b59b6' : 'var(--rr-br)',
                color: cosmicAvailable ? '#b388ff' : 'var(--rr-br)',
                opacity: cosmicAvailable ? 1 : 0.5,
                cursor: cosmicAvailable ? 'pointer' : 'not-allowed',
              }}
              disabled={!cosmicAvailable}
              onClick={cosmicAvailable ? onRewind : undefined}
              title={cosmicAvailable ? 'Retroceder o tempo — restaurar monstro ao estado pré-batalha' : `Disponível em ${cosmicCooldownDays} dia(s)`}
            >
              <i className="fas fa-hourglass-half mr-2"></i>
              {cosmicAvailable ? 'Energia Cósmica — Retroceder o Tempo' : `Energia Cósmica (${cosmicCooldownDays} dia${cosmicCooldownDays === 1 ? '' : 's'})`}
            </button>
          </div>
        )}
        <div className="flex gap-2 justify-center">
          {!hideCloseButton && (
            <button className="rr-btn" onClick={onClose}>
              <i className="fas fa-house mr-1"></i>Voltar ao Rancho
            </button>
          )}
          <button className="rr-btn rr-btn-fuse" onClick={onSummon}>
            <i className="fas fa-wand-sparkles mr-1"></i>Invocar Novo Monstro
          </button>
        </div>
      </div>
    </div>
  );
}

// ===== Componente: Legacy Death Warning Modal =====
// Modal de aviso exibido ao carregar um save com monstro legado que já passou da idade máxima.
// Informaa que o monstro morrerá no próximo dia. Apenas botão "Voltar ao Rancho".
function LegacyDeathWarningModal({
  monsterName,
  age,
  level,
  onClose,
}: {
  monsterName: string;
  age: number;
  level: number;
  onClose: () => void;
}) {
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onClose} style={{ zIndex: 130 }}>
      <div
        className="rr-card text-center anim-slide"
        style={{
          maxWidth: 420,
          width: '90%',
          borderColor: 'rgba(155,89,182,.6)',
          boxShadow: '0 0 30px rgba(155,89,182,.45), 0 0 60px rgba(120,70,130,.3)',
          animation: 'rr-luSlideIn .6s cubic-bezier(.17,.67,.35,1.2) both',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ fontSize: 44, marginBottom: 8, opacity: 0.9 }}>
          <i className="fas fa-hourglass-end" style={{ color: '#9b59b6' }}></i>
        </div>
        <h3 className="rr-font-cinzel text-lg font-bold mb-2" style={{ color: '#9b59b6' }}>
          Aviso de Velhice
        </h3>
        <p className="text-xs mb-2" style={{ color: 'var(--rr-t)', lineHeight: 1.6 }}>
          {monsterName} ultrapassou a idade maxima para sua especie. Sua mana esta no fim — ele desaparecera no proximo dia.
        </p>
        <p className="text-xs mb-1" style={{ color: 'var(--rr-m)' }}>
          Considere fundi-lo ou aproveitar o ultimo dia com ele.
        </p>
        <div className="flex justify-center gap-3 mb-4 text-xs">
          <span style={{ color: 'var(--rr-t)', fontWeight: 700 }}>
            <i className="fas fa-cake-candles mr-1"></i>{age} dias
          </span>
          <span style={{ color: 'var(--rr-t)', fontWeight: 700 }}>
            <i className="fas fa-star mr-1"></i>Nv.{level}
          </span>
        </div>
        <button className="rr-btn" onClick={onClose}>
          <i className="fas fa-house mr-1"></i>Voltar ao Rancho
        </button>
      </div>
    </div>
  );
}

// ===== Componente: Quest Complete Popup =====
function QuestCompletePopup({
  quest,
  kind,
  onClaim,
  onLater,
}: {
  quest: { id: string; type: string; target: number; progress: number; rewardGold: number; rewardExp: number; claimed: boolean; label: string; icon: string };
  kind: 'daily' | 'weekly' | 'monthly';
  onClaim: () => void;
  onLater: () => void;
}) {
  const kindLabel = kind === 'monthly' ? 'DESAFIO MENSAL CONCLUÍDO' : kind === 'weekly' ? 'DESAFIO SEMANAL CONCLUÍDO' : 'DESAFIO DIÁRIO CONCLUÍDO';
  const accentColor = kind === 'monthly' ? '#f59e0b' : kind === 'weekly' ? '#a855f7' : 'var(--rr-a)';
  const glowColor = kind === 'monthly' ? 'rgba(245,158,11,.55)' : kind === 'weekly' ? 'rgba(168,85,247,.55)' : 'rgba(240,192,64,.55)';
  return (
    <div className="rr-overlay rr-overlay-backdrop active" onClick={onLater} style={{ zIndex: 130 }}>
      <div
        className="rr-card text-center anim-slide"
        style={{
          maxWidth: 420, width: '90%',
          borderColor: accentColor,
          boxShadow: `0 0 40px ${glowColor}, 0 0 80px ${glowColor}`,
          animation: 'rr-luSlideIn .5s cubic-bezier(.17,.67,.35,1.2) both',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col items-center gap-2">
          <div
            style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(0,0,0,.4)', border: `2px solid ${accentColor}`, boxShadow: `0 0 24px ${glowColor}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, color: accentColor, animation: 'rr-questPop 1.2s ease-in-out infinite', margin: '4px 0' }}
          >
            <i className={`fas ${quest.icon}`}></i>
          </div>
          <p className="rr-font-cinzel text-xs font-bold" style={{ color: accentColor, letterSpacing: 1 }}>{kindLabel}</p>
          <p className="rr-font-cinzel text-base font-bold" style={{ color: 'var(--rr-al)' }}>{quest.label}</p>
          <div className="flex items-center gap-3 my-2">
            <span className="text-sm px-3 py-1 rounded" style={{ background: 'rgba(0,0,0,.4)', color: '#f0c040' }}>
              <i className="fas fa-coins mr-1"></i>+{quest.rewardGold}
            </span>
            <span className="text-sm px-3 py-1 rounded" style={{ background: 'rgba(0,0,0,.4)', color: '#b388ff' }}>
              <i className="fas fa-star mr-1"></i>+{quest.rewardExp} EXP
            </span>
          </div>
          <div className="flex gap-2 mt-2 w-full">
            <button className="rr-btn rr-btn-sm flex-1" onClick={onLater}>
              <i className="fas fa-clock mr-1"></i>Resgatar depois
            </button>
            <button className="rr-btn rr-btn-sm rr-btn-fuse flex-1" onClick={onClaim}>
              <i className="fas fa-gift mr-1"></i>Resgatar agora
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ===== Componente: TypewriterText (Tutorial) =====
function TypewriterText({ text, speed = 30, skip, onComplete }: { text: string; speed?: number; skip?: boolean; onComplete?: () => void }) {
  const [displayed, setDisplayed] = useState('');
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (skip && !done) { setDisplayed(text); setDone(true); onComplete?.(); return; }
  }, [skip]);
  useEffect(() => {
    setDisplayed(''); setDone(false);
    let i = 0;
    const interval = setInterval(() => {
      if (i < text.length) { setDisplayed(text.slice(0, i + 1)); i++; }
      else { clearInterval(interval); setDone(true); onComplete?.(); }
    }, speed);
    return () => clearInterval(interval);
  }, [text, speed]);
  return <span style={{ cursor: done ? 'default' : 'pointer' }}>{displayed}{!done && <span style={{ opacity: 0.5, animation: 'rr-blink 0.5s infinite' }}>▌</span>}</span>;
}

// ===== Componente: NPCDialog (Tutorial) =====
// SEM darkness. Click-blocking transparente full-screen + dialog no rodapé.
function NPCDialog({ text, onNext, buttonText = 'Continuar' }: { text: string; onNext: () => void; buttonText?: string }) {
  const [textDone, setTextDone] = useState(false);
  const [skipTw, setSkipTw] = useState(false);
  return (
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 209, background: 'transparent', pointerEvents: 'auto' }} />
      <div style={{
        position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)',
        maxWidth: 500, width: '90%',
        background: 'linear-gradient(135deg, rgba(20,20,30,0.98), rgba(10,10,15,0.98))',
        border: '2px solid #4a4a6a', borderRadius: 12, padding: '12px 16px',
        boxShadow: '0 0 30px rgba(74,74,106,0.4)', display: 'flex', gap: 12, alignItems: 'flex-start',
        pointerEvents: 'auto', zIndex: 210,
      }} onClick={() => { if (!textDone) setSkipTw(true); }}>
        <div style={{ width: 48, height: 48, flexShrink: 0, position: 'relative', background: 'radial-gradient(ellipse at center top, #3a3a5a, #1a1a2a)', borderRadius: '50% 50% 30% 30%', border: '2px solid #4a4a6a' }}>
          <div style={{ position: 'absolute', top: 14, left: '50%', transform: 'translateX(-50%)', width: 24, height: 16, background: '#000', borderRadius: '50%' }}>
            <div style={{ position: 'absolute', top: 4, left: 4, width: 4, height: 4, background: '#5bc0de', borderRadius: '50%', boxShadow: '0 0 4px #5bc0de' }}></div>
            <div style={{ position: 'absolute', top: 4, right: 4, width: 4, height: 4, background: '#5bc0de', borderRadius: '50%', boxShadow: '0 0 4px #5bc0de' }}></div>
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 11, color: '#5bc0de', fontWeight: 700, marginBottom: 4 }}><i className="fas fa-user-ninja mr-1"></i>Runer Veterano</p>
          <p style={{ fontSize: 13, color: '#ccc', lineHeight: 1.5, minHeight: 40 }}><TypewriterText text={text} speed={30} skip={skipTw} onComplete={() => setTextDone(true)} /></p>
          {textDone && <button className="rr-btn rr-btn-sm" style={{ marginTop: 8, borderColor: '#4a4a6a', color: '#5bc0de' }} onClick={onNext}><i className="fas fa-chevron-right mr-1"></i>{buttonText}</button>}
        </div>
      </div>
    </>
  );
}

// ===== Componente: TutorialOverlay (Tutorial) =====
// SEM darkness. Click-blocking via clip-path transparente + bordas luminosas pulsantes.
// hideTooltip: quando true, apenas o glow border é renderizado (sem tooltip de instrução
// e sem botão "Pular"). Usado quando um NPCDialog já está visível e fornece o contexto.
function TutorialOverlay({ targetSelectors, instruction, onNext, skip, groupAll, overlayZ = 200, glowZ = 201, hideTooltip = false }: {
  targetSelectors: string[]; instruction: string; onNext: () => void; skip?: boolean; groupAll?: boolean; overlayZ?: number; glowZ?: number; hideTooltip?: boolean;
}) {
  const [rects, setRects] = useState<{ x: number; y: number; w: number; h: number }[]>([]);
  useEffect(() => {
    const update = () => {
      const newRects: { x: number; y: number; w: number; h: number }[] = [];
      for (const sel of targetSelectors) {
        document.querySelectorAll(sel).forEach(el => {
          const r = el.getBoundingClientRect();
          if (r.width > 0 || r.height > 0) newRects.push({ x: r.left, y: r.top, w: r.width, h: r.height });
        });
      }
      setRects(newRects);
    };
    update();
    const interval = setInterval(update, 50);
    return () => clearInterval(interval);
  }, [targetSelectors]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const padX = 4, padY = 2;

  if (rects.length === 0) {
    return (
      <>
        <div style={{ position: 'fixed', inset: 0, background: 'transparent', zIndex: overlayZ, pointerEvents: 'auto' }} />
        {!hideTooltip && (
          <div style={{ position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', maxWidth: 300, background: 'rgba(20,20,30,0.98)', border: '1px solid #5bc0de', borderRadius: 8, padding: '12px 16px', color: '#ccc', fontSize: 12, lineHeight: 1.4, zIndex: glowZ, textAlign: 'center', boxShadow: '0 0 20px rgba(91,192,222,0.3)', pointerEvents: 'none' }}>
            <i className="fas fa-hand-pointer mr-1" style={{ color: '#5bc0de' }}></i>{instruction}
          </div>
        )}
        {skip && !hideTooltip && <button className="rr-btn rr-btn-sm" style={{ position: 'fixed', top: 16, right: 16, zIndex: 202, borderColor: '#666', color: '#999', fontSize: 11 }} onClick={onNext}><i className="fas fa-forward mr-1"></i>Pular</button>}
      </>
    );
  }

  const effectiveRects = groupAll && rects.length > 1
    ? [{ x: Math.min(...rects.map(r => r.x)), y: Math.min(...rects.map(r => r.y)), w: Math.max(...rects.map(r => r.x + r.w)) - Math.min(...rects.map(r => r.x)), h: Math.max(...rects.map(r => r.y + r.h)) - Math.min(...rects.map(r => r.y)) }]
    : rects;

  const clipPathPath = [
    `M 0 0 L ${vw} 0 L ${vw} ${vh} L 0 ${vh} Z`,
    ...effectiveRects.map(r => {
      const x = r.x - padX, y = r.y - padY, w = r.w + padX * 2, h = r.h + padY * 2;
      return `M ${x} ${y} L ${x} ${y + h} L ${x + w} ${y + h} L ${x + w} ${y} Z`;
    }),
  ].join(' ');

  const tooltipWidth = 280, tooltipHeight = 60;
  const rectsPadded = effectiveRects.map(r => ({ left: r.x - padX, top: r.y - padY, right: r.x + r.w + padX, bottom: r.y + r.h + padY }));
  const collides = (tl: number, tt: number, tw: number, th: number) => rectsPadded.some(r => !(tl + tw < r.left || tl > r.right || tt + th < r.top || tt > r.bottom));
  const lastRect = effectiveRects[effectiveRects.length - 1], firstRect = effectiveRects[0];
  let tooltipTop = lastRect.y + lastRect.h + padY + 8;
  let tooltipLeft = Math.max(10, Math.min(lastRect.x, vw - tooltipWidth));
  if (tooltipTop + tooltipHeight > vh - 20 || collides(tooltipLeft, tooltipTop, tooltipWidth, tooltipHeight)) {
    tooltipTop = firstRect.y - padY - tooltipHeight - 8; tooltipLeft = Math.max(10, Math.min(firstRect.x, vw - tooltipWidth));
    if (tooltipTop < 10 || collides(tooltipLeft, tooltipTop, tooltipWidth, tooltipHeight)) { tooltipTop = vh - tooltipHeight - 20; tooltipLeft = Math.max(10, Math.min((vw - tooltipWidth) / 2, vw - tooltipWidth)); }
  }

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, background: 'transparent', clipPath: `path('${clipPathPath}')`, zIndex: overlayZ, pointerEvents: 'auto' }} />
      {effectiveRects.map((r, i) => (
        <div key={`glow-${i}`} style={{ position: 'fixed', left: r.x - padX, top: r.y - padY, width: r.w + padX * 2, height: r.h + padY * 2, borderRadius: 10, pointerEvents: 'none', zIndex: glowZ, border: '2px solid #5bc0de', animation: 'rr-pulse-border 2s ease-in-out infinite', boxShadow: '0 0 12px rgba(91,192,222,0.6), 0 0 24px rgba(91,192,222,0.3)' }} />
      ))}
      {!hideTooltip && (
        <div style={{ position: 'fixed', left: tooltipLeft, top: tooltipTop, maxWidth: tooltipWidth, background: 'rgba(20,20,30,0.98)', border: '1px solid #5bc0de', borderRadius: 8, padding: '8px 12px', color: '#ccc', fontSize: 12, lineHeight: 1.4, zIndex: glowZ, boxShadow: '0 2px 12px rgba(0,0,0,0.5)', pointerEvents: 'none' }}>
          <i className="fas fa-hand-pointer mr-1" style={{ color: '#5bc0de' }}></i>{instruction}
        </div>
      )}
      {skip && !hideTooltip && <button className="rr-btn rr-btn-sm" style={{ position: 'fixed', top: 16, right: 16, zIndex: 202, borderColor: '#666', color: '#999', fontSize: 11 }} onClick={onNext}><i className="fas fa-forward mr-1"></i>Pular</button>}
    </>
  );
}

export {
  INITIAL_GS,
  ToastContainer,
  SaveSlotModal,
  GalleryModal,
  LevelUpModal,
  ErrorPopup,
  AchievementPopup,
  AchievementsModal,
  TutorialModal,
  NPCDialog,
  TutorialOverlay,
  TypewriterText,
  QuestsModal,
  QuestCompletePopup,
  ConfirmModal,
  ShopModal,
  ElementTableModal,
  DetailedStatsModal,
  EventModal,
  SettingsModal,
  AgingWarningModal,
  ApexWarningModal,
  SadRefusalModal,
  MalnutritionWarningModal,
  MonsterDeathModal,
  LegacyDeathWarningModal,
  SkillsModal,
  useForceUpdate,
};
export type { GS };
