// Engine de música adaptativa — Web Audio puro.
// Cada arranjo é renderizado UMA vez (OfflineAudioContext) e depois só toca em loop.
// Rancho: cada estação tem sua assinatura e variações (noite, chuva, vida, energia, fome).
// Combate: variações de vida, energia, sequência (streak), elite e chefe.
// A troca de variação faz crossfade mantendo a posição da música.
import { isSoundEnabled } from './sound';
import { FINAL_ROOTS } from './themes';
import { REMASTER_TRACKS, type Note, type TrackName } from './musicData';
import { BATTLE_THEME, BATTLE_CHORDS, BOSS_THEME, BOSS_CHORDS, BATTLE_B_THEME, BATTLE_B_CHORDS, ornament } from './battleTheme';

export type MusicMood = 'normal' | 'hurt' | 'tired' | 'hungry';
export interface CombatMusic { hurt: boolean; tired: boolean; streak: 0 | 1 | 2; elite: boolean; phase: 0 | 1 | 2 }
export interface Arrangement extends CombatMusic { base: TrackName; night: boolean; rain: boolean; mood: MusicMood }
type Instrument = 'flute' | 'strings' | 'organ' | 'brass' | 'harmonica' | 'pluck' | 'bass' | 'bell' | 'chip' | 'lead';
type Season = 'summer' | 'autumn' | 'winter' | 'spring';

const CALM: CombatMusic = { hurt: false, tired: false, streak: 0, elite: false, phase: 0 };
const COMBAT = new Set<TrackName>(['battle', 'tunnel', 'battle_b', 'tunnel_b', 'boss', 'elemental_boss']);
// Quem conduz a melodia em cada estação.
const SEASONS: Record<Season, { night: Instrument; hurt: Instrument; tired: Instrument }> = {
  summer: { night: 'flute', hurt: 'flute',     tired: 'organ' },
  autumn: { night: 'harmonica', hurt: 'strings', tired: 'harmonica' },
  winter: { night: 'bell',  hurt: 'organ',     tired: 'bell' },
  spring: { night: 'flute', hurt: 'harmonica', tired: 'flute' },
};

// Posiciona as notas no tempo (notas `overlap` soam junto da anterior).
function buildLane(notes: Note[]): { events: { note: Note; time: number }[]; duration: number } {
  const events: { note: Note; time: number }[] = [];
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

const RATE = 24000;
// Cada arranjo é gerado em trechos (A B C D), sorteados na hora de tocar.
export const SECTIONS = 4; // mono e 24 kHz: gera bem mais rápido no celular
const TAIL = 4; // sobra para notas longas e reverb; soa por cima do trecho seguinte
const FADE = 1.6;

export function arrangementFor(track: TrackName, mood: MusicMood, combat: CombatMusic = CALM): Arrangement {
  const calm = { night: false, rain: false, mood: 'normal' as MusicMood, ...CALM };
  const m = /^(ranch_[a-z]+?)(_night|_rain)?$/.exec(track);
  if (m) return { ...calm, base: m[1] as TrackName, night: m[2] === '_night', rain: m[2] === '_rain', mood };
  if (COMBAT.has(track)) {
    const boss = track === 'boss' || track === 'elemental_boss';
    return { ...calm, ...combat, elite: combat.elite && !boss, phase: boss ? combat.phase : 0, base: track };
  }
  return { ...calm, base: track };
}
const keyOf = (a: Arrangement) =>
  `${a.base}|${a.night ? 'n' : ''}${a.rain ? 'r' : ''}|${a.mood}|${a.hurt ? 'h' : ''}${a.tired ? 't' : ''}${a.elite ? 'e' : ''}${a.streak}${a.phase ? `p${a.phase}` : ''}`;

// ===== Instrumentos =====
const waves = new WeakMap<BaseAudioContext, Record<string, PeriodicWave>>();
function wave(ctx: BaseAudioContext, name: string, partials: number[]): PeriodicWave {
  let set = waves.get(ctx);
  if (!set) { set = {}; waves.set(ctx, set); }
  if (!set[name]) set[name] = ctx.createPeriodicWave(new Float32Array(partials.length + 1), new Float32Array([0, ...partials]));
  return set[name];
}

let noise: AudioBuffer | null = null;
function noiseSource(ctx: BaseAudioContext): AudioBufferSourceNode {
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  return s;
}

function env(ctx: BaseAudioContext, t: number, dur: number, peak: number, attack: number, sustain: number, release: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setTargetAtTime(peak * sustain, t + attack, 0.12);
  g.gain.setTargetAtTime(0, t + Math.max(attack, dur), release / 4);
  return g;
}

function osc(ctx: BaseAudioContext, freq: number, t: number, stop: number, type: OscillatorType | PeriodicWave, detune = 0): OscillatorNode {
  const o = ctx.createOscillator();
  if (typeof type === 'string') o.type = type as OscillatorType; else o.setPeriodicWave(type as PeriodicWave);
  o.frequency.value = freq;
  o.detune.value = detune;
  o.start(t);
  o.stop(stop);
  return o;
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  return f;
}

function lfo(ctx: BaseAudioContext, t: number, stop: number, rate: number, depth: number, target: AudioParam) {
  const g = ctx.createGain();
  g.gain.value = depth;
  osc(ctx, rate, t, stop, 'sine').connect(g);
  g.connect(target);
}

function playNote(ctx: BaseAudioContext, out: AudioNode, inst: Instrument, freq: number, t: number, dur: number, vol: number) {
  if (inst === 'bell') { // sino: parciais inarmônicos com cauda longa
    for (const [mult, amp, decay] of [[1, 1, 0.5], [2.76, 0.4, 0.22], [5.4, 0.18, 0.08]]) {
      if (freq * mult >= ctx.sampleRate / 2) continue;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol * amp * 0.9, t + 0.005);
      g.gain.setTargetAtTime(0, t + 0.005, decay);
      osc(ctx, freq * mult, t, t + 2.2, 'sine').connect(g);
      g.connect(out);
    }
    return;
  }
  if (inst === 'pluck') { // marimba: fundamental + 4º harmônico que some rápido
    for (const [mult, amp, decay] of [[1, 1, 0.16], [3.95, 0.35, 0.03]]) {
      if (freq * mult >= ctx.sampleRate / 2) continue;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol * amp * 1.4, t + 0.004);
      g.gain.setTargetAtTime(0, t + 0.004, decay);
      osc(ctx, freq * mult, t, t + 1, 'sine').connect(g);
      g.connect(out);
    }
    return;
  }
  const P = {
    flute:     { a: 0.06,  s: 0.85, r: 0.25, gain: 1.1 },
    strings:   { a: 0.28,  s: 0.8,  r: 0.8,  gain: 0.55 },
    organ:     { a: 0.03,  s: 0.95, r: 0.3,  gain: 0.7 },
    brass:     { a: 0.05,  s: 0.75, r: 0.25, gain: 0.8 },
    harmonica: { a: 0.04,  s: 0.85, r: 0.25, gain: 0.55 },
    bass:      { a: 0.012, s: 0.7,  r: 0.2,  gain: 1.2 },
    chip:      { a: 0.004, s: 0.6,  r: 0.06, gain: 0.45 }, // 8 bits
    lead:      { a: 0.012, s: 0.8,  r: 0.15, gain: 0.6 },  // sintetizador cortante
  }[inst];
  const stop = t + dur + P.r + 0.2;
  const g = env(ctx, t, dur, vol * P.gain, P.a, P.s, P.r);
  g.connect(out);
  if (inst === 'flute') {
    const o = osc(ctx, freq, t, stop, wave(ctx, 'flute', [1, 0.18, 0.06]));
    lfo(ctx, t + 0.15, stop, 5, freq * 0.006, o.frequency);
    o.connect(g);
    const air = noiseSource(ctx); // sopro
    const bp = filter(ctx, 'bandpass', freq * 2, 2);
    const ag = env(ctx, t, Math.min(dur, 0.12), vol * 0.12, 0.02, 0.3, 0.1);
    air.connect(bp); bp.connect(ag); ag.connect(out);
    air.start(t); air.stop(t + 0.4);
  } else if (inst === 'strings') {
    const f = filter(ctx, 'lowpass', 2200);
    f.connect(g);
    osc(ctx, freq, t, stop, 'sawtooth', -9).connect(f);
    osc(ctx, freq, t, stop, 'sawtooth', 9).connect(f);
  } else if (inst === 'chip') {
    osc(ctx, freq, t, stop, 'square').connect(g);
  } else if (inst === 'lead') {
    const f = filter(ctx, 'lowpass', 4200, 2);
    f.connect(g);
    osc(ctx, freq, t, stop, 'sawtooth').connect(f);
    osc(ctx, freq, t, stop, 'square', 7).connect(f);
  } else if (inst === 'organ') {
    osc(ctx, freq, t, stop, wave(ctx, 'organ', [1, 0.7, 0.35, 0.45, 0, 0.2, 0, 0.25])).connect(g);
  } else if (inst === 'brass') { // filtro abre no ataque
    const f = filter(ctx, 'lowpass', 500, 1.5);
    f.frequency.setValueAtTime(500, t);
    f.frequency.linearRampToValueAtTime(2800, t + 0.08);
    f.frequency.setTargetAtTime(1400, t + 0.08, 0.2);
    f.connect(g);
    osc(ctx, freq, t, stop, 'sawtooth', -5).connect(f);
    osc(ctx, freq, t, stop, 'sawtooth', 5).connect(f);
  } else if (inst === 'harmonica') { // palheta: harmônicos ímpares + tremolo
    const f = filter(ctx, 'bandpass', 1500, 0.6);
    const trem = ctx.createGain();
    lfo(ctx, t, stop, 6, 0.35, trem.gain);
    f.connect(trem); trem.connect(g);
    osc(ctx, freq, t, stop, wave(ctx, 'reed', [1, 0.3, 0.75, 0.2, 0.5, 0.1, 0.3])).connect(f);
  } else {
    osc(ctx, freq, t, stop, wave(ctx, 'bass', [1, 0.35, 0.12])).connect(g);
  }
}

