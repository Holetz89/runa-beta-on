'use client';
/* eslint-disable react-hooks/refs -- Arquitetura do jogo: estado mutável em useRef + forceUpdate()
   no parent (RunaRancher.tsx); leitura de refs durante o render é intencional. */

// ===== v0.43: DungeonScreen — tela do labirinto da masmorra (pixel art) =====
//
// v0.42 desenhava o labirinto em pixel art, mas a MOLDURA da interface seguia
// em cards genéricos. v0.43 lapida a interface no MESMO estilo do rancho e da
// cidade: painéis de pedra com cantos entalhados em degrau (kit .rr-pix do
// globals.css), títulos Cinzel com rebites, botões pixel, card do monstro no
// layout NOME / HP / ENERGIA (+ condições ativas), log de exploração em
// pergaminho escavado e retrato pixel do monstro ao lado do nome.
//
// Regras de jogo preservadas: movimento por clique no canvas, Buscar (energia),
// armadilhas ocultas (tipo NUNCA revelado), pedestal, repovoamento, colapso
// pós-boss e saída pela entrada.

import { maxEnergy, applyOverload } from '../loot';
import { useRef, useEffect, useState, useCallback } from 'react';
import type { DungeonState, DungeonRoom } from '../types';
import {
  getCurrentRoom, getAdjacentRooms, moveToRoom, searchRoom, collectTreasure,
  repopulateRooms, getDungeonTypeDef, isBossDefeated, DUNGEON_SEARCH_ENERGY_COST,
  getRelicDef, addItemToInventory,
  resetToEntrance, hasAdjacentHidden, resolveTrap, activatePedestal,
  type TrapResult, type PedestalResult,
} from '../dungeonLogic';
import { DARK_TRAP_MULT, EBANO_CHANCE_DARK } from '../dungeonConfig';
import { drawDungeonArt } from '../dungeonArt';
import { drawMonster, gE } from '../monsterDraw';
import type { TrapAction } from '../types';
import { getItemDef } from '../itemsData';
import { SFX } from '../sound';
import { formatGold } from '../data';
import { BATTLE_STREAK_ENERGY } from '../gameLogic';
import { DUNGEON_MOVE_ENERGY_COST } from '../dungeonConfig';
import { InventoryModal } from '../InventoryModal';

interface DungeonScreenProps {
  screen: string;
  gsRef: React.MutableRefObject<any>;
  showScreen: (id: string) => void;
  addToast: (msg: string, type?: 'info' | 'success' | 'danger' | 'gold') => void;
  startDungeonBattle: () => void;
  onMutate: () => void;
  onEquipItem: (uid: string) => void;
  onUnequipItem: () => void;
  onEquipFusionCatalyst: (uid: string) => void;
  onUnequipFusionCatalyst: () => void;
}

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let r = Math.imul(s ^ (s >>> 15), 1 | s);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// =============================================================================
// DgModal — moldura pixel compartilhada por TODOS os modais da masmorra.
//   Painel de pedra com borda na cor do "accent", ícone grande com brilho,
//   título Cinzel e conteúdo livre. Entrada com rr-dgModalIn (pop suave).
// =============================================================================
function DgModal({
  accent, icon, title, children, maxWidth, zIndex, onClose, rare,
}: {
  rare?: boolean;
  accent: string; icon: string; title: string; children: React.ReactNode;
  maxWidth?: number; zIndex?: number; onClose?: () => void;
}) {
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: zIndex ?? 200,
        background: 'rgba(5,3,2,.88)', display: 'flex',
        alignItems: 'center', justifyContent: 'center', padding: 16,
      }}
    >
      <div
        className={`rr-pix rr-pix-panel rr-dg-modal-in${rare ? ' rr-rare' : ''}`}
        style={{ maxWidth: maxWidth ?? 430, width: '100%', padding: 18, '--pixc': accent } as React.CSSProperties}
      >
        <div className="text-center mb-2">
          <i className={`fas ${icon}`} style={{ fontSize: 32, color: accent, filter: `drop-shadow(0 0 12px ${accent}88)` }}></i>
        </div>
        <h3 className="rr-font-cinzel text-center" style={{ color: accent, fontSize: 17, fontWeight: 700, letterSpacing: 1.5, marginBottom: 10 }}>
          {title}
        </h3>
        {children}
      </div>
    </div>
  );
}

// =============================================================================
// DgBar — v0.44.3: MESMO padrão de barras do rancho (rr-stat-bar / rr-stat-fill,
//   reaproveitando os assets CSS existentes). Rótulo com largura FIXA (w-16) e
//   valor com largura FIXA (w-12) garantem que TODAS as barras tenham
//   exatamente o mesmo comprimento (flex-1).
function DgBar({ label, val, max, color, color2, valueCls }: {
  label: string; val: number; max: number; color: string; color2: string; valueCls?: string;
}) {
  const pct = Math.max(0, Math.min(100, (val / max) * 100));
  return (
    <div className="flex items-center gap-2 mb-1">
      <span className="text-xs w-16 flex-none" style={{ color: 'var(--rr-m)' }}>{label}</span>
      <div className="rr-stat-bar flex-1">
        <div className="rr-stat-fill" style={{ background: `linear-gradient(90deg,${color},${color2})`, width: `${pct}%` }}></div>
      </div>
      <span className={`text-xs w-12 text-right flex-none ${valueCls ?? ''}`} style={{ color: 'var(--rr-t)' }}>
        {Math.floor(val)}/{max}
      </span>
    </div>
  );
}

// Item que merece destaque: catalisadores e tudo que é épico ou lendário.
const isRareItem = (id?: string) => {
  const def = id ? getItemDef(id) : undefined;
  return !!def && (def.category === 'fusion_catalyst' || def.rarity === 'epic' || def.rarity === 'legendary');
};
const RARE_TAG = <div className="rr-rare-tag">✦ ITEM RARO ✦</div>;

interface LogEntry { id: number; text: string; gold: boolean; }

