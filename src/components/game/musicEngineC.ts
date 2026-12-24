// Engine de música Opção C — Web Audio API puro
// OTIMIZADO: filtros compartilhados por tipo, reverb seletivo, detuning só em melodia,
// scheduling com lookahead para evitar picos de CPU e engasgo em mobile/PC.
// Volume controlável via setVolume(0..1).
import { isSoundEnabled } from './sound';
import { TRACKS, VICTORY_FANFARE, type Note, type TrackName } from './musicData';

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let reverbNode: ConvolverNode | null = null;
let reverbGain: GainNode | null = null;
// Filtros compartilhados por tipo de oscillator (criados 1x, reutilizados)
let filterSquare: BiquadFilterNode | null = null;
let filterSawtooth: BiquadFilterNode | null = null;
let filterSine: BiquadFilterNode | null = null;
let currentLoop: number | null = null;
let currentTrack: string | null = null;
let musicVolume = 0.5; // 0..1 (multiplicado pelos vols das notas)
const activeOscillators: Set<OscillatorNode> = new Set();

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    try {
      const Ctor = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext;
      audioCtx = new Ctor();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = musicVolume;
      masterGain.connect(audioCtx.destination);
      // Criar reverb simples (impulse response sintetizado)
      reverbNode = audioCtx.createConvolver();
      reverbGain = audioCtx.createGain();
      reverbGain.gain.value = 0.22; // 22% wet
      // Gerar impulse response (decay exponencial, 1.5s)
      const irLength = audioCtx.sampleRate * 1.5;
      const impulse = audioCtx.createBuffer(2, irLength, audioCtx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        for (let i = 0; i < irLength; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLength, 2.5);
        }
      }
      reverbNode.buffer = impulse;
      reverbNode.connect(reverbGain);
      reverbGain.connect(audioCtx.destination);
      // Filtros compartilhados (1 por tipo de oscillator, reutilizados por todas as notas)
      filterSquare = audioCtx.createBiquadFilter();
      filterSquare.type = 'lowpass';
      filterSquare.frequency.value = 2500;
      filterSquare.Q.value = 1.2;
      filterSquare.connect(masterGain);
      filterSquare.connect(reverbNode);
      filterSawtooth = audioCtx.createBiquadFilter();
      filterSawtooth.type = 'lowpass';
      filterSawtooth.frequency.value = 1800;
      filterSawtooth.Q.value = 1.2;
      filterSawtooth.connect(masterGain);
      filterSawtooth.connect(reverbNode);
      filterSine = audioCtx.createBiquadFilter();
      filterSine.type = 'lowpass';
      filterSine.frequency.value = 4000;
      filterSine.Q.value = 1.0;
      filterSine.connect(masterGain);
      filterSine.connect(reverbNode);
    } catch { return null; }
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}

// Retorna o filtro compartilhado para o tipo de oscillator dado.
function pickFilter(type: OscillatorType): BiquadFilterNode | null {
  if (type === 'square') return filterSquare;
  if (type === 'sawtooth') return filterSawtooth;
  return filterSine; // sine + triangle + default
}