function hit(ctx: BaseAudioContext, out: AudioNode, t: number, freq: number, vol: number) {
  if (freq < 100) { // bumbo
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.setTargetAtTime(0, t + 0.01, 0.06);
    const o = osc(ctx, 120, t, t + 0.4, 'sine');
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    o.connect(g); g.connect(out);
    return;
  }
  const n = noiseSource(ctx);
  const f = filter(ctx, freq < 500 ? 'bandpass' : 'highpass', freq < 500 ? 1800 : 6000);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol * 0.6, t);
  g.gain.setTargetAtTime(0, t + 0.005, freq < 500 ? 0.05 : 0.02);
  n.connect(f); f.connect(g); g.connect(out);
  n.start(t); n.stop(t + 0.3);
}

// Bateria pesada (chefe e Alfa): bumbo longo e caixa com corpo.
function bigHit(ctx: BaseAudioContext, out: AudioNode, t: number, kind: 'kick' | 'snare', vol: number) {
  const kick = kind === 'kick';
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.setTargetAtTime(0, t + 0.02, kick ? 0.11 : 0.05);
  const o = osc(ctx, kick ? 170 : 210, t, t + 0.6, kick ? 'sine' : 'triangle');
  o.frequency.exponentialRampToValueAtTime(kick ? 42 : 140, t + (kick ? 0.14 : 0.08));
  o.connect(g); g.connect(out);
  const n = noiseSource(ctx);
  const f = filter(ctx, kick ? 'lowpass' : 'highpass', kick ? 900 : 1200);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(vol * (kick ? 0.25 : 0.8), t);
  ng.gain.setTargetAtTime(0, t + 0.005, kick ? 0.012 : 0.07);
  n.connect(f); f.connect(ng); ng.connect(out);
  n.start(t); n.stop(t + 0.4);
}

