'use client';

// Hook useSaveSystem — extrai toda a lógica de save/load do RunaRancher.tsx.
// Recebe todas as dependências do parent via `params` (setters de estado, helpers
// de achievements, SFX, refs, etc.) — não declara estado próprio nem importa
// setters do parent.
//
// Mantém o padrão vanilla do jogo: lê/muta gsRef.current diretamente e chama
// callbacks (showScreen, addToast, etc.) fornecidos pelo parent.
//
// Os corpos das funções foram copiados EXATAMENTE do RunaRancher.tsx (incluindo
// indentation quirks dentro dos literais SaveSlotData) para garantir que o
// comportamento não mude. Os deps arrays de cada useCallback também são preservados.

import { isGod } from '../god';
import { useCallback } from 'react';
import type { SaveSlotData, ToastType } from '../types';
import type { GS } from '../ui';
import type { AuthUser } from '@/lib/auth-context';

import { SAVE_VERSION } from '../data';
import {
  readSlot,
  writeSlot,
  listAllSlots,
  migrateMonster,
  getIncompatIssues,
  preloadSaveFields,
  serializeSaveData,
  AUTO_SLOT,
} from '../saveManager';
import {
  clampHpToCurable,
  monsterAge,
  monsterMaxAge,
  addToGallery,
} from '../gameLogic';
import { learnSkill as learnSkillForLevel } from '../skills';
import { SFX } from '../sound';
import { Music } from '../music';
import { authFetch } from '@/lib/auth-context';

// ===== Task 2C: retroativamente popula skills de monstros legados =====
// Monstros criados antes desta task não têm skills. Se já estão no nível 5/10/15
// (ou no maxLevel), checkLevelUp nunca vai disparar para aprendê-las. Esta função
// é chamada em applySave para garantir que todo monstro carregado tenha skills
// compatíveis com o seu nível: básica (Lvl 1), geral (Lvl 5), elemental (Lvl 10),
// super/elemental (Lvl 15). Não sobrescreve skills já aprendidas.
function backfillMonsterSkills(m: any): void {
  if (!m) return;
  if (!Array.isArray(m.skills)) m.skills = [];
  const level = m.level || 1;
  // ===== Lista 0609: Skills cap by level =====
  // Calcula o número máximo de skills esperado para o nível do monstro.
  //   Level 1-4:  1 skill (básica)
  //   Level 5-9:  2 skills
  //   Level 10-14: 3 skills
  //   Level 15+:  4 skills (máximo absoluto)
  // Sem este cap, monstros de saves legados acumulavam skills todas as vezes
  // que o save era carregado — o backfill adicionava skills de TODOS os níveis
  // (1/5/10/15) sem checar quantas já existiam.
  let maxSkills = 1; // básica
  if (level >= 5) maxSkills++;
  if (level >= 10) maxSkills++;
  if (level >= 15) maxSkills++;
  // Já tem o número esperado (ou mais) — não backfill.
  if (m.skills.length >= maxSkills) return;
  const seed = m.seed != null ? m.seed : 0;
  const tryLearn = (lvl: 1 | 5 | 10 | 15) => {
    if (m.skills.length >= maxSkills) return;
    const id = learnSkillForLevel(seed, m, lvl);
    if (id && !m.skills.includes(id)) m.skills.push(id);
  };
  if (m.skills.length === 0) tryLearn(1);
  if (level >= 5 && m.skills.length < maxSkills) tryLearn(5);
  if (level >= 10 && m.skills.length < maxSkills) tryLearn(10);
  if (level >= 15 && m.skills.length < maxSkills) tryLearn(15);
}

// ===== Tipos das dependências (espelham tipos usados em RunaRancher.tsx) =====

export interface LoadWarning {
  from: number;
  to: number;
  issues: string[];
  data: SaveSlotData;
}

export interface LegacyDeathWarning {
  name: string;
  age: number;
  level: number;
}

export interface OnlineSaveInfo {
  updatedAt: string | null;
  monsterName: string | null;
}