// playNote otimizado: usa filtro compartilhado (não cria 1 por nota), detuning opcional,
// reverb seletivo (só camadas principais, não baixo/percussão).
function playNote(
  ctx: AudioContext,
  note: Note,
  startTime: number,
  opts: { detune?: boolean; reverb?: boolean } = {},
) {
  if (note.freq === 0 || !note.freq) return;
  const vol = (note.vol || 0.2) * 0.5;
  const dur = note.dur;
  const type = note.type || 'sine';
  const filter = pickFilter(type);
  if (!filter) return;

  // --- Gain individual (ADSR) — necessário pois cada nota tem duração própria ---
  const gain = ctx.createGain();
  const attackTime = 0.008;
  const decayTime = 0.04;
  const sustainLevel = vol * 0.75;
  const releaseTime = Math.min(0.15, dur * 0.3);

  gain.gain.setValueAtTime(0, startTime);
  gain.gain.linearRampToValueAtTime(vol, startTime + attackTime);
  gain.gain.linearRampToValueAtTime(sustainLevel, startTime + attackTime + decayTime);
  const sustainEnd = startTime + dur - releaseTime;
  gain.gain.setValueAtTime(sustainLevel, Math.max(startTime + attackTime + decayTime, sustainEnd));
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

  // Conecta gain → filtro compartilhado (que já vai para masterGain + reverb)
  gain.connect(filter);

  // --- Oscillators: 1 por nota por padrão; detuning (2 osc) só quando opts.detune ---
  if (opts.detune) {
    const osc1 = ctx.createOscillator();
    osc1.type = type;
    osc1.frequency.setValueAtTime(note.freq, startTime);
    osc1.detune.setValueAtTime(-4, startTime);
    const osc2 = ctx.createOscillator();
    osc2.type = type;
    osc2.frequency.setValueAtTime(note.freq, startTime);
    osc2.detune.setValueAtTime(+4, startTime);
    osc1.connect(gain);
    osc2.connect(gain);
    activeOscillators.add(osc1);
    activeOscillators.add(osc2);
    osc1.onended = () => { activeOscillators.delete(osc1); };
    osc2.onended = () => { activeOscillators.delete(osc2); };
    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + dur + 0.05);
    osc2.stop(startTime + dur + 0.05);
  } else {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(note.freq, startTime);
    osc.connect(gain);
    activeOscillators.add(osc);
    osc.onended = () => { activeOscillators.delete(osc); };
    osc.start(startTime);
    osc.stop(startTime + dur + 0.05);
  }
}

// FIX 0.3 (música adaptativa — Fase 0): notas com `overlap: true` começam
// JUNTO com a nota anterior (mesmo instante) e NÃO avançam o relógio — mesma
// semântica do buildEvents do MusicEngineA. Antes o engine C somava a duração
// de TODAS as notas (overlap incluso) em TODAS as camadas: os 53 acordes
// `overlap: true` do TRACKS viravam ARPEJOS (notas em sequência, uma após
// outra) e a duração da camada ficava inflada, alongando o loop.
// Web Audio aceita inícios exatamente simultâneos — não precisa do epsilon
// de 0.01s que o Tone.js exige.
export interface CLaneEvent { note: Note; time: number }
export function buildLane(notes: Note[]): { events: CLaneEvent[]; duration: number } {
  const events: CLaneEvent[] = [];
  let t = 0;
  let groupStart = 0;
  for (const note of notes) {
    if (note.freq > 0) {
      // overlap: toca na posição da última nota não-overlap (acorde simultâneo)
      events.push({ note, time: note.overlap ? groupStart : t });
    }
    if (!note.overlap) {
      groupStart = t;
      t += Math.max(0.001, note.dur);
    }
  }
  return { events, duration: t };
}