// ===== Variações =====
const pitchClass = (f: number) => ((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12;
// Tema maior → menor: abaixa 3ª, 6ª e 7ª da tônica (1ª nota do baixo).
function minorizer(track: { melody: Note[]; bass: Note[] }): (f: number) => number {
  const root = pitchClass(track.bass.find((n) => n.freq > 0)?.freq || 130.81);
  const degree = (f: number) => (pitchClass(f) - root + 12) % 12;
  const count = (d: number) => track.melody.filter((n) => n.freq > 0 && degree(n.freq) === d).length;
  if (count(3) >= count(4)) return (f) => f; // já é menor
  return (f) => ([4, 9, 11].includes(degree(f)) ? f / Math.pow(2, 1 / 12) : f);
}

// ===== Harmonia de combate =====
// As faixas originais de batalha têm baixo, acordes e percussão com durações diferentes
// da melodia, então saíam de sincronia. Aqui o acompanhamento nasce da própria melodia,
// numa grade única de compassos.
const CHORD = 2; // segundos (musicais) por acorde
export interface Chord { at: number; len: number; root: number; tones: number[] } // tones: classes de altura
const freqOf = (pc: number, octave: number) => 440 * Math.pow(2, (pc - 9) / 12 + (octave - 4));

export function harmonize(track: { melody: Note[]; bass: Note[] }): { length: number; chords: Chord[] } {
  const melody = buildLane(track.melody);
  const length = Math.max(CHORD, Math.round(melody.duration * 2) / 2);
  const tonic = pitchClass(track.bass.find((n) => n.freq > 0)?.freq || 110);
  // Acordes da escala menor (i, III, iv, v, V, VI, VII).
  const options = [[0, 3, 7], [3, 7, 10], [5, 8, 0], [7, 10, 2], [7, 11, 2], [8, 0, 3], [10, 2, 5]]
    .map((c) => c.map((d) => (d + tonic) % 12));
  const chords: Chord[] = [];
  for (let at = 0; at < length - 0.01; at += CHORD) {
    const len = Math.min(CHORD, length - at);
    let best = options[0], top = -Infinity;
    options.forEach((tones, i) => {
      let score = i === 0 ? (at === 0 ? 1 : 0.15) : 0;
      for (const ev of melody.events) {
        const overlap = Math.min(at + len, ev.time + ev.note.dur) - Math.max(at, ev.time);
        if (overlap <= 0 || ev.note.freq <= 0) continue;
        const strong = Math.abs(ev.time % 0.5) < 0.01 ? 1.5 : 1;
        score += overlap * strong * (tones.includes(pitchClass(ev.note.freq)) ? 1 : -0.6);
      }
      if (score > top) { top = score; best = tones; }
    });
    chords.push({ at, len, root: best[0], tones: best });
  }
  return { length, chords };
}

// Natureza de cada estação (dia / noite).
function nature(ctx: BaseAudioContext, out: AudioNode, season: Season, night: boolean, loop: number) {
  const blip = (t: number, from: number, to: number, len: number, vol: number, type: OscillatorType = 'sine') => {
    const g = env(ctx, t, len, vol, 0.01, 0.8, 0.05);
    const o = osc(ctx, from, t, t + len + 0.2, type);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    o.connect(g); g.connect(out);
  };
  const wind = (t: number, len: number, freq: number, vol: number) => {
    const n = noiseSource(ctx);
    const f = filter(ctx, 'bandpass', freq, 1.2);
    f.frequency.setValueAtTime(freq, t);
    f.frequency.linearRampToValueAtTime(freq * 1.8, t + len / 2);
    f.frequency.linearRampToValueAtTime(freq, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + len / 2);
    g.gain.linearRampToValueAtTime(0, t + len);
    n.connect(f); f.connect(g); g.connect(out);
    n.start(t); n.stop(t + len);
  };
  if (season === 'summer') {
    if (night) for (let t = 1; t < loop - 0.5; t += 2.7) for (let i = 0; i < 4; i++) blip(t + i * 0.07, 4200, 4150, 0.03, 0.01); // grilos
    else for (let t = 5; t < loop - 1; t += 11) for (let i = 0; i < 3; i++) blip(t + i * 0.16, 2200, 2900, 0.07, 0.018); // pássaros
  } else if (season === 'spring') {
    if (night) for (let t = 2; t < loop - 0.6; t += 3.4) for (let i = 0; i < 3; i++) blip(t + i * 0.18, 260, 190, 0.09, 0.03, 'triangle'); // sapos
    else for (let t = 1.5; t < loop - 1; t += 3.8) for (let i = 0; i < 4; i++) blip(t + i * 0.11, 3200 - i * 150, 2400, 0.06, 0.02); // passarinhos
  } else if (season === 'autumn') {
    for (let t = 1; t < loop - 3; t += 7) wind(t, 2.8, 500, 0.05); // vento nas folhas
    if (night) for (let t = 4; t < loop - 2; t += 9) { blip(t, 392, 370, 0.25, 0.05); blip(t + 0.45, 370, 340, 0.6, 0.05); } // coruja
  } else {
    for (let t = 0.5; t < loop - 4; t += 6) wind(t, 4, 320, night ? 0.09 : 0.05); // vento frio
  }
}

export async function renderArrangement(a: Arrangement, section = 0): Promise<{ buf: AudioBuffer; length: number; peak: number }> {
  const alt = a.base === 'battle_b' || a.base === 'tunnel_b'; // segundo tema de batalha
  const battleTheme = alt || a.base === 'battle' || a.base === 'tunnel';
  const boss = a.base === 'boss' || a.base === 'elemental_boss'; // todo chefe usa o mesmo tema
  const theme = battleTheme || boss; // temas próprios, com acordes definidos
  // Sequência: o túnel (5+) sempre usa a versão com mais notas.
  const level = a.base === 'tunnel' || a.base === 'tunnel_b' ? 2 : a.streak;
  const track = battleTheme ? (alt ? BATTLE_B_THEME : BATTLE_THEME) : theme ? BOSS_THEME : REMASTER_TRACKS[a.base];
  const season = (/^ranch_([a-z]+)/.exec(a.base)?.[1] || null) as Season | null;
  const combat = COMBAT.has(a.base);
  const mood = a.mood;
  let tempo = mood === 'tired' ? 0.72 : mood === 'hurt' ? 0.8 : mood === 'hungry' ? 0.92 : a.night ? 0.84 : 1;
  // Chefe corre mais que a sequência e desacelera menos.
  // O chefe nunca desacelera: vida ou energia baixas só mudam o arranjo.
  if (combat) tempo = boss ? 1.18 * [1, 1.08, 1.16][a.phase] // chefe ferido (66% e 33% de vida): acelera
    : [1, 1.02, 1.04][a.streak] * (a.hurt ? 0.88 : a.tired ? 0.86 : 1);
  if (a.base === 'coliseum') tempo = 1.2;
  if (a.base === 'dungeon') tempo = 0.85;
  if (a.base === 'city') tempo = 0.9;
  if (a.base === 'coliseum_final') tempo = 1.25;
  const melody = buildLane(track.melody);
  const harmony = theme ? { length: 32, chords: battleTheme ? (alt ? BATTLE_B_CHORDS : BATTLE_CHORDS) : BOSS_CHORDS } : combat ? harmonize(track) : null;
  const span = harmony ? harmony.length : melody.duration; // duração em tempo musical
  // Janela deste trecho, em tempo musical.
  // O título tem um trecho extra (o segredo): o tema inteiro (16 compassos) com outra
  // instrumentação; os 2 últimos já voltam ao som normal, como ponte para o recomeço.
  const secret = a.base === 'title' && section === SECTIONS;
  const sectionSpan = secret ? span : span / SECTIONS;
  const from = secret ? 0 : (span / SECTIONS) * section;
  const to = from + sectionSpan;
  if (secret) tempo = 1.14;
  const inside = (t: number) => t >= from - 1e-6 && t < to - 1e-6;
  // No segredo, a ponte (a partir de BRIDGE) volta ao andamento normal.
  const BRIDGE = span - 4;
  const loop = secret ? BRIDGE / tempo + 4 : sectionSpan / tempo;
  const Offline = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
  const ctx: OfflineAudioContext = new Offline(1, Math.ceil((loop + TAIL) * RATE), RATE);

  // Mestre: filtro de ambiente + reverb
  const tone = filter(ctx, 'lowpass',
    mood === 'tired' || a.tired ? (boss ? 5500 : 1900) : a.rain ? 2600 : a.night ? 3200 : 9000);
  tone.connect(ctx.destination);
  const reverb = ctx.createConvolver();
  const irLen = Math.floor(RATE * (a.night || mood === 'hurt' || season === 'winter' || a.base === 'city' ? 2.4 : boss ? 1.1 : 1.4));
  const ir = ctx.createBuffer(1, irLen, RATE);
  for (let ch = 0; ch < 1; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3);
  }
  reverb.buffer = ir;
  const wet = ctx.createGain();
  wet.gain.value = a.night ? 0.35 : boss ? 0.08 : combat ? 0.14 : 0.2;
  reverb.connect(wet); wet.connect(tone);
  const bus = ctx.createGain();
  bus.connect(tone); bus.connect(reverb);

  const minor = mood === 'hurt' || a.hurt ? minorizer(track) : (f: number) => f;

  const lane = (
    notes: Note[] | undefined,
    pick: (n: Note) => Instrument,
    gain: number,
    opts: { staccato?: boolean; octave?: number } = {},
  ) => {
    if (!notes) return;
    const built = buildLane(notes);
    if (built.duration <= 0) return;
    for (let shift = 0; shift < span - 0.001; shift += built.duration) {
      for (const ev of built.events) {
        const at = shift + ev.time;
        if (at >= span - 0.001) break;
        if (!inside(at)) continue;
        const dur = (ev.note.dur / tempo) * (opts.staccato ? 0.4 : 0.92);
        const freq = minor(ev.note.freq) * Math.pow(2, opts.octave || 0);
        playNote(ctx, bus, pick(ev.note), freq, (at - from) / tempo, dur, (ev.note.vol || 0.2) * gain);
      }
    }
  };
  const own = (fallback: Instrument) => (n: Note) => (n.instrument as Instrument) || fallback;
  const force = (i: Instrument) => () => i;
  const beat = (dest: AudioNode, t: number, freq: number, vol: number) => {
    if (inside(t)) hit(ctx, dest, (t - from) / tempo, freq, vol);
  };
  // Percussão da faixa (bumbo/caixa/prato).
  const drums = (gain: number, kickOnly = false) => {
    if (!track.percussion) return;
    const per = buildLane(track.percussion);
    for (let shift = 0; per.duration > 0 && shift < melody.duration - 0.001; shift += per.duration) {
      for (const ev of per.events) {
        if (shift + ev.time >= melody.duration - 0.001) break;
        if (kickOnly && ev.note.freq >= 100) continue;
        beat(bus, shift + ev.time, ev.note.freq, (ev.note.vol || 0.1) * gain);
      }
    }
  };

  if (harmony) {
    // Perigo: vida baixa, e sempre contra elite (mini-boss) e chefe.
    const danger = a.hurt || a.elite || boss;
    // Elite ("Alfa" no meio da sequência): mesma melodia, com outro solista, baixo forte e bateria pesada.
    const lead = boss ? force('brass') : a.tired ? force('organ') : a.hurt ? force('strings') : a.elite ? force('lead') : own('brass');
    const solo = battleTheme && level > 0 && !a.tired ? ornament(level as 1 | 2, alt) : track.melody;
    if (boss) { // chefe: melodia e base em guitarra distorcida
      const amp = (drive: number, cut: number, level: number) => {
        const shaper = ctx.createWaveShaper();
        const curve = new Float32Array(1024);
        for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 511.5 - 1) * drive);
        shaper.curve = curve;
        const cab = filter(ctx, 'lowpass', cut, 0.9);
        const out = ctx.createGain();
        out.gain.value = level;
        shaper.connect(cab); cab.connect(out); out.connect(bus);
        return shaper;
      };
      const rhythm = amp(7, 2600, 0.11);
      const lg = amp(4, 4200, 0.18);
      const str = (dest: AudioNode, freqs: number[], start: number, dur: number, vibrato = false) => {
        if (!inside(start)) return;
        const at = (start - from) / tempo, len = dur / tempo;
        const g = env(ctx, at, len, 0.6, 0.006, 0.75, 0.05);
        g.connect(dest);
        for (const f of freqs) {
          const o = osc(ctx, f, at, at + len + 0.15, 'sawtooth');
          if (vibrato && len > 0.3) lfo(ctx, at + 0.2, at + len + 0.1, 5.5, f * 0.008, o.frequency);
          o.connect(g);
        }
      };
      let at = 0;
      for (const n of solo) {
        // com o jogador ferido, uma segunda guitarra entra uma oitava acima
        if (n.freq > 0) str(lg, a.hurt ? [n.freq, n.freq * 2.004] : [n.freq, n.freq * 1.004], at, n.dur * 0.92, true);
        at += n.dur;
      }
      // base em cavalgada; ferido, vira semicolcheias sem respiro
      const ride: [number, number][] = a.hurt
        ? [[0, 0.1], [0.125, 0.09], [0.25, 0.1], [0.375, 0.09]]
        : [[0, 0.2], [0.25, 0.09], [0.375, 0.09]];
      for (const c of harmony!.chords) {
        const root = freqOf(c.root, c.root >= 7 ? 1 : 2);
        const chord = [root, root * 1.4983, root * 2];
        for (let t = c.at; t < c.at + c.len - 0.001; t += 0.5) for (const [off, dur] of ride) str(rhythm, chord, t + off, dur);
      }
    } else {
      lane(solo, lead, a.tired ? 0.65 : theme ? 0.85 : 0.72); // melodia um pouco atrás, para o resto aparecer
    }
    if (battleTheme && !a.tired) {
      if (!a.elite) lane(solo, force('harmonica'), 0.3); // encorpa o solo
      lane(track.counterMelody, force('strings'), 1);
    }
    if (a.streak === 2) lane(track.melody, force('brass'), 0.45, { octave: -1 });

    // Tudo abaixo usa a mesma grade: 1 tempo = 0,5 s musical.
    const note = (inst: Instrument, freq: number, start: number, dur: number, vol: number) => {
      if (inside(start)) playNote(ctx, bus, inst, freq, (start - from) / tempo, dur / tempo, vol);
    };
    for (const c of harmony.chords) {
      const triad = c.tones.map((pc) => freqOf(pc, pc < c.root ? 4 : 3));
      const low = freqOf(c.root, c.root >= 7 ? 1 : 2);
      const end = c.at + c.len - 0.001;
      // no chefe o acorde é curto e baixo, para não encobrir a melodia
      for (const f of triad) note(a.tired && !boss ? 'organ' : 'strings', f, c.at, c.len * (boss ? 0.5 : 0.96), boss ? 0.035 : 0.09);
      // baixo em colcheias: tônica e quinta
      const step = a.tired ? 0.5 : 0.25;
      for (let t = c.at, i = 0; t < end; t += step, i++) note('bass', a.elite && i % 2 ? low * 2 : i % 4 === 2 ? low * 1.4983 : low, t, step * 0.8, a.elite ? 0.3 : 0.2); // no Alfa o baixo salta a oitava
      if (danger && !(a.elite && !a.hurt)) { // arpejo nervoso dentro do acorde
        for (let t = c.at, i = 0; t < end; t += 0.125, i++) note('pluck', triad[[0, 1, 2, 1][i % 4]] * 2, t, 0.08, boss ? 0.03 : 0.06);
      }
      if (a.streak > 0 && !a.tired) { // metais no contratempo
        for (let t = c.at + 0.25; t < end; t += 1) for (const f of triad) note('brass', f, t, 0.18, a.streak === 2 ? 0.06 : 0.045);
      }
      if (a.phase >= 1) { // chefe a 66%: acorde agudo pulsando em colcheias
        for (let t = c.at; t < end; t += 0.25) note('strings', triad[2] * 2, t, 0.14, 0.05);
      }
      if (a.phase === 2) { // chefe a 33%: sino de alarme e metais antecipando o próximo acorde
        note('bell', triad[0] * 4, c.at, 0.5, 0.08);
        for (const t of [end - 0.5, end - 0.25]) if (t >= c.at) for (const f of triad) note('brass', f, t, 0.14, 0.1);
      }
    }
    // bateria
    for (let t = 0, i = 0; t < span - 0.001; t += 0.25, i++) {
      const pos = i % 8; // compasso de 4 tempos
      const heavy = (boss || a.elite) && inside(t);
      const at = (t - from) / tempo;
      if (pos === 0 || pos === 4) beat(bus, t, 60, a.tired ? 0.3 : 0.42);
      if ((pos === 2 || pos === 6) && !a.tired) beat(bus, t, 200, 0.26);
      if (heavy) { // chefe e Alfa: tambores na frente
        if (pos === 0 || pos === 4 || (pos === 5 && a.elite)) bigHit(ctx, bus, at, 'kick', boss ? 0.75 : 0.55);
        if (pos === 2 || pos === 6) bigHit(ctx, bus, at, 'snare', boss ? 0.42 : 0.3);
      }
      if (!a.tired) beat(bus, t, 800, pos % 2 ? 0.07 : 0.11);
      if (a.streak > 0 && !a.tired) beat(bus, t + 0.125, 800, a.streak === 2 ? 0.05 : 0.03);
      if (a.elite && i % 32 >= 29) beat(tone, t, 200, 0.35); // virada de caixa
      if (boss && a.hurt) { // bumbo duplo e caixa mais forte
        beat(bus, t + 0.125, 60, 0.26);
        if (pos === 2 || pos === 6) beat(bus, t, 200, 0.22);
      }
      if (boss && i % (a.phase === 2 ? 8 : 16) >= (a.phase === 2 ? 6 : 14)) beat(tone, t, 60, 0.45); // virada de tímpano
      if (a.phase >= 1 && !a.tired) beat(bus, t + 0.125, 800, 0.08); // prato em dobro
      if (a.phase >= 1 && (pos === 3 || pos === 7)) beat(bus, t, 60, 0.3); // bumbo sincopado
      if (a.phase === 2 && (pos === 2 || pos === 6)) beat(bus, t, 60, 0.36); // bumbo em todo tempo
    }
  } else if (secret) {
    // ===== Segredo do título: a abertura em 8 bits, com baixo saltitante e samba de brinquedo =====
    const chip = (freq: number, start: number, dur: number, vol: number) => {
      if (start < BRIDGE) playNote(ctx, bus, 'chip', freq, start / tempo, dur / tempo, vol);
    };
    let at = 0;
    for (const n of track.melody) {
      // melodia picotada: cada nota repica em semicolcheias
      for (let k = 0; k * 0.25 < n.dur - 0.001; k++) chip(n.freq * (k % 2 ? 2 : 1), at + k * 0.25, 0.14, k % 2 ? 0.06 : 0.13);
      at += n.dur;
    }
    const chords = (track as typeof REMASTER_TRACKS.title).chords!;
    for (let bar = 0; bar < BRIDGE / 2; bar++) {
      const triad = chords.slice(bar * 3, bar * 3 + 3).map((n) => n.freq);
      // na segunda metade o arpejo sobe uma oitava nos compassos alternados
      const lift = bar >= 8 && bar % 2 ? 8 : 4;
      for (let i = 0; i < 16; i++) chip(triad[i % 3] * lift, bar * 2 + i * 0.125, 0.05, lift === 8 ? 0.025 : 0.035); // arpejo cintilante
      const root = track.bass[bar * 2].freq;
      for (let i = 0; i < 8; i++) if (i !== 3) chip(root * (i % 2 ? 2 : 1), bar * 2 + i * 0.25, 0.12, 0.14);
      for (let i = 0; i < 16; i++) {
        const when = (bar * 2 + i * 0.125) / tempo;
        if (i % 8 === 0 || i % 8 === 3 || i % 8 === 6) hit(ctx, bus, when, 60, 0.3);
        if (i === 4 || i === 12 || i === 15) hit(ctx, bus, when, 200, 0.2);
        hit(ctx, bus, when, 800, i % 4 === 2 ? 0.1 : 0.035);
      }
    }
    [587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, i) => chip(f, i * 0.07, 0.1, 0.12)); // fanfarra de "achou!"
    // ===== Ponte: flauta, baixo e cordas do tema normal + 3 notas de chamada para o Ré inicial =====
    const bridge = (inst: Instrument, freq: number, start: number, dur: number, vol: number) =>
      playNote(ctx, bus, inst, freq, BRIDGE / tempo + (start - BRIDGE), dur * 0.92, vol);
    const bridgeLane = (notes: Note[], inst: Instrument, gain: number) => {
      for (const { note: n, time: start } of buildLane(notes).events) {
        // a última nota da melodia encurta para abrir espaço à chamada
        const dur = notes === track.melody && start + n.dur >= span - 0.001 ? n.dur - 0.75 : n.dur;
        if (start >= BRIDGE - 0.001) bridge(inst, n.freq, start, dur, (n.vol || 0.2) * gain);
      }
    };
    bridgeLane(track.melody, 'flute', 1);
    bridgeLane(track.bass, 'bass', 1);
    bridgeLane(chords, 'strings', 1.2);
    bridgeLane((track as typeof REMASTER_TRACKS.title).counterMelody!, 'harmonica', 1);
    [220, 246.94, 277.18].forEach((f, i) => bridge('flute', f, span - 0.75 + i * 0.25, 0.25, 0.2 + i * 0.04)); // Lá, Si, Dó# -> Ré
    // bateria: o eco do samba some no penúltimo compasso
    for (let i = 0; i < 8; i++) hit(ctx, bus, BRIDGE / tempo + i * 0.25, 800, 0.08 * (1 - i / 8));
    hit(ctx, bus, BRIDGE / tempo, 60, 0.3);
  } else if (a.base === 'coliseum_final') {
    // ===== Final do Coliseu: guitarra distorcida (solo e base) e bateria pesada =====
    const amp = (drive: number, cut: number, level: number) => {
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 511.5 - 1) * drive);
      shaper.curve = curve;
      const cab = filter(ctx, 'lowpass', cut, 0.9);
      const out = ctx.createGain();
      out.gain.value = level;
      shaper.connect(cab); cab.connect(out); out.connect(bus);
      return shaper;
    };
    const rhythm = amp(7, 2600, 0.12);
    const solo = amp(4, 4200, 0.17);
    const pluckString = (dest: AudioNode, freqs: number[], start: number, dur: number, vibrato = false) => {
      if (!inside(start)) return;
      const at = (start - from) / tempo;
      const len = dur / tempo;
      const g = env(ctx, at, len, 0.6, 0.006, 0.75, 0.05);
      g.connect(dest);
      for (const f of freqs) {
        const o = osc(ctx, f, at, at + len + 0.15, 'sawtooth');
        if (vibrato && len > 0.3) lfo(ctx, at + 0.2, at + len + 0.1, 5.5, f * 0.008, o.frequency);
        o.connect(g);
      }
    };
    let at = 0;
    for (const n of track.melody) {
      if (n.freq > 0) pluckString(solo, [n.freq, n.freq * 1.004], at, n.dur * 0.92, true);
      at += n.dur;
    }
    for (let bar = 0; bar < span / 2; bar++) {
      const root = FINAL_ROOTS[bar % FINAL_ROOTS.length];
      const chord = [root * 2, root * 2 * 1.4983, root * 4];
      for (let beatNo = 0; beatNo < 4; beatNo++) { // cavalgada: colcheia + duas semicolcheias
        const t = bar * 2 + beatNo * 0.5;
        pluckString(rhythm, chord, t, 0.2);
        pluckString(rhythm, chord, t + 0.25, 0.09);
        pluckString(rhythm, chord, t + 0.375, 0.09);
        for (const off of [0, 0.25]) {
          if (inside(t + off)) playNote(ctx, bus, 'bass', root, (t + off - from) / tempo, 0.2 / tempo, 0.2);
        }
        if (inside(t)) {
          const when = (t - from) / tempo;
          bigHit(ctx, bus, when, 'kick', 0.6);
          if (beatNo % 2) bigHit(ctx, bus, when, 'snare', 0.45);
          else bigHit(ctx, bus, when + 0.375 / tempo, 'kick', 0.4); // bumbo duplo
        }
      }
      for (let i = 0; i < 8; i++) beat(bus, bar * 2 + i * 0.25, 800, i % 2 ? 0.08 : 0.13);
      if (bar % 4 === 0 && inside(bar * 2)) { // prato de ataque
        const when = (bar * 2 - from) / tempo;
        const n = noiseSource(ctx);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.14, when);
        g.gain.setTargetAtTime(0, when + 0.02, 0.35);
        const hp = filter(ctx, 'highpass', 4500);
        n.connect(hp); hp.connect(g); g.connect(bus);
        n.start(when); n.stop(when + 1.5);
      }
      if (bar % 4 === 3) { // virada nos tambores
        for (let i = 0; i < 8; i++) {
          const t = bar * 2 + 1 + i * 0.125;
          if (inside(t)) bigHit(ctx, bus, (t - from) / tempo, i % 2 ? 'snare' : 'kick', 0.2 + i * 0.04);
        }
      }
    }
  } else {
    const sig = season ? SEASONS[season] : null;
    const leadPick = mood === 'tired' ? force(sig?.tired || 'organ')
      : mood === 'hurt' ? force(sig?.hurt || 'flute')
      : mood === 'hungry' ? force('pluck')
      : a.night ? force(sig?.night || 'flute') : own('flute');
    lane(track.melody, leadPick, mood === 'tired' ? 0.75 : mood === 'hungry' ? 1.2 : 1, { staccato: mood === 'hungry' });
    lane(track.bass, force('bass'), a.night ? 0.8 : 1);
    lane(track.chords, a.night || mood !== 'normal' ? force('strings') : own('strings'), mood === 'tired' ? 0.9 : 1.2);
    if (mood === 'normal') lane(track.counterMelody, a.night ? force('pluck') : own('harmonica'), a.night ? 0.8 : 1);
    // Inverno: sinos marcando os acordes.
    if (season === 'winter' && mood === 'normal') lane(track.chords, force('bell'), 0.6, { octave: 2 });
    if (mood === 'hungry') { // "barriga roncando": metal grave no fim de cada 8s
      for (let t = 6; t < loop - 1; t += 8) {
        playNote(ctx, bus, 'brass', 73.4, t, 0.25, 0.14);
        playNote(ctx, bus, 'brass', 69.3, t + 0.3, 0.6, 0.14);
      }
    }
    if (mood !== 'tired' && mood !== 'hurt' && !a.night) drums(2);
    if (a.base === 'city') { // melodia dobrada uma oitava abaixo, sinos e tambores grandes
      lane(track.melody, force('strings'), 0.8, { octave: -1 });
      for (let bar = 0; bar < span / 2; bar++) {
        const t = bar * 2;
        if (!inside(t)) continue;
        const at = (t - from) / tempo;
        for (const [beatAt, vol] of [[0, 0.5], [0.75, 0.22], [1, 0.38]]) bigHit(ctx, bus, at + beatAt / tempo, 'kick', vol);
        if (bar % 4 === 0) playNote(ctx, bus, 'bell', track.melody.find((n) => n.freq > 0)!.freq * 2, at, 0.6, 0.09);
        if (bar % 4 === 3) for (let i = 0; i < 4; i++) bigHit(ctx, bus, at + (1.5 + i * 0.125) / tempo, 'snare', 0.08 + i * 0.05); // rufo
      }
    }
    if (season && !a.rain) nature(ctx, bus, season, a.night, loop);
  }
  if (a.rain) { // chuva: ruído suave + gotas
    const n = noiseSource(ctx);
    const hp = filter(ctx, 'highpass', 900);
    const lp = filter(ctx, 'lowpass', 5000);
    const g = ctx.createGain();
    g.gain.value = 0.022;
    n.connect(hp); hp.connect(lp); lp.connect(g); g.connect(ctx.destination);
    n.start(0);
    n.stop(loop); // não soma na cauda
    for (let t = 0.2; t < loop - 0.3; t += 0.25 + Math.random() * 0.5) {
      playNote(ctx, bus, 'pluck', 1200 + Math.random() * 1400, t, 0.05, 0.018);
    }
  }

  // Sem dobrar a cauda: ela soa por cima do começo do próximo trecho.
  const buf = await ctx.startRendering();
  let peak = 0;
  const data = buf.getChannelData(0);
  // Segredo do título: o 8 bits sai baixo; sobe até o volume do tema normal (a ponte fica como está).
  if (secret) {
    const end = Math.floor((BRIDGE / tempo) * RATE);
    const ramp = Math.floor(0.3 * RATE);
    for (let i = 0; i < Math.min(end + ramp, data.length); i++) {
      const v = data[i] * (i < end ? 2.35 : 2.35 - 1.35 * ((i - end) / ramp));
      data[i] = Math.abs(v) > 0.5 ? Math.sign(v) * (0.5 + 0.22 * Math.tanh((Math.abs(v) - 0.5) / 0.22)) : v;
    }
  }
  // Chefe e Alfa: segura só os picos dos tambores, para a melodia não perder volume.
  if (boss || a.elite || a.base === 'coliseum_final') {
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i]);
      if (v > 0.7) data[i] = Math.sign(data[i]) * (0.7 + 0.3 * Math.tanh((v - 0.7) / 0.3));
    }
  }
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  return { buf, length: loop, peak };
}

