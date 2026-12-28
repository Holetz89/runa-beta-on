// Sistema de música de fundo (BGM) — Dispatcher entre Opção C (Web Audio puro) e Opção A (Tone.js)
// O engine ativo é selecionado via GameSettings.musicEngine e pode ser trocado em runtime
// através de setMusicEngine(). Ambos os engines compartilham os mesmos dados de notas
// (musicData.ts) e a mesma API pública (play/stop/pause/resume/isPlaying/currentTrack).
import { isSoundEnabled } from './sound';
import { MusicEngineC } from './musicEngineC';
import { MusicEngineA, unlockAudioSync } from './musicEngineA';
import { MusicEngineN, type MusicMood, type CombatMusic } from './musicEngineN';
import type { Note, TrackName } from './musicData';

export type { TrackName } from './musicData';
export type MusicEngineKind = 'classic' | 'tonejs' | 'adaptive';

// Padrão: Tone.js (engine rico com reverb + eco). Clássico (Web Audio puro) é a opção alternativa.
let currentEngine: MusicEngineKind = 'tonejs';
let musicVolume = 0.4; // 0..1 — Task: default 40% (era 50%)

function getActive() {
  // Sincroniza com settings persistidas — sobrevive a HMR/re-imports que resetam currentEngine
  const stored = syncEngineFromSettings();
  if (stored !== currentEngine) currentEngine = stored;
  return currentEngine === 'classic' ? MusicEngineC : currentEngine === 'adaptive' ? MusicEngineN : MusicEngineA;
}

// Sincroniza currentEngine com as settings persistidas (para sobreviver a HMR/re-imports)
function syncEngineFromSettings(): MusicEngineKind {
  try {
    const raw = localStorage.getItem('runa_rancher_settings');
    if (raw) {
      const s = JSON.parse(raw);
      if (s.musicEngine === 'tonejs' || s.musicEngine === 'classic' || s.musicEngine === 'adaptive') {
        return s.musicEngine;
      }
    }
  } catch { /* ignore */ }
  return 'tonejs';
}

// Chamado pelo handler de settings quando o usuário troca o engine
export function setMusicEngine(engine: MusicEngineKind) {
  if (currentEngine === engine) return;
  // FIX 0.2 (música adaptativa — Fase 0): captura a track de QUALQUER engine
  // que esteja tocando. O handler de settings persiste o engine novo no
  // localStorage ANTES de chamar esta função, então getActive() (que
  // sincroniza com o storage a cada chamada) já resolve para o engine NOVO —
  // cujo currentTrack() é null porque ele nunca tocou. Lendo getActive()
  // aqui, a música não retomava após a troca (ficava tudo silencioso).
  const track = MusicEngineA.currentTrack() ?? MusicEngineC.currentTrack() ?? MusicEngineN.currentTrack();
  // Stop no engine antigo (importante: ambos são parados p/ garantir silêncio total)
  MusicEngineC.stop();
  MusicEngineA.stop();
  MusicEngineN.stop();
  currentEngine = engine;
  // Aplica volume no novo engine
  getActive().setVolume(musicVolume);
  // Retoma a mesma track no novo engine se ainda há som habilitado
  if (track && isSoundEnabled()) {
    getActive().play(track as TrackName);
  }
}

export function setMusicVolume(vol: number) {
  musicVolume = Math.max(0, Math.min(1, vol));
  getActive().setVolume(musicVolume);
}

// FIX 0809-95: playFanfare removido — causava crashes de áudio no mobile.
// Mantido como no-op para não quebrar imports existentes.
export function playFanfare(_notes?: Note[]) {
  // no-op — fanfarra de vitória desativada
}

export const Music = {
  play(track: TrackName) {
    getActive().play(track);
  },
  stop() {
    // Para ambos engines p/ garantir silêncio (caso o usuário tenha trocado de engine
    // enquanto tocava, ou para garantir que não reste audio residual)
    MusicEngineC.stop();
    MusicEngineA.stop();
    MusicEngineN.stop();
  },
  // Estado do monstro (só o modo Adaptativo usa).
  setMood(mood: MusicMood) { MusicEngineN.setMood(mood); },
  setCombat(state: CombatMusic) { MusicEngineN.setCombat(state); },
  pause() { getActive().pause(); },
  resume() { getActive().resume(); },
  isPlaying(): boolean { return getActive().isPlaying(); },
  currentTrack(): string | null { return getActive().currentTrack(); },
};

// ===== Task 13: unlockMobileAudio =====
// Wrapper público para `unlockAudioSync` do MusicEngineA. Deve ser chamado dentro
// do gesture handler do usuário (click/touchstart/keydown) — sem await — para
// desbloquear o AudioContext em iOS/Safari. Idempotente (no-op se já desbloqueado).
// Importante: aplica ao Tone.js (Opção A). O Opção C (Web Audio puro) desbloqueia
// na própria chamada play() — não precisa de unlockMobileAudio.
export function unlockMobileAudio(): void {
  if (syncEngineFromSettings() === 'adaptive') { MusicEngineN.unlock(); return; }
  unlockAudioSync();
}
