/* eslint-disable react-hooks/preserve-manual-memoization */
'use client';

// Hook useRuneSystem — extrai toda a lógica de runas/invocação do RunaRancher.tsx.
// Recebe todas as dependências do parent via `params` (refs de canvas, setters
// de estado, helpers de save/quests/achievements, SFX, etc.) — não declara estado
// próprio nem importa setters do parent.
//
// Mantém o padrão vanilla do jogo: lê/muta gsRef.current diretamente e chama
// `rerender()` para disparar re-renders.
//
// Os corpos das funções foram copiados EXATAMENTE do RunaRancher.tsx (mesma
// indentação, mesmos comentários, mesmos quirks) para garantir que o
// comportamento não mude. Os deps arrays de cada useCallback também são preservados.

import { summonsLeft, spendSummon, canDropMonster } from '../summonLimit';
import { useCallback, useRef } from 'react';
import { getBasicSkill } from '../skills';
import type { ToastType } from '../types';
import type { GS } from '../ui';
import type { QuestType } from '../quests';
import type { RunePoint } from '../gameLogic';

import { EL, FN } from '../data';
import { makeFormKey } from '../monsterDraw';
import {
  analyzeRune,
  makeMonsterFromRune,
  addToGallery,
} from '../gameLogic';
import { RARITIES } from '../rarity';
import { SFX } from '../sound';

// ===== Tipos das dependências (espelham tipos usados em RunaRancher.tsx) =====

export interface UseRuneSystemParams {
  gsRef: React.MutableRefObject<GS>;
  safe: <T,>(fn: () => T, errMsg?: string) => T | undefined;
  addToast: (message: string, type?: ToastType) => void;
  rerender: () => void;
  showScreen: (id: string) => void;
  trackQuest: (type: QuestType, amount?: number) => void;
  checkAndUnlockAchievements: () => void;
  unlockAchievement: (id: string) => void;
  runeCanvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  runeStrokesRef: React.MutableRefObject<RunePoint[][]>;
  runeCurrentRef: React.MutableRefObject<RunePoint[]>;
  runeDrawingRef: React.MutableRefObject<boolean>;
  setSummoning: React.Dispatch<React.SetStateAction<boolean>>;
  setSummonFast: React.Dispatch<React.SetStateAction<boolean>>;
  // v0.44.5: popup comemorativo de LENDÁRIO (mesma fila do popup de conquistas).
  celebrateLegendary: () => void;
  autoSave: () => void;
}