// ===== Player =====
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let volume = 0.4;
let mood: MusicMood = 'normal';
let combat: CombatMusic = CALM;
let timer: number | null = null;
let current: TrackName | null = null;
type Section = Awaited<ReturnType<typeof renderArrangement>>;
interface Arranged { parts: (Promise<Section> | undefined)[]; level: number } // level: ganho comum aos trechos
interface Playing {
  key: string;
  base: string;
  out: GainNode;
  ready: (Section | undefined)[];
  level: number;
  queue: { index: number; start: number; end: number; src: AudioBufferSourceNode }[];
  history: number[];
  step: number; // quantos trechos já tocaram
}
let playing: Playing | null = null;
let request = 0;
let paused = false;
const cache = new Map<string, Arranged>();
let scheduler: number | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    try {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      ctx = new Ctor() as AudioContext;
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    } catch { return null; }
  }
  return ctx;
}

function arranged(a: Arrangement): Arranged {
  const key = keyOf(a);
  let entry = cache.get(key);
  if (entry) cache.delete(key); else entry = { parts: [], level: 0 };
  cache.set(key, entry);
  if (cache.size > 4) cache.delete(cache.keys().next().value as string); // limita a memória
  return entry;
}

function section(a: Arrangement, index: number): Promise<Section> {
  const entry = arranged(a);
  let p = entry.parts[index];
  if (!p) {
    p = renderArrangement(a, index).then((part) => {
      if (!entry.level && part.peak > 0) entry.level = 0.75 / part.peak;
      return part;
    });
    entry.parts[index] = p;
    p.catch(() => { entry.parts[index] = undefined; });
  }
  return p;
}

