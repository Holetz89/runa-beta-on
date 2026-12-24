// Engine de música Opção A — Tone.js v15
// PolySynth polifônico, Tone.Transport (sample-accurate, sem drift), Tone.Reverb
// algorithmico + Tone.FeedbackDelay + Tone.Limiter anti-clipping.
// Routing PER-NOTA de instrumento: cada nota pode ter `instrument` que roteia
// para o synth apropriado (marimba/strings/organ/brass/flute/harmonica).
// Volume controlável via setVolume(0..1).
import * as Tone from 'tone';
import { isSoundEnabled } from './sound';
import { REMASTER_TRACKS, VICTORY_FANFARE, type Note, type TrackName } from './musicData';

// ===== Grafo de áudio Tone.js =====
// melodySynths ─┬─→ masterVol ─→ limiter ─→ destination   (dry)
//              └─→ delay ─→ reverb ─→ masterVol            (wet)
// brassSynth ─→ brassFilter(lowpass) ─┬─→ masterVol ─→ limiter
//                                     └─→ delay ─→ reverb ─→ masterVol
// harmonicaSynth ─→ tremolo ─┬─→ masterVol
//                            └─→ delay ─→ reverb ─→ masterVol
// bassSynth ──────→ masterVol                                 (dry, sem delay p/ manter tight)
// chordSynth ─────→ masterVol ─→ delay ─→ reverb             (default, se nota sem instrument)
type PolySynthT = Tone.PolySynth<Tone.Synth>;

let melodySquare: PolySynthT | null = null;
let melodyTriangle: PolySynthT | null = null;
let melodySawtooth: PolySynthT | null = null;
let melodySine: PolySynthT | null = null;          // sine genérico (oscilador)
let melodyPluck: Tone.PluckSynth | null = null;   // marimba (decay curto, percussivo)
let stringsSynth: Tone.PolySynth | null = null;   // strings orquestrais (sawtooth, attack lento)
let organSynth: Tone.PolySynth | null = null;     // órgão (fatsine sustentado, rico)
let brassSynth: Tone.PolySynth | null = null;     // metais (fatsawtooth + filtro lowpass)
let fluteSynth: Tone.PolySynth | null = null;     // flauta (fatsine breathy, attack suave)
let harmonicaSynth: Tone.PolySynth | null = null; // gaita (fattriangle + tremolo)
let bassSynth: Tone.MonoSynth | null = null;
let chordSynth: Tone.PolySynth | null = null;    // acordes default (sine suave)
let percSynth: Tone.MonoSynth | null = null;     // percussão (kick/snare via freq baixa)
let reverb: Tone.Reverb | null = null;
let delay: Tone.FeedbackDelay | null = null;
let masterVol: Tone.Volume | null = null;
let limiter: Tone.Limiter | null = null;
let brassFilter: Tone.Filter | null = null;       // filtro lowpass p/ metais (abre no attack)
let harmonicaTremolo: Tone.Tremolo | null = null; // tremolo p/ gaita (warble característico)

let melodyPart: Tone.Part | null = null;
let bassPart: Tone.Part | null = null;
let chordPart: Tone.Part | null = null;
let counterPart: Tone.Part | null = null;
let percPart: Tone.Part | null = null;
let currentTrack: string | null = null;
let initialized = false;
let initPromise: Promise<void> | null = null;
let musicVolume = 0.5; // 0..1

// Volume db a partir de linear 0..1: -Inf..0. Usa curva perceptual (-60dB = ~silêncio)
function volToDb(v: number): number {
  const clamped = Math.max(0.0001, Math.min(1, v));
  return 20 * Math.log10(clamped);
}

async function ensureAudio(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!initialized) {
    if (!initPromise) {
      initPromise = (async () => {
        await Tone.start();
        buildAudioGraph();
        initialized = true;
      })();
    }
    await initPromise;
  }
  const ctx = Tone.getContext();
  if (ctx.state !== 'running') {
    try { await ctx.resume(); } catch { /* ignore */ }
  }
  return true;
}

