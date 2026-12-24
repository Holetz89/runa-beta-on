// Engine de música Opção C — Web Audio API puro
// OTIMIZADO: filtros compartilhados por tipo, reverb seletivo, detuning só em melodia,
// scheduling com lookahead para evitar picos de CPU e engasgo em mobile/PC.
// Volume controlável via setVolume(0..1).
import { isSoundEnabled } from './sound';
import { TRACKS,VICTORY_FANFARE,type Note,type TrackName } from './musicData';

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

function playTrack(trackName: TrackName) {
  const ctx = getCtx();
  if (!ctx || !masterGain) return;
  if (!isSoundEnabled()) return;
  const track = TRACKS[trackName];
  if (!track) return;
  const { melody, bass, chords, counterMelody, percussion } = track;
  const melodyDur = melody.reduce((sum, n) => sum + n.dur, 0);
  const playOnce = (offset: number) => {
    const baseT = ctx.currentTime + offset;
    // Melodia: detuning ON, reverb ON (camada principal, merece investimento)
    let t = baseT;
    for (const note of melody) { playNote(ctx, note, t, { detune: true, reverb: true }); t += note.dur; }
    // Baixo: detune OFF, reverb OFF (notas rápidas graves, não precisam de reverb)
    let bt = baseT;
    while (bt < baseT + melodyDur) {
      for (const note of bass) {
        playNote(ctx, note, bt, { detune: false, reverb: false });
        bt += note.dur;
        if (bt >= baseT + melodyDur) break;
      }
    }
    // Acordes: detune OFF, reverb ON (sustentados, som rico com reverb)
    if (chords) {
      let ct = baseT;
      while (ct < baseT + melodyDur) {
        for (const note of chords) {
          playNote(ctx, note, ct, { detune: false, reverb: true });
          ct += note.dur;
          if (ct >= baseT + melodyDur) break;
        }
      }
    }
    // Contramelodia: detune OFF, reverb ON (segunda voz, reverb dá profundidade)
    if (counterMelody) {
      let cmt = baseT;
      while (cmt < baseT + melodyDur) {
        for (const note of counterMelody) {
          playNote(ctx, note, cmt, { detune: false, reverb: true });
          cmt += note.dur;
          if (cmt >= baseT + melodyDur) break;
        }
      }
    }
    // Percussão: detune OFF, reverb OFF (kick/snare não precisam de reverb, sobrecarregam)
    if (percussion) {
      let pt = baseT;
      while (pt < baseT + melodyDur) {
        for (const note of percussion) {
          playNote(ctx, note, pt, { detune: false, reverb: false });
          pt += note.dur;
          if (pt >= baseT + melodyDur) break;
        }
      }
    }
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