export default function DungeonScreen({
  screen, gsRef, showScreen, addToast, startDungeonBattle, onMutate,
  onEquipItem, onUnequipItem, onEquipFusionCatalyst, onUnequipFusionCatalyst,
}: DungeonScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const portraitRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef<number | null>(null);
  const [, setTick] = useState(0);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  // v0.43: log de exploração — últimas 4 buscas em pergaminho (antes: texto solto)
  const [searchLog, setSearchLog] = useState<LogEntry[]>([]);
  const logIdRef = useRef(1);
  // v0.41.4: sala com monstro pendente — ao clicar numa sala com monstro/bloqueio,
  //   abre o modal "Lutar ou Recuar" em vez de entrar direto.
  const [pendingMonsterRoom, setPendingMonsterRoom] = useState<DungeonRoom | null>(null);
  // v0.41.6: modais de descoberta (tesouro, armadilha, pedestal, sala inquietante)
  const [discoveryModal, setDiscoveryModal] = useState<{ type: string; title: string; icon: string; color: string; body: React.ReactNode; rare?: boolean } | null>(null);
  const [trapModal, setTrapModal] = useState<DungeonRoom | null>(null);
  const [pedestalModal, setPedestalModal] = useState<DungeonRoom | null>(null);
  const [trapResult, setTrapResult] = useState<TrapResult | null>(null);
  const [pedestalResult, setPedestalResult] = useState<PedestalResult | null>(null);
  // v0.41.8: controla se o modal de colapso já foi exibido (ao derrotar o boss)
  const bossCollapseShown = useRef<string | null>(null); // guarda o dungeon.id para evitar repetir

  const d: DungeonState | undefined = gsRef.current.dungeon;
  const m = gsRef.current.monster;

  // v0.43: troca de masmorra → limpa o log de exploração (não é da outra caverna)
  const dungeonIdRef = useRef<string | null>(null);
  useEffect(() => {
    const id = d?.id ?? null;
    if (dungeonIdRef.current !== id) {
      dungeonIdRef.current = id;
      setSearchLog([]);
      setTrapResult(null);
      setPedestalResult(null);
    }
  }, [d?.id]);

  // Aviso ao entrar numa masmorra sombria (uma vez por masmorra).
  const darkWarned = useRef<string | null>(null);
  useEffect(() => {
    if (screen !== 'dungeon' || !d?.dark || isBossDefeated(d) || darkWarned.current === d.id) return;
    darkWarned.current = d.id;
    setDiscoveryModal({
      type: 'dark',
      title: 'Masmorra Sombria',
      icon: 'fa-eye',
      color: '#a855f7',
      body: <p style={{ color: '#d8b4fe', fontSize: 14, fontStyle: 'italic' }}>Algo sombrio espreita aqui...</p>,
    });
  }, [screen, d]);

  // v0.41.8: Ao entrar na tela da masmorra com o boss derrotado, mostra o modal
  //   "a masmorra começa a se desfazer..." — apenas uma vez por masmorra.
  useEffect(() => {
    if (screen !== 'dungeon' || !d) return;
    if (isBossDefeated(d) && bossCollapseShown.current !== d.id) {
      bossCollapseShown.current = d.id;
      setDiscoveryModal({
        type: 'collapse',
        title: '...',
        icon: 'fa-house-crack',
        color: '#e74c3c',
        body: <p style={{ color: 'var(--rr-m)', fontSize: 13, fontStyle: 'italic' }}>Com a derrota do chefe da masmorra, ela começa a se desfazer...</p>,
      });
    }
  }, [screen, d]);

  // ===== Renderização do labirinto no canvas (v0.42: pixel art completo —
  //      mesmo estilo do rancho e da cidade; ver dungeonArt.ts).
  //      v0.43: o mesmo loop desenha também o retrato pixel do monstro no card. =====
  const drawDungeon = useCallback((t: number) => {
    const canvas = canvasRef.current;
    if (canvas && d) {
      const ctx = canvas.getContext('2d');
      if (ctx) drawDungeonArt(ctx, d, t, canvas.width, canvas.height);
    }
    // Retrato do monstro no card lateral (88x88 — v0.44.2: maior e melhor enquadrado)
    const pc = portraitRef.current;
    const mon = gsRef.current.monster;
    if (pc && mon) {
      const pctx = pc.getContext('2d');
      if (pctx) {
        pctx.clearRect(0, 0, pc.width, pc.height);
        drawMonster(pctx, mon, pc.width / 2, pc.height * 0.68, 0.62, t);
      }
    }
  }, [d]);

  // ===== Animation loop =====
  useEffect(() => {
    if (screen !== 'dungeon') return;
    const loop = (t: number) => {
      drawDungeon(t / 1000);
      animRef.current = requestAnimationFrame(loop);
    };
    animRef.current = requestAnimationFrame(loop);
    return () => { if (animRef.current) cancelAnimationFrame(animRef.current); };
  }, [screen, drawDungeon]);

  // ===== Entrar numa sala: resolve conteúdo =====
  // (definido ANTES de handleCanvasClick para evitar uso antes de declaração)
  const onEnterRoom = useCallback((room: DungeonRoom) => {
    if (!d) return;
    onMutate();
    setTick((v) => v + 1);
    // v0.41.1: sala repovoada (bloqueio "?") — ao entrar, o mistério se revela.
    if (room.repopulated) {
      room.repopulated = false;
    }
    // Sala oculta por perto: só uma linha discreta no pergaminho de exploração.
    if (hasAdjacentHidden(d)) {
      setSearchLog((prev) => [{ id: logIdRef.current++, text: 'Você sente uma leve corrente de ar...', gold: false }, ...prev].slice(0, 4));
    }
    // v0.41.6: Tesouro — mostra modal de descoberta (não auto-coleta).
    if (room.content === 'treasure' && !room.cleared) {
      const loot = collectTreasure(room);
      if (loot) {
        const gs = gsRef.current;
        if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
        let bodyParts: React.ReactNode[] = [];
        if (loot.gold) {
          gs.gold += loot.gold;
          bodyParts.push(<div key="g" style={{ color: '#daa520', fontSize: 14 }}>💰 {formatGold(loot.gold)} ouro</div>);
        }
        if (loot.itemId) {
          for (let i = 0; i < (loot.itemCount || 1); i++) addItemToInventory(gs.inventory, loot.itemId);
          const def = getItemDef(loot.itemId);
          bodyParts.push(<div key="i" style={{ color: '#fff', fontSize: 14 }}>
            <i className={`fas ${def?.icon ?? 'fa-box'} mr-1`} style={{ color: def?.color ?? '#daa520' }}></i>
            {def?.name ?? loot.itemId}{(loot.itemCount || 1) > 1 ? ` ×${loot.itemCount}` : ''}
          </div>);
        }
        const rare = isRareItem(loot.itemId);
        setDiscoveryModal({
          type: 'treasure',
          title: 'Tesouro Encontrado!',
          icon: 'fa-treasure-chest',
          color: '#daa520',
          rare,
          body: <div className="text-center">{rare && RARE_TAG}{bodyParts}</div>,
        });
        SFX.achievement();
      }
    }
    // v0.41.6: Relíquia — mostra modal de descoberta.
    if (room.content === 'guild_relic' && !room.cleared && room.relicType) {
      const gs = gsRef.current;
      if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
      const relicDef = getRelicDef(room.relicType);
      addItemToInventory(gs.inventory, relicDef.itemId);
      room.cleared = true;
      setDiscoveryModal({
        type: 'relic',
        title: 'Relíquia encontrada!',
        icon: relicDef.icon,
        color: relicDef.color,
        body: <div className="text-center">
          <p style={{ color: 'var(--rr-m)', fontSize: 13, marginBottom: 8 }}>{relicDef.desc}</p>
          <p style={{ color: '#fff', fontSize: 14 }}>A <strong>Guilda</strong> tem interesse nela e oferece uma recompensa.</p>
        </div>,
      });
      SFX.achievement();
    }
    // v0.41.6: Armadilha — abre modal de escolha (escapar/desarmar/aceitar).
    if (room.content === 'trap' && !room.trapResolved) {
      setTrapModal(room);
      return; // não processa mais nada até resolver
    }
    // v0.41.6: Pedestal — abre modal de oferenda.
    // v0.41.7: Se o favor do deus está no máximo, mostra "Você se sente protegido" ao entrar.
    if (room.content === 'pedestal' && !room.pedestalUsed) {
      const gs = gsRef.current;
      const favor = gs.pedestalFavor ?? 0;
      if (favor >= 10) {
        // Favor máximo — o deus protege o jogador nesta sala.
        setDiscoveryModal({
          type: 'protected',
          title: '...',
          icon: 'fa-shield-heart',
          color: '#2ecc71',
          body: <p style={{ color: 'var(--rr-m)', fontSize: 13, fontStyle: 'italic' }}>Você se sente protegido nessa sala.</p>,
        });
      }
      setPedestalModal(room);
      return;
    }
    // Sala com monstro: inicia combate
    if ((room.content === 'monster' || room.content === 'boss') && !room.cleared && room.monster) {
      addToast(`Um ${room.monster.name} apareceu!`, 'danger');
      setTimeout(() => startDungeonBattle(), 600);
    }
  }, [d, addToast, onMutate, startDungeonBattle]);

  // Andar custa energia; entrar numa sala com inimigo exige também o custo do combate.
  const walkTo = useCallback((room: DungeonRoom) => {
    const mon = gsRef.current.monster;
    if (!d || !mon) return;
    const fight = !room.cleared && (!!room.repopulated || ((room.content === 'monster' || room.content === 'boss') && !!room.monster));
    const need = DUNGEON_MOVE_ENERGY_COST + (fight ? BATTLE_STREAK_ENERGY : 0);
    if (mon.energy < need) {
      addToast(`Energia insuficiente (precisa ${need}). Saia e descanse.`, 'danger');
      SFX.error();
      return;
    }
    const moved = moveToRoom(d, room.id);
    if (!moved) return;
    mon.energy -= DUNGEON_MOVE_ENERGY_COST;
    SFX.click();
    onEnterRoom(moved);
  }, [d, addToast, onEnterRoom, gsRef]);

  // v0.41.4: tryEnterRoom — intercepta salas com monstro/bloqueio e abre o modal
  //   "Lutar ou Recuar" em vez de entrar direto. Salas sem monstro (tesouro, vazia,
  //   relíquia) entram normalmente.
  const tryEnterRoom = useCallback((room: DungeonRoom) => {
    if (!d) return;
    if (!room.revealed) {
      addToast('Sala oculta.', 'info');
      return;
    }
    // Sala com monstro ativo OU bloqueio misterioso ("?") → modal de escolha.
    const hasMonster = (room.content === 'monster' || room.content === 'boss') && !room.cleared && room.monster;
    const isBlocked = !!room.repopulated && !room.cleared;
    if (hasMonster || isBlocked) {
      if (room.content === 'monster' && hasMonster) { room.monsterSpotted = true; onMutate(); }
      setPendingMonsterRoom(room);
      SFX.click();
      return;
    }
    // Sem monstro: entra direto.
    walkTo(room);
  }, [d, addToast, walkTo, onMutate]);

  // ===== Click em sala (mover se adjacente) =====
  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!d) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);
    const scaleX = canvas.width / 700;
    const scaleY = canvas.height / 500;
    // Encontra a sala clicada
    const adj = getAdjacentRooms(d);
    for (const room of adj) {
      const rx = room.x * scaleX;
      const ry = room.y * scaleY;
      const rw = room.w * scaleX;
      const rh = room.h * scaleY;
      if (x >= rx && x <= rx + rw && y >= ry && y <= ry + rh) {
        tryEnterRoom(room);
        return;
      }
    }
  }, [d, tryEnterRoom]);

  // ===== Buscar =====
  const handleSearch = useCallback(() => {
    if (!d || !m) return;
    if (m.energy < DUNGEON_SEARCH_ENERGY_COST) {
      addToast(`Energia insuficiente! Buscar custa ${DUNGEON_SEARCH_ENERGY_COST} energia.`, 'danger');
      SFX.error();
      return;
    }
    m.energy -= DUNGEON_SEARCH_ENERGY_COST;
    const rng = mulberry32((d.seed ^ d.currentRoomId ^ Date.now()) >>> 0);
    const result = searchRoom(d, rng);
    const gs = gsRef.current;
    let msg = '';
    let gold = false;
    if (result.foundHidden) {
      msg += 'Você revelou uma sala oculta próxima! ';
      addToast('Sala oculta revelada!', 'gold');
      SFX.achievement();
      gold = true;
    }
    if (result.foundTrap) {
      // v0.42: armadilha identificada — o TIPO continua oculto, só a sala é marcada
      //   com um "!" laranja no mapa. Identificada, ela está ATIVA (dispara ao entrar).
      msg += 'Você avistou os sinais de uma armadilha numa sala próxima! ';
      addToast('Você avistou uma armadilha numa sala próxima!', 'gold');
      SFX.achievement();
      gold = true;
    }
    if (result.foundLoot) {
      if (!gs.inventory) gs.inventory = { stackable: {}, equipments: [], learnedRecipes: [] };
      if (result.gold) {
        gs.gold += result.gold;
        msg += `Encontrou ${formatGold(result.gold)} ouro. `;
      }
      if (result.itemId) {
        for (let i = 0; i < (result.itemCount || 1); i++) {
          addItemToInventory(gs.inventory, result.itemId);
        }
        const def = getItemDef(result.itemId);
        msg += `Encontrou: ${def?.name ?? result.itemId}${(result.itemCount || 1) > 1 ? ` ×${result.itemCount}` : ''}. `;
        if (isRareItem(result.itemId)) {
          setDiscoveryModal({
            type: 'treasure',
            title: 'Achado Raro!',
            icon: def?.icon ?? 'fa-gem',
            color: '#ffd700',
            rare: true,
            body: <div className="text-center">{RARE_TAG}<div style={{ color: '#fff', fontSize: 15 }}>{def?.name ?? result.itemId}</div></div>,
          });
        }
      }
      SFX.achievement();
      gold = true;
    }
    if (result.nothing) {
      msg = 'Você revirou a sala: não há itens aqui.';
    }
    if (!msg) msg = 'Busca concluída.';
    // v0.43: registra no pergaminho de exploração (últimas 4)
    setSearchLog((prev) => [{ id: logIdRef.current++, text: msg, gold }, ...prev].slice(0, 4));
    addToast(msg, gold ? 'gold' : 'info');
    onMutate();
    setTick((v) => v + 1);
  }, [d, m, addToast, onMutate]);

  // ===== Sair da masmorra =====
  const handleExit = useCallback(() => {
    if (!d) return;
    const bossDefeated = isBossDefeated(d);
    // v0.41.6: Repovoa salas + SEMPRE volta à entrada (não continua na última sala).
    const rng = mulberry32((d.seed ^ Date.now()) >>> 0);
    repopulateRooms(d, rng);
    resetToEntrance(d);
    // v0.43: maldições de armadilha não cruzam a porta da caverna.
    d.conditions = [];
    SFX.click();
    // v0.41.8: Se o boss foi derrotado, a masmorra deixa de existir ao sair.
    if (bossDefeated) {
      gsRef.current.dungeon = undefined;
      addToast('A masmorra desmoronou e desapareceu do mapa.', 'info');
      onMutate();
      showScreen('map');
      return;
    }
    addToast('Você saiu da masmorra. Ao retornar, começará pela entrada.', 'info');
    onMutate();
    showScreen('map');
  }, [d, addToast, onMutate, showScreen]);

  if (!d) {
    return (
      <div id="screen-dungeon" className={`rr-screen ${screen === 'dungeon' ? 'active' : ''}`}>
        <div className="flex items-center justify-center min-h-[60vh] w-full">
          <div className="rr-pix rr-pix-panel text-center" style={{ padding: 32 }}>
            <i className="fas fa-dungeon text-4xl mb-3" style={{ color: 'var(--rr-br)' }}></i>
            <div style={{ color: 'var(--rr-m)' }}>Nenhuma masmorra ativa.</div>
            <button className="rr-btn rr-btn-pix mt-4" onClick={() => showScreen('map')}>
              <i className="fas fa-map mr-1"></i>Voltar ao Mapa
            </button>
          </div>
        </div>
      </div>
    );
  }

  const def = getDungeonTypeDef(d.type);
  const cur = getCurrentRoom(d);
  const bossDefeated = isBossDefeated(d);
  const daysLeft = d.expiresDay - gsRef.current.day;
  // Condições ativas (maldição de armadilha) — linha do card do monstro
  const conditions: string[] = d.conditions ?? [];
  const mood = m
    ? (m.happiness >= 80 ? '😄' : m.happiness >= 60 ? '🙂' : m.happiness >= 40 ? '😐' : m.happiness >= 20 ? '😟' : '😢')
    : '';

  return (
    <div id="screen-dungeon" className={`rr-screen ${screen === 'dungeon' ? 'active' : ''}`}>
      <div className="flex flex-col gap-3 w-full" style={{ background: 'linear-gradient(180deg, #1a1510, #0f0c08)', padding: 12 }}>

        {/* ===== Header — painel de pedra pixel (v0.43) ===== */}
        <div className="rr-pix rr-pix-panel flex items-center justify-between gap-3" style={{ padding: '10px 14px' }}>
          <div className="flex items-center gap-3 min-w-0">
            <i className={`fas ${def.icon} flex-none`} style={{ color: def.color, fontSize: 22, filter: `drop-shadow(0 0 10px ${def.color}66)` }}></i>
            <div className="min-w-0">
              <div className="rr-font-cinzel font-bold truncate" style={{ color: '#f0c040', fontSize: 16, letterSpacing: 1, textShadow: '0 0 12px rgba(212,160,23,.4)' }}>
                {def.name}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap text-xs" style={{ color: 'var(--rr-m)' }}>
                <span>Nível: {d.levelRevealed ? d.level : '??'}</span>
                <span style={{ opacity: .5 }}>·</span>
                <span>Expira em {daysLeft}d</span>
                {bossDefeated && (
                  <span
                    className="rr-pix"
                    style={{ background: 'rgba(46,204,113,.15)', color: '#2ecc71', fontSize: 10, padding: '2px 6px', boxShadow: 'inset 0 0 0 1px rgba(46,204,113,.5)' }}
                  >
                    <i className="fas fa-skull-crossbones mr-1"></i>BOSS DERROTADO
                  </span>
                )}
              </div>
            </div>
          </div>
          <button className="rr-btn rr-btn-sm rr-btn-pix flex-none" onClick={handleExit}>
            <i className="fas fa-map mr-1"></i>Mapa
          </button>
        </div>

        {/* ===== Área principal: canvas + painel lateral ===== */}
        <div className="flex flex-col lg:flex-row gap-3 w-full items-stretch">

          {/* Coluna do mapa — v0.44.4: mapa JUSTIFICADO PARA CIMA (antes ficava
              centralizado verticalmente quando o painel lateral era mais alto) e
              o log de EXPLORAÇÃO agora fica ABAIXO da janela do mapa. */}
          <div className="flex-1 min-w-0 flex flex-col gap-3">
            <div className="rr-pix rr-pix-panel p-2 w-full" style={{ position: 'relative', background: 'linear-gradient(180deg, #2a2014, #191009)' }}>
              {d.dark && (
                <div className="rr-fireflies" aria-hidden="true">
                  {Array.from({ length: 16 }, (_, i) => (
                    <span key={i} style={{ left: `${(i * 37 + 11) % 96}%`, top: `${(i * 53 + 7) % 92}%`, animationDelay: `${-(i * 0.73)}s`, animationDuration: `${4 + (i % 5)}s` }} />
                  ))}
                </div>
              )}
              <canvas
                ref={canvasRef}
                width={640}
                height={460}
                onClick={handleCanvasClick}
                className="rr-dg-canvas"
                style={{ maxWidth: '100%', maxHeight: '100%', display: 'block', margin: '0 auto', cursor: 'pointer' }}
              />
            </div>

            {/* LOG DE EXPLORAÇÃO — v0.44.4: movido para BAIXO DA JANELA DO MAPA
                (antes ficava no fim do painel lateral). Painel SEMPRE presente com
                altura fixa — a primeira busca não empurra o layout. */}
            <div className="rr-pix rr-pix-panel" style={{ padding: 12 }}>
              <div className="rr-dg-title">EXPLORAÇÃO</div>
              <div className="rr-dg-log" style={{ padding: 8, minHeight: 44 }}>
                {searchLog.length === 0 ? (
                  <div className="rr-dg-log-entry" style={{ color: 'var(--rr-m)', opacity: .5 }}>
                    <i className="fas fa-feather-pointed mt-0.5 flex-none" style={{ opacity: .65, fontSize: 9 }}></i>
                    <span style={{ fontStyle: 'italic' }}>Nada registrado ainda.</span>
                  </div>
                ) : searchLog.map((e) => (
                  <div key={e.id} className="rr-dg-log-entry" style={{ color: e.gold ? '#e8c860' : 'var(--rr-m)' }}>
                    <i className="fas fa-feather-pointed mt-0.5 flex-none" style={{ opacity: .65, fontSize: 9 }}></i>
                    <span style={{ fontStyle: 'italic' }}>{e.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ===== Painel lateral ===== */}
          <div className="w-full lg:w-72 lg:flex-none flex flex-col gap-3">

            {/* SALA ATUAL */}
            <div className="rr-pix rr-pix-panel" style={{ padding: 12 }}>
              <div className="rr-dg-title">SALA ATUAL</div>
              <div className="text-sm font-bold" style={{ color: '#fff' }}>{getRoomLabel(cur)}</div>
              <div className="text-xs mt-1" style={{ color: 'var(--rr-m)' }}>{getRoomDesc(cur)}</div>
            </div>

            {/* MONSTRO — v0.44.2: retrato maior; HP/ENERGIA/FELICIDADE em barras
                idênticas ABAIXO do nome (mesmo comprimento, rótulo fixo) */}
            {m && (
              <div className="rr-pix rr-pix-panel" style={{ padding: 12, '--pixc': '#8a6d20' } as React.CSSProperties}>
                <div className="rr-dg-title">MONSTRO</div>
                <div className="flex items-center gap-3">
                  {/* Retrato pixel animado — mesmo drawMonster do rancho */}
                  <canvas
                    ref={portraitRef}
                    width={88}
                    height={88}
                    className="rr-dg-canvas flex-none"
                    aria-label={`Retrato de ${m.name}`}
                    style={{ background: 'rgba(0,0,0,.4)', boxShadow: 'inset 0 0 0 2px rgba(0,0,0,.6)', borderRadius: 6 }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-sm truncate" style={{ color: '#fff' }}>{m.name}</span>
                      <span className="text-xs flex-none" style={{ color: 'var(--rr-a)' }}>Nv.{m.level}</span>
                      <span className="flex-none">{mood}</span>
                    </div>
                    <div className="text-[10px] mt-0.5" style={{ color: 'var(--rr-m)' }}>
                      <i className={`fas ${gE(m).icon} mr-1`} style={{ color: gE(m).color }}></i>{gE(m).name}
                    </div>
                  </div>
                </div>
                {/* v0.44.3: MESMO padrão do rancho (rr-stat-bar/rr-stat-fill), rótulos
                    iguais aos do rancho (HP/Energia/Felicidade) para caber no w-16.
                    Todas as barras têm o mesmo comprimento (flex-1). */}
                <div className="flex flex-col mt-2">
                  <DgBar label="HP" val={m.hp} max={m.maxHp} color="#27ae60" color2="#2ecc71" />
                  <DgBar label="Energia" val={m.energy} max={maxEnergy(m)} color="#3498db" color2="#5dade2" />
                  <DgBar label="Felicidade" val={m.happiness} max={100} color="#d4a017" color2="#f0c040" />
                </div>
                {/* Condições — só aparece quando existe maldição ativa */}
                {conditions.length > 0 && (
                  <div className="mt-2 text-[11px] flex items-center gap-1.5" style={{ color: '#b388ff' }}>
                    <i className="fas fa-triangle-exclamation flex-none" style={{ fontSize: 10 }}></i>
                    <span style={{ fontStyle: 'italic' }}>{conditions.join(' · ')}</span>
                  </div>
                )}
              </div>
            )}

            {/* Ações */}
            <div className="flex flex-col gap-2">
              <button
                className="rr-btn rr-btn-pix"
                onClick={handleSearch}
                disabled={!m || m.energy < DUNGEON_SEARCH_ENERGY_COST}
                style={{ '--pixc': '#8a6d20', background: 'linear-gradient(135deg,#4a3a12,#2e2208)', color: '#f0c040' } as React.CSSProperties}
              >
                <i className="fas fa-magnifying-glass mr-1"></i>Buscar ({DUNGEON_SEARCH_ENERGY_COST} energia)
              </button>
              <button className="rr-btn rr-btn-pix" onClick={() => { SFX.click(); setInventoryOpen(true); }}>
                <i className="fas fa-bag-shopping mr-1"></i>Itens
              </button>
              <button
                className="rr-btn rr-btn-pix"
                onClick={handleExit}
                style={{ '--pixc': '#6b2020', color: '#e74c3c' } as React.CSSProperties}
              >
                <i className="fas fa-arrow-right-from-bracket mr-1"></i>Sair da Masmorra
              </button>
            </div>
          </div>
        </div>
      </div>

      {inventoryOpen && (
        <InventoryModal
          inventory={gsRef.current.inventory || { stackable: {}, equipments: [], learnedRecipes: [] }}
          gold={gsRef.current.gold}
          monster={m}
          onUseItem={(itemId) => {
            const gs = gsRef.current;
            if (!gs.inventory || !gs.monster) return;
            const def = getItemDef(itemId);
            if (!def || !def.effect) return;
            // Uso simplificado de consumível na masmorra: só consome o que tem efeito aqui.
            const kind = def.effect.kind;
            if (kind === 'grant_exp') { addToast('Use a essência no rancho.', 'info'); return; }
            if (!['heal_hp', 'heal_hp_pct', 'heal_energy', 'boost_max_energy'].includes(kind)) {
              addToast('Este item não pode ser usado na masmorra.', 'info'); return;
            }
            if (kind === 'heal_hp_pct') gs.monster.hp = Math.min(gs.monster.maxHp, gs.monster.hp + Math.floor(gs.monster.maxHp * (def.effect.amount || 0) / 100));
            if (def.effect.kind === 'heal_hp') gs.monster.hp = Math.min(gs.monster.maxHp, gs.monster.hp + (def.effect.amount || 0));
            if (def.effect.kind === 'heal_energy') gs.monster.energy = Math.min(maxEnergy(gs.monster), gs.monster.energy + (def.effect.amount || 0));
            if (def.effect.kind === 'boost_max_energy') applyOverload(gs.monster, gs.day);
            gs.inventory.stackable[itemId] = Math.max(0, (gs.inventory.stackable[itemId] || 0) - 1);
            addToast(`Usou: ${def.name}`, 'success');
            onMutate();
          }}
          onEquipItem={onEquipItem} onUnequipItem={onUnequipItem}
          onEquipFusionCatalyst={onEquipFusionCatalyst} onUnequipFusionCatalyst={onUnequipFusionCatalyst}
          onSellItem={() => {}} onSellEquipment={() => {}}
          onDestroyItem={() => {}} onDestroyEquipment={() => {}}
          onCraft={() => {}}
          guild={gsRef.current.guild ? { tokens: gsRef.current.guild.tokens || 0, reputation: gsRef.current.guild.reputation || 0 } : undefined}
          onClose={() => setInventoryOpen(false)}
          zIndex={150}
        />
      )}

      {/* v0.41.4: Modal "Lutar ou Recuar" ao tentar entrar em sala com monstro */}
      {pendingMonsterRoom && (() => {
        const r = pendingMonsterRoom;
        const isMystery = !!r.repopulated; // "?" — não revela que é monstro
        const handleFight = () => {
          setPendingMonsterRoom(null);
          walkTo(r); // onEnterRoom limpa repopulated + inicia combate
        };
        const handleRetreat = () => {
          setPendingMonsterRoom(null);
          SFX.click();
          addToast('Você recuou para a sala atual.', 'info');
        };
        return (
          <DgModal accent="#e74c3c" icon="fa-skull" title={isMystery ? 'Caminho Bloqueado' : 'Monstro à Frente!'}>
            <p className="text-center" style={{ color: 'var(--rr-m)', fontSize: 13, marginBottom: 16 }}>
              {isMystery
                ? 'Algo bloqueia a passagem. Você precisa enfrentar o que quer que seja para seguir em frente.'
                : `Um ${r.monster?.name ?? 'monstro'} (Nv.${r.monster?.level ?? '?'}) guarda esta sala. Enfrente-o para passar.`}
            </p>
            <div className="flex gap-2">
              <button className="rr-btn rr-btn-pix flex-1" onClick={handleRetreat}>
                <i className="fas fa-arrow-left mr-1"></i>Recuar
              </button>
              <button
                className="rr-btn rr-btn-pix flex-1"
                onClick={handleFight}
                style={{ '--pixc': '#8a2020', background: 'linear-gradient(135deg,#4a1414,#2a0808)', color: '#ff6b6b' } as React.CSSProperties}
              >
                <i className="fas fa-swords mr-1"></i>{isMystery ? 'Enfrentar' : 'Lutar'}
              </button>
            </div>
          </DgModal>
        );
      })()}

      {/* v0.41.6: Modal de descoberta (tesouro, relíquia, sala inquietante) */}
      {discoveryModal && (
        <DgModal
          accent={discoveryModal.color}
          icon={discoveryModal.icon}
          title={discoveryModal.title}
          maxWidth={380}
          rare={discoveryModal.rare}
          onClose={() => setDiscoveryModal(null)}
        >
          <div onClick={(e) => e.stopPropagation()}>
            {discoveryModal.body}
            <div className="text-center mt-4">
              <button
                className="rr-btn rr-btn-pix"
                onClick={() => { SFX.click(); setDiscoveryModal(null); }}
                style={{ '--pixc': discoveryModal.color, color: discoveryModal.color } as React.CSSProperties}
              >
                <i className="fas fa-check mr-1"></i>Aceitar
              </button>
            </div>
          </div>
        </DgModal>
      )}

      {/* v0.42: Modal de armadilha — sem revelar o TIPO e sem dicas de mecânica
          (oldschool: o jogador aprende testando). Apenas os três comandos. */}
      {trapModal && !trapResult && (() => {
        const r = trapModal;
        const gs = gsRef.current;
        const mon = gs.monster;
        const stats = { speed: mon?.speed ?? 10, defense: mon?.defense ?? 10, magic: mon?.magic ?? 10, maxHp: Math.round((mon?.maxHp ?? 0) * (d!.dark ? DARK_TRAP_MULT : 1)) };
        const identified = !!r.trapIdentified;
        // v0.44: sem hints — nem %, nem stats, nem explicação de consequências.
        const trapButtons: Array<{ action: TrapAction; label: string; color: string; icon: string }> = [
          { action: 'escape', label: 'Escapar', color: '#f1c40f', icon: 'fa-person-running' },
          { action: 'defend', label: 'Defender', color: '#5dade2', icon: 'fa-shield-halved' },
          { action: 'disarm', label: 'Desarmar', color: '#9b59b6', icon: 'fa-wrench' },
        ];
        const handleTrapAction = (action: TrapAction) => {
          const rng = mulberry32((d!.seed ^ r.id ^ Date.now()) >>> 0);
          const result = resolveTrap(r, action, rng, Math.round(d!.level * (d!.dark ? DARK_TRAP_MULT : 1)), stats);
          setTrapResult(result);
          const g = gsRef.current;
          if (result.damage && g.monster) g.monster.hp = Math.max(1, g.monster.hp - result.damage);
          if (result.energyDrain && g.monster) g.monster.energy = Math.max(0, g.monster.energy - result.energyDrain);
          if (result.happinessLoss && g.monster) g.monster.happiness = Math.max(0, g.monster.happiness - result.happinessLoss);
          if (result.salvagedGold) g.gold += result.salvagedGold;
          // v0.44: maldição de armadilha (defender NÃO a evita) fica listada no
          //   card do monstro até sair da masmorra.
          if (result.debuff && d) {
            d.conditions = [...(d.conditions ?? []), 'Apavorado (maldição)'];
          }
          onMutate();
        };
        return (
          <DgModal accent="#e67e22" icon="fa-triangle-exclamation" title="Armadilha!" maxWidth={430}>
            <p className="text-center" style={{ color: 'var(--rr-m)', fontSize: 13, marginBottom: 6, fontStyle: 'italic' }}>
              {identified
                ? 'Você avistou a armadilha a tempo!'
                : 'Uma armadilha oculta acaba de ser acionada!'}
            </p>
            <p className="text-xs mb-3 text-center" style={{ color: 'var(--rr-m)' }}>O que seu monstro faz?</p>
            <div className="flex flex-col gap-2">
              {trapButtons.filter((b) => identified || b.action !== 'disarm').map((b) => (
                <button
                  key={b.action}
                  className="rr-btn rr-btn-pix flex items-center justify-center"
                  onClick={() => handleTrapAction(b.action)}
                  style={{ '--pixc': b.color, color: b.color, padding: '8px 12px' } as React.CSSProperties}
                >
                  <i className={`fas ${b.icon} mr-2`}></i>{b.label}
                </button>
              ))}
            </div>
          </DgModal>
        );
      })()}

      {/* v0.41.6: Resultado da armadilha */}
      {trapResult && (
        <DgModal
          accent={trapResult.success ? '#2ecc71' : '#e74c3c'}
          icon={trapResult.success ? 'fa-check-circle' : 'fa-skull'}
          title={trapResult.success ? 'Sucesso!' : 'Armadilha Acionada!'}
          maxWidth={380}
          zIndex={201}
        >
          <p className="text-center" style={{ color: '#fff', fontSize: 14, marginBottom: 16 }}>{trapResult.message}</p>
          <div className="text-center">
            <button className="rr-btn rr-btn-pix" onClick={() => { setTrapModal(null); setTrapResult(null); SFX.click(); }}>
              <i className="fas fa-check mr-1"></i>Continuar
            </button>
          </div>
        </DgModal>
      )}

      {/* v0.41.6: Modal de pedestal misterioso */}
      {pedestalModal && !pedestalResult && (() => {
        const handleOffer = (gold: number) => {
          const gs = gsRef.current;
          if (gs.gold < gold) { addToast('Ouro insuficiente!', 'danger'); return; }
          gs.gold -= gold;
          const favor = gs.pedestalFavor ?? 0;
          const rng = mulberry32((d!.seed ^ pedestalModal.id ^ Date.now()) >>> 0);
          // só em masmorra sombria; quem já tem a marca não recebe outra
          const ebanoChance = d!.dark && !gs.ebanoMark ? EBANO_CHANCE_DARK : 0;
          const { result, newFavor } = activatePedestal(pedestalModal, rng, d!.level, gold, favor, ebanoChance);
          if (result.outcome === 'ebano') gs.ebanoMark = true;
          gs.pedestalFavor = newFavor; // persiste favor do deus esquecido
          if (result.outcome === 'heal' && result.healPct && gs.monster) {
            const healAmt = Math.floor(gs.monster.maxHp * result.healPct / 100);
            gs.monster.hp = Math.min(gs.monster.maxHp, gs.monster.hp + healAmt);
          }
          if (result.outcome === 'energy' && gs.monster) {
            const before = gs.monster.energy;
            gs.monster.energy = Math.min(maxEnergy(gs.monster), before + (result.amount ?? 0));
            const gained = gs.monster.energy - before;
            result.message = gained > 0 ? `Energia flui do pedestal: +${gained} energia!` : 'Energia flui do pedestal, mas seu monstro já está cheio.';
          }
          if (result.outcome === 'buff' && gs.monster) {
            const stat = result.stat as 'attack' | 'defense' | 'speed' | 'magic';
            // bênção permanente: respeita o teto do atributo
            const before = gs.monster[stat];
            const cap = { attack: gs.monster.maxAttack, defense: gs.monster.maxDefense, speed: gs.monster.maxSpeed, magic: gs.monster.maxMagic }[stat] ?? Infinity;
            // nunca reduz um atributo que já passou do teto
            gs.monster[stat] = Math.max(before, Math.min(cap, before + (result.amount ?? 0)));
            const gained = gs.monster[stat] - before;
            const label = { attack: 'ATK', defense: 'DEF', speed: 'SPD', magic: 'MAG' }[stat];
            result.message = gained > 0
              ? `O pedestal brilha e abençoa seu monstro: +${gained} ${label}!`
              : `O pedestal brilha, mas ${label} do seu monstro já está no limite.`;
          }
          setPedestalResult(result);
          onMutate();
        };
        return (
          <DgModal accent="#b388ff" icon="fa-hand-holding-dollar" title="Pedestal Misterioso" maxWidth={400}>
            <p className="text-center" style={{ color: 'var(--rr-m)', fontSize: 13, marginBottom: 16 }}>
              Um pedestal antigo, coberto de inscrições gastas. Faça uma oferenda em ouro para receber sua bênção... ou nada.
            </p>
            <div className="flex gap-2 flex-wrap justify-center">
              <button className="rr-btn rr-btn-sm rr-btn-pix" onClick={() => handleOffer(50)} style={{ '--pixc': '#8a6d20', color: '#f0c040' } as React.CSSProperties}>50 ouro</button>
              <button className="rr-btn rr-btn-sm rr-btn-pix" onClick={() => handleOffer(100)} style={{ '--pixc': '#8a6d20', color: '#f0c040' } as React.CSSProperties}>100 ouro</button>
              <button className="rr-btn rr-btn-sm rr-btn-pix" onClick={() => handleOffer(200)} style={{ '--pixc': '#8a6d20', color: '#f0c040' } as React.CSSProperties}>200 ouro</button>
              <button className="rr-btn rr-btn-sm rr-btn-pix" onClick={() => { setPedestalModal(null); SFX.click(); }}>Não oferecer</button>
            </div>
          </DgModal>
        );
      })()}

      {/* v0.41.6: Resultado do pedestal */}
      {pedestalResult && (
        <DgModal
          accent={pedestalResult.outcome === 'nothing' ? '#888888' : '#b388ff'}
          icon={pedestalResult.outcome === 'nothing' ? 'fa-question' : 'fa-star'}
          title={pedestalResult.outcome === 'nothing' ? 'Silêncio...' : pedestalResult.outcome === 'ebano' ? 'Visco Ébano' : 'Bênção Recebida!'}
          maxWidth={380}
          zIndex={201}
        >
          <p className="text-center" style={{ color: '#fff', fontSize: 14, marginBottom: 16 }}>{pedestalResult.message}</p>
          <div className="text-center">
            <button className="rr-btn rr-btn-pix" onClick={() => { setPedestalModal(null); setPedestalResult(null); SFX.click(); }}>
              <i className="fas fa-check mr-1"></i>Continuar
            </button>
          </div>
        </DgModal>
      )}
    </div>
  );
}

// ===== Helpers de rótulo de sala =====
function getRoomLabel(r: DungeonRoom): string {
  if (r.id === 0 && r.content === 'empty' && r.explored && r.cleared) return 'Entrada';
  if (!r.revealed) return 'Sala oculta';
  if (r.repopulated && !r.cleared) return 'Sala bloqueada (?)';
  switch (r.content) {
    case 'empty': return r.cleared ? 'Sala vazia' : 'Sala (vazia)';
    case 'monster': return r.cleared ? 'Sala (limpa)' : 'Sala com monstro';
    case 'treasure': return r.cleared ? 'Sala (saqueada)' : 'Sala de tesouro';
    case 'boss': return r.cleared ? 'Sala do boss (derrotado)' : 'Sala do boss';
    case 'guild_relic': return r.cleared ? 'Relíquia (coletada)' : 'Relíquia';
    case 'hidden': return r.revealed ? 'Sala secreta' : 'Sala oculta';
    case 'trap':
      // v0.42: armadilha OCULTA — sala parece vazia. Só revela o que é depois de
      //   identificada via Busca (e mesmo assim o tipo fica oculto) ou resolvida.
      if (r.trapResolved) return 'Sala (armadilha desativada)';
      if (r.trapIdentified) return 'Sala marcada (perigo!)';
      return 'Sala (vazia)';
    case 'pedestal': return r.pedestalUsed ? 'Pedestal (usado)' : 'Pedestal misterioso';
    default: return 'Sala';
  }
}

function getRoomDesc(r: DungeonRoom): string {
  if (!r.revealed) return 'Você ainda não encontrou esta sala.';
  if (r.repopulated && !r.cleared) return 'Algo bloqueia o caminho.';
  switch (r.content) {
    case 'empty': return r.cleared ? 'Nada aqui. Segura.' : 'Parece vazia.';
    case 'monster': return r.cleared ? 'Monstro derrotado.' : 'Há um monstro aqui!';
    case 'treasure': return r.cleared ? 'Tesouro coletado.' : 'Há um tesouro aqui!';
    case 'boss': return r.cleared ? 'Boss derrotado!' : 'O boss da masmorra aguarda.';
    case 'guild_relic': return r.cleared ? 'Relíquia coletada.' : 'Uma relíquia!';
    case 'hidden': return 'Uma sala secreta recém-revelada.';
    case 'trap':
      if (r.trapResolved) return 'Os restos quebrados de uma armadilha. Segura agora.';
      if (r.trapIdentified) return 'Há algo armado aqui.';
      return 'Parece vazia.';
    case 'pedestal': return r.pedestalUsed ? 'O pedestal já foi usado.' : 'Um pedestal misterioso aguarda oferendas.';
    default: return '';
  }
}