function buildAudioGraph() {
  // ===== HMR cleanup: dispose grafos antigos antes de reconstruir =====
  // Em desenvolvimento, HMR re-importa o módulo e reseta as variáveis de nível
  // de módulo (initialized, synths, etc.) para null/false. Mas os nós antigos
  // do Tone.js ainda existem no AudioContext, causando acúmulo de grafos órfãos
  // e ruído/crash. Aqui fazemos dispose defensivo de qualquer grafo residual.
  try {
    if (melodySquare) melodySquare.dispose();
    if (melodyTriangle) melodyTriangle.dispose();
    if (melodySawtooth) melodySawtooth.dispose();
    if (melodySine) melodySine.dispose();
    if (melodyPluck) melodyPluck.dispose();
    if (stringsSynth) stringsSynth.dispose();
    if (organSynth) organSynth.dispose();
    if (brassSynth) brassSynth.dispose();
    if (fluteSynth) fluteSynth.dispose();
    if (harmonicaSynth) harmonicaSynth.dispose();
    if (bassSynth) bassSynth.dispose();
    if (chordSynth) chordSynth.dispose();
    if (percSynth) percSynth.dispose();
    if (reverb) reverb.dispose();
    if (delay) delay.dispose();
    if (masterVol) masterVol.dispose();
    if (limiter) limiter.dispose();
    if (brassFilter) brassFilter.dispose();
    if (harmonicaTremolo) harmonicaTremolo.dispose();
    disposeParts();
    try { Tone.Transport.cancel(0); } catch { /* noop */ }
    try { Tone.Transport.stop(); } catch { /* noop */ }
  } catch { /* noop — first build, nothing to dispose */ }
  melodySquare = melodyTriangle = melodySawtooth = melodySine = null;
  melodyPluck = stringsSynth = organSynth = brassSynth = fluteSynth = harmonicaSynth = null;
  bassSynth = chordSynth = percSynth = null;
  reverb = delay = masterVol = limiter = brassFilter = harmonicaTremolo = null;

  masterVol = new Tone.Volume(volToDb(musicVolume));
  limiter = new Tone.Limiter(-1);
  masterVol.connect(limiter);
  limiter.toDestination();

  // Reverb algorithmico (decay 2.8s) + eco sutil (FeedbackDelay)
  reverb = new Tone.Reverb({ decay: 2.8, wet: 0.3 });
  delay = new Tone.FeedbackDelay({ delayTime: '8n', feedback: 0.2, wet: 0.12 });
  delay.connect(reverb);
  reverb.connect(masterVol);

  const makeMelody = (oscType: Tone.ToneOscillatorType): PolySynthT =>
    new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: oscType } as any,
      envelope: { attack: 0.008, decay: 0.05, sustain: 0.7, release: 0.2 },
      volume: -6,
    });
  melodySquare = makeMelody('square');
  melodyTriangle = makeMelody('triangle');
  melodySawtooth = makeMelody('sawtooth');
  melodySine = makeMelody('sine');
  // Sine com envelope mais longo (sustentado, p/ uso genérico quando type='sine' sem instrument)
  melodySine.set({ envelope: { attack: 0.05, decay: 0.1, sustain: 0.8, release: 0.4 } });

  // Marimba: PluckSynth com decay curto (som percussivo de madeira)
  melodyPluck = new Tone.PluckSynth({ attackNoise: 0.5, dampening: 4000, resonance: 0.9 });
  melodyPluck.connect(masterVol);
  melodyPluck.connect(delay);

  // Strings: PolySynth sawtooth com attack lento (som orquestral, pad)
  stringsSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'sawtooth' } as any,
    envelope: { attack: 0.3, decay: 0.2, sustain: 0.6, release: 0.8 },
    volume: -8,
  });
  stringsSynth.connect(masterVol);
  stringsSynth.connect(delay);

  // Órgão: fatsine (3 osciladores detuned) sustentado — som de tubo, cheio e caloroso
  organSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'fatsine', count: 3, spread: 30 } as any,
    envelope: { attack: 0.02, decay: 0.1, sustain: 0.85, release: 0.5 },
    volume: -7,
  });
  organSynth.connect(masterVol);
  organSynth.connect(delay);

  // Metais (brass): fatsawtooth through lowpass filter — som de trompa/trompete
  brassFilter = new Tone.Filter(2200, 'lowpass');
  brassFilter.connect(masterVol);
  brassFilter.connect(delay);
  brassSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'fatsawtooth', count: 2, spread: 20 } as any,
    envelope: { attack: 0.05, decay: 0.12, sustain: 0.65, release: 0.35 },
    volume: -6,
  });
  brassSynth.connect(brassFilter);

  // Flauta: fatsine (2 osciladores levemente detuned) com attack suave e sustain alto
  // — tom breathy, doce, aconchegante
  fluteSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'fatsine', count: 2, spread: 10 } as any,
    envelope: { attack: 0.03, decay: 0.05, sustain: 0.85, release: 0.3 },
    volume: -5,
  });
  fluteSynth.connect(masterVol);
  fluteSynth.connect(delay);

  // Gaita (harmonica): fattriangle (2 osc) through Tremolo — warble característico de palheta
  harmonicaTremolo = new Tone.Tremolo({ frequency: 5.5, depth: 0.4, spread: 0 }).start();
  harmonicaTremolo.connect(masterVol);
  harmonicaTremolo.connect(delay);
  harmonicaSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'fattriangle', count: 2, spread: 15 } as any,
    envelope: { attack: 0.02, decay: 0.1, sustain: 0.7, release: 0.4 },
    volume: -8,
  });
  harmonicaSynth.connect(harmonicaTremolo);

  for (const s of [melodySquare, melodyTriangle, melodySawtooth, melodySine]) {
    s.connect(masterVol); // seco
    s.connect(delay);    // úmido (delay → reverb → master)
  }

  // MonoSynth p/ baixo com filter envelope (dá pulso percursivo sem perder o tom)
  bassSynth = new Tone.MonoSynth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.01, decay: 0.1, sustain: 0.8, release: 0.3 },
    filterEnvelope: {
      attack: 0.005, decay: 0.1, sustain: 0.3, release: 0.4,
      baseFrequency: 150, octaves: 2.5,
    },
    volume: -6,
  });
  bassSynth.connect(masterVol);

  // Chord synth — PolySynth com sine suave para acordes de acompanhamento DEFAULT.
  // Notas de acorde com `instrument` setado roteiam para o synth específico (strings/organ/etc.)
  chordSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'sine' },
    envelope: { attack: 0.05, decay: 0.1, sustain: 0.8, release: 0.5 },
    volume: -12,
  });
  chordSynth.connect(masterVol);
  chordSynth.connect(delay);

  // Percussion synth — MonoSynth com filtro agressivo para simular kick/snare
  percSynth = new Tone.MonoSynth({
    oscillator: { type: 'square' },
    envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.05 },
    filterEnvelope: {
      attack: 0.001, decay: 0.05, sustain: 0, release: 0.05,
      baseFrequency: 50, octaves: 3,
    },
    volume: -10,
  });
  percSynth.connect(masterVol);
}