// Gera os demais trechos um de cada vez, para não pesar no aparelho.
async function fill(a: Arrangement, first: number, alive: () => boolean, each: (i: number, part: Section) => void) {
  const count = sectionsOf(a.base);
  for (let n = 0; n < count && alive(); n++) {
    const i = (first + n) % count;
    each(i, await section(a, i));
  }
}

// O título segue uma ordem fixa, com o segredo (trecho extra) por volta dos 45 segundos.
const TITLE_ORDER = [0, 1, 2, 3, 0, SECTIONS];
const sectionsOf = (base: TrackName) => (base === 'title' ? SECTIONS + 1 : SECTIONS);

// Morte segue na ordem; o resto é sorteado, sem tocar o mesmo trecho 3x seguidas.
function pick(p: Playing): number {
  const last = p.history[p.history.length - 1];
  const twice = p.history.length > 1 && p.history[p.history.length - 2] === last;
  const available = p.ready.map((part, i) => (part ? i : -1)).filter((i) => i >= 0);
  if (p.base === 'title') {
    const next = TITLE_ORDER[p.step % TITLE_ORDER.length];
    return p.ready[next] ? next : available[0];
  }
  if (p.base === 'death') {
    const next = last === undefined ? 0 : (last + 1) % SECTIONS;
    return p.ready[next] ? next : available[0];
  }
  const options = available.filter((i) => !(twice && i === last));
  if (!options.length) return available[0];
  const bag = options.flatMap((i) => (i === 0 ? [i, i, i] : [i, i])); // o tema (A) volta um pouco mais
  return bag[Math.floor(Math.random() * bag.length)];
}