function playTrack(trackName: TrackName) {
  const ctx = getCtx();
  if (!ctx || !masterGain) return;
  if (!isSoundEnabled()) return;
  const track = TRACKS[trackName];
  if (!track) return;
  const { melody, bass, chords, counterMelody, percussion } = track;
  // FIX 0.3: duração da melodia agora EXCLUI a inflação das notas overlap —
  // é o comprimento real do loop (antes: soma ingênua de todas as durações).
  const melLane = buildLane(melody);
  const melodyDur = melLane.duration;
  const playOnce = (offset: number) => {
    const baseT = ctx.currentTime + offset;
    // Melodia: detuning ON, reverb ON (camada principal, merece investimento)
    for (const ev of melLane.events) {
      playNote(ctx, ev.note, baseT + ev.time, { detune: true, reverb: true });
    }
    // Camadas de apoio (FIX 0.3: lanes com overlap correto, repetidas até
    // preencher a duração da melodia — mesma semântica do loop antigo, mas
    // sem arpejar acordes e sem inflar a duração).
    const tileLane = (lane: Note[] | undefined, opts: { detune: boolean; reverb: boolean }) => {
      if (!lane) return;
      const built = buildLane(lane);
      if (built.duration <= 0) return;
      let shift = 0;
      let guard = 0;
      while (shift < melodyDur && guard < 1000) {
        for (const ev of built.events) {
          if (shift + ev.time >= melodyDur) break;
          playNote(ctx, ev.note, baseT + shift + ev.time, opts);
        }
        shift += built.duration;
        guard++;
      }
    };
    // Baixo: detune OFF, reverb OFF (notas rápidas graves, não precisam de reverb)
    tileLane(bass, { detune: false, reverb: false });
    // Acordes: detune OFF, reverb ON (sustentados, som rico com reverb)
    tileLane(chords, { detune: false, reverb: true });
    // Contramelodia: detune OFF, reverb ON (segunda voz, reverb dá profundidade)
    tileLane(counterMelody, { detune: false, reverb: true });
    // Percussão: detune OFF, reverb OFF (kick/snare não precisam de reverb, sobrecarregam)
    tileLane(percussion, { detune: false, reverb: false });
  };
  // ===== Scheduler baseado no Web Audio clock (não setInterval) =====
  // Usa requestAnimationFrame para verificar o tempo do AudioContext e agendar
  // o próximo loop ANTES do atual terminar, garantindo transição suave sem gaps.
  const loopDur = melodyDur;
  let nextLoopTime = ctx.currentTime + loopDur;
  const scheduleNext = () => {
    if (!isSoundEnabled() || currentTrack !== trackName) { stopMusic(); return; }
    // Agenda o próximo loop quando faltam <= 0.5s para o atual acabar
    // (0.5s de lookahead garante que as notas estejam prontas no Web Audio)
    if (ctx.currentTime + 0.5 >= nextLoopTime) {
      playOnce(nextLoopTime - ctx.currentTime);
      nextLoopTime += loopDur;
    }
    currentLoop = window.requestAnimationFrame(scheduleNext);
  };
  playOnce(0);
  currentLoop = window.requestAnimationFrame(scheduleNext);
}

function stopOscillatorsAndLoop() {
  if (currentLoop !== null) { cancelAnimationFrame(currentLoop); currentLoop = null; }
  if (audioCtx) {
    for (const osc of activeOscillators) {
      try { osc.stop(audioCtx.currentTime); } catch { /* already stopped */ }
    }
  }
  activeOscillators.clear();
}

function stopMusic() {
  stopOscillatorsAndLoop();
  currentTrack = null;
}

// Toca um stinger de fanfarra (one-shot, sem loop) sobre o BGM atual pausado
function playFanfareOnce(notes: Note[]) {
  const ctx = getCtx();
  if (!ctx || !masterGain || !isSoundEnabled()) return;
  let t = ctx.currentTime + 0.02;
  for (const note of notes) {
    if (note.freq > 0) playNote(ctx, note, t, { detune: true, reverb: true });
    t += note.dur;
  }
}

export const MusicEngineC = {
  play(track: TrackName) {
    if (currentTrack === track && currentLoop !== null) return;
    stopMusic();
    currentTrack = track;
    playTrack(track);
  },
  stop() { stopMusic(); },
  pause() { stopOscillatorsAndLoop(); },
  resume() {
    if (currentTrack && isSoundEnabled()) {
      if (currentLoop !== null) return;
      playTrack(currentTrack as TrackName);
    }
  },
  isPlaying(): boolean { return currentLoop !== null; },
  currentTrack(): string | null { return currentTrack; },
  setVolume(vol: number) {
    musicVolume = Math.max(0, Math.min(1, vol));
    if (masterGain && audioCtx) {
      masterGain.gain.setTargetAtTime(musicVolume, audioCtx.currentTime, 0.02);
    }
  },
  playFanfare(notes: Note[] = VICTORY_FANFARE) { playFanfareOnce(notes); },
};