// Routing PER-NOTA: escolhe o synth correto com base no `instrument` ou `type`.
// Usado por TODAS as lanes (melody, chords, counter) — cada nota pode ter instrumento próprio.
function pickSynthForEvent(instrument: string | undefined, oscType: OscillatorType | undefined): any {
  // Instrument override tem prioridade
  if (instrument === 'pluck') return melodyPluck;       // marimba
  if (instrument === 'strings') return stringsSynth;    // strings orquestrais
  if (instrument === 'organ') return organSynth;        // órgão
  if (instrument === 'brass') return brassSynth;        // metais
  if (instrument === 'flute') return fluteSynth;        // flauta
  if (instrument === 'harmonica') return harmonicaSynth; // gaita
  // Sem instrument override → usa o oscilador (type)
  if (oscType === 'square') return melodySquare;
  if (oscType === 'sawtooth') return melodySawtooth;
  if (oscType === 'sine') return melodySine;
  return melodyTriangle; // default
}

// Compat: mantém pickMelodySynth para callers antigos (playFanfareOnce).
function pickMelodySynth(type: OscillatorType | undefined, instrument?: string): any {
  return pickSynthForEvent(instrument, type);
}

interface NoteEvent { time: number; note: number; duration: number; velocity: number; instrument?: string; oscType?: OscillatorType; }

