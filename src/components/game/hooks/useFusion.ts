/* eslint-disable react-hooks/preserve-manual-memoization */
'use client';

// Hook useFusion — extrai toda a lógica de fusão (CRYO freezer) do RunaRancher.tsx.
// Recebe todas as dependências do parent via `params` (setters de estado, helpers
// de save/quests/achievements, SFX, etc.) — não declara estado próprio nem importa
// setters do parent.
//
// Mantém o padrão vanilla do jogo: lê/muta gsRef.current diretamente e chama
// `rerender()` para disparar re-renders.
//
// Os corpos das funções foram copiados EXATAMENTE do RunaRancher.tsx (mesma
// indentação, mesmos comentários, mesmos quirks) para garantir que o
// comportamento não mude. Os deps arrays de cada useCallback também são preservados.

import { useCallback } from 'react';
import type { Monster, ToastType } from '../types';
import type { GS } from '../ui';
import type { QuestType } from '../quests';

import { formatGold, EXCL_PAIRS } from '../data';
import { makeFormKey, gBE } from '../monsterDraw';
import { getItemDef } from '../itemsData';
import { FUSION_CATALYST_CONSUMED } from '../fusionConfig';
import {
  fuseMonsters,
  estimateFusionCost,
  addToGallery,
  monsterAge,
} from '../gameLogic';
import { SFX } from '../sound';

// ===== Tipos das dependências (espelham tipos usados em RunaRancher.tsx) =====

export interface UseFusionParams {
  gsRef: React.MutableRefObject<GS>;
  safe: <T,>(fn: () => T, errMsg?: string) => T | undefined;
  addToast: (message: string, type?: ToastType) => void;
  rerender: () => void;
  showScreen: (id: string) => void;
  spawnParticles: (icon: string, color: string, count: number, x?: number, y?: number) => void;
  updateVignettes: () => void;
  trackQuest: (type: QuestType, amount?: number) => void;
  unlockAchievement: (id: string) => void;
  checkAndUnlockAchievements: () => void;
  setFusing: React.Dispatch<React.SetStateAction<boolean>>;
  setFusionReveal: React.Dispatch<React.SetStateAction<Monster | null>>;
  // v0.44.5: popup comemorativo de LENDÁRIO (mesma fila do popup de conquistas).
  celebrateLegendary: () => void;
  autoSave: () => void;
}