export interface UseSaveSystemParams {
  gsRef: React.MutableRefObject<GS>;
  safe: <T,>(fn: () => T, errMsg?: string) => T | undefined;
  addToast: (message: string, type?: ToastType) => void;
  setErrorMsg: (m: string | null) => void;
  setSaveModalMode: (m: 'save' | 'load' | null) => void;
  setHasAutoSave: (v: boolean) => void;
  setLoadWarning: (w: LoadWarning | null) => void;
  setLegacyDeathWarning: (w: LegacyDeathWarning | null) => void;
  setOnlineSaveInfo: (info: OnlineSaveInfo) => void;
  showScreen: (id: string) => void;
  checkAndUnlockAchievements: () => void;
  loadWarning: LoadWarning | null;
  userRef: React.MutableRefObject<AuthUser | null>;
}

export function useSaveSystem(params: UseSaveSystemParams) {
  const {
    gsRef,
    safe,
    addToast,
    setErrorMsg,
    setSaveModalMode,
    setHasAutoSave,
    setLoadWarning,
    setLegacyDeathWarning,
    setOnlineSaveInfo,
    showScreen,
    checkAndUnlockAchievements,
    loadWarning,
    userRef,
  } = params;

  // ===== Save / Load (3 slots) =====
  const saveGame = useCallback(() => {
    setSaveModalMode('save');
  }, []);

  const loadGame = useCallback(() => {
    setSaveModalMode('load');
  }, []);

  const doSave = useCallback(
    (slot: number) => {
      safe(() => {
        const gs = gsRef.current;
        if (!gs.monster && gs.freezer.length === 0) {
          addToast('Nada para salvar!', 'danger');
          SFX.error();
          return;
        }
        // CORREÇÃO 0809-29: serialização centralizada via serializeSaveData.
        // Antes, doSave/autoSave/exportSave/onSaveOnline duplicavam a lista de campos
        // manualmente, causando dessincronização (onSaveOnline omitia ~12 campos).
        const data = serializeSaveData(gs, 'Slot ' + (slot + 1));
        const ok = writeSlot(slot, data);
        if (ok) {
          addToast(`Jogo salvo no Slot ${slot + 1}!`, 'gold');
          SFX.toast();
          setSaveModalMode(null);
        } else {
          setErrorMsg('Não foi possível salvar o jogo. Verifique o espaço do navegador.');
          SFX.error();
        }
      }, 'Erro ao salvar');
    },
    [addToast],
  );

  // ===== Auto-save (slot 99, silencioso) =====
  const autoSave = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      if (!gs.monster && gs.freezer.length === 0) return; // não salva se vazio
      // CORREÇÃO 0809-29: serialização centralizada — mesmos campos que doSave/exportSave.
      const data = serializeSaveData(gs, 'Auto');
      // 1. Salva localmente (sempre — funciona offline)
      writeSlot(AUTO_SLOT, data);
      setHasAutoSave(true);
      // 2. Se logado, sincroniza com a nuvem (auto-save online a cada virada de dia)
      //    Fire-and-forget: não bloqueia o jogo. Atualiza onlineSaveInfo em background.
      if (userRef.current) {
        authFetch('/api/save/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data, version: SAVE_VERSION }),
        }).then(async (res) => {
          if (!res.ok) return; // erro silencioso no auto-save (não perturba o jogador)
          try {
            const json = await res.json();
            if (json.updatedAt) {
              setOnlineSaveInfo({
                updatedAt: json.updatedAt,
                monsterName: gs.monster?.name || null,
              });
            }
          } catch { /* noop */ }
        }).catch(() => { /* noop — erro de rede não perturba o jogo */ });
      }
    }, 'Erro ao auto-salvar');
  }, []);

  // ===== Export save (download JSON) =====
  const exportSave = useCallback(() => {
    safe(() => {
      const gs = gsRef.current;
      // CORREÇÃO 0809-29: serialização centralizada — mesmos campos que doSave/autoSave.
      const data = serializeSaveData(gs, 'Export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `runa_rancher_save_${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 100);
      addToast('Save exportado!', 'gold');
      SFX.toast();
      setSaveModalMode(null);
    }, 'Erro ao exportar');
  }, [addToast]);

  // ===== Import save (upload JSON) =====
  const importSave = useCallback(() => {
    safe(() => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.onchange = (e: any) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          try {
            const data = JSON.parse(ev.target?.result as string) as SaveSlotData;
            if (!data.version) throw new Error('Save inválido');
            // salva no primeiro slot vazio, ou slot 0
            const slots = listAllSlots();
            let slotIdx = slots.findIndex((s) => s === null);
            if (slotIdx === -1) slotIdx = 0; // sobrescreve slot 1
            writeSlot(slotIdx, data);
            addToast(`Save importado no Slot ${slotIdx + 1}!`, 'gold');
            SFX.toast();
            setSaveModalMode(null);
          } catch (err: any) {
            setErrorMsg('Falha ao importar save: ' + (err?.message || 'arquivo inválido'));
            SFX.error();
          }
        };
        reader.readAsText(file);
      };
      input.click();
    }, 'Erro ao importar');
  }, [addToast]);

  const applySave = useCallback(
    (data: SaveSlotData) => {
      safe(() => {
        const gs = gsRef.current;
        // ===== Monster + Freezer (migração + backfill de skills) =====
        // Estes campos precisam de migrateMonster e backfillMonsterSkills, que não estão
        // no helper preloadSaveFields (que é genérico). Por isso são tratados aqui.
        gs.monster = data.monster ? migrateMonster(data.monster, data.version || 1) : null;
        // Task 2C: retroativamente popula skills para monstros legados (pre-2C).
        if (gs.monster) backfillMonsterSkills(gs.monster);
        gs.freezer = (data.freezer || []).map((m) => migrateMonster(m, data.version || 1));
        // Task 2C: aplica backfill também nos monstros do CRYO.
        for (const fm of gs.freezer) backfillMonsterSkills(fm);
        gs.freezerSel = [];
        gs.battle = null;
        gs.battleStreak = 0;

        // ===== TODOS os demais campos persistíveis (helper centralizado) =====
        // CORREÇÃO 0809-29: antes, applySave e downloadOnlineSave duplicavam a lógica de
        // restauração manualmente, e o downloadOnlineSave omitia ~12 campos. Agora ambos
        // chamam preloadSaveFields, garantindo paridade total entre os caminhos de save.
        preloadSaveFields(gs, data, data.day || 1);

        // ===== Validação de HP ao carregar (legacy saves) =====
        // Clamps HP to curable cap (envelhecimento) — legacy saves podem ter HP acima do cap.
        // Se o monstro já deveria ter morrido por velhice (age >= maxAge), abre modal de velhice.
        if (gs.monster) {
          clampHpToCurable(gs.monster, gs.day);
          if (!isGod() && monsterAge(gs.monster, gs.day) >= monsterMaxAge(gs.monster.maxLevel)) {
            // Monstro legado já passou da idade máxima — morrerá no próximo dia.
            // Modal de AVISO (não morte) — apenas botão "Voltar ao Rancho".
            const m = gs.monster;
            addToGallery(m, gs.gallery);
            setLegacyDeathWarning({ name: m.name, age: monsterAge(m, gs.day), level: m.level });
            Music.play('death');
          }
        }
        if (gs.monster) addToGallery(gs.monster, gs.gallery);
        for (const fm of gs.freezer) addToGallery(fm, gs.gallery);
        setLoadWarning(null);
        setSaveModalMode(null);
        showScreen('ranch');
        addToast(`Jogo carregado! (v${data.version || 1})`, 'gold');
        SFX.toast();
        checkAndUnlockAchievements();
      }, 'Erro ao aplicar save');
    },
    [addToast, showScreen, checkAndUnlockAchievements],
  );

  const doLoad = useCallback(
    (slot: number) => {
      safe(() => {
        const data = readSlot(slot);
        if (!data) {
          addToast('Slot vazio!', 'danger');
          return;
        }
        const fromVer = data.version || 1;
        const issues = getIncompatIssues(fromVer, SAVE_VERSION);
        if (issues.length > 0) {
          setLoadWarning({ from: fromVer, to: SAVE_VERSION, issues, data });
          return;
        }
        applySave(data);
      }, 'Erro ao carregar');
    },
    [addToast, applySave],
  );

  const confirmLoadWarning = useCallback(() => {
    if (!loadWarning) return;
    applySave(loadWarning.data);
  }, [loadWarning, applySave]);

  return {
    saveGame,
    loadGame,
    doSave,
    autoSave,
    exportSave,
    importSave,
    applySave,
    doLoad,
    confirmLoadWarning,
  };
}