function buildEvents(notes: Note[]): { events: NoteEvent[]; duration: number } {
  const events: NoteEvent[] = [];
  let t = 0;
  let groupStartTime = 0;
  let overlapIdx = 0;
  // FIX v0.15.0.22: overlap mínimo aumentado para 0.01s (era 0.001s).
  // Tone.js v15 OmniOscillator.start() exige intervalo estritamente maior que o tempo
  // anterior, e 0.001s era pequeno demais — causava "Start time must be strictly greater
  // than previous start time" em acordes/sobreposições. 0.01s é seguro e imperceptível.
  const OVERLAP_MIN_INTERVAL = 0.01;
  for (const note of notes) {
    if (note.freq > 0) {
      let eventTime: number;
      if (note.overlap) {
        eventTime = groupStartTime + OVERLAP_MIN_INTERVAL * overlapIdx;
        overlapIdx++;
      } else {
        eventTime = t;
        groupStartTime = t;
        overlapIdx = 1;
      }
      const safeDuration = Math.max(0.05, note.dur * 0.9);
      events.push({
        time: eventTime,
        note: note.freq,
        duration: safeDuration,
        velocity: Math.min(1, Math.max(0.05, (note.vol || 0.2) * 2.5)),
        instrument: note.instrument,
        oscType: note.type,
      });
    }
    if (!note.overlap) {
      t += Math.max(0.001, note.dur);
    }
  }

  // ROBUST FIX: ordena por tempo e garante incrementos estritamente crescentes.
  // Isso resolve definitivamente o erro "Start time must be strictly greater than
  // previous start time" do Tone.js v15, independentemente de edge cases em buildEvents.
  // FIX v0.15.0.22: incremento mínimo de 0.01s (era 0.001s) — OmniOscillator precisa
  // de margem maior para considerar estritamente maior.
  events.sort((a, b) => a.time - b.time);
  for (let i = 1; i < events.length; i++) {
    if (events[i].time <= events[i - 1].time) {
      events[i].time = events[i - 1].time + OVERLAP_MIN_INTERVAL;
    }
  }

  return { events, duration: t };
}

function disposeParts() {
  if (melodyPart) { try { melodyPart.dispose(); } catch { /* noop */ } melodyPart = null; }
  if (bassPart) { try { bassPart.dispose(); } catch { /* noop */ } bassPart = null; }
  if (chordPart) { try { chordPart.dispose(); } catch { /* noop */ } chordPart = null; }
  if (counterPart) { try { counterPart.dispose(); } catch { /* noop */ } counterPart = null; }
  if (percPart) { try { percPart.dispose(); } catch { /* noop */ } percPart = null; }
  try { Tone.Transport.cancel(0); } catch { /* noop */ }
  try { Tone.Transport.stop(); } catch { /* noop */ }
  try { Tone.Transport.position = 0; } catch { /* noop */ }
}

// FIX 0.1 (música adaptativa — Fase 0): repete os eventos de uma camada até
// preencher o comprimento único L do loop, cortando o que passar de L
// (inclusive a duração da última nota). Assim TODAS as camadas loopam com o
// mesmo loopEnd = L e permanecem sincronizadas — antes cada Tone.Part usava a
// própria duração como loopEnd, e camadas com durações diferentes dessincroni-
// zavam gradualmente (baixo/acordes/percussão derivando da melodia).
//   layerDur <= 0  → camada vazia/inválida, devolve [].
//   Nota cujo recorte caia abaixo de 0.02s é descartada (blip inaudível).
export function tileEvents(events: NoteEvent[], layerDur: number, targetDur: number): NoteEvent[] {
  if (layerDur <= 0 || targetDur <= 0) return [];
  const out: NoteEvent[] = [];
  let offset = 0;
  let guard = 0;
  while (offset < targetDur && guard < 10000) {
    for (const ev of events) {
      const t = offset + ev.time;
      if (t >= targetDur) break;
      const dur = Math.min(ev.duration, targetDur - t);
      if (dur < 0.02) continue;
      out.push({ ...ev, time: t, duration: dur });
    }
    offset += layerDur;
    guard++;
  }
  return out;
}