function enqueue(p: Playing, index: number, start: number, offset = 0) {
  const part = p.ready[index]!;
  const src = ctx!.createBufferSource();
  src.buffer = part.buf;
  const gain = ctx!.createGain();
  gain.gain.value = Math.min(p.level, part.peak > 0 ? 0.95 / part.peak : p.level);
  src.connect(gain); gain.connect(p.out);
  src.start(start, offset);
  p.queue.push({ index, start: start - offset, end: start - offset + part.length, src });
  p.history = [...p.history.slice(-1), index];
  p.step++;
}

// Agenda o próximo trecho um pouco antes do atual acabar.
function tick() {
  if (!playing || !ctx) return;
  const now = ctx.currentTime;
  playing.queue = playing.queue.filter((q) => q.end + TAIL > now);
  const last = playing.queue[playing.queue.length - 1];
  if (!last || last.end - now < 2) enqueue(playing, pick(playing), last && last.end > now ? last.end : now);
}

function fadeOut(seconds: number) {
  if (!playing || !ctx) return;
  const { out, queue } = playing;
  const now = ctx.currentTime;
  out.gain.cancelScheduledValues(now);
  out.gain.setValueAtTime(out.gain.value, now);
  out.gain.linearRampToValueAtTime(0, now + seconds);
  for (const q of queue) { try { q.src.stop(now + seconds + 0.05); } catch { /* já parado */ } }
  playing = null;
}