export function useFusion(params: UseFusionParams) {
  const {
    gsRef,
    safe,
    addToast,
    rerender,
    showScreen,
    spawnParticles,
    updateVignettes,
    trackQuest,
    unlockAchievement,
    checkAndUnlockAchievements,
    setFusing,
    setFusionReveal,
    celebrateLegendary,
    autoSave,
  } = params;

  // ===== Fusion =====
  const toggleFreezerSlot = useCallback(
    (idx: number) => {
      safe(() => {
        const gs = gsRef.current;
        if (!gs.freezer[idx]) return;
        const pos = gs.freezerSel.indexOf(idx);
        if (pos >= 0) gs.freezerSel.splice(pos, 1);
        else {
          if (gs.freezerSel.length >= 2) gs.freezerSel.shift();
          gs.freezerSel.push(idx);
        }
        rerender();
      }, 'Erro ao selecionar slot');
    },
    [rerender],
  );

  const thawMonster = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      if (gs.freezerSel.length !== 1 || gs.monster) {
        addToast('Selecione 1 monstro e não tenha ativo!', 'danger');
        SFX.error();
        return;
      }
      const idx = gs.freezerSel[0];
      const m = gs.freezer[idx];
      if (!m) return;
      // Com o sistema activeDays, não precisa compensar birthDay ao descongelar.
      // O contador activeDays já preserva a idade correta (não incrementou durante o CRYO).
      // FIX: garante que activeDays está inicializado ANTES de limpar frozenDay —
      // monstros legados (sem activeDays) precisam do cálculo retroativo para não
      // rejuvenescer. Espelha a lógica de cryoStore em useMonsterActions.
      if (m.activeDays == null) {
        m.activeDays = monsterAge(m, gs.day);
      }
      m.frozenDay = undefined;
      gs.monster = m;
      gs.freezer.splice(idx, 1);
      gs.freezerSel = [];
      // BUG FIX 0809-62: reseta contadores SEMANAIS ao descongelar.
      // FIX 0809-63: elixirPerMonster NÃO é zerado — vive dentro do monstro e persiste.
      gs.tonicUses = 0;
      gs.tonicWeek = -1;
      gs.lastEnergyPotionWeek = -1;
      gs.lastFeastWeek = -1;
      gs.expCrystalUses = 0;
      gs.expCrystalWeek = -1;
      addToast(m.name + ' descongelado!', 'success');
      SFX.thaw();
      spawnParticles('fa-fire-flame-curved', '#2ecc71', 5);
      // Retorna ao rancho automaticamente após descongelar
      showScreen('ranch');
      rerender();
      updateVignettes();
      autoSave();
    }, 'Erro ao descongelar');
  }, [addToast, rerender, updateVignettes, spawnParticles, showScreen, autoSave]);

  const executeFusion = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      if (gs.freezerSel.length !== 2) return;
      const f1 = gs.freezer[gs.freezerSel[0]];
      const f2 = gs.freezer[gs.freezerSel[1]];
      if (!f1 || !f2) return;

      // === ANTI-ABUSO: Limite de 2 fusões por dia ===
      // Reseta contador diário se o dia mudou
      if (gs.lastFusionDay !== gs.day) {
        gs.fusionsToday = 0;
        gs.lastFusionDay = gs.day;
      }
      if (gs.fusionsToday >= 2) {
        addToast('Limite de fusões: 2/dia', 'danger');
        SFX.error();
        return;
      }

      // === ANTI-ABUSO: Nível mínimo 5 ===
      if (f1.level < 5 || f2.level < 5) {
        addToast('Nível 5 min. para fundir', 'danger');
        SFX.error();
        return;
      }

      // === ANTI-ABUSO: Custo de ouro ===
      // Estima custo antes de fundir (raridade estimada + bônus de nível + bônus de exclusivo)
      const costEst = estimateFusionCost(f1, f2);
      const totalCost = costEst.cost;
      if (gs.gold < totalCost) {
        addToast(`Sem ouro! (${formatGold(totalCost)})`, 'danger');
        SFX.error();
        return;
      }
      // Deduz ouro e rastreia quest de gasto
      gs.gold -= totalCost;
      trackQuest('spend_gold', totalCost);

      // ===== v0.44.5: CATALISADOR + AMULETO DA SORTE ligados à fusão =====
      // O catalisador equipado em QUALQUER um dos dois pais (vinculado via
      // Inventário → Catalisadores → Vincular) casa com o par sendo fundido e
      // FORÇA a forma exclusiva. Ele é CONSUMIDO ao catalizar (item lendário de
      // efeito garantido). Amuletos dos pais NÃO são consumidos — voltam ao
      // inventário. Amuleto da Sorte em um dos pais: +10% na chance por sorte
      // (interação OCULTA por design — nenhum hint na interface).
      const getDef = (id?: string | null) => (id ? getItemDef(id) : null);
      const luckyBonus = [f1, f2].some(
        (p) => getDef(p.equippedItemDefId)?.id === 'amulet_lucky',
      );
      const pairPlusKey = [gBE(f1), gBE(f2)].sort().join('+');
      const pairKey = [gBE(f1), gBE(f2)].sort().join('_');
      const isExclPair = !!EXCL_PAIRS[pairPlusKey];
      let catalyst: { fusionResult?: string } | null = null;
      let catalystParent: Monster | null = null;
      for (const p of [f1, f2]) {
        const d = getDef(p.fusionItemDefId);
        if (d?.category === 'fusion_catalyst' && d.fusionResult === pairKey) {
          catalyst = d;
          catalystParent = p;
          break;
        }
      }
      const catalystMatched = isExclPair && !!catalyst;

      const newMonster = fuseMonsters(f1, f2, gs.day, catalyst, luckyBonus);

      // ===== v0.44.5: itens vinculados aos pais =====
      // Os pais são consumidos pela fusão — antes eles levavam amuleto/catalisador
      // junto (perdidos). Agora: amuleto VOLTA ao inventário (nunca consumido);
      // catalisador é consumido SÓ se catalisou a exclusiva (senão volta).
      if (gs.inventory) {
        for (const p of [f1, f2]) {
          if (p.equippedItemId && p.equippedItemDefId) {
            gs.inventory.equipments.push({ uid: p.equippedItemId, itemId: p.equippedItemDefId });
          }
          if (p.fusionItemId && p.fusionItemDefId) {
            const consumed = FUSION_CATALYST_CONSUMED && catalystMatched && p === catalystParent;
            if (!consumed) {
              gs.inventory.equipments.push({ uid: p.fusionItemId, itemId: p.fusionItemDefId });
            }
          }
        }
      }
      if (catalystMatched && FUSION_CATALYST_CONSUMED) {
        addToast('O catalisador foi consumido pela fusão!', 'gold');
      }
      if (newMonster.fusionData?.swapped) {
        addToast(`🎨 Cor trocada! ${newMonster.name} puxou toda a cor do outro pai.`, 'gold');
      }
      // ===== Conquista secreta: fusão gerou um monstro Cromático (shiny) =====
      // 1% de chance em toda fusão. Desbloqueia a conquista secreta na primeira vez.
      if (newMonster.shiny) {
        unlockAchievement('found_cromatico');
        addToast('✨ Monstro Cromático nascido da fusão! Raridade extrema!', 'gold');
        SFX.achievement();
      }
      // ===== UI-ACHIEVEMENTS-BATCH: fusão no nível mínimo (5 e 5) =====
      if (f1.level === 5 && f2.level === 5) {
        unlockAchievement('fuse_min_level');
      }
      // Pity system: fusão também atualiza o contador de lendários (reset se lendário, +1 caso contrário).
      if (newMonster.rarity === 'legendary') {
        gs.summonsSinceLegendary = 0;
      } else {
        gs.summonsSinceLegendary++;
      }
      addToGallery(newMonster, gs.gallery);
      // Incrementa contador "Visto X vezes" para o modal de detalhe da galeria.
      if (!gs.formCounts) gs.formCounts = {};
      const fusedKey = makeFormKey(newMonster);
      gs.formCounts[fusedKey] = (gs.formCounts[fusedKey] || 0) + 1;
      // remove os dois selecionados
      const sorted = gs.freezerSel.slice().sort((a, b) => b - a);
      for (const idx of sorted) gs.freezer.splice(idx, 1);
      gs.freezerSel = [];
      gs.totalFusions++;
      // Novo monstro fundido: reseta contadores SEMANAIS
      // FIX 0809-63: elixirPerMonster não é zerado — novo monstro já vem com {} do migrateMonster.
      gs.elixirUses = {};
      gs.elixirWeek = -1;
      gs.tonicUses = 0;
      gs.tonicWeek = -1;
      gs.lastEnergyPotionWeek = -1;
      gs.lastFeastWeek = -1;
      trackQuest('fuse', 1);
      // Verifica se é exclusivo (v0.44.5: flag real — fecha o furo da progressão:
      // só fusões exclusivas de verdade contam para a conquista/gS)
      const isExcl = newMonster.isExclusiveFusion === true;
      if (isExcl) gs.hasFusedExclusive = true;
      if (newMonster.rarity === 'legendary') gs.hasFusedLegendary = true;
      // AUTO-ARMAZENAR monstro ativo no CRYO antes de definir o novo
      if (gs.monster) {
        // Marca o dia em que foi congelado — idade/HP congelam até descongelar.
        gs.monster.frozenDay = gs.day;
        if (gs.freezer.length < 6) {
          gs.freezer.push(JSON.parse(JSON.stringify(gs.monster)));
        } else {
          // CRYO cheio: usa armazenamento temporário
          gs.tempStorage = gs.tempStorage || [];
          gs.tempStorage.push(JSON.parse(JSON.stringify(gs.monster)));
          addToast('CRYO cheio! Monstro ativo guardado temporariamente.', 'gold');
        }
      }
      // === ANTI-ABUSO: Incrementa contador diário ===
      gs.fusionsToday++;
      gs.lastFusionDay = gs.day;
      // Toast de sucesso APÓS a fusão ser realizada
      addToast(`Fusão realizada! Custo: ${formatGold(totalCost)} ouros`, 'gold');
      // v0.44.5: popup comemorativo de LENDÁRIO nascido da fusão (toda vez)
      if (newMonster.rarity === 'legendary') {
        celebrateLegendary();
      }
      // O resultado entra no save antes da animação: recarregar não refaz a fusão.
      gs.monster = newMonster;
      gs.lastFused = newMonster;
      autoSave();
      setFusing(true);
      SFX.fusion();
      setTimeout(() => {
        setFusing(false);
        // Retorna ao rancho automaticamente após fundir (antes de mostrar reveal modal)
        showScreen('ranch');
        // SEMPRE mostra modal de revelação da fusão (com canvas + stats + input de nome)
        setFusionReveal(newMonster);
        if (isExcl) {
          SFX.achievement();
        } else {
          SFX.victory();
        }
        checkAndUnlockAchievements();
        autoSave();
      }, 1800);
    }, 'Erro ao fundir');
  }, [addToast, showScreen, checkAndUnlockAchievements, trackQuest, unlockAchievement, celebrateLegendary, autoSave]);

  // ===== Close fusion reveal =====
  const closeFusionReveal = useCallback(() => {
    setFusionReveal(null);
    showScreen('ranch');
  }, [showScreen]);

  return {
    toggleFreezerSlot,
    thawMonster,
    executeFusion,
    closeFusionReveal,
  };
}