function playTrackInternal(trackName: TrackName) {
  if (!initialized) return;
  const track = REMASTER_TRACKS[trackName];
  if (!track) return;

  // FIX 0809-94: try-catch em toda a criação de Parts para evitar crash no mobile.
  // O erro "Start time must be strictly greater than previous start time" pode ocorrer
  // em edge cases do Tone.js v15 no mobile (especialmente iOS/Safari).
  try {
  // Synth fallback da melodia (primeira nota) — cada nota pode override via instrument.
  const melodyFirstNote = track.melody.find((n) => n.freq > 0);
  const synth = pickSynthForEvent(melodyFirstNote?.instrument, melodyFirstNote?.type);
  if (!synth || !bassSynth) return;

  // Ajusta o tipo do baixo p/ a track (sine/sawtooth)
  const bassOscType = track.bass.find((n) => n.freq > 0)?.type || 'sine';
  bassSynth.oscillator.type = bassOscType as Tone.ToneOscillatorType;

  // FIX 0.1 (música adaptativa — Fase 0): comprimento único de loop.
  // L = duração da melodia (fallback: baixo, se a melodia estiver vazia).
  // TODAS as camadas recebem loopEnd = L: as mais curtas são repetidas (tile)
  // até L e as mais longas são cortadas no que passar de L. Antes cada Part
  // loopava pela própria duração — camadas com durações diferentes
  // dessincronizavam a cada volta do loop.
  const mel = buildEvents(track.melody);
  const bas = buildEvents(track.bass);
  const L = mel.duration > 0 ? mel.duration : (bas.duration > 0 ? bas.duration : 1);

  // --- Parte da melodia (routing per-nota via pickSynthForEvent) ---
  // FIX v0.15.0.22: try-catch dentro do callback do Part pois o erro
  // "Start time must be strictly greater" pode vir de OmniOscillator.start()
  // durante triggerAttackRelease em tempo de execução (não na criação do Part).
  melodyPart = new Tone.Part((time, value: NoteEvent) => {
    try {
      const s = pickSynthForEvent(value.instrument, value.oscType) || synth;
      s.triggerAttackRelease(value.note, value.duration, time, value.velocity);
    } catch { /* suprime erro de timing do OmniOscillator */ }
  }, mel.events);
  melodyPart.loop = true;
  melodyPart.loopEnd = L;
  melodyPart.start(0);

  // --- Parte do baixo (repetida/cortada até L — mesma chave do loop) ---
  bassPart = new Tone.Part((time, value: NoteEvent) => {
    try {
      bassSynth!.triggerAttackRelease(value.note, value.duration, time, value.velocity);
    } catch { /* suprime erro de timing do OmniOscillator */ }
  }, tileEvents(bas.events, bas.duration, L));
  bassPart.loop = true;
  bassPart.loopEnd = L;
  bassPart.start(0);

  // === Camadas extras (remaster) ===
  // --- Acordes de acompanhamento (polyphonic, routing per-nota) ---
  if (track.chords && chordSynth) {
    const cho = buildEvents(track.chords);
    chordPart = new Tone.Part((time, value: NoteEvent) => {
      try {
        const s = value.instrument
          ? (pickSynthForEvent(value.instrument, value.oscType) || chordSynth)
          : chordSynth;
        s.triggerAttackRelease(value.note, value.duration, time, value.velocity);
      } catch { /* suprime erro de timing do OmniOscillator */ }
    }, tileEvents(cho.events, cho.duration, L));
    chordPart.loop = true;
    chordPart.loopEnd = L;
    chordPart.start(0);
  }

  // --- Contramelodia (segunda voz, routing per-nota) ---
  if (track.counterMelody) {
    const cmt = buildEvents(track.counterMelody);
    counterPart = new Tone.Part((time, value: NoteEvent) => {
      try {
        const s = pickSynthForEvent(value.instrument, value.oscType) || synth;
        s.triggerAttackRelease(value.note, value.duration, time, value.velocity * 0.7);
      } catch { /* suprime erro de timing do OmniOscillator */ }
    }, tileEvents(cmt.events, cmt.duration, L));
    counterPart.loop = true;
    counterPart.loopEnd = L;
    counterPart.start(0);
  }

  // --- Percussão (kick/snare/hihat via MonoSynth com freq baixa) ---
  if (track.percussion && percSynth) {
    const per = buildEvents(track.percussion);
    percPart = new Tone.Part((time, value: NoteEvent) => {
      try {
        percSynth!.triggerAttackRelease(value.note, value.duration, time, value.velocity);
      } catch { /* suprime erro de timing do OmniOscillator */ }
    }, tileEvents(per.events, per.duration, L));
    percPart.loop = true;
    percPart.loopEnd = L;
    percPart.start(0);
  }

  // Transport sem loop global — cada Part faz o seu próprio loop.
  Tone.Transport.position = 0;
  Tone.Transport.start();
  } catch (err) {
    // FIX 0809-94: suprime erros de timing do Tone.js v15 no mobile.
    // O erro "Start time must be strictly greater" não deve crashar o jogo.
    console.warn('[MusicEngineA] playTrackInternal error (suppressed):', err);
    // Limpa Parts órfãos em caso de erro
    disposeParts();
  }
}

function stopMusic() {
  disposeParts();
  currentTrack = null;
}