export function useRuneSystem(params: UseRuneSystemParams) {
  const {
    gsRef,
    safe,
    addToast,
    rerender,
    showScreen,
    trackQuest,
    checkAndUnlockAchievements,
    unlockAchievement,
    runeCanvasRef,
    runeStrokesRef,
    runeCurrentRef,
    runeDrawingRef,
    setSummoning,
    setSummonFast,
    celebrateLegendary,
    autoSave,
  } = params;

  const unnamed = useRef<string | null>(null); // nome provisório do último invocado

  // ===== Rune Canvas Init =====
  const initRuneCanvas = useCallback(() => {
    const canvas = runeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(61,46,26,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 110, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 70, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - 120);
    ctx.lineTo(cx, cy + 120);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 120, cy);
    ctx.lineTo(cx + 120, cy);
    ctx.stroke();
    const angles = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
    for (const a of angles) {
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 110, cy + Math.sin(a) * 110, 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(212,160,23,0.2)';
      ctx.fill();
    }
  }, []);

  // ===== Rune drawing events =====
  const getRunePoint = useCallback((e: React.PointerEvent): RunePoint => {
    const canvas = runeCanvasRef.current!;
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) };
  }, []);

  const onRunePointerDown = useCallback(
    (e: React.PointerEvent) => {
      runeDrawingRef.current = true;
      runeCurrentRef.current = [getRunePoint(e)];
      try {
        runeCanvasRef.current?.setPointerCapture(e.pointerId);
      } catch {}
      SFX.draw();
    },
    [getRunePoint],
  );

  const onRunePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!runeDrawingRef.current) return;
      const p = getRunePoint(e);
      runeCurrentRef.current.push(p);
      const ctx = runeCanvasRef.current?.getContext('2d');
      if (!ctx) return;
      const cur = runeCurrentRef.current;
      if (cur.length > 1) {
        const pr = cur[cur.length - 2];
        ctx.save();
        ctx.shadowColor = '#d4a017';
        ctx.shadowBlur = 10;
        ctx.strokeStyle = '#f0c040';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pr.x, pr.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.restore();
      }
    },
    [getRunePoint],
  );

  const onRunePointerUp = useCallback(() => {
    if (!runeDrawingRef.current) return;
    runeDrawingRef.current = false;
    if (runeCurrentRef.current.length > 2) runeStrokesRef.current.push(runeCurrentRef.current.slice());
    runeCurrentRef.current = [];
    rerender();
  }, [rerender]);

  const clearRune = useCallback(() => {
    runeStrokesRef.current = [];
    runeCurrentRef.current = [];
    initRuneCanvas();
    rerender();
  }, [initRuneCanvas, rerender]);

  // ===== Summon =====
  const summonMonster = useCallback(() => {
    safe(() => {
      const r = analyzeRune(runeStrokesRef.current);
      if (!r) {
        addToast('Desenhe uma runa maior!', 'danger');
        SFX.error();
        return;
      }
      if (summonsLeft(gsRef.current) <= 0) {
        addToast('Sem invocações nesta semana. Recarregam na virada da semana.', 'danger');
        SFX.error();
        return;
      }
      const el = EL[r.element];
      // Pity system: passa o contador atual para rollRarity aumentar a chance de
      // lendário após 50 invocações sem um. Depois atualiza o contador conforme resultado.
      spendSummon(gsRef.current);
      gsRef.current.monster = makeMonsterFromRune(r, gsRef.current.day, gsRef.current.summonsSinceLegendary, gsRef.current.ebanoMark);
      // Visco do altar: este monstro nasce Ébano (a cor não mistura com Cromático).
      if (gsRef.current.ebanoMark) {
        const born = gsRef.current.monster;
        born.ebano = true;
        born.shiny = false;
        born.skills = [getBasicSkill(born).id];
        gsRef.current.ebanoMark = false;
      }
      if (gsRef.current.monster.rarity === 'legendary') {
        gsRef.current.summonsSinceLegendary = 0;
      } else {
        gsRef.current.summonsSinceLegendary++;
      }
      gsRef.current.totalSummons++;
      unnamed.current = gsRef.current.monster.name;
      // Novo monstro: reseta contadores SEMANAIS de elixires e tônicos
      // FIX 0809-63: elixirPerMonster não é mais zerado aqui — vive dentro do monstro.
      gsRef.current.elixirUses = {};
      gsRef.current.elixirWeek = -1;
      gsRef.current.tonicUses = 0;
      gsRef.current.tonicWeek = -1;
      gsRef.current.lastEnergyPotionWeek = -1;
      gsRef.current.lastFeastWeek = -1;
      trackQuest('summon', 1);
      // adiciona à galeria
      const added = addToGallery(gsRef.current.monster, gsRef.current.gallery);
      // Incrementa contador "Visto X vezes" para o modal de detalhe da galeria.
      const summonKey = makeFormKey(gsRef.current.monster);
      if (!gsRef.current.formCounts) gsRef.current.formCounts = {};
      gsRef.current.formCounts[summonKey] = (gsRef.current.formCounts[summonKey] || 0) + 1;
      setSummonFast(false);
      setSummoning(true);
      SFX.summon();
      const duration = 2000;
      setTimeout(() => {
        setSummoning(false);
        if (gsRef.current.monster) {
          const m = gsRef.current.monster;
          const revealElement = document.getElementById('reveal-element');
          if (revealElement) {
            revealElement.innerHTML = `<i class="fas ${el.icon} mr-2"></i>${el.name}`;
            revealElement.style.color = el.color;
          }
          // rarity badge no reveal
          const revealRarity = document.getElementById('reveal-rarity');
          if (revealRarity && m.rarity) {
            const rInfo = RARITIES[m.rarity];
            revealRarity.innerHTML = `<span class="rr-rarity-badge rr-rarity-${m.rarity}"><i class="fas ${rInfo.icon}"></i>${rInfo.name}</span>`;
          }
          const revealForm = document.getElementById('reveal-form');
          if (revealForm) revealForm.textContent = 'Forma: ' + FN[r.element][r.form];
          const statsHtml = ['HP:' + m.maxHp, 'ATK:' + m.attack, 'DEF:' + m.defense, 'SPD:' + m.speed, 'MAG:' + m.magic]
            .map((s, i) => {
              const label = ['HP', 'ATK', 'DEF', 'SPD', 'MAG'][i];
              return `<span class="text-xs px-2 py-0.5 rounded" style="background:rgba(0,0,0,.4);color:${el.color}">${label}:${([m.maxHp, m.attack, m.defense, m.speed, m.magic])[i]}</span>`;
            })
            .join('');
          const revealStats = document.getElementById('reveal-stats-mini');
          if (revealStats) revealStats.innerHTML = statsHtml;
          // FIX: limpa o input de nome para novo monstro
          const input = document.getElementById('monster-name-input') as HTMLInputElement | null;
          if (input) input.value = '';
        }
        showScreen('reveal');
        SFX.reveal();
      }, duration);
      if (added) addToast('Nova forma descoberta!', 'gold');
      // ===== Conquista secreta: encontrou um monstro Cromático (shiny) =====
      // 1% de chance em toda invocação. Desbloqueia a conquista secreta na primeira vez.
      if (gsRef.current.monster.shiny) {
        unlockAchievement('found_cromatico');
        addToast('✨ Monstro Cromático encontrado! Raridade extrema!', 'gold');
        SFX.achievement();
      }
      // ===== v0.44.5: popup comemorativo de LENDÁRIO =====
      // Toda vez que a invocação sai Lendária (não é conquista — não fica em
      // gs.achievements; entra na mesma fila de popups). Espírito do popup do
      // Cromático, agora para o momento lendário.
      if (gsRef.current.monster.rarity === 'legendary') {
        celebrateLegendary();
      }
      checkAndUnlockAchievements();
      // Salva já no sorteio: recarregar a página não devolve a carga nem sorteia outro.
      autoSave();
    }, 'Erro ao invocar monstro');
  }, [addToast, showScreen, checkAndUnlockAchievements, unlockAchievement, celebrateLegendary, autoSave]);

  const confirmMonster = useCallback(() => {
    safe(() => {
      const input = document.getElementById('monster-name-input') as HTMLInputElement | null;
      const n = input?.value.trim();
      if (!n) {
        addToast('Dê um nome!', 'danger');
        SFX.error();
        return;
      }
      const m = gsRef.current.monster;
      if (!m) return;
      m.name = n;
      addToast(n + ' chegou ao rancho!', 'gold');
      SFX.victory();
      showScreen('ranch');
      autoSave();
    }, 'Erro ao confirmar monstro');
  }, [addToast, showScreen, autoSave]);

  const discardMonster = useCallback(() => {
    safe(() => {
      if (!canDropMonster(gsRef.current)) {
        addToast('Este é seu último monstro e não há invocações: não dá para descartar.', 'danger');
        SFX.error();
        return;
      }
      // descartou antes de dar nome: a marca volta para a mão
      if (gsRef.current.monster?.ebano && gsRef.current.monster.name === unnamed.current) gsRef.current.ebanoMark = true;
      gsRef.current.monster = null;
      clearRune();
      if (gsRef.current.freezer.length === 0) {
        addToast('Descartado.', 'gold');
        showScreen('summon');
      } else {
        addToast('Descartado.', 'gold');
        showScreen('ranch');
      }
      autoSave();
    }, 'Erro ao descartar');
  }, [addToast, clearRune, showScreen, autoSave]);

  const redrawMonster = useCallback(() => {
    if (summonsLeft(gsRef.current) <= 0) {
      addToast('Sem invocações nesta semana.', 'danger');
      SFX.error();
      return;
    }
    if (gsRef.current.monster?.ebano) gsRef.current.ebanoMark = true;
    gsRef.current.monster = null;
    clearRune();
    addToast('Redesenhando...', 'gold');
    showScreen('summon');
  }, [addToast, clearRune, showScreen]);

  const goSummonFromRanch = useCallback(() => {
    if (summonsLeft(gsRef.current) <= 0) {
      addToast('Exaustão: você é incapaz de realizar uma nova invocação nesta semana.', 'danger');
      SFX.error();
    }
    clearRune();
    showScreen('summon');
  }, [addToast, clearRune, showScreen]);

  return {
    initRuneCanvas,
    getRunePoint,
    onRunePointerDown,
    onRunePointerMove,
    onRunePointerUp,
    clearRune,
    summonMonster,
    confirmMonster,
    discardMonster,
    redrawMonster,
    goSummonFromRanch,
  };
}
