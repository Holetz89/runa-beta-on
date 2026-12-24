// Sistema de Configurações do Runa Rancher
// Persistido em localStorage (não em save) — preferências do jogador

export type MusicEngineKind = 'classic' | 'tonejs';

export interface GameSettings {
  soundEnabled: boolean;
  randomEventsEnabled: boolean;
  badEventsEnabled: boolean; // se false, só eventos bons
  animationsEnabled: boolean;
  tooltipsEnabled: boolean;
  // v0.37: Efeitos pixel art (fogos, dano flutuante, cura, etc.)
  pixelEffectsEnabled: boolean;
  // Áudio:
  musicEngine: MusicEngineKind; // 'classic' (Web Audio puro) | 'tonejs' (Tone.js)
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
}

const SETTINGS_KEY = 'runa_rancher_settings';

export const DEFAULT_SETTINGS: GameSettings = {
  soundEnabled: true,
  randomEventsEnabled: true,
  badEventsEnabled: true,
  animationsEnabled: true,
  tooltipsEnabled: true,
  pixelEffectsEnabled: true,
  // Padrão: Tone.js — engine rico (reverb + eco). Clássico (Web Audio puro) é a opção alternativa.
  musicEngine: 'tonejs',
  musicVolume: 0.5,
  sfxVolume: 0.6,
};

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* ignore */
  }
}

// updateSetting para toggles (boolean)
export function updateSetting(key: keyof GameSettings, value: boolean): GameSettings {
  const current = loadSettings();
  (current as any)[key] = value;
  saveSettings(current);
  return current;
}

// setSetting genérico (qualquer tipo) para musicEngine/musicVolume/sfxVolume
export function setSetting<T extends keyof GameSettings>(key: T, value: GameSettings[T]): GameSettings {
  const current = loadSettings();
  current[key] = value;
  saveSettings(current);
  return current;
}