// Espera um instante: a faixa e o estado da batalha chegam em chamadas separadas.
function apply() {
  if (timer !== null) clearTimeout(timer);
  timer = window.setTimeout(() => { timer = null; start(); }, 60);
}

function start() {
  const c = getCtx();
  if (!c || !master || !current || paused || !isSoundEnabled()) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  const a = arrangementFor(current, mood, combat);
  const key = keyOf(a);
  const id = ++request;
  if (playing?.key === key) return;
  // Mesmo tema (túnel é variação da batalha): continua no trecho e no ponto atuais.
  const themeName = a.base === 'tunnel' ? 'battle' : a.base === 'tunnel_b' ? 'battle_b' : a.base;
  const sounding = () => playing?.queue.find((q) => q.start <= c.currentTime && c.currentTime < q.end);
  const old = playing?.base === themeName ? sounding() : undefined;
  const first = old ? old.index : 0;
  let next: Playing | null = null;
  // Basta o primeiro trecho para trocar; enquanto isso a música anterior continua.
  fill(a, first, () => id === request, (i, part) => {
    if (id !== request || paused || !isSoundEnabled()) return;
    if (next) { next.ready[i] = part; return; }
    const now = c.currentTime;
    const q = playing?.base === themeName ? sounding() : undefined;
    const fade = q ? FADE : 0.3;
    const offset = q && q.index === i ? ((now - q.start) / (q.end - q.start)) * part.length : 0;
    fadeOut(fade);
    const out = c.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.linearRampToValueAtTime(1, now + fade);
    out.connect(master!);
    next = { key, base: themeName, out, ready: [], level: arranged(a).level || 1, queue: [], history: [], step: 0 };
    next.ready[i] = part;
    playing = next;
    enqueue(next, i, now, offset);
    if (scheduler === null) scheduler = window.setInterval(tick, 250);
  }).then(() => {
    // Deixa o começo do tema de batalha pronto enquanto o jogador está no rancho.
    if (id === request && a.base.startsWith('ranch_')) {
      fill(arrangementFor('battle', 'normal'), 0, () => id === request, () => {})
        .then(() => fill(arrangementFor('battle_b', 'normal'), 0, () => id === request, () => {}))
        .catch(() => {});
    }
  }).catch((err) => console.warn('[MusicEngineN] falha ao gerar música:', err));
}

function halt() {
  request++;
  if (timer !== null) { clearTimeout(timer); timer = null; }
  fadeOut(0.15);
  if (scheduler !== null) { clearInterval(scheduler); scheduler = null; }
}

export const MusicEngineN = {
  play(track: TrackName) { paused = false; current = track; apply(); },
  stop() { halt(); current = null; },
  pause() { paused = true; halt(); },
  resume() { paused = false; apply(); },
  isPlaying(): boolean { return !paused && current !== null; },
  currentTrack(): TrackName | null { return current; },
  setVolume(vol: number) {
    volume = Math.max(0, Math.min(1, vol));
    if (master && ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
  },
  setMood(next: MusicMood) {
    if (next === mood) return;
    mood = next;
    if (current?.startsWith('ranch_')) apply();
  },
  setCombat(next: CombatMusic) {
    if (next.hurt === combat.hurt && next.tired === combat.tired && next.streak === combat.streak && next.elite === combat.elite && next.phase === combat.phase) return;
    combat = next;
    if (current && COMBAT.has(current)) apply();
  },
  unlock() {
    const c = getCtx();
    if (c && c.state !== 'running') c.resume().catch(() => {});
  },
};