// Stinger de fanfarra (one-shot): programa um Tone.Part curto sem loop
function playFanfareOnce(notes: Note[]) {
  if (!initialized || !isSoundEnabled()) return;
  const evs = buildEvents(notes);
  const synth = pickSynthForEvent(evs.events[0]?.instrument, evs.events[0]?.oscType) || melodyTriangle;
  if (!synth) return;
  // FIX 0809-94: try-catch no Tone.Part para evitar crash no mobile.
  // O erro "Start time must be strictly greater" pode ocorrer quando o fanfare
  // é disparado enquanto a música principal está em loop (Transport em started).
  try {
    const part = new Tone.Part((time, value: NoteEvent) => {
      const s = pickSynthForEvent(value.instrument, value.oscType) || synth;
      s.triggerAttackRelease(value.note, value.duration, time, value.velocity);
    }, evs.events);
    // FIX 0809-94: fanfare usa offset baseado no tempo atual do Transport para evitar
    // colisão com eventos da música principal (que iniciam em 0).
    const transportNow = Tone.Transport.seconds;
    part.start(transportNow + 0.05);
    // Auto-dispose após o fim do stinger
    setTimeout(() => { try { part.dispose(); } catch { /* noop */ } }, (evs.duration + 1) * 1000);
  } catch (err) {
    console.warn('[MusicEngineA] playFanfareOnce error (suppressed):', err);
  }
}

// ===== Task 13: Tone.js mobile — unlock síncrono =====
// Em iOS/Safari (e alguns Androids), Tone.start() precisa ser chamado DENTRO do
// gesture handler do usuário (sem await) para o AudioContext ser desbloqueado.
// A versão `ensureAudio` (async) pode perder o gesture porque o await faz a callback
// retornar antes do Tone.start() completar — o navegador vê a chamada como "fora do gesture".
// Esta função é sync (fire-and-forget): chama Tone.start() e ctx.resume() sem esperar,
// garantindo que o desbloqueio ocorra dentro do handler.
export function unlockAudioSync(): void {
  if (typeof window === 'undefined') return;
  try {
    // Dispara Tone.start() sem await — gesture preservado.
    void Tone.start().catch(() => { /* noop — AudioContext pode já estar rodando */ });
    // Resume o context explicitamente (alguns browsers exigem ambos).
    const ctx = Tone.getContext();
    if (ctx && ctx.state !== 'running') {
      void ctx.resume().catch(() => { /* noop */ });
    }
    // Inicializa o grafo de áudio na primeira chamada — garante que o próximo
    // Music.play() não precise construir o grafo async (que perderia o gesture).
    if (!initialized && !initPromise) {
      initPromise = (async () => {
        try { await Tone.start(); } catch { /* noop */ }
        buildAudioGraph();
        initialized = true;
      })();
    }
  } catch { /* noop — Tone pode não estar pronto ainda */ }
}

export const MusicEngineA = {
  play(track: TrackName) {
    // Idempotente: se já está tocando ativamente a mesma track, não reinicia.
    // Mas se está pausado (Transport pausado) ou com outra track, retoma/troca.
    if (currentTrack === track && Tone.Transport.state === 'started') return;
    // Para partes antigas síncrono (mantém currentTrack p/ refletir intenção)
    disposeParts();
    currentTrack = track;
    // Inicialização async (Tone.start() exige gesto do usuário; play() é chamado de handler de click)
    ensureAudio().then(() => {
      if (currentTrack !== track) return;
      if (!isSoundEnabled()) { stopMusic(); return; }
      playTrackInternal(track);
    }).catch((err) => {
      console.warn('[MusicEngineA] ensureAudio failed:', err);
    });
  },
  stop() { stopMusic(); },
  pause() {
    try { Tone.Transport.pause(); } catch { /* noop */ }
  },
  resume() {
    if (currentTrack && isSoundEnabled()) {
      ensureAudio().then(() => {
        if (currentTrack && isSoundEnabled() && Tone.Transport.state !== 'started') {
          try { Tone.Transport.start(); } catch { /* noop */ }
        }
      });
    }
  },
  isPlaying(): boolean {
    return currentTrack !== null && Tone.Transport.state === 'started';
  },
  currentTrack(): string | null { return currentTrack; },
  setVolume(vol: number) {
    musicVolume = Math.max(0, Math.min(1, vol));
    if (masterVol) {
      // Volume aceita db; ramp suave para evitar clicks
      try { masterVol.volume.rampTo(volToDb(musicVolume), 0.05); } catch { /* noop */ }
    }
  },
  playFanfare(notes: Note[] = VICTORY_FANFARE) {
    // Garante init antes de tocar o stinger
    ensureAudio().then(() => {
      if (!isSoundEnabled()) return;
      playFanfareOnce(notes);
    });
  },
};
