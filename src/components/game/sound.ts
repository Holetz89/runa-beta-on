// Sistema de efeitos sonoros via Web Audio API
// Sons sintetizados (sem assets externos) — beeps, chords, impacts.
// Volume de SFX controlável via setSfxVolume(0..1) — master gain dedicado,
// independente do volume de música.

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null; // master SFX gain (controlado por setSfxVolume)
let masterEnabled = true;
let sfxVolume = 0.4; // 0..1 — Task: default 40% (era 60%)

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    try {
      const Ctor = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext;
      audioCtx = new Ctor();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = sfxVolume;
      masterGain.connect(audioCtx.destination);
    } catch {
      return null;
    }
  }
  // Resume se suspenso (política de autoplay)
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function setSfxVolume(vol: number) {
  sfxVolume = Math.max(0, Math.min(1, vol));
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(sfxVolume, audioCtx.currentTime, 0.02);
  }
}

export function setSoundEnabled(on: boolean) {
  masterEnabled = on;
  try {
    localStorage.setItem('rr_sound', on ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function isSoundEnabled(): boolean {
  try {
    const v = localStorage.getItem('rr_sound');
    if (v === null) return true;
    return v === '1';
  } catch {
    return true;
  }
}

// Inicializa estado a partir do localStorage (chamar no client)
export function initSoundState() {
  masterEnabled = isSoundEnabled();
}

interface ToneOpts {
  freq: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  delay?: number;
  sweepTo?: number; // frequência final para pitch bend
}

function playTone(opts: ToneOpts) {
  if (!masterEnabled) return;
  const ctx = getCtx();
  if (!ctx || !masterGain) return;
  const now = ctx.currentTime + (opts.delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type || 'sine';
  osc.frequency.setValueAtTime(opts.freq, now);
  if (opts.sweepTo) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.sweepTo), now + opts.duration);
  }
  const vol = opts.volume != null ? opts.volume : 0.15;
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(vol, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);
  osc.connect(gain);
  gain.connect(masterGain); // Roteia pelo master SFX gain (controla volume de todos os SFX)
  osc.start(now);
  osc.stop(now + opts.duration + 0.05);
}

function playChord(freqs: number[], duration: number, type: OscillatorType = 'triangle', volume = 0.1) {
  for (const f of freqs) playTone({ freq: f, duration, type, volume });
}

// ===== Efeitos específicos do jogo =====
export const SFX = {
  click() {
    playTone({ freq: 440, duration: 0.05, type: 'square', volume: 0.06 });
  },
  draw() {
    // som de desenho — tom baixo crescente
    playTone({ freq: 200, duration: 0.08, type: 'sawtooth', volume: 0.04, sweepTo: 350 });
  },
  summon() {
    // invocação — arpejo ascendente mágico
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
    notes.forEach((f, i) => playTone({ freq: f, duration: 0.3, type: 'triangle', volume: 0.1, delay: i * 0.12 }));
    // chord final
    playChord([261.63, 329.63, 392.0, 523.25], 0.6, 'triangle', 0.08);
  },
  reveal() {
    playTone({ freq: 523.25, duration: 0.2, type: 'triangle', volume: 0.1 });
    playTone({ freq: 659.25, duration: 0.3, type: 'triangle', volume: 0.1, delay: 0.1 });
  },
  feed() {
    playTone({ freq: 523.25, duration: 0.1, type: 'sine', volume: 0.1 });
    playTone({ freq: 659.25, duration: 0.15, type: 'sine', volume: 0.1, delay: 0.08 });
  },
  train() {
    playTone({ freq: 220, duration: 0.08, type: 'square', volume: 0.1 });
    playTone({ freq: 330, duration: 0.12, type: 'square', volume: 0.1, delay: 0.1 });
  },
  battleStart() {
    playTone({ freq: 220, duration: 0.15, type: 'sawtooth', volume: 0.12 });
    playTone({ freq: 165, duration: 0.25, type: 'sawtooth', volume: 0.1, delay: 0.1 });
  },
  attack() {
    // impacto de ataque
    playTone({ freq: 180, duration: 0.12, type: 'sawtooth', volume: 0.18, sweepTo: 80 });
  },
  magic() {
    // som mágico
    playTone({ freq: 660, duration: 0.2, type: 'triangle', volume: 0.12, sweepTo: 880 });
    playTone({ freq: 990, duration: 0.15, type: 'sine', volume: 0.08, delay: 0.05 });
  },
  hit() {
    playTone({ freq: 150, duration: 0.15, type: 'sawtooth', volume: 0.15, sweepTo: 60 });
  },
  defend() {
    playTone({ freq: 330, duration: 0.1, type: 'square', volume: 0.08 });
    playTone({ freq: 440, duration: 0.12, type: 'square', volume: 0.08, delay: 0.05 });
  },
  flee() {
    playTone({ freq: 440, duration: 0.1, type: 'sine', volume: 0.08, sweepTo: 220 });
  },
  victory() {
    // fanfarra de vitória
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => playTone({ freq: f, duration: 0.25, type: 'triangle', volume: 0.12, delay: i * 0.1 }));
  },
  defeat() {
    // derrota — descendente triste
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((f, i) => playTone({ freq: f, duration: 0.4, type: 'triangle', volume: 0.12, delay: i * 0.15 }));
  },
  levelUp() {
    // level up — arpejo brilhante
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, i) => playTone({ freq: f, duration: 0.3, type: 'triangle', volume: 0.13, delay: i * 0.08 }));
    playChord([523.25, 659.25, 783.99, 1046.5], 0.6, 'triangle', 0.1);
  },
  critical() {
    playTone({ freq: 880, duration: 0.1, type: 'square', volume: 0.15 });
    playTone({ freq: 1108, duration: 0.15, type: 'square', volume: 0.13, delay: 0.05 });
    playTone({ freq: 1318, duration: 0.2, type: 'square', volume: 0.12, delay: 0.1 });
  },
  // v0.45 (fix PVP): cura — arpejo suave ascendente (números verdes de cura PvP;
  //   o PvE não tinha SFX dedicado para heal, apenas o número flutuante).
  heal() {
    playTone({ freq: 523.25, duration: 0.12, type: 'sine', volume: 0.1 });
    playTone({ freq: 783.99, duration: 0.18, type: 'sine', volume: 0.1, delay: 0.08 });
  },
  fusion() {
    // fusão — som hipnótico
    playTone({ freq: 220, duration: 1.5, type: 'sine', volume: 0.1, sweepTo: 440 });
    playTone({ freq: 330, duration: 1.5, type: 'triangle', volume: 0.08, delay: 0.2, sweepTo: 660 });
    playTone({ freq: 440, duration: 1.5, type: 'sine', volume: 0.06, delay: 0.4, sweepTo: 880 });
  },
  pet() {
    // carinho — hearts
    playTone({ freq: 659.25, duration: 0.12, type: 'sine', volume: 0.1 });
    playTone({ freq: 880, duration: 0.15, type: 'sine', volume: 0.1, delay: 0.08 });
  },
  cryo() {
    // congelar — som cristalino descendente
    playTone({ freq: 1320, duration: 0.4, type: 'triangle', volume: 0.1, sweepTo: 440 });
  },
  freeze() {
    // gelo craquelando: estalos secos cada vez mais juntos, tinidos de vidro e um estalo final
    if (!masterEnabled) return;
    const ctx = getCtx();
    if (!ctx || !masterGain) return;
    const out = masterGain;
    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const crack = (at: number, dur: number, freq: number, vol: number) => {
      const src = ctx.createBufferSource();
      const band = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      src.buffer = noise;
      band.type = 'bandpass';
      band.frequency.value = freq;
      band.Q.value = 1.4;
      const t = ctx.currentTime + at;
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(band); band.connect(gain); gain.connect(out);
      src.start(t);
      src.stop(t + dur);
    };
    for (let t = 0, step = 0.13; t < 1.2; t += step * (0.4 + Math.random()), step = Math.max(0.035, step * 0.9)) {
      crack(t, 0.012 + Math.random() * 0.03, 1800 + Math.random() * 5000, 0.25 + t * 0.3);
      if (Math.random() < 0.25) playTone({ freq: 2200 + Math.random() * 2400, duration: 0.09, type: 'sine', volume: 0.03, delay: t });
    }
    crack(1.22, 0.22, 2600, 0.8);
    crack(1.24, 0.12, 700, 0.6);
  },
  thaw() {
    // descongelar — som crescente
    playTone({ freq: 220, duration: 0.4, type: 'sine', volume: 0.1, sweepTo: 660 });
  },
  toast() {
    playTone({ freq: 660, duration: 0.06, type: 'sine', volume: 0.05 });
  },
  error() {
    playTone({ freq: 200, duration: 0.15, type: 'sawtooth', volume: 0.1 });
    playTone({ freq: 150, duration: 0.2, type: 'sawtooth', volume: 0.1, delay: 0.1 });
  },
  achievement() {
    // conquista — fanfarra dourada
    const notes = [659.25, 783.99, 987.77, 1318.51];
    notes.forEach((f, i) => playTone({ freq: f, duration: 0.2, type: 'triangle', volume: 0.12, delay: i * 0.08 }));
    playChord([659.25, 987.77, 1318.51], 0.5, 'triangle', 0.08);
  },
  heartbeat() {
    if (!masterEnabled) return;
    playTone({ freq: 783.99, duration: 0.1, type: 'square', volume: 0.06 });
    playTone({ freq: 523.25, duration: 0.1, type: 'square', volume: 0.06, delay: 0.12 });
  },
  // ===== Trovão (clima de chuva) =====
  // Estrondo grave sintetizado: ruído branco filtrado (passa-baixa) + tom grave
  // que decai. Simula o som real de um trovão ao longe.
  //delay opcional (em segundos) para agendar após o flash de raio.
  thunder(delay = 0) {
    if (!masterEnabled) return;
    const ctx = getCtx();
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime + delay;
    // ===== Camada 1: ruído branco filtrado (estalos + rumble) =====
    // Buffer de ruído branco curto (~1.8s)
    const bufferSize = ctx.sampleRate * 1.8;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      // Ruído com envelope (pico no início, decai exponencial)
      const env = Math.exp(-i / (ctx.sampleRate * 0.5));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    // Filtro passa-baixa: corta agudos, deixa só o grave (rumble de trovão)
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(800, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 1.2);
    // Gain do ruído — volume moderado (não muito alto)
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0, now);
    noiseGain.gain.linearRampToValueAtTime(0.25, now + 0.02);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 1.6);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(masterGain);
    noise.start(now);
    noise.stop(now + 1.8);

    // ===== Camada 2: tom grave (sub-bass do estrondo) =====
    // Oscilador sawtooth grave (~50Hz) que desce para ~30Hz — dá o "peso" do trovão.
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(55, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.8);
    oscGain.gain.setValueAtTime(0, now);
    oscGain.gain.linearRampToValueAtTime(0.18, now + 0.03);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    osc.connect(oscGain);
    oscGain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 1.3);
  },
};

let heartbeatInterval: number | null = null;

export function startHeartbeatLoop() {
  if (heartbeatInterval !== null) return;
  SFX.heartbeat();
  heartbeatInterval = window.setInterval(() => {
    if (!isSoundEnabled()) { stopHeartbeatLoop(); return; }
    SFX.heartbeat();
  }, 1200);
}

export function stopHeartbeatLoop() {
  if (heartbeatInterval !== null) { clearInterval(heartbeatInterval); heartbeatInterval = null; }
}

// Hook de conveniência para toggle no React
export function toggleSound(): boolean {
  const next = !masterEnabled;
  setSoundEnabled(next);
  if (next) SFX.click();
  return next;
}
