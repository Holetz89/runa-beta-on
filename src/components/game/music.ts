// Música de fundo (BGM): fachada sobre o engine adaptativo (musicEngineN.ts).
import { MusicEngineN, type MusicMood, type CombatMusic } from './musicEngineN';
import type { TrackName } from './musicData';

export type { TrackName } from './musicData';

export function setMusicVolume(vol: number) {
  MusicEngineN.setVolume(vol);
}

export const Music = {
  play(track: TrackName) { MusicEngineN.play(track); },
  stop() { MusicEngineN.stop(); },
  pause() { MusicEngineN.pause(); },
  resume() { MusicEngineN.resume(); },
  isPlaying(): boolean { return MusicEngineN.isPlaying(); },
  currentTrack(): string | null { return MusicEngineN.currentTrack(); },
  // Estado do monstro (rancho) e da luta: escolhem a variação.
  setMood(mood: MusicMood) { MusicEngineN.setMood(mood); },
  setCombat(state: CombatMusic) { MusicEngineN.setCombat(state); },
};

// Chamar dentro de um gesto do usuário (iOS/Safari só liberam o áudio assim).
export function unlockMobileAudio(): void {
  MusicEngineN.unlock();
}

// Qual trilha toca em uma luta.
export function battleTrack(b: any): TrackName {
  if (b?.isElementalBoss) return 'elemental_boss';
  if (b?.isColiseum) return b.isFinal ? 'coliseum_final' : 'coliseum';
  if (b?.isBoss || b?.isPrey) return 'boss';
  // Dois temas de batalha: sorteia um por luta e guarda nela, então a sequência mantém o mesmo.
  if (b && b.themeB === undefined) b.themeB = Math.random() < 0.5;
  const tunnel = b?.streak >= 5;
  if (b?.themeB) return tunnel ? 'tunnel_b' : 'battle_b';
  return tunnel ? 'tunnel' : 'battle';
}
