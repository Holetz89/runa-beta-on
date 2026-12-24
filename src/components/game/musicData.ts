// Dados de notas musicais compartilhados entre Opção C (Web Audio) e Opção A (Tone.js)
// Mantidos isolados para que ambos os engines toquem exatamente as mesmas melodias,
// permitindo comparação justa de qualidade de síntese/processamento.

const N: Record<string, number> = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, B5: 987.77,
  C6: 1046.5,
  Cs3: 138.59, Ds3: 155.56, Fs3: 185.00, Gs3: 207.65, As3: 233.08,
  Cs4: 277.18, Ds4: 311.13, Fs4: 369.99, Gs4: 415.30, As4: 466.16,
  Cs5: 554.37, Ds5: 622.25, Fs5: 739.99, Gs5: 830.61, As5: 932.33,
  A1: 55.00, B1: 61.74, C1: 32.70, D1: 36.71, E1: 41.20, F1: 43.65, G1: 49.00,
  A2: 110.00, B2: 123.47, C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.00,
  Ds2: 77.78, Gs2: 103.83, Cs2: 69.30, Fs2: 92.50, As2: 116.54,
};

export interface Note {
  freq: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
  // Instrumento opcional: routing PER-NOTA para synth específico no Engine A (Tone.js).
  // Engine C (Web Audio) ignora este campo e usa o `type` do oscilador.
  // Valores reconhecidos pelo Engine A (musicEngineA.ts pickSynthForEvent):
  //   'pluck'     → marimba (Tone.PluckSynth, decay curto percussivo)
  //   'strings'   → strings orquestrais (PolySynth sawtooth, attack lento)
  //   'organ'     → órgão (fatsine sustentado, rico em harmônicos)
  //   'brass'     → metais (fatsawtooth + filtro lowpass, som de trompa)
  //   'flute'     → flauta (fatsine breathy, attack suave, sustain alto)
  //   'harmonica' → gaita (fattriangle + tremolo, warble de palheta)
  // Se ausente → usa `type` (oscilador padrão: square/triangle/sawtooth/sine).
  instrument?: string;
  // overlap: se true, esta nota toca simultaneamente com a anterior (não avança o tempo).
  // Usado para acordes polifônicos no Engine A (Tone.js). Engine C (Web Audio) ignora.
  // Ex: 3 notas de um acorde Am — a primeira tem dur=4.0, as outras 2 têm overlap=true
  // e dur=4.0. Todas tocam ao mesmo tempo, mas só a primeira avança a timeline.
  overlap?: boolean;
}

// Camadas extras (opcionais) para remasterização. Se ausentes, engines tocam só melody + bass.
interface TrackLayers {
  chords?: Note[];        // acordes de acompanhamento (polyphonic)
  counterMelody?: Note[]; // contramelodia (segunda voz)
  percussion?: Note[];     // percussão (kick/snare/hihat simulados)
}

// ===== RANCH (dia) — C maior, alegre (Pokémon Emerald) =====
const RANCH_MELODY: Note[] = [
  { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.3 }, { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.3 },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.3 }, { freq: N.B4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.25 }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.3 },
  { freq: 0, dur: 0.25 }, { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.3 }, { freq: N.D4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.25 }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.3 },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.3 }, { freq: N.B4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.25 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.3 },
  { freq: N.D4, dur: 0.25, type: 'triangle', vol: 0.3 }, { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.3 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.3 }, { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.25 }, { freq: N.F4, dur: 0.5, type: 'triangle', vol: 0.3 },
  { freq: 0, dur: 0.25 }, { freq: N.D4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.3 }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.25 }, { freq: N.C5, dur: 0.75, type: 'triangle', vol: 0.35 },
  { freq: 0, dur: 0.25 }, { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.3 },
  { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.3 }, { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.3 },
  { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.3 }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.3 },
  { freq: N.D5, dur: 0.25, type: 'triangle', vol: 0.3 }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.35 },
  { freq: 0, dur: 0.25 }, { freq: N.D5, dur: 0.25, type: 'triangle', vol: 0.3 },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.3 }, { freq: N.B4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.25 }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.3 },
  { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.25 }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.3 }, { freq: 0, dur: 0.5 },
  { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.3 }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.3 },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.3 }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.35 },
  { freq: N.B4, dur: 0.25, type: 'triangle', vol: 0.25 }, { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.3 }, { freq: 0, dur: 0.5 },
  // Coda — resolução suave (~4.75s) para alcançar 24s e casar com RANCH_BASS (24s)
  { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.25 }, { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.28 }, { freq: N.D5, dur: 0.25, type: 'triangle', vol: 0.3 },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.32 }, { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.25 },
  { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.25 }, { freq: N.C5, dur: 1.5, type: 'triangle', vol: 0.35 },
  { freq: 0, dur: 1.0 },
];
const RANCH_BASS: Note[] = [
  // Pattern C-G-A-E-F-C-G-C (4s) repetido 6x = 24s para alinhar com RANCH_CHORDS (24s).
  // ×1
  { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.A2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.E2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.F2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
  // ×2
  { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.A2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.E2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.F2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
  // ×3
  { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.A2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.E2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.F2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
  // ×4
  { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.A2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.E2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.F2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
  // ×5
  { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.A2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.E2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.F2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
  // ×6
  { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.A2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.E2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.F2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
  { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.2 }, { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.2 },
];

// ===== RANCH NIGHT — A menor, sereno =====
const RANCH_NIGHT_MELODY: Note[] = [
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.2 },
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.25 },
  { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.2 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.2 }, { freq: 0, dur: 0.5 },
  { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.2 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.25 },
  { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.2 }, { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.22 },
  { freq: 0, dur: 0.5 },
  { freq: N.F4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.25 }, { freq: N.B4, dur: 0.25, type: 'triangle', vol: 0.2 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.25 },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.2 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.25 }, { freq: 0, dur: 0.5 },
  // Variação B — desenvolvimento em registro agudo (~6.0s)
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.22 }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.22 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.24 }, { freq: N.D5, dur: 0.25, type: 'triangle', vol: 0.22 },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.25 },
  { freq: N.B4, dur: 0.25, type: 'triangle', vol: 0.2 }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.2 }, { freq: 0, dur: 0.5 },
  { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.2 }, { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.22 },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.24 }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.25 },
  { freq: N.D5, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.25 },
  // Resolução C — volta ao tônico Am (~6.75s)
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.B4, dur: 0.25, type: 'triangle', vol: 0.2 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.25 },
  { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.2 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.25 }, { freq: 0, dur: 0.5 },
  { freq: N.A4, dur: 1.5, type: 'triangle', vol: 0.25 }, { freq: 0, dur: 0.75 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.25 },
];
const RANCH_NIGHT_BASS: Note[] = [
  // Pattern A2-F2-C2-E2-A2-G2 (6s) repetido 4x = 24s.
  // ×1
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 1.0, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.18 },
  // ×2
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 1.0, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.18 },
  // ×3
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 1.0, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.18 },
  // ×4
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 1.0, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.18 },
];
// RANCH NIGHT — pad de acordes menor (sine, sustentado, 24s = 8 acordes × 3.0s)
// Progressão Am-F-C-E-Am-G-Am-G (segue o baixo).
const RANCH_NIGHT_CHORDS: Note[] = [
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.07 },
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.E3, dur: 3.0, type: 'sine', vol: 0.07 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.07 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.07 },
];
// RANCH NIGHT — contramelodia suave (triangle, 24s). Resposta serena à melodia.
const RANCH_NIGHT_COUNTER: Note[] = [
  { freq: 0, dur: 4.0 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.11 }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.1 },
  { freq: 0, dur: 3.0 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.11 }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.1 },
  { freq: 0, dur: 3.0 },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.12 }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.1 },
  { freq: 0, dur: 3.0 },
  { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.12 }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.1 },
  { freq: 0, dur: 3.0 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.13 }, { freq: 0, dur: 2.0 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.11 }, { freq: 0, dur: 0.5 },
];

// ===== RANCH RAIN — A menor, calma/melancólica (chuva no rancho) =====
// Referência: música de chuva do Terraria — lenta, espaçada, notas longas.
// Tom: A menor. BPM lento (~60). Sem percussão — só melodia + baixo + acordes.
// Melodia: notas longas e espaçadas (como ranch_night, mas mais triste).
// Baixo: drone grave e contínuo (sustenta o clima melancólico).
const RANCH_RAIN_MELODY: Note[] = [
  { freq: N.A4, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.C4, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: 0, dur: 0.5 },
  { freq: N.B3, dur: 0.5, type: 'triangle', vol: 0.18 }, { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.20 },
  { freq: N.A4, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: 0, dur: 0.5 },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.18 }, { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.20 },
  { freq: N.F4, dur: 0.5, type: 'triangle', vol: 0.18 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.D4, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: 0, dur: 0.5 },
  { freq: N.C4, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.75 },
  // Frase D — variação em registro agudo (gotas mais altas, ~6.0s)
  { freq: N.E5, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.18 }, { freq: N.E5, dur: 0.75, type: 'triangle', vol: 0.20 },
  { freq: N.A5, dur: 0.75, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.5 },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.18 }, { freq: N.E5, dur: 0.75, type: 'triangle', vol: 0.20 },
  { freq: N.D5, dur: 0.5, type: 'triangle', vol: 0.18 }, { freq: 0, dur: 0.5 },
  // Frase E — resolução suave de volta ao tônico Am (~6.5s)
  { freq: N.C5, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.75 },
  { freq: N.A4, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.A4, dur: 1.5, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.75 },
];
const RANCH_RAIN_BASS: Note[] = [
  // Drone grave contínuo — notas longas (2.0s cada) sustentam o clima.
  // Pattern A2-F2-C2-E2-A2-G2 (12s) repetido 2x = 24s.
  // ×1
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.15 },
  { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.E2, dur: 2.0, type: 'sine', vol: 0.15 },
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 2.0, type: 'sine', vol: 0.15 },
  // ×2
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.15 },
  { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.E2, dur: 2.0, type: 'sine', vol: 0.15 },
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 2.0, type: 'sine', vol: 0.15 },
];
// RANCH RAIN — pad menor melancólico (sine, 24s = 8 acordes × 3.0s).
// Progressão Am-F-C-E-Am-G-Am-G.
const RANCH_RAIN_CHORDS: Note[] = [
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.E3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.06 },
];
// RANCH RAIN — contramelodia suave (triangle, 24s). Notas curtas espaçadas = gotas de chuva.
const RANCH_RAIN_COUNTER: Note[] = [
  { freq: 0, dur: 3.0 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.10 }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.09 },
  { freq: 0, dur: 2.0 },
  { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.10 }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.09 },
  { freq: 0, dur: 2.0 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.10 }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.09 },
  { freq: 0, dur: 2.0 },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.11 }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.09 },
  { freq: 0, dur: 2.0 },
  { freq: N.D5, dur: 0.5, type: 'triangle', vol: 0.10 }, { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.11 },
  { freq: 0, dur: 2.0 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.10 }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.09 },
  { freq: 0, dur: 2.0 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.12 }, { freq: 0, dur: 2.0 },
];

// ╔══════════════════════════════════════════════════════════╗
// ║  RANCH SEASONAL — Outono / Inverno / Primavera            ║
// ║  Verão (Summer) usa os tracks RANCH_SUMMER_* acima        ║
// ║  (chave em TRACKS: 'ranch_summer', 'ranch_summer_night',  ║
// ║   'ranch_summer_rain' — ver Task 0809-46).               ║
// ╚══════════════════════════════════════════════════════════╝

// ===== RANCH AUTUMN (Outono, dia) — Lá menor, melancólico, tons âmbar quentes =====
// Progressão: Am - F - C - G (i - VI - III - VII em Lá menor).
// Tempo mais lento, notas longas e reflexivas (0.5-0.75s).
// ===== RANCH AUTUMN — marimba (melodia), strings (chords), flute (counter) =====
// FIX 0809-66: instrument override no Engine A (Tone.js) roteia para synths especiais.
// Engine C (Web Audio) ignora o campo instrument e usa o type do oscilador.
const RANCH_AUTUMN_MELODY: Note[] = [
  // REMASTER 0809-68A — Marimba (pluck) ANIMADA: notas curtas (0.25–0.5s), arpejos ascendentes/descendentes.
  // Clim outonal quente e LIVRE (era melancólico lento — agora brincalhão, como folhas caindo).
  // Progressão Am-F-C-G (i-VI-III-VII em Lá menor). 4 frases × 6s = 24s.
  // Frase 1 — Am: arpejo sobe e desce, ondulante
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'pluck' }, { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'pluck' },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.22, instrument: 'pluck' },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'pluck' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'pluck' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: 0, dur: 0.5 },
  // Frase 2 — F: arpejo quente (F-A-C-F-E-C-A-F)
  { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'pluck' }, { freq: N.F5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'pluck' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' },
  { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.22, instrument: 'pluck' },
  { freq: N.F4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'pluck' },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'pluck' }, { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: 0, dur: 0.5 },
  // Frase 3 — C: arpejo brilhante (C-E-G-C-B-G-E-C)
  { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'pluck' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'pluck' },
  { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' },
  { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.G3, dur: 0.25, type: 'triangle', vol: 0.22, instrument: 'pluck' },
  { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'pluck' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'pluck' }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: 0, dur: 0.5 },
  // Frase 4 — G → Am: arpejo final com resolução
  { freq: N.G3, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.B3, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' },
  { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'pluck' },
  { freq: N.F4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.B3, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.G3, dur: 0.25, type: 'triangle', vol: 0.22, instrument: 'pluck' },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.28, instrument: 'pluck' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'pluck' }, { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'pluck' },
  { freq: N.E5, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'pluck' },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.28, instrument: 'pluck' },
];
const RANCH_AUTUMN_BASS: Note[] = [
  // Bordão quente e grave — raízes da progressão Am-F-C-G-Am-Am.
  // Pattern (9s) repetido para alcançar 24s. 16 notas × 1.5s = 24s.
  // ×1
  { freq: N.A2, dur: 1.5, type: 'sine', vol: 0.20 }, { freq: N.F2, dur: 1.5, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 1.5, type: 'sine', vol: 0.20 }, { freq: N.G2, dur: 1.5, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 1.5, type: 'sine', vol: 0.20 }, { freq: N.A2, dur: 1.5, type: 'sine', vol: 0.18 },
  // ×2
  { freq: N.A2, dur: 1.5, type: 'sine', vol: 0.20 }, { freq: N.F2, dur: 1.5, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 1.5, type: 'sine', vol: 0.20 }, { freq: N.G2, dur: 1.5, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 1.5, type: 'sine', vol: 0.20 }, { freq: N.A2, dur: 1.5, type: 'sine', vol: 0.18 },
  // ×3 (parcial: 4 notas para completar 24s)
  { freq: N.A2, dur: 1.5, type: 'sine', vol: 0.20 }, { freq: N.F2, dur: 1.5, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 1.5, type: 'sine', vol: 0.20 }, { freq: N.G2, dur: 1.5, type: 'sine', vol: 0.18 },
];
// RANCH AUTUMN — pad quente (strings, 24s = 8 acordes × 3.0s). Progressão Am-F-C-G-Am-F-C-G.
const RANCH_AUTUMN_CHORDS: Note[] = [
  // Pad polifônico — strings orquestrais (sawtooth com attack lento via instrument: 'strings')
  // Am (3s)
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.09, instrument: 'strings' },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.08, overlap: true, instrument: 'strings' },
  { freq: N.E4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'strings' },
  // F (3s)
  { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.09, instrument: 'strings' },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true, instrument: 'strings' },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'strings' },
  // C (3s)
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.09, instrument: 'strings' },
  { freq: N.E3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true, instrument: 'strings' },
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'strings' },
  // G (3s)
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.09, instrument: 'strings' },
  { freq: N.B3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true, instrument: 'strings' },
  { freq: N.D4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'strings' },
  // Am (3s)
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.09, instrument: 'strings' },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.08, overlap: true, instrument: 'strings' },
  { freq: N.E4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'strings' },
  // F (3s)
  { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.09, instrument: 'strings' },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true, instrument: 'strings' },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'strings' },
  // C (3s)
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.09, instrument: 'strings' },
  { freq: N.E3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true, instrument: 'strings' },
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'strings' },
  // G (3s)
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.09, instrument: 'strings' },
  { freq: N.B3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true, instrument: 'strings' },
  { freq: N.D4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'strings' },
];
// RANCH AUTUMN — contramelodia (HARMONICA 0809-68A, 24s). Resposta reflexiva à marimba.
const RANCH_AUTUMN_COUNTER: Note[] = [
  { freq: 0, dur: 4.0 },
  { freq: N.E5, dur: 0.5, type: 'sine', vol: 0.12, instrument: 'harmonica' }, { freq: N.C5, dur: 0.5, type: 'sine', vol: 0.11, instrument: 'harmonica' },
  { freq: 0, dur: 3.0 },
  { freq: N.A4, dur: 0.5, type: 'sine', vol: 0.12, instrument: 'harmonica' }, { freq: N.F4, dur: 0.5, type: 'sine', vol: 0.11, instrument: 'harmonica' },
  { freq: 0, dur: 3.0 },
  { freq: N.G5, dur: 0.5, type: 'sine', vol: 0.12, instrument: 'harmonica' }, { freq: N.E5, dur: 0.5, type: 'sine', vol: 0.11, instrument: 'harmonica' },
  { freq: 0, dur: 3.0 },
  { freq: N.A5, dur: 0.5, type: 'sine', vol: 0.13, instrument: 'harmonica' }, { freq: N.E5, dur: 0.5, type: 'sine', vol: 0.11, instrument: 'harmonica' },
  { freq: 0, dur: 3.0 },
  { freq: N.C5, dur: 1.0, type: 'sine', vol: 0.13, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.A4, dur: 0.5, type: 'sine', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 0.5 },
];

// ===== RANCH AUTUMN NIGHT (Outono à noite) — uma oitava abaixo, mais lento =====
const RANCH_AUTUMN_NIGHT_MELODY: Note[] = [
  // REMASTER 0809-68A — Marimba animada, uma oitava abaixo, mais espaçada (noturna).
  // Notas 0.5-0.75s, frases com pausas. Progressão Am-F-C-G→Am. 24s (4 frases × 6s).
  // Frase 1 — Am (uma oitava abaixo)
  { freq: N.A3, dur: 0.5, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.24, instrument: 'pluck' },
  { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.A4, dur: 0.75, type: 'triangle', vol: 0.28, instrument: 'pluck' },
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'pluck' },
  { freq: N.A3, dur: 0.75, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'pluck' },
  { freq: N.A3, dur: 1.0, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  // Frase 2 — F (uma oitava abaixo)
  { freq: N.F3, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'pluck' }, { freq: N.A3, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'pluck' },
  { freq: N.C4, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.F4, dur: 0.75, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'pluck' }, { freq: N.A3, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' },
  { freq: N.F3, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.C4, dur: 0.75, type: 'triangle', vol: 0.22, instrument: 'pluck' },
  { freq: N.F3, dur: 1.0, type: 'triangle', vol: 0.24, instrument: 'pluck' },
  // Frase 3 — C (uma oitava abaixo)
  { freq: N.C3, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'pluck' }, { freq: N.E3, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'pluck' },
  { freq: N.G3, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.C4, dur: 0.75, type: 'triangle', vol: 0.26, instrument: 'pluck' },
  { freq: N.G3, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'pluck' }, { freq: N.E3, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' },
  { freq: N.C3, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.G3, dur: 0.75, type: 'triangle', vol: 0.22, instrument: 'pluck' },
  { freq: N.C3, dur: 1.0, type: 'triangle', vol: 0.24, instrument: 'pluck' },
  // Frase 4 — G → Am (resolução)
  { freq: N.G2, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'pluck' }, { freq: N.B2, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' },
  { freq: N.D3, dur: 0.75, type: 'triangle', vol: 0.22, instrument: 'pluck' }, { freq: N.G3, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'pluck' },
  { freq: N.A3, dur: 0.5, type: 'triangle', vol: 0.24, instrument: 'pluck' }, { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'pluck' },
  { freq: N.E4, dur: 1.0, type: 'triangle', vol: 0.26, instrument: 'pluck' }, { freq: N.A3, dur: 0.5, type: 'triangle', vol: 0.24, instrument: 'pluck' },
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'pluck' }, { freq: N.A3, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'pluck' },
];
const RANCH_AUTUMN_NIGHT_BASS: Note[] = [
  // Bordão ainda mais grave — notas longas (2.5s) sustentam o clima noturno.
  // Pattern A1-F2-C2-G2-A1 (12.5s) repetido 2x, última nota com 1.5s = 24s total.
  // ×1
  { freq: N.A1, dur: 2.5, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 2.5, type: 'sine', vol: 0.14 },
  { freq: N.C2, dur: 2.5, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 2.5, type: 'sine', vol: 0.14 },
  { freq: N.A1, dur: 2.5, type: 'sine', vol: 0.16 },
  // ×2 (última nota encurtada para fechar 24s)
  { freq: N.A1, dur: 2.5, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 2.5, type: 'sine', vol: 0.14 },
  { freq: N.C2, dur: 2.5, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 2.5, type: 'sine', vol: 0.14 },
  { freq: N.A1, dur: 1.5, type: 'sine', vol: 0.16 },
];
// RANCH AUTUMN NIGHT — pad grave (sine, 24s = 8 acordes × 3.0s). Progressão Am-F-C-G-Am-F-C-G.
const RANCH_AUTUMN_NIGHT_CHORDS: Note[] = [
  { freq: N.A2, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.F2, dur: 3.0, type: 'sine', vol: 0.07 },
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.G2, dur: 3.0, type: 'sine', vol: 0.07 },
  { freq: N.A2, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.F2, dur: 3.0, type: 'sine', vol: 0.07 },
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.G2, dur: 3.0, type: 'sine', vol: 0.07 },
];
// RANCH AUTUMN NIGHT — contramelodia (HARMONICA 0809-68A, 24s). Notas longas e reflexivas.
const RANCH_AUTUMN_NIGHT_COUNTER: Note[] = [
  { freq: 0, dur: 4.0 },
  { freq: N.E4, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.C5, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.C5, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.E4, dur: 2.0, type: 'triangle', vol: 0.12, instrument: 'harmonica' },
];

// ===== RANCH AUTUMN RAIN (chuva de outono) — mais sombrio, espaçado, volume baixo =====
const RANCH_AUTUMN_RAIN_MELODY: Note[] = [
  // REMASTER 0809-68A — Marimba animada, mais sombria (chuva): arpejos curtos + pausas longas.
  // Volume baixo (0.18-0.22). A menor (Am-F-C-G-Am). 24s = 4 frases × 6s.
  // Frase 1 — Am (gotas caindo)
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.20, instrument: 'pluck' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'pluck' }, { freq: 0, dur: 1.0 },
  { freq: N.E5, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' }, { freq: 0, dur: 1.0 },
  { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' }, { freq: 0, dur: 0.75 },
  // Frase 2 — F (gotas mais quentes)
  { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' }, { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' }, { freq: 0, dur: 1.0 },
  { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' }, { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' },
  { freq: N.F4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' }, { freq: 0, dur: 1.0 },
  { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' }, { freq: N.F4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' }, { freq: 0, dur: 0.75 },
  // Frase 3 — C (gotas cristalinas)
  { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' }, { freq: 0, dur: 1.0 },
  { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' },
  { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' }, { freq: 0, dur: 1.0 },
  { freq: N.G3, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' }, { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' },
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' }, { freq: 0, dur: 0.75 },
  // Frase 4 — G → Am (resolução melancólica)
  { freq: N.G3, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' }, { freq: N.B3, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' },
  { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' }, { freq: 0, dur: 1.0 },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' }, { freq: 0, dur: 1.0 },
  { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.18, instrument: 'pluck' }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'pluck' },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.22, instrument: 'pluck' }, { freq: 0, dur: 0.25 },
];
const RANCH_AUTUMN_RAIN_BASS: Note[] = [
  // Drone grave contínuo, volume ainda mais baixo.
  // Pattern A2-F2-C2-E2-A2-G2 (12s) repetido 2x = 24s.
  // ×1
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.15 },
  { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.E2, dur: 2.0, type: 'sine', vol: 0.15 },
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 2.0, type: 'sine', vol: 0.15 },
  // ×2
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.15 },
  { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.E2, dur: 2.0, type: 'sine', vol: 0.15 },
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 2.0, type: 'sine', vol: 0.15 },
];
// RANCH AUTUMN RAIN — pad sombrio (sine, 24s = 8 acordes × 3.0s). Progressão Am-F-C-E-Am-G-Am-G.
const RANCH_AUTUMN_RAIN_CHORDS: Note[] = [
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.E3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.06 },
];
// RANCH AUTUMN RAIN — contramelodia (HARMONICA 0809-68A, 24s). Notas curtas espaçadas = gotas de chuva.
const RANCH_AUTUMN_RAIN_COUNTER: Note[] = [
  { freq: 0, dur: 3.0 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.D5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
];

// ===== RANCH WINTER (Inverno, dia) — Dó maior, cristalino, etéreo, bell-like =====
// Notas altas (C5-C6), espaçadas, com silêncios entre — como sinos de gelo.
// Tensão maior com bordão de quintas (C-G-Am-F).
const RANCH_WINTER_MELODY: Note[] = [
  // REMASTER 0809-68A — ÓRGÃO calmo e tranquilo (notas longas 0.75-1.5s, ritmo lento, pacífico).
  // Substitui o sino de cristal (staccato) por órgão sustentado (meditativo).
  // Progressão C-G-Am-F→C. C maior. 4 frases × 6s = 24s.
  // Frase 1 — C: drones longos sustentados (1.5s cada)
  { freq: N.C5, dur: 1.5, type: 'triangle', vol: 0.26, instrument: 'organ' }, { freq: N.G4, dur: 1.5, type: 'triangle', vol: 0.24, instrument: 'organ' },
  { freq: N.E4, dur: 1.5, type: 'triangle', vol: 0.22, instrument: 'organ' }, { freq: N.G4, dur: 1.5, type: 'triangle', vol: 0.24, instrument: 'organ' },
  // Frase 2 — G: terças e quintas (calmo)
  { freq: N.B4, dur: 1.5, type: 'triangle', vol: 0.26, instrument: 'organ' }, { freq: N.D5, dur: 1.5, type: 'triangle', vol: 0.24, instrument: 'organ' },
  { freq: N.G4, dur: 1.5, type: 'triangle', vol: 0.22, instrument: 'organ' }, { freq: N.B4, dur: 1.5, type: 'triangle', vol: 0.24, instrument: 'organ' },
  // Frase 3 — Am: linha melódica menor (calma, melancólica)
  { freq: N.A4, dur: 1.5, type: 'triangle', vol: 0.26, instrument: 'organ' }, { freq: N.C5, dur: 1.5, type: 'triangle', vol: 0.24, instrument: 'organ' },
  { freq: N.E5, dur: 1.5, type: 'triangle', vol: 0.28, instrument: 'organ' }, { freq: N.C5, dur: 1.5, type: 'triangle', vol: 0.24, instrument: 'organ' },
  // Frase 4 — F → C: resolução meditativa (notas 1.0s, retorno à tônica)
  { freq: N.F4, dur: 1.0, type: 'triangle', vol: 0.24, instrument: 'organ' }, { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.24, instrument: 'organ' },
  { freq: N.C5, dur: 1.0, type: 'triangle', vol: 0.26, instrument: 'organ' }, { freq: N.G4, dur: 1.0, type: 'triangle', vol: 0.22, instrument: 'organ' },
  { freq: N.E4, dur: 1.0, type: 'triangle', vol: 0.22, instrument: 'organ' }, { freq: N.C4, dur: 1.0, type: 'triangle', vol: 0.26, instrument: 'organ' },
];
const RANCH_WINTER_BASS: Note[] = [
  // Drone grave e sustentado — como silêncio congelado. Notas de 4s.
  // Pattern C-G-Am-F-C-G (24s = 6 notas × 4.0s).
  { freq: N.C2, dur: 4.0, type: 'sine', vol: 0.16 },
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.14 },
  { freq: N.A2, dur: 4.0, type: 'sine', vol: 0.16 },
  { freq: N.F2, dur: 4.0, type: 'sine', vol: 0.14 },
  { freq: N.C2, dur: 4.0, type: 'sine', vol: 0.16 },
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.14 },
];
// RANCH WINTER — pad cristalino (sine, 24s = 8 acordes × 3.0s). Progressão C-G-Am-F-C-G-Am-F.
const RANCH_WINTER_CHORDS: Note[] = [
  // Pad polifônico — intervalos harmônicos largos (terças e quintas), ritmo lento.
  // Inverno = frio, isolado — notas espaçadas, ressonância longa. 24s (8 acordes × 3s)
  // C (3s) — terça maior E, quinta G
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.08 },
  { freq: N.E3, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.06, overlap: true },
  // Am (3s) — terça menor C, quinta E
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.08 },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  { freq: N.E4, dur: 3.0, type: 'sine', vol: 0.06, overlap: true },
  // F (3s) — terça maior A, quinta C
  { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.08 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.06, overlap: true },
  // G (3s) — terça maior B, quinta D
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.08 },
  { freq: N.B3, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  { freq: N.D4, dur: 3.0, type: 'sine', vol: 0.06, overlap: true },
  // C (3s)
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.08 },
  { freq: N.E3, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.06, overlap: true },
  // Am (3s)
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.08 },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  { freq: N.E4, dur: 3.0, type: 'sine', vol: 0.06, overlap: true },
  // F (3s)
  { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.08 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.06, overlap: true },
  // G (3s)
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.08 },
  { freq: N.B3, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  { freq: N.D4, dur: 3.0, type: 'sine', vol: 0.06, overlap: true },
];
// RANCH WINTER — contramelodia em sino suave (triangle, 24s). Notas isoladas, etéreas.
const RANCH_WINTER_COUNTER: Note[] = [
  // HARMONICA 0809-68A — contramelodia em frases espaçadas (24s).
  { freq: 0, dur: 4.0 },
  { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: 0, dur: 3.5 },
  { freq: N.B5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: 0, dur: 3.5 },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 3.5 },
  { freq: N.C6, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: 0, dur: 3.5 },
  { freq: N.E5, dur: 0.75, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 2.25 },
  { freq: N.G5, dur: 1.0, type: 'triangle', vol: 0.12, instrument: 'harmonica' },
];

// ===== RANCH WINTER NIGHT (Inverno à noite) — uma oitava abaixo, mais espaçado =====
const RANCH_WINTER_NIGHT_MELODY: Note[] = [
  // REMASTER 0809-68A — ÓRGÃO noturno (uma oitava abaixo, ainda mais calmo).
  // Notas 1.0-1.5s sustentadas. C maior. 4 frases × 6s = 24s.
  // Frase 1 — C (uma oitava abaixo)
  { freq: N.C4, dur: 1.5, type: 'triangle', vol: 0.24, instrument: 'organ' }, { freq: N.G3, dur: 1.5, type: 'triangle', vol: 0.22, instrument: 'organ' },
  { freq: N.E3, dur: 1.5, type: 'triangle', vol: 0.20, instrument: 'organ' }, { freq: N.G3, dur: 1.5, type: 'triangle', vol: 0.22, instrument: 'organ' },
  // Frase 2 — G
  { freq: N.B3, dur: 1.5, type: 'triangle', vol: 0.22, instrument: 'organ' }, { freq: N.D4, dur: 1.5, type: 'triangle', vol: 0.22, instrument: 'organ' },
  { freq: N.G3, dur: 1.5, type: 'triangle', vol: 0.20, instrument: 'organ' }, { freq: N.B3, dur: 1.5, type: 'triangle', vol: 0.22, instrument: 'organ' },
  // Frase 3 — Am
  { freq: N.A3, dur: 1.5, type: 'triangle', vol: 0.22, instrument: 'organ' }, { freq: N.C4, dur: 1.5, type: 'triangle', vol: 0.22, instrument: 'organ' },
  { freq: N.E4, dur: 1.5, type: 'triangle', vol: 0.24, instrument: 'organ' }, { freq: N.C4, dur: 1.5, type: 'triangle', vol: 0.22, instrument: 'organ' },
  // Frase 4 — F → C (resolução)
  { freq: N.F3, dur: 1.0, type: 'triangle', vol: 0.20, instrument: 'organ' }, { freq: N.A3, dur: 1.0, type: 'triangle', vol: 0.20, instrument: 'organ' },
  { freq: N.C4, dur: 1.0, type: 'triangle', vol: 0.22, instrument: 'organ' }, { freq: N.G3, dur: 1.0, type: 'triangle', vol: 0.20, instrument: 'organ' },
  { freq: N.E3, dur: 1.0, type: 'triangle', vol: 0.20, instrument: 'organ' }, { freq: N.C3, dur: 1.0, type: 'triangle', vol: 0.24, instrument: 'organ' },
];
const RANCH_WINTER_NIGHT_BASS: Note[] = [
  // Mesmo bordão grave, volume mais baixo (noturno). Pattern C-G-Am-F-C-G (24s = 6 × 4.0s).
  { freq: N.C2, dur: 4.0, type: 'sine', vol: 0.14 },
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.12 },
  { freq: N.A2, dur: 4.0, type: 'sine', vol: 0.14 },
  { freq: N.F2, dur: 4.0, type: 'sine', vol: 0.12 },
  { freq: N.C2, dur: 4.0, type: 'sine', vol: 0.14 },
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.12 },
];
// RANCH WINTER NIGHT — pad grave (sine, 24s = 8 acordes × 3.0s). Progressão C-G-Am-F-C-G-Am-F.
const RANCH_WINTER_NIGHT_CHORDS: Note[] = [
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.06 },
];
// RANCH WINTER NIGHT — contramelodia (HARMONICA 0809-68A, 24s). Notas longas e espaçadas.
const RANCH_WINTER_NIGHT_COUNTER: Note[] = [
  { freq: 0, dur: 4.0 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: 0, dur: 3.0 },
  { freq: N.G5, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: 0, dur: 3.0 },
  { freq: N.A5, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 3.0 },
  { freq: N.G5, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: 0, dur: 3.0 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.C5, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
];

// ===== RANCH WINTER RAIN (neve) — ainda mais espaçado, volume muito baixo =====
// Inverno chove/neva menos (rainFreqMult: 1.0), mas quando acontece, é silencioso.
const RANCH_WINTER_RAIN_MELODY: Note[] = [
  // REMASTER 0809-68A — ÓRGÃO calmo, mais sombrio (neve/garoa congelada).
  // Notas longas (1.5-2.0s) sustentadas, volume baixo. C maior. 4 frases × 6s = 24s.
  // Frase 1 — C (notas longas e espaçadas, como flocos caindo)
  { freq: N.C5, dur: 2.0, type: 'triangle', vol: 0.20, instrument: 'organ' }, { freq: N.G4, dur: 2.0, type: 'triangle', vol: 0.18, instrument: 'organ' },
  { freq: N.E4, dur: 2.0, type: 'triangle', vol: 0.16, instrument: 'organ' },
  // Frase 2 — G
  { freq: N.B4, dur: 2.0, type: 'triangle', vol: 0.18, instrument: 'organ' }, { freq: N.D5, dur: 2.0, type: 'triangle', vol: 0.18, instrument: 'organ' },
  { freq: N.G4, dur: 2.0, type: 'triangle', vol: 0.16, instrument: 'organ' },
  // Frase 3 — Am
  { freq: N.A4, dur: 2.0, type: 'triangle', vol: 0.18, instrument: 'organ' }, { freq: N.C5, dur: 2.0, type: 'triangle', vol: 0.18, instrument: 'organ' },
  { freq: N.E5, dur: 2.0, type: 'triangle', vol: 0.20, instrument: 'organ' },
  // Frase 4 — F → C (resolução final calma)
  { freq: N.F4, dur: 1.5, type: 'triangle', vol: 0.18, instrument: 'organ' }, { freq: N.A4, dur: 1.5, type: 'triangle', vol: 0.18, instrument: 'organ' },
  { freq: N.C5, dur: 1.5, type: 'triangle', vol: 0.20, instrument: 'organ' }, { freq: N.G4, dur: 1.5, type: 'triangle', vol: 0.16, instrument: 'organ' },
];
const RANCH_WINTER_RAIN_BASS: Note[] = [
  // Bordão quase silencioso — como o frio paralisante. Pattern C-G-Am-F-C-G (24s = 6 × 4.0s).
  { freq: N.C2, dur: 4.0, type: 'sine', vol: 0.12 },
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.10 },
  { freq: N.A2, dur: 4.0, type: 'sine', vol: 0.12 },
  { freq: N.F2, dur: 4.0, type: 'sine', vol: 0.10 },
  { freq: N.C2, dur: 4.0, type: 'sine', vol: 0.12 },
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.10 },
];
// RANCH WINTER RAIN — pad frio (sine, 24s = 8 acordes × 3.0s). Progressão C-G-Am-F-C-G-Am-F.
const RANCH_WINTER_RAIN_CHORDS: Note[] = [
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.06 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.05 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.06 }, { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.05 },
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.06 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.05 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.06 }, { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.05 },
];
// RANCH WINTER RAIN — contramelodia (HARMONICA 0809-68A, 24s). Notas isoladas, muito espaçadas.
const RANCH_WINTER_RAIN_COUNTER: Note[] = [
  { freq: 0, dur: 4.0 },
  { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.08, instrument: 'harmonica' }, { freq: 0, dur: 3.5 },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.08, instrument: 'harmonica' }, { freq: 0, dur: 3.5 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.08, instrument: 'harmonica' }, { freq: 0, dur: 3.5 },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.08, instrument: 'harmonica' }, { freq: 0, dur: 3.5 },
  { freq: N.G4, dur: 0.75, type: 'triangle', vol: 0.09, instrument: 'harmonica' }, { freq: 0, dur: 2.25 },
  { freq: N.C5, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' },
];

// ===== RANCH SPRING (Primavera, dia) — Dó maior, brilhante, alegre, enérgico =====
// Melodias ascendentes, intervalos lúdicos (pássaros cantando). Tempo rápido (0.25-0.4s).
// Progressão: C - G - Am - F (I - V - vi - IV em Dó maior).
const RANCH_SPRING_MELODY: Note[] = [
  // REMASTER 0809-68A — FLAUTA (flute) ANIMADA e COZY: arpejos alegres, notas 0.25-0.5s.
  // C major pentatonic. Clim aconchegante (sem explosões — flauta doce, como brisa primaveril).
  // Progressão C-G-Am-F. 4 frases × 6s = 24s.
  // Frase 1 — C: arpejo sobe e desce (acordar da primavera)
  { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'flute' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'flute' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'flute' }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'flute' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'flute' },
  { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  // Frase 2 — G: arpejo G-B-D-G (resposta brilhante)
  { freq: N.G3, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.B3, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'flute' },
  { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'flute' }, { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: N.B3, dur: 0.25, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.G3, dur: 0.25, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.G3, dur: 0.25, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.B3, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'flute' },
  { freq: N.D4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.B3, dur: 0.25, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.G3, dur: 0.5, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  // Frase 3 — Am: arpejo menor quente (A-C-E-A)
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'flute' }, { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'flute' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'flute' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'flute' }, { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'flute' },
  { freq: N.E5, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  // Frase 4 — F → C: resolução alegre (F-A-C-F → C-E-G-C)
  { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'flute' }, { freq: N.F5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'flute' },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.F4, dur: 0.25, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.C4, dur: 0.25, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.E4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.28, instrument: 'flute' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'flute' },
  { freq: N.E5, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: N.G5, dur: 0.25, type: 'triangle', vol: 0.28, instrument: 'flute' },
  { freq: N.C6, dur: 0.5, type: 'triangle', vol: 0.32, instrument: 'flute' }, { freq: 0, dur: 0.5 },
];
const RANCH_SPRING_BASS: Note[] = [
  // Walking bass ativo — semicolcheias em quartas (0.25s) + resolução em mínima (0.5s).
  // Progressão: C - G - Am - F - C - G - C(resolução). Pattern (4.5s) repetido 5x + nota final 1.5s = 24s.
  // ×1
  { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.F2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.B2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.D2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.22 },
  // ×2
  { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.F2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.B2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.D2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.22 },
  // ×3
  { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.F2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.B2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.D2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.22 },
  // ×4
  { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.F2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.B2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.D2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.22 },
  // ×5 + nota final longa
  { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.F2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.C2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.20 }, { freq: N.B2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.D2, dur: 0.25, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.25, type: 'sine', vol: 0.18 },
  { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.24 },
];
// RANCH SPRING — pad brilhante (sine, 24s = 8 acordes × 3.0s). Progressão C-G-Am-F-C-G-Am-F.
const RANCH_SPRING_CHORDS: Note[] = [
  // Pad polifônico — tons primaveris alegres, 24s (8 acordes × 3s)
  // C (3s)
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.09 },
  { freq: N.E3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true },
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  // G (3s)
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.09 },
  { freq: N.B3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true },
  { freq: N.D4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  // Am (3s)
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.09 },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.08, overlap: true },
  { freq: N.E4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  // F (3s)
  { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.09 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  // C (3s)
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.09 },
  { freq: N.E3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true },
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  // G (3s)
  { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.09 },
  { freq: N.B3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true },
  { freq: N.D4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  // Am (3s)
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.09 },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.08, overlap: true },
  { freq: N.E4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
  // F (3s)
  { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.09 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.08, overlap: true },
  { freq: N.C4, dur: 3.0, type: 'sine', vol: 0.07, overlap: true },
];
// RANCH SPRING — contramelodia (HARMONICA 0809-68A, 24s). Frases curtas e alegres com pausas.
const RANCH_SPRING_COUNTER: Note[] = [
  // Phrase 1 — C (6s = 3 mini-frases × 2.0s)
  { freq: N.E5, dur: 0.25, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 1.0 },
  { freq: N.A5, dur: 0.25, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: N.G5, dur: 0.25, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 1.0 },
  { freq: N.C6, dur: 0.25, type: 'triangle', vol: 0.13, instrument: 'harmonica' }, { freq: N.A5, dur: 0.25, type: 'triangle', vol: 0.12, instrument: 'harmonica' },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 1.0 },
  // Phrase 2 — G (6s)
  { freq: N.B4, dur: 0.25, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: N.G4, dur: 0.25, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 1.0 },
  { freq: N.D5, dur: 0.25, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: N.B4, dur: 0.25, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 1.0 },
  { freq: N.G5, dur: 0.25, type: 'triangle', vol: 0.13, instrument: 'harmonica' }, { freq: N.D5, dur: 0.25, type: 'triangle', vol: 0.12, instrument: 'harmonica' },
  { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 1.0 },
  // Phrase 3 — Am (6s)
  { freq: N.A5, dur: 0.25, type: 'triangle', vol: 0.13, instrument: 'harmonica' }, { freq: N.G5, dur: 0.25, type: 'triangle', vol: 0.12, instrument: 'harmonica' },
  { freq: N.C6, dur: 0.5, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 1.0 },
  { freq: N.E5, dur: 0.25, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 1.0 },
  { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.13, instrument: 'harmonica' }, { freq: 0, dur: 1.5 },
  // Phrase 4 — F → C (6s = 3 mini-frases × 2.0s)
  { freq: N.C6, dur: 0.25, type: 'triangle', vol: 0.13, instrument: 'harmonica' }, { freq: N.A5, dur: 0.25, type: 'triangle', vol: 0.12, instrument: 'harmonica' },
  { freq: N.F5, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 1.0 },
  { freq: N.E5, dur: 0.25, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: N.G5, dur: 0.25, type: 'triangle', vol: 0.12, instrument: 'harmonica' },
  { freq: N.C6, dur: 0.5, type: 'triangle', vol: 0.13, instrument: 'harmonica' }, { freq: 0, dur: 1.0 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.13, instrument: 'harmonica' }, { freq: 0, dur: 1.0 },
];

// ===== RANCH SPRING NIGHT (Primavera à noite) — mais calmo, ainda maior =====
const RANCH_SPRING_NIGHT_MELODY: Note[] = [
  // REMASTER 0809-68A — FLAUTA noturna (uma oitava abaixo da versão diurna, mais calma).
  // Notas 0.5-0.75s, mais espaçadas (noturna). C major. 4 frases × 6s = 24s.
  // Frase 1 — C (calmo)
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.C5, dur: 0.75, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: 0, dur: 0.25 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'flute' },
  { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: 0, dur: 0.25 },
  { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.F4, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.A4, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: 0, dur: 0.25 },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.C5, dur: 1.0, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: 0, dur: 0.5 },
  // Frase 2 — variação em registro agudo (calmo)
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.C6, dur: 0.75, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: 0, dur: 0.25 },
  { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'flute' },
  { freq: N.E5, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: 0, dur: 0.25 },
  { freq: N.D5, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.F5, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.A5, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: 0, dur: 0.25 },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.C6, dur: 1.0, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: 0, dur: 0.5 },
  // Frase 3 — resolução suave
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.G5, dur: 0.75, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: 0, dur: 0.25 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.E5, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: 0, dur: 0.25 },
  { freq: N.D5, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.F5, dur: 0.5, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.A5, dur: 0.75, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: 0, dur: 0.25 },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.C5, dur: 1.5, type: 'triangle', vol: 0.26, instrument: 'flute' },
];
const RANCH_SPRING_NIGHT_BASS: Note[] = [
  // Walking bass mais lento (notas de 1.0s). Pattern C-G-Am-F-C-G (6s) repetido 4x = 24s.
  // ×1
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.16 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.16 },
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.16 },
  // ×2
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.16 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.16 },
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.16 },
  // ×3
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.16 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.16 },
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.16 },
  // ×4
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.16 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.16 },
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.16 },
];
// RANCH SPRING NIGHT — pad suave (sine, 24s = 8 acordes × 3.0s). Progressão C-G-Am-F-C-G-Am-F.
const RANCH_SPRING_NIGHT_CHORDS: Note[] = [
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.07 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.07 },
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.07 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.08 }, { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.07 },
];
// RANCH SPRING NIGHT — contramelodia (HARMONICA 0809-68A, 24s). Notas longas e calmas.
const RANCH_SPRING_NIGHT_COUNTER: Note[] = [
  { freq: 0, dur: 2.0 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.C5, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.G4, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.G5, dur: 1.0, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.C6, dur: 1.0, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
];

// ===== RANCH SPRING RAIN (chuva de primavera) — suave, espaçado, volume baixo =====
// Primavera tem chuvas frequentes (rainFreqMult: 1.3) — chuva morna e alegre.
const RANCH_SPRING_RAIN_MELODY: Note[] = [
  // REMASTER 0809-68A — FLAUTA em chuva morna (animada mas sombria, vol baixo).
  // Notas 0.4-0.5s com pausas. C major. 24s.
  { freq: N.E5, dur: 0.4, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.C5, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  { freq: N.A4, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: N.E4, dur: 0.4, type: 'triangle', vol: 0.16, instrument: 'flute' },
  { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  { freq: N.D5, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: N.B4, dur: 0.4, type: 'triangle', vol: 0.16, instrument: 'flute' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  { freq: N.C5, dur: 0.75, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.E5, dur: 0.75, type: 'triangle', vol: 0.20, instrument: 'flute' },
  { freq: 0, dur: 0.5 },
  // Frase 2 — variação em registro agudo (gotas mais altas)
  { freq: N.C6, dur: 0.4, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.A5, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  { freq: N.D5, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: N.B4, dur: 0.4, type: 'triangle', vol: 0.16, instrument: 'flute' },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  { freq: N.E5, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: N.C5, dur: 0.4, type: 'triangle', vol: 0.16, instrument: 'flute' },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  { freq: N.F5, dur: 0.75, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.A5, dur: 0.75, type: 'triangle', vol: 0.20, instrument: 'flute' },
  { freq: 0, dur: 0.5 },
  { freq: N.A5, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  // Frase 3 — resolução suave
  { freq: N.C5, dur: 0.4, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.E5, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  { freq: N.A5, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: N.G5, dur: 0.4, type: 'triangle', vol: 0.16, instrument: 'flute' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  { freq: N.D5, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: N.F5, dur: 0.4, type: 'triangle', vol: 0.16, instrument: 'flute' },
  { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: 0, dur: 0.5 },
  { freq: N.G5, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' }, { freq: N.C6, dur: 0.5, type: 'triangle', vol: 0.18, instrument: 'flute' },
  { freq: 0, dur: 0.5 },
  { freq: N.C5, dur: 1.0, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: 0, dur: 0.5 },
];
const RANCH_SPRING_RAIN_BASS: Note[] = [
  // Drone mais lento, sem walking — volume baixo. Pattern C-G-Am-F (8s) repetido 3x = 24s.
  // ×1
  { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 2.0, type: 'sine', vol: 0.14 },
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.14 },
  // ×2
  { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 2.0, type: 'sine', vol: 0.14 },
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.14 },
  // ×3
  { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 2.0, type: 'sine', vol: 0.14 },
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.14 },
];
// RANCH SPRING RAIN — pad suave (sine, 24s = 8 acordes × 3.0s). Progressão C-G-Am-F-C-G-Am-F.
const RANCH_SPRING_RAIN_CHORDS: Note[] = [
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.C3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.G3, dur: 3.0, type: 'sine', vol: 0.06 },
  { freq: N.A3, dur: 3.0, type: 'sine', vol: 0.07 }, { freq: N.F3, dur: 3.0, type: 'sine', vol: 0.06 },
];
// RANCH SPRING RAIN — contramelodia (HARMONICA 0809-68A, 24s). Notas curtas espaçadas = gotas mornas.
const RANCH_SPRING_RAIN_COUNTER: Note[] = [
  { freq: 0, dur: 3.0 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.C6, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.F5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' },
  { freq: 0, dur: 2.0 },
];

// ===== BATTLE — A menor, Undertale style =====
const BATTLE_MELODY: Note[] = [
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.A5, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.22 }, { freq: 0, dur: 0.125 },
  { freq: N.G4, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.D5, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.G5, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.D5, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.G4, dur: 0.25, type: 'square', vol: 0.22 }, { freq: 0, dur: 0.125 },
  { freq: N.F4, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.A4, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.F5, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.A4, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.F4, dur: 0.25, type: 'square', vol: 0.22 }, { freq: 0, dur: 0.125 },
  { freq: N.E4, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.G4, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.B4, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.B4, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.G4, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.E4, dur: 0.25, type: 'square', vol: 0.22 }, { freq: 0, dur: 0.125 },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.25 }, { freq: N.C5, dur: 0.25, type: 'square', vol: 0.25 },
  { freq: N.E5, dur: 0.5, type: 'square', vol: 0.28 }, { freq: N.D5, dur: 0.25, type: 'square', vol: 0.22 },
  { freq: N.C5, dur: 0.25, type: 'square', vol: 0.22 }, { freq: N.B4, dur: 0.5, type: 'square', vol: 0.25 },
  { freq: 0, dur: 0.25 },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.25 }, { freq: N.E4, dur: 0.25, type: 'square', vol: 0.22 },
  { freq: N.A4, dur: 0.5, type: 'square', vol: 0.28 }, { freq: N.G4, dur: 0.25, type: 'square', vol: 0.22 },
  { freq: N.F4, dur: 0.25, type: 'square', vol: 0.22 }, { freq: N.E4, dur: 0.5, type: 'square', vol: 0.25 },
  { freq: 0, dur: 0.25 },
  // Frase F — variação (novos arpejos, ~4.125s)
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.A5, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.24 }, { freq: 0, dur: 0.125 },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.A5, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.C5, dur: 0.25, type: 'square', vol: 0.24 }, { freq: 0, dur: 0.125 },
  { freq: N.B4, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.D5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.G5, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.D5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.B4, dur: 0.25, type: 'square', vol: 0.24 }, { freq: 0, dur: 0.125 },
  { freq: N.D5, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.F5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.A5, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.F5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.D5, dur: 0.25, type: 'square', vol: 0.24 }, { freq: 0, dur: 0.125 },
  { freq: N.E5, dur: 0.5, type: 'square', vol: 0.26 }, { freq: 0, dur: 0.125 },
  // Frase G — resolução final (~2.875s)
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.25 }, { freq: N.C5, dur: 0.25, type: 'square', vol: 0.25 },
  { freq: N.E5, dur: 0.5, type: 'square', vol: 0.28 }, { freq: N.D5, dur: 0.25, type: 'square', vol: 0.22 },
  { freq: N.C5, dur: 0.25, type: 'square', vol: 0.22 }, { freq: N.B4, dur: 0.5, type: 'square', vol: 0.25 },
  { freq: 0, dur: 0.25 },
  { freq: N.A4, dur: 0.5, type: 'square', vol: 0.28 }, { freq: 0, dur: 0.125 },
];
const BATTLE_BASS: Note[] = [
  // Pattern A2-A2-A2-A2-E2-E2-E2-E2 (1.0s) repetido 16x = 16s.
  // ×1
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×2
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×3
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×4
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×5
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×6
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×7
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×8
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×9
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×10
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×11
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×12
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×13
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×14
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×15
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  // ×16
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
];

// ===== BOSS — A menor, frenético, grave + tambor percussivo =====
// Rework (Task 9.6-1+2): tema mais frenético de boss de RPG clássico — ostinato
// motor, tensão cromática (G#4 leading tone), pausas dramáticas e clímax crescente.
const BOSS_MELODY: Note[] = [
  // Section A — driving ostinato Am (A4-E4 alternation, chromatic Gs4 leading tone)
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.E4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.Gs4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.26 }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.26 }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.28 }, { freq: 0, dur: 0.125 },
  // Section B — descending chromatic tension (E5→E4 via D5-C5-B4-A4-G4-F4)
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.26 }, { freq: N.D5, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.G4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.F4, dur: 0.25, type: 'square', vol: 0.26 }, { freq: N.E4, dur: 0.25, type: 'square', vol: 0.24 },
  // Section C — rising climax Am (A4-C5-E5-A5 + chromatic Gs5→A5 + E5 sustain)
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.26 },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28 }, { freq: N.A5, dur: 0.25, type: 'square', vol: 0.32 },
  { freq: N.Gs5, dur: 0.125, type: 'square', vol: 0.28 }, { freq: N.A5, dur: 0.25, type: 'square', vol: 0.32 },
  { freq: N.E5, dur: 0.25, type: 'square', vol: 0.28 }, { freq: 0, dur: 0.125 },
  // Section D — final frantic burst (A4-E5 ostinato + sustained A4 final hit)
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.26 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28 },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.26 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28 },
  { freq: N.A4, dur: 0.5, type: 'square', vol: 0.34 }, { freq: 0, dur: 0.25 },
  // Section E — desenvolvimento modal (C5-E5-G5 + descend) [NOVO — 0809-47]
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.26 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28 },
  { freq: N.G5, dur: 0.25, type: 'square', vol: 0.30 },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.26 }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.28 }, { freq: 0, dur: 0.125 },
  // Section F — variação ostinato com Fs4 [NOVO — 0809-47]
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.26 }, { freq: N.E4, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.26 }, { freq: N.Fs4, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.28 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.26 },
  { freq: N.A5, dur: 0.25, type: 'square', vol: 0.32 }, { freq: 0, dur: 0.125 },
  // Section G — descida cromática D5-C5-B4 [NOVO — 0809-47]
  { freq: N.D5, dur: 0.125, type: 'square', vol: 0.26 }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.B4, dur: 0.25, type: 'square', vol: 0.22 },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.E4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.28 }, { freq: 0, dur: 0.25 },
  // Section H — arpejo Am ascendente + coda [NOVO — 0809-47]
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.26 },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28 }, { freq: N.A5, dur: 0.375, type: 'square', vol: 0.34 },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.26 }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.A4, dur: 0.5, type: 'square', vol: 0.32 },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.28 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.30 },
  { freq: N.A5, dur: 1.5, type: 'square', vol: 0.36 },
  { freq: N.E5, dur: 0.5, type: 'square', vol: 0.30 },
  { freq: N.A4, dur: 2.0, type: 'square', vol: 0.34 },
];
// Camadas extras do BOSS (Engine C) — preenchem o som que antes era só melody+bass.
const BOSS_CHORDS: Note[] = [
  // Power chords Am-G-Am-F, sustentados por 0.5s cada (8 pares)
  { freq: N.A3, dur: 0.5, type: 'sine', vol: 0.10 }, { freq: N.E4, dur: 0.5, type: 'sine', vol: 0.09 },
  { freq: N.A3, dur: 0.5, type: 'sine', vol: 0.10 }, { freq: N.E4, dur: 0.5, type: 'sine', vol: 0.09 },
  { freq: N.G3, dur: 0.5, type: 'sine', vol: 0.10 }, { freq: N.D4, dur: 0.5, type: 'sine', vol: 0.09 },
  { freq: N.G3, dur: 0.5, type: 'sine', vol: 0.10 }, { freq: N.D4, dur: 0.5, type: 'sine', vol: 0.09 },
  { freq: N.A3, dur: 0.5, type: 'sine', vol: 0.10 }, { freq: N.E4, dur: 0.5, type: 'sine', vol: 0.09 },
  { freq: N.A3, dur: 0.5, type: 'sine', vol: 0.10 }, { freq: N.E4, dur: 0.5, type: 'sine', vol: 0.09 },
  { freq: N.F3, dur: 0.5, type: 'sine', vol: 0.10 }, { freq: N.C4, dur: 0.5, type: 'sine', vol: 0.09 },
  { freq: N.F3, dur: 0.5, type: 'sine', vol: 0.10 }, { freq: N.C4, dur: 0.5, type: 'sine', vol: 0.09 },
];
const BOSS_COUNTER: Note[] = [
  // Arpejos rápidos (16ths) — 24 notas equiparando com tunnel counter.
  // Frase 1 — arpejo Am subindo (A4-C5-E5-A5-E5-C5)
  { freq: N.A4, dur: 0.125, type: 'sawtooth', vol: 0.10 },
  { freq: N.C5, dur: 0.125, type: 'sawtooth', vol: 0.11 },
  { freq: N.E5, dur: 0.125, type: 'sawtooth', vol: 0.11 },
  { freq: N.A5, dur: 0.125, type: 'sawtooth', vol: 0.12 },
  { freq: N.E5, dur: 0.125, type: 'sawtooth', vol: 0.10 },
  { freq: N.C5, dur: 0.125, type: 'sawtooth', vol: 0.10 },
  // Frase 2 — arpejo G (G4-B4-D5-G5-D5-B4)
  { freq: N.G4, dur: 0.125, type: 'sawtooth', vol: 0.10 },
  { freq: N.B4, dur: 0.125, type: 'sawtooth', vol: 0.11 },
  { freq: N.D5, dur: 0.125, type: 'sawtooth', vol: 0.11 },
  { freq: N.G5, dur: 0.125, type: 'sawtooth', vol: 0.12 },
  { freq: N.D5, dur: 0.125, type: 'sawtooth', vol: 0.10 },
  { freq: N.B4, dur: 0.125, type: 'sawtooth', vol: 0.10 },
  // Frase 3 — arpejo F (F4-A4-C5-F5-C5-A4)
  { freq: N.F4, dur: 0.125, type: 'sawtooth', vol: 0.10 },
  { freq: N.A4, dur: 0.125, type: 'sawtooth', vol: 0.11 },
  { freq: N.C5, dur: 0.125, type: 'sawtooth', vol: 0.11 },
  { freq: N.F5, dur: 0.125, type: 'sawtooth', vol: 0.12 },
  { freq: N.C5, dur: 0.125, type: 'sawtooth', vol: 0.10 },
  { freq: N.A4, dur: 0.125, type: 'sawtooth', vol: 0.10 },
  // Frase 4 — clímax Am (A4-E5-A5-E5-A4 + sustain)
  { freq: N.A4, dur: 0.125, type: 'sawtooth', vol: 0.11 },
  { freq: N.E5, dur: 0.125, type: 'sawtooth', vol: 0.12 },
  { freq: N.A5, dur: 0.25, type: 'sawtooth', vol: 0.13 },
  { freq: N.E5, dur: 0.125, type: 'sawtooth', vol: 0.11 },
  { freq: N.A4, dur: 0.125, type: 'sawtooth', vol: 0.10 },
  { freq: N.A4, dur: 0.5, type: 'sawtooth', vol: 0.09 },
];
const BOSS_PERC: Note[] = [
  // 2 compassos: double kick + snare, 16 eventos
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.18, instrument: 'kick' },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.16, instrument: 'kick' },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.12, instrument: 'snare' },
  { freq: 0, dur: 0.0625 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.18, instrument: 'kick' },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.12, instrument: 'snare' },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.18, instrument: 'kick' },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.16, instrument: 'kick' },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.12, instrument: 'snare' },
  { freq: 0, dur: 0.0625 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.18, instrument: 'kick' },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.12, instrument: 'snare' },
  { freq: 0, dur: 0.0625 },
];
const BOSS_BASS: Note[] = [
  // Driving bass ostinato (Task 9.6-1+2) — A1 pedal + E1 alternation, then C2-D2-E2
  // tension → A1 resolve. Low octaves (A1/E1/C2/D2/E2) for epic RPG boss feel.
  { freq: N.A1, dur: 0.125, type: 'sawtooth', vol: 0.22 }, { freq: N.A1, dur: 0.125, type: 'sawtooth', vol: 0.20 },
  { freq: N.E1, dur: 0.125, type: 'sawtooth', vol: 0.20 }, { freq: N.A1, dur: 0.125, type: 'sawtooth', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sawtooth', vol: 0.22 }, { freq: N.A1, dur: 0.125, type: 'sawtooth', vol: 0.20 },
  { freq: N.E1, dur: 0.125, type: 'sawtooth', vol: 0.20 }, { freq: N.A1, dur: 0.125, type: 'sawtooth', vol: 0.22 },
  { freq: N.C2, dur: 0.125, type: 'sawtooth', vol: 0.22 }, { freq: N.D2, dur: 0.125, type: 'sawtooth', vol: 0.22 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.24 }, { freq: N.A1, dur: 0.25, type: 'sawtooth', vol: 0.26 },
];

// ===== TUNNEL — A menor, combo/sequência (rajadas de colcheias) =====
const TUNNEL_MELODY: Note[] = [
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.A5, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.A5, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.A4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: 0, dur: 0.125 },
  { freq: N.G4, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.D5, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.G5, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.D5, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.G4, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.D5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.G5, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.D5, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.B4, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.G4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: 0, dur: 0.125 },
  { freq: N.F4, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.A4, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.F5, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.A4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.F4, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.F5, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.F4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: 0, dur: 0.125 },
  { freq: N.E4, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.G4, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.B4, dur: 0.125, type: 'square', vol: 0.2 }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.2 },
  { freq: N.B4, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.G4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.E4, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.22 },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.24 }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.24 },
  { freq: N.G4, dur: 0.125, type: 'square', vol: 0.22 }, { freq: N.A4, dur: 0.125, type: 'square', vol: 0.26 },
  { freq: 0, dur: 0.25 },
];
const TUNNEL_BASS: Note[] = [
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.15 },
];
// Camadas extras do TUNNEL (Engine C) — preenchem o som que antes era só melody+bass.
const TUNNEL_CHORDS: Note[] = [
  // Progressão Am-G-F-E, 1s por acorde (4 acordes = 4s)
  { freq: N.A3, dur: 1.0, type: 'sine', vol: 0.09 }, { freq: N.E4, dur: 1.0, type: 'sine', vol: 0.08 },
  { freq: N.G3, dur: 1.0, type: 'sine', vol: 0.09 }, { freq: N.D4, dur: 1.0, type: 'sine', vol: 0.08 },
  { freq: N.F3, dur: 1.0, type: 'sine', vol: 0.09 }, { freq: N.C4, dur: 1.0, type: 'sine', vol: 0.08 },
  { freq: N.E3, dur: 1.0, type: 'sine', vol: 0.09 }, { freq: N.B3, dur: 1.0, type: 'sine', vol: 0.08 },
];
const TUNNEL_COUNTER: Note[] = [
  // Harpa (triangle) — arpejos densos, 24 notas
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.A5, dur: 0.125, type: 'triangle', vol: 0.15 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.11 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.A5, dur: 0.125, type: 'triangle', vol: 0.15 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.11 },
  { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.G5, dur: 0.125, type: 'triangle', vol: 0.15 },
  { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.B4, dur: 0.125, type: 'triangle', vol: 0.11 },
  { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.G5, dur: 0.125, type: 'triangle', vol: 0.15 },
  { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.B4, dur: 0.125, type: 'triangle', vol: 0.11 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.F5, dur: 0.125, type: 'triangle', vol: 0.15 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.A4, dur: 0.125, type: 'triangle', vol: 0.11 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.A5, dur: 0.125, type: 'triangle', vol: 0.17 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.13 },
  { freq: N.A5, dur: 0.25, type: 'triangle', vol: 0.17 },
  { freq: 0, dur: 0.25 },
];
const TUNNEL_PERC: Note[] = [
  // Marcha militar: kick steady + snare no contratempo, 16 eventos
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.17, instrument: 'kick' },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.11, instrument: 'snare' },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.17, instrument: 'kick' },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.11, instrument: 'snare' },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.17, instrument: 'kick' },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.11, instrument: 'snare' },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.17, instrument: 'kick' },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.11, instrument: 'snare' },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.17, instrument: 'kick' },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.11, instrument: 'snare' },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.17, instrument: 'kick' },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.11, instrument: 'snare' },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.17, instrument: 'kick' },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.11, instrument: 'snare' },
  { freq: 0, dur: 0.0625 },
];

// ===== TITLE — C# menor, atmosférico (Terraria cave) =====
const TITLE_MELODY: Note[] = [
  { freq: N.Cs4, dur: 0.75, type: 'triangle', vol: 0.18 }, { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.18 },
  { freq: N.Gs4, dur: 0.75, type: 'triangle', vol: 0.2 }, { freq: N.Cs5, dur: 0.75, type: 'triangle', vol: 0.22 },
  { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.18 }, { freq: N.Gs4, dur: 0.75, type: 'triangle', vol: 0.2 },
  { freq: N.B4, dur: 0.75, type: 'triangle', vol: 0.2 }, { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.18 },
  { freq: N.A4, dur: 0.75, type: 'triangle', vol: 0.2 }, { freq: N.Cs5, dur: 0.75, type: 'triangle', vol: 0.22 },
  { freq: N.E5, dur: 0.75, type: 'triangle', vol: 0.22 }, { freq: N.Cs5, dur: 0.75, type: 'triangle', vol: 0.2 },
  { freq: N.B4, dur: 0.75, type: 'triangle', vol: 0.2 }, { freq: N.Gs4, dur: 0.75, type: 'triangle', vol: 0.2 },
  { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.18 }, { freq: N.Cs4, dur: 1.5, type: 'triangle', vol: 0.2 },
  { freq: N.Gs4, dur: 1.0, type: 'triangle', vol: 0.22 }, { freq: N.B4, dur: 1.0, type: 'triangle', vol: 0.22 },
  { freq: N.Cs5, dur: 1.0, type: 'triangle', vol: 0.25 }, { freq: N.E5, dur: 2.0, type: 'triangle', vol: 0.25 },
  { freq: N.Cs5, dur: 1.0, type: 'triangle', vol: 0.22 }, { freq: N.B4, dur: 1.0, type: 'triangle', vol: 0.2 },
  { freq: N.Gs4, dur: 2.0, type: 'triangle', vol: 0.2 }, { freq: 0, dur: 1.0 },
];
const TITLE_BASS: Note[] = [
  { freq: N.Cs2, dur: 3.0, type: 'sine', vol: 0.15 }, { freq: N.Gs2, dur: 3.0, type: 'sine', vol: 0.12 },
  { freq: N.A2, dur: 3.0, type: 'sine', vol: 0.15 }, { freq: N.E2, dur: 3.0, type: 'sine', vol: 0.12 },
];

// ===== VICTORY — fanfarra curta de vitória em batalha (C maior, ascendente) =====
// Tocada como stinger de ~1.5s quando o inimigo morre (antes de retomar/desligar o BGM)
export const VICTORY_FANFARE: Note[] = [
  { freq: N.C5, dur: 0.12, type: 'square', vol: 0.18 },
  { freq: N.E5, dur: 0.12, type: 'square', vol: 0.18 },
  { freq: N.G5, dur: 0.12, type: 'square', vol: 0.2 },
  { freq: N.C6, dur: 0.25, type: 'square', vol: 0.22 },
  { freq: N.G5, dur: 0.12, type: 'square', vol: 0.18 },
  { freq: N.C6, dur: 0.5, type: 'square', vol: 0.24 },
];

// ===== DEATH — A menor, lento e melancólico (para modais de morte) =====
// Tocado quando o modal de morte aparece (combate ou velhice).
const DEATH_MELODY: Note[] = [
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.18 }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.16 },
  { freq: N.F4, dur: 0.75, type: 'triangle', vol: 0.18 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.16 },
  { freq: N.D4, dur: 1.25, type: 'triangle', vol: 0.2 }, { freq: 0, dur: 0.5 },
  { freq: N.C4, dur: 1.0, type: 'triangle', vol: 0.18 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.16 },
  { freq: N.A3, dur: 1.5, type: 'triangle', vol: 0.2 }, { freq: 0, dur: 1.0 },
  { freq: N.A4, dur: 0.75, type: 'triangle', vol: 0.16 }, { freq: N.C5, dur: 0.75, type: 'triangle', vol: 0.18 },
  { freq: N.B4, dur: 1.0, type: 'triangle', vol: 0.16 }, { freq: N.A4, dur: 1.5, type: 'triangle', vol: 0.2 },
  { freq: 0, dur: 1.0 },
];
const DEATH_BASS: Note[] = [
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.12 }, { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.1 },
  { freq: N.E2, dur: 2.0, type: 'sine', vol: 0.12 }, { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.1 },
];

// ===== LIST-0609-BATCH3: ELEMENTAL BOSS — derivado do BOSS mas com instrumentação mais suave =====
// Diferenças vs BOSS original:
//   - Melodia em `triangle` (em vez de `square`) — som mais macio, menos agressivo
//   - Bass em `sine` (em vez de `sawtooth`) — drone grave suave (em vez de tambor percussivo)
//   - Chords em `sine` (pad quente, sustentado — em vez de power chords rítmicos)
//   - Contramelodia em `triangle` (cordas suaves — em vez de sawtooth agressivo)
//   - Sem percussão (em vez de double kick + snare) — ambiente, sem ataque
// Mantém a mesma estrutura melódica/harmônica do BOSS (riff Am-G-F) para que seja
// reconhecível como "boss", mas com caráter mais atmosférico/épico, menos brutal.
// Usado nas 6ªs batalhas de rotas elementais (boss elemental forçado).
// ===== ELEMENTAL BOSS — frenética mas com intervalos harmônicos (0809-65 + 0809-68B) =====
// Task 0809-68B: melodia agora em BRASS (fatsawtooth + filtro lowpass, som de trompa).
// Chords em ÓRGÃO (fatsine sustentado, gravitas atmosférica). Mantém semicolcheias frenéticas.
// Engine A: instrument 'brass' / 'organ'. Engine C: usa type 'triangle' / 'sine' (fallback).
const ELEMENTAL_BOSS_MELODY: Note[] = [
  // Seção A — ostinato frenético Am (A4-C5-E5-A5-E5-C5-A4) — 6s
  { freq: N.A4, dur: 0.125, type: 'triangle', vol: 0.24, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.22, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.26, instrument: 'brass' }, { freq: N.A5, dur: 0.25, type: 'triangle', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.24, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.22, instrument: 'brass' },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'brass' }, { freq: 0, dur: 0.125 },
  // Repete com variação (Gs4 leading tone)
  { freq: N.A4, dur: 0.125, type: 'triangle', vol: 0.24, instrument: 'brass' }, { freq: N.Gs4, dur: 0.125, type: 'triangle', vol: 0.22, instrument: 'brass' },
  { freq: N.A4, dur: 0.125, type: 'triangle', vol: 0.26, instrument: 'brass' }, { freq: N.C5, dur: 0.25, type: 'triangle', vol: 0.28, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.26, instrument: 'brass' }, { freq: N.A5, dur: 0.25, type: 'triangle', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.25, type: 'triangle', vol: 0.28, instrument: 'brass' }, { freq: 0, dur: 0.125 },
  // Seção B — descida cromática urgente (E5→A4 via D5-C5-B4-A4) — 6s
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.28, instrument: 'brass' }, { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.26, instrument: 'brass' },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.24, instrument: 'brass' }, { freq: N.B4, dur: 0.125, type: 'triangle', vol: 0.22, instrument: 'brass' },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.28, instrument: 'brass' }, { freq: 0, dur: 0.125 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.26, instrument: 'brass' }, { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.24, instrument: 'brass' },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.22, instrument: 'brass' }, { freq: N.B4, dur: 0.125, type: 'triangle', vol: 0.20, instrument: 'brass' },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.26, instrument: 'brass' }, { freq: N.Gs4, dur: 0.125, type: 'triangle', vol: 0.22, instrument: 'brass' },
  { freq: N.A4, dur: 0.125, type: 'triangle', vol: 0.26, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.28, instrument: 'brass' },
  { freq: N.E5, dur: 0.25, type: 'triangle', vol: 0.30, instrument: 'brass' }, { freq: 0, dur: 0.125 },
  // Seção C — clímax: arpejo Am ascendente rápido + sustentação — 6s
  { freq: N.A4, dur: 0.125, type: 'triangle', vol: 0.26, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.28, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.30, instrument: 'brass' }, { freq: N.A5, dur: 0.375, type: 'triangle', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.26, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.24, instrument: 'brass' },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'brass' },
  { freq: N.A4, dur: 0.125, type: 'triangle', vol: 0.26, instrument: 'brass' }, { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.28, instrument: 'brass' },
  { freq: N.A5, dur: 0.25, type: 'triangle', vol: 0.30, instrument: 'brass' }, { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.28, instrument: 'brass' },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.24, instrument: 'brass' }, { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.28, instrument: 'brass' },
  // Seção D — coda: hit final + sustain dramático — 6s
  { freq: N.A4, dur: 0.125, type: 'triangle', vol: 0.28, instrument: 'brass' }, { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.30, instrument: 'brass' },
  { freq: N.A5, dur: 1.0, type: 'triangle', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.30, instrument: 'brass' },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.26, instrument: 'brass' },
  { freq: N.A4, dur: 1.5, type: 'triangle', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.28, instrument: 'brass' },
  { freq: N.A4, dur: 2.0, type: 'triangle', vol: 0.30, instrument: 'brass' },
];
const ELEMENTAL_BOSS_BASS: Note[] = [
  // Bass urgente — ostinato em semicolcheias (0.125s) alternando A1-E1 (drone frenético)
  // Seção A — ostinato A1-E1 (6s)
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.D2, dur: 0.125, type: 'sine', vol: 0.24 },
  { freq: N.E2, dur: 0.125, type: 'sine', vol: 0.26 }, { freq: N.A1, dur: 0.25, type: 'sine', vol: 0.28 },
  // Repete
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.D2, dur: 0.125, type: 'sine', vol: 0.24 },
  { freq: N.E2, dur: 0.125, type: 'sine', vol: 0.26 }, { freq: N.A1, dur: 0.25, type: 'sine', vol: 0.28 },
  // Seção B — variação F1-C2 (6s)
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.G1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 },
  { freq: N.B1, dur: 0.125, type: 'sine', vol: 0.26 }, { freq: N.E1, dur: 0.25, type: 'sine', vol: 0.28 },
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.G1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 },
  { freq: N.B1, dur: 0.125, type: 'sine', vol: 0.26 }, { freq: N.E1, dur: 0.25, type: 'sine', vol: 0.28 },
  // Seção C — resolução Am-Em-Am (pedais + sustain final) (6s)
  { freq: N.A1, dur: 0.25, type: 'sine', vol: 0.26 }, { freq: N.E1, dur: 0.25, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.25, type: 'sine', vol: 0.26 }, { freq: N.E1, dur: 0.25, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.25, type: 'sine', vol: 0.26 }, { freq: N.E1, dur: 0.25, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.25, type: 'sine', vol: 0.26 }, { freq: N.E1, dur: 0.25, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.5, type: 'sine', vol: 0.30 }, { freq: N.E1, dur: 0.5, type: 'sine', vol: 0.26 },
  { freq: N.A1, dur: 2.0, type: 'sine', vol: 0.34 },
];

const ELEMENTAL_BOSS_CHORDS: Note[] = [
  // Pad de ÓRGÃO polifônico — 6 acordes × 4s = 24s total (Engine A: Tone.js polifonia)
  // Task 0809-68B: instrument 'organ' (fatsine 3 osc detuned) — gravitas atmosférica.
  // overlap=true faz as notas tocarem simultaneamente (acorde real), sem avançar o tempo.
  // Am (4s)
  { freq: N.A3, dur: 4.0, type: 'sine', vol: 0.09, instrument: 'organ' },
  { freq: N.C4, dur: 4.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'organ' },
  { freq: N.E4, dur: 4.0, type: 'sine', vol: 0.06, overlap: true, instrument: 'organ' },
  // F (4s)
  { freq: N.F3, dur: 4.0, type: 'sine', vol: 0.09, instrument: 'organ' },
  { freq: N.A3, dur: 4.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'organ' },
  { freq: N.C4, dur: 4.0, type: 'sine', vol: 0.06, overlap: true, instrument: 'organ' },
  // G (4s)
  { freq: N.G3, dur: 4.0, type: 'sine', vol: 0.09, instrument: 'organ' },
  { freq: N.B3, dur: 4.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'organ' },
  { freq: N.D4, dur: 4.0, type: 'sine', vol: 0.06, overlap: true, instrument: 'organ' },
  // Am (4s)
  { freq: N.A3, dur: 4.0, type: 'sine', vol: 0.09, instrument: 'organ' },
  { freq: N.C4, dur: 4.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'organ' },
  { freq: N.E4, dur: 4.0, type: 'sine', vol: 0.06, overlap: true, instrument: 'organ' },
  // Em (4s)
  { freq: N.E3, dur: 4.0, type: 'sine', vol: 0.09, instrument: 'organ' },
  { freq: N.G3, dur: 4.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'organ' },
  { freq: N.B3, dur: 4.0, type: 'sine', vol: 0.06, overlap: true, instrument: 'organ' },
  // Am final (4s)
  { freq: N.A3, dur: 4.0, type: 'sine', vol: 0.09, instrument: 'organ' },
  { freq: N.C4, dur: 4.0, type: 'sine', vol: 0.07, overlap: true, instrument: 'organ' },
  { freq: N.E4, dur: 4.0, type: 'sine', vol: 0.06, overlap: true, instrument: 'organ' },
];

const ELEMENTAL_BOSS_COUNTER: Note[] = [
  // Contramelodia com intervalos harmônicos (terças e quintas), 24s total
  // Seção A — eco em terças (8s)
  { freq: N.C5, dur: 2.0, type: 'triangle', vol: 0.10 },
  { freq: N.E5, dur: 2.0, type: 'triangle', vol: 0.10 },
  { freq: N.A5, dur: 2.0, type: 'triangle', vol: 0.12 },
  { freq: N.E5, dur: 2.0, type: 'triangle', vol: 0.10 },
  // Seção B — intervalos descendentes (8s)
  { freq: N.A5, dur: 2.0, type: 'triangle', vol: 0.12 },
  { freq: N.E5, dur: 2.0, type: 'triangle', vol: 0.10 },
  { freq: N.D5, dur: 2.0, type: 'triangle', vol: 0.10 },
  { freq: N.B4, dur: 2.0, type: 'triangle', vol: 0.09 },
  // Seção C — resolução (8s)
  { freq: N.C5, dur: 2.0, type: 'triangle', vol: 0.10 },
  { freq: N.E5, dur: 2.0, type: 'triangle', vol: 0.11 },
  { freq: N.A5, dur: 2.0, type: 'triangle', vol: 0.13 },
  { freq: N.E5, dur: 2.0, type: 'triangle', vol: 0.11 },
];

export type TrackName = 'ranch_summer' | 'ranch_summer_night' | 'ranch_summer_rain'
  | 'ranch_autumn' | 'ranch_autumn_night' | 'ranch_autumn_rain'
  | 'ranch_winter' | 'ranch_winter_night' | 'ranch_winter_rain'
  | 'ranch_spring' | 'ranch_spring_night' | 'ranch_spring_rain'
  | 'battle' | 'boss' | 'tunnel' | 'title' | 'death' | 'elemental_boss';

// ===== Camadas extras (remaster) =====
// Acordes de acompanhamento (polyphonic), contramelodia e percussão.
// Mantêm as mesmas temáticas das melodias originais, mas com novos instrumentos/camadas.

// RANCH — acordes C-G-Am-F (I-V-vi-IV), contramelodia em triangle suave, percussão leve
const RANCH_CHORDS: Note[] = [
  { freq: N.C4, dur: 2.0, type: 'sine', vol: 0.08, instrument: 'sine' },
  { freq: N.E4, dur: 2.0, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: N.G4, dur: 2.0, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: N.A3, dur: 2.0, type: 'sine', vol: 0.08, instrument: 'sine' },
  { freq: N.C4, dur: 2.0, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: N.E4, dur: 2.0, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: N.F3, dur: 2.0, type: 'sine', vol: 0.08, instrument: 'sine' },
  { freq: N.A3, dur: 2.0, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: N.C4, dur: 2.0, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: N.G3, dur: 2.0, type: 'sine', vol: 0.08, instrument: 'sine' },
  { freq: N.B3, dur: 2.0, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: N.D4, dur: 2.0, type: 'sine', vol: 0.06, instrument: 'sine' },
];
const RANCH_COUNTER: Note[] = [
  { freq: 0, dur: 4.0 },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.12, instrument: 'triangle' },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.1, instrument: 'triangle' },
  { freq: 0, dur: 3.0 },
  { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.12, instrument: 'triangle' },
  { freq: N.G5, dur: 0.5, type: 'triangle', vol: 0.1, instrument: 'triangle' },
  { freq: 0, dur: 3.0 },
];
const RANCH_PERC: Note[] = [
  { freq: 80, dur: 0.15, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: 0, dur: 0.5 }, { freq: 0, dur: 0.5 }, { freq: 0, dur: 0.5 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.03, instrument: 'square' },
  { freq: 0, dur: 0.5 }, { freq: 0, dur: 0.5 },
  { freq: 80, dur: 0.15, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: 0, dur: 0.5 }, { freq: 0, dur: 0.5 }, { freq: 0, dur: 0.5 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.03, instrument: 'square' },
  { freq: 0, dur: 0.5 }, { freq: 0, dur: 0.5 },
];

// BATTLE — acordes Am-G-F-E (i-VII-VI-V), contramelodia agressiva, percussão rápida
const BATTLE_CHORDS: Note[] = [
  { freq: N.A3, dur: 1.0, type: 'sawtooth', vol: 0.06, instrument: 'sawtooth' },
  { freq: N.E4, dur: 1.0, type: 'sawtooth', vol: 0.05, instrument: 'sawtooth' },
  { freq: N.G3, dur: 1.0, type: 'sawtooth', vol: 0.06, instrument: 'sawtooth' },
  { freq: N.D4, dur: 1.0, type: 'sawtooth', vol: 0.05, instrument: 'sawtooth' },
  { freq: N.F3, dur: 1.0, type: 'sawtooth', vol: 0.06, instrument: 'sawtooth' },
  { freq: N.A3, dur: 1.0, type: 'sawtooth', vol: 0.05, instrument: 'sawtooth' },
  { freq: N.E3, dur: 1.0, type: 'sawtooth', vol: 0.06, instrument: 'sawtooth' },
  { freq: N.B3, dur: 1.0, type: 'sawtooth', vol: 0.05, instrument: 'sawtooth' },
];
const BATTLE_PERC: Note[] = [
  { freq: 60, dur: 0.1, type: 'sine', vol: 0.1, instrument: 'sine' },
  { freq: 0, dur: 0.25 },
  { freq: 250, dur: 0.04, type: 'square', vol: 0.05, instrument: 'square' },
  { freq: 0, dur: 0.25 },
  { freq: 60, dur: 0.1, type: 'sine', vol: 0.1, instrument: 'sine' },
  { freq: 0, dur: 0.25 },
  { freq: 250, dur: 0.04, type: 'square', vol: 0.05, instrument: 'square' },
  { freq: 0, dur: 0.25 },
];

// BOSS_PERC e TUNNEL_COUNTER densificados foram definidos acima (linhas ~211, ~283)
// junto com BOSS_CHORDS, BOSS_COUNTER, TUNNEL_CHORDS, TUNNEL_PERC.
// As versões parcas originais foram removidas para evitar duplicação de declaração.

// TITLE — acordes C#m-A-E-G#m, contramelodia atmosférica
const TITLE_CHORDS: Note[] = [
  { freq: N.Cs3, dur: 3.0, type: 'sine', vol: 0.07, instrument: 'sine' },
  { freq: N.E3, dur: 3.0, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: N.Gs3, dur: 3.0, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: N.A2, dur: 3.0, type: 'sine', vol: 0.07, instrument: 'sine' },
  { freq: N.Cs3, dur: 3.0, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: N.E3, dur: 3.0, type: 'sine', vol: 0.06, instrument: 'sine' },
  { freq: N.E2, dur: 3.0, type: 'sine', vol: 0.07, instrument: 'sine' },
  { freq: N.Gs2, dur: 3.0, type: 'sine', vol: 0.06, instrument: 'sine' },
];

// DEATH — acordes Am-F-E-Am, contramelodia descendente triste
const DEATH_CHORDS: Note[] = [
  { freq: N.A3, dur: 2.0, type: 'sine', vol: 0.07, instrument: 'sine' },
  { freq: N.C4, dur: 2.0, type: 'sine', vol: 0.05, instrument: 'sine' },
  { freq: N.E4, dur: 2.0, type: 'sine', vol: 0.05, instrument: 'sine' },
  { freq: N.F3, dur: 2.0, type: 'sine', vol: 0.07, instrument: 'sine' },
  { freq: N.A3, dur: 2.0, type: 'sine', vol: 0.05, instrument: 'sine' },
  { freq: N.C4, dur: 2.0, type: 'sine', vol: 0.05, instrument: 'sine' },
  { freq: N.E3, dur: 2.0, type: 'sine', vol: 0.07, instrument: 'sine' },
  { freq: N.Gs3, dur: 2.0, type: 'sine', vol: 0.05, instrument: 'sine' },
  { freq: N.B3, dur: 2.0, type: 'sine', vol: 0.05, instrument: 'sine' },
  { freq: N.A3, dur: 2.0, type: 'sine', vol: 0.07, instrument: 'sine' },
  { freq: N.C4, dur: 2.0, type: 'sine', vol: 0.05, instrument: 'sine' },
  { freq: N.E4, dur: 2.0, type: 'sine', vol: 0.05, instrument: 'sine' },
];

// TITLE_COUNTER — contramelodia suave para a tela de título (triangle, tonalidade maior)
const TITLE_COUNTER: Note[] = [
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.10 },
  { freq: N.D5, dur: 0.5, type: 'triangle', vol: 0.08 },
  { freq: N.C5, dur: 1.5, type: 'triangle', vol: 0.10 },
  { freq: N.G4, dur: 1.0, type: 'triangle', vol: 0.08 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.08 },
  { freq: N.C5, dur: 1.5, type: 'triangle', vol: 0.10 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.08 },
  { freq: N.G5, dur: 2.0, type: 'triangle', vol: 0.10 },
  { freq: N.F5, dur: 1.0, type: 'triangle', vol: 0.08 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.08 },
  { freq: N.D5, dur: 1.5, type: 'triangle', vol: 0.10 },
  { freq: N.C5, dur: 2.0, type: 'triangle', vol: 0.10 },
  { freq: N.G4, dur: 1.0, type: 'triangle', vol: 0.08 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.08 },
  { freq: N.D5, dur: 0.5, type: 'triangle', vol: 0.08 },
  { freq: N.C5, dur: 5.0, type: 'triangle', vol: 0.10 },
];

// DEATH_COUNTER — contramelodia sombria para a tela de morte (triangle, tonalidade menor)
const DEATH_COUNTER: Note[] = [
  { freq: N.A4, dur: 2.0, type: 'triangle', vol: 0.08 },
  { freq: N.G4, dur: 2.0, type: 'triangle', vol: 0.06 },
  { freq: N.F4, dur: 2.0, type: 'triangle', vol: 0.06 },
  { freq: N.E4, dur: 2.0, type: 'triangle', vol: 0.08 },
  { freq: N.D4, dur: 2.0, type: 'triangle', vol: 0.06 },
  { freq: N.C4, dur: 2.0, type: 'triangle', vol: 0.06 },
  { freq: N.B3, dur: 2.0, type: 'triangle', vol: 0.08 },
  { freq: N.A3, dur: 2.0, type: 'triangle', vol: 0.06 },
];

// Helper: repete um array de notas N vezes para estender a duração.
// Usado para padronizar durações de tracks (boss=24s, tunnel=16s, etc.).
// Cada camada (melody/bass/chords/counter/perc) é repetida independentemente
// para atingir a duração alvo — o engine faz loop de cada uma em sincronia.
const rep = (arr: Note[], n: number): Note[] => {
  const out: Note[] = [];
  for (let i = 0; i < n; i++) out.push(...arr);
  return out;
};

export const TRACKS: Record<TrackName, { melody: Note[]; bass: Note[] } & TrackLayers> = {
  ranch_summer: { melody: RANCH_MELODY, bass: RANCH_BASS, chords: RANCH_CHORDS, counterMelody: RANCH_COUNTER, percussion: RANCH_PERC },
  ranch_summer_night: { melody: RANCH_NIGHT_MELODY, bass: RANCH_NIGHT_BASS, chords: RANCH_NIGHT_CHORDS, counterMelody: RANCH_NIGHT_COUNTER },
  ranch_summer_rain: { melody: RANCH_RAIN_MELODY, bass: RANCH_RAIN_BASS, chords: RANCH_RAIN_CHORDS, counterMelody: RANCH_RAIN_COUNTER },
  // --- Seasonal ranch tracks (Task 0809-20) ---
  ranch_autumn: { melody: RANCH_AUTUMN_MELODY, bass: RANCH_AUTUMN_BASS, chords: RANCH_AUTUMN_CHORDS, counterMelody: RANCH_AUTUMN_COUNTER },
  ranch_autumn_night: { melody: RANCH_AUTUMN_NIGHT_MELODY, bass: RANCH_AUTUMN_NIGHT_BASS, chords: RANCH_AUTUMN_NIGHT_CHORDS, counterMelody: RANCH_AUTUMN_NIGHT_COUNTER },
  ranch_autumn_rain: { melody: RANCH_AUTUMN_RAIN_MELODY, bass: RANCH_AUTUMN_RAIN_BASS, chords: RANCH_AUTUMN_RAIN_CHORDS, counterMelody: RANCH_AUTUMN_RAIN_COUNTER },
  ranch_winter: { melody: RANCH_WINTER_MELODY, bass: RANCH_WINTER_BASS, chords: RANCH_WINTER_CHORDS, counterMelody: RANCH_WINTER_COUNTER },
  ranch_winter_night: { melody: RANCH_WINTER_NIGHT_MELODY, bass: RANCH_WINTER_NIGHT_BASS, chords: RANCH_WINTER_NIGHT_CHORDS, counterMelody: RANCH_WINTER_NIGHT_COUNTER },
  ranch_winter_rain: { melody: RANCH_WINTER_RAIN_MELODY, bass: RANCH_WINTER_RAIN_BASS, chords: RANCH_WINTER_RAIN_CHORDS, counterMelody: RANCH_WINTER_RAIN_COUNTER },
  ranch_spring: { melody: RANCH_SPRING_MELODY, bass: RANCH_SPRING_BASS, chords: RANCH_SPRING_CHORDS, counterMelody: RANCH_SPRING_COUNTER },
  ranch_spring_night: { melody: RANCH_SPRING_NIGHT_MELODY, bass: RANCH_SPRING_NIGHT_BASS, chords: RANCH_SPRING_NIGHT_CHORDS, counterMelody: RANCH_SPRING_NIGHT_COUNTER },
  ranch_spring_rain: { melody: RANCH_SPRING_RAIN_MELODY, bass: RANCH_SPRING_RAIN_BASS, chords: RANCH_SPRING_RAIN_CHORDS, counterMelody: RANCH_SPRING_RAIN_COUNTER },
  // Padronizado: boss=24s, tunnel=16s, death=16s, elemental_boss=24s (0809-46)
  // rep() estende arrays curtos ao alvo; .slice() corta arrays longos ao alvo.
  battle: { melody: BATTLE_MELODY, bass: BATTLE_BASS, chords: BATTLE_CHORDS, percussion: BATTLE_PERC },
  boss: { melody: BOSS_MELODY, bass: rep(BOSS_BASS, 15), chords: rep(BOSS_CHORDS, 3), counterMelody: rep(BOSS_COUNTER, 7), percussion: rep(BOSS_PERC, 22) },
  tunnel: { melody: TUNNEL_MELODY, bass: rep(TUNNEL_BASS, 16), chords: rep(TUNNEL_CHORDS, 2), counterMelody: rep(TUNNEL_COUNTER, 5), percussion: rep(TUNNEL_PERC, 9) },
  title: { melody: TITLE_MELODY, bass: TITLE_BASS, chords: TITLE_CHORDS, counterMelody: TITLE_COUNTER },
  death: { melody: DEATH_MELODY, bass: rep(DEATH_BASS, 2), chords: DEATH_CHORDS.slice(0, 8), counterMelody: DEATH_COUNTER },
  elemental_boss: { melody: ELEMENTAL_BOSS_MELODY, bass: ELEMENTAL_BOSS_BASS, chords: ELEMENTAL_BOSS_CHORDS.slice(0, 8), counterMelody: ELEMENTAL_BOSS_COUNTER },
};

// ╔══════════════════════════════════════════════════════════╗
// ║  TRACKS REMASTER (Engine A / Tone.js)                      ║
// ║  Composições RECREADAS do zero com 4 instrumentos por      ║
// ║  trilha, aproveitando FMSynth (piano/brass), AMSynth       ║
// ║  (strings/pad), PluckSynth (harpa/violão), MonoSynth       ║
// ║  (baixo) e MembraneSynth/NoiseSynth (percussão).           ║
// ║  Roteamento por type: triangle→piano, square→brass,        ║
// ║  sawtooth→strings, sine→pad.                               ║
// ╚══════════════════════════════════════════════════════════╝

// ===== RANCH REMASTER — C maior, alegre e sereno, piano + baixo + pad suave =====
// Removido: sawtooth (era o som irritante), percussão chiada, notas rápidas.
// Agora: melodias longas e relaxantes, acordes como pad suave, sem contramelodia aguda.
const RM_RANCH_MELODY: Note[] = [
  // Frase A — tema principal (notas longas, relaxantes)
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.24 }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.24 },
  { freq: N.C5, dur: 1.0, type: 'triangle', vol: 0.28 }, { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.G4, dur: 1.0, type: 'triangle', vol: 0.24 },
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.20 }, { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.20 },
  { freq: N.C4, dur: 1.5, type: 'triangle', vol: 0.26 }, { freq: 0, dur: 0.5 },
  // Frase B — resposta (subindo suavemente)
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.B4, dur: 1.0, type: 'triangle', vol: 0.24 }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.24 },
  { freq: N.D5, dur: 1.0, type: 'triangle', vol: 0.26 }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.G4, dur: 1.5, type: 'triangle', vol: 0.24 },
  { freq: 0, dur: 0.5 },
  // Frase C — variação (descendo calmamente)
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.F4, dur: 1.0, type: 'triangle', vol: 0.24 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.20 },
  { freq: N.D4, dur: 1.0, type: 'triangle', vol: 0.22 }, { freq: N.E4, dur: 2.5, type: 'triangle', vol: 0.26 },
  // Frase D — desenvolvimento temático (registro agudo, terças ascendentes) [NOVO — 0809-47]
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.24 }, { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.26 },
  { freq: N.D5, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.F5, dur: 0.5, type: 'triangle', vol: 0.24 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.26 }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.20 }, { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.22 },
  { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.24 }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.22 }, { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.20 },
  { freq: N.E4, dur: 2.5, type: 'triangle', vol: 0.26 },
  // Frase E — reexposição do tema com variação final [NOVO — 0809-47]
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.24 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.28 }, { freq: N.D5, dur: 0.5, type: 'triangle', vol: 0.24 },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.G4, dur: 1.0, type: 'triangle', vol: 0.24 },
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.20 }, { freq: N.C4, dur: 1.5, type: 'triangle', vol: 0.26 },
  { freq: 0, dur: 0.5 },
];
const RM_RANCH_BASS: Note[] = [
  // Progressão base C-G-Am-F (8s)
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.14 },
  { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.14 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.14 },
  { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.14 },
  // Variação Dm-G (8s) — desenvolvimento harmônico [NOVO — 0809-47]
  { freq: N.D2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.D2, dur: 1.0, type: 'sine', vol: 0.14 },
  { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.14 },
  { freq: N.E2, dur: 1.0, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 1.0, type: 'sine', vol: 0.14 },
  { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.14 },
  // Resolução C-G-C (8s) — retorno à tônica [NOVO — 0809-47] (FIX 0809-68A: trim p/ 24s total)
  { freq: N.C2, dur: 1.5, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.5, type: 'sine', vol: 0.14 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.14 },
  { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 1.0, type: 'sine', vol: 0.14 },
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.16 },
];
const RM_RANCH_CHORDS: Note[] = [
  // Pad polifônico — acordes reais (3 notas simultâneas via overlap), 24s total
  // C (4s)
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.07 },
  { freq: N.E3, dur: 4.0, type: 'sine', vol: 0.06, overlap: true },
  { freq: N.G3, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
  // G (4s)
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.07 },
  { freq: N.B2, dur: 4.0, type: 'sine', vol: 0.06, overlap: true },
  { freq: N.D3, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
  // Am (4s)
  { freq: N.A2, dur: 4.0, type: 'sine', vol: 0.07 },
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.06, overlap: true },
  { freq: N.E3, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
  // F (4s)
  { freq: N.F2, dur: 4.0, type: 'sine', vol: 0.07 },
  { freq: N.A2, dur: 4.0, type: 'sine', vol: 0.06, overlap: true },
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
  // C (4s)
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.07 },
  { freq: N.E3, dur: 4.0, type: 'sine', vol: 0.06, overlap: true },
  { freq: N.G3, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
  // G (4s)
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.07 },
  { freq: N.B2, dur: 4.0, type: 'sine', vol: 0.06, overlap: true },
  { freq: N.D3, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
];
const RM_RANCH_COUNTER: Note[] = [
  // HARMONICA 0809-68A — frases curtas com pausas (24s). Volume modesto (0.10-0.13).
  // Responde ao tema principal (melodia). Progressão C-G-Am-F→C.
  // Phrase 1 — C (resposta suave em G)
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 4.0 },
  // Phrase 2 — G
  { freq: N.B4, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.D5, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.G5, dur: 1.0, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 4.0 },
  // Phrase 3 — Am
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 4.0 },
  // Phrase 4 — F → C (resolução)
  { freq: N.F4, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' }, { freq: 0, dur: 3.5 },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.13, instrument: 'harmonica' },
];
const RM_RANCH_PERC: Note[] = [
  // Percussão mínima — apenas um kick suave a cada 2 segundos
  { freq: 60, dur: 0.1, type: 'sine', vol: 0.04 },
  { freq: 0, dur: 2.0 },
  { freq: 60, dur: 0.1, type: 'sine', vol: 0.04 },
  { freq: 0, dur: 2.0 },
];

// ===== RANCH NIGHT REMASTER — A menor, sereno, piano + pad + cordas =====
const RM_RANCH_NIGHT_MELODY: Note[] = [
  // Frase A — tema principal (A menor, sereno)
  { freq: N.A3, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.22 },
  { freq: N.E4, dur: 1.0, type: 'triangle', vol: 0.24 }, { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.20 },
  { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.20 }, { freq: N.A3, dur: 1.0, type: 'triangle', vol: 0.22 },
  { freq: 0, dur: 0.5 },
  // Frase B — resposta (subindo para F maior relativo)
  { freq: N.B3, dur: 0.5, type: 'triangle', vol: 0.20 }, { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.20 },
  { freq: N.F4, dur: 1.0, type: 'triangle', vol: 0.22 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.18 }, { freq: N.A3, dur: 1.5, type: 'triangle', vol: 0.22 },
  // Frase C — desenvolvimento (registro agudo, mais expressivo) [NOVO — 0809-47]
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.22 }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.24 },
  { freq: N.G4, dur: 1.0, type: 'triangle', vol: 0.22 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.20 },
  { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.20 }, { freq: N.B3, dur: 1.0, type: 'triangle', vol: 0.22 },
  { freq: 0, dur: 0.5 },
  // Frase D — variação descendente suave [NOVO — 0809-47]
  { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.20 }, { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.20 },
  { freq: N.B3, dur: 0.5, type: 'triangle', vol: 0.18 }, { freq: N.A3, dur: 1.0, type: 'triangle', vol: 0.22 },
  { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.20 }, { freq: N.D4, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.C4, dur: 1.0, type: 'triangle', vol: 0.22 }, { freq: N.A3, dur: 2.0, type: 'triangle', vol: 0.24 },
  // Frase E — resolução final (respiração longa) [NOVO — 0809-47]
  { freq: N.A3, dur: 0.5, type: 'triangle', vol: 0.20 }, { freq: N.C4, dur: 0.5, type: 'triangle', vol: 0.20 },
  { freq: N.E4, dur: 1.0, type: 'triangle', vol: 0.24 }, { freq: N.A4, dur: 2.0, type: 'triangle', vol: 0.26 },
  { freq: N.E4, dur: 1.0, type: 'triangle', vol: 0.22 }, { freq: N.A3, dur: 2.5, type: 'triangle', vol: 0.24 },
];
const RM_RANCH_NIGHT_BASS: Note[] = [
  // Am-Em-F-Am (8s) — progressão base
  { freq: N.A1, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.E2, dur: 2.0, type: 'sine', vol: 0.14 },
  { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.A1, dur: 2.0, type: 'sine', vol: 0.14 },
  // Dm-Am-Em-Am (8s) — variação harmônica [NOVO — 0809-47]
  { freq: N.D2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.A1, dur: 2.0, type: 'sine', vol: 0.14 },
  { freq: N.E2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.A1, dur: 2.0, type: 'sine', vol: 0.14 },
  // Resolução F-C-Am (8s) — retorno à tônica [NOVO — 0809-47]
  { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.14 },
  { freq: N.A1, dur: 2.0, type: 'sine', vol: 0.16 }, { freq: N.E2, dur: 2.0, type: 'sine', vol: 0.14 },
];
const RM_RANCH_NIGHT_CHORDS: Note[] = [
  // Pad polifônico — acordes menores abertos, 24s total (6 acordes × 4s)
  // Am (4s)
  { freq: N.A2, dur: 4.0, type: 'sine', vol: 0.06 },
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
  { freq: N.E3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  // Em (4s)
  { freq: N.E2, dur: 4.0, type: 'sine', vol: 0.06 },
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
  { freq: N.B2, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  // F (4s)
  { freq: N.F2, dur: 4.0, type: 'sine', vol: 0.06 },
  { freq: N.A2, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  // C (4s)
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.06 },
  { freq: N.E3, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
  { freq: N.G3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  // Am (4s)
  { freq: N.A2, dur: 4.0, type: 'sine', vol: 0.06 },
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
  { freq: N.E3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  // Em (4s)
  { freq: N.E2, dur: 4.0, type: 'sine', vol: 0.06 },
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.05, overlap: true },
  { freq: N.B2, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
];
const RM_RANCH_NIGHT_COUNTER: Note[] = [
  // HARMONICA 0809-68A — frases longas espaçadas (24s). Noturna, A menor.
  // Volume modesto (0.10-0.12), notas longas (1.0-2.0s) com pausas.
  // Phrase 1 — Am (resposta grave)
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.C5, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.E5, dur: 1.5, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 2.5 },
  // Phrase 2 — Em (variação)
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.B4, dur: 1.5, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: 0, dur: 3.5 },
  // Phrase 3 — F (descendo)
  { freq: N.F4, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.C5, dur: 1.5, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 2.5 },
  // Phrase 4 — Am (resolução)
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.C5, dur: 1.0, type: 'triangle', vol: 0.11, instrument: 'harmonica' },
  { freq: N.E5, dur: 2.0, type: 'triangle', vol: 0.12, instrument: 'harmonica' }, { freq: 0, dur: 2.0 },
];

// ===== RANCH RAIN REMASTER — A menor, melancólico, piano + pad + gotas =====
// 4 camadas: melody (piano triangle), bass (drone grave), chords (pad menor),
// counterMelody (notas curtas altas = simula gotas de chuva). Sem percussion.
const RM_RANCH_RAIN_MELODY: Note[] = [
  { freq: N.A3, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.C4, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: 0, dur: 0.5 },
  { freq: N.B3, dur: 0.5, type: 'triangle', vol: 0.18 }, { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.20 },
  { freq: N.A4, dur: 0.75, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.5 },
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.18 }, { freq: N.E4, dur: 0.75, type: 'triangle', vol: 0.20 },
  { freq: N.F4, dur: 0.5, type: 'triangle', vol: 0.18 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.D4, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: 0, dur: 0.5 },
  { freq: N.C4, dur: 0.75, type: 'triangle', vol: 0.20 }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.22 }, { freq: 0, dur: 0.75 },
];
const RM_RANCH_RAIN_BASS: Note[] = [
  // FIX 0809-68A — Drone grave contínuo, padrão repetido 4× para 24s (era 12s).
  // Pattern A1-F2-C2-E2-A2-G2 (12s) × 2 = 24s.
  // ×1
  { freq: N.A1, dur: 2.0, type: 'sine', vol: 0.14 }, { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.13 },
  { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.14 }, { freq: N.E2, dur: 2.0, type: 'sine', vol: 0.13 },
  { freq: N.A1, dur: 2.0, type: 'sine', vol: 0.14 }, { freq: N.G2, dur: 2.0, type: 'sine', vol: 0.13 },
  // ×2
  { freq: N.A1, dur: 2.0, type: 'sine', vol: 0.14 }, { freq: N.F2, dur: 2.0, type: 'sine', vol: 0.13 },
  { freq: N.C2, dur: 2.0, type: 'sine', vol: 0.14 }, { freq: N.E2, dur: 2.0, type: 'sine', vol: 0.13 },
  { freq: N.A1, dur: 2.0, type: 'sine', vol: 0.14 }, { freq: N.G2, dur: 2.0, type: 'sine', vol: 0.13 },
];
const RM_RANCH_RAIN_CHORDS: Note[] = [
  // Pad polifônico melancólico — 6 acordes menores × 4s = 24s total
  // Am (4s)
  { freq: N.A2, dur: 4.0, type: 'sine', vol: 0.05 },
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  { freq: N.E3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  // F (4s)
  { freq: N.F2, dur: 4.0, type: 'sine', vol: 0.05 },
  { freq: N.A2, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  // C (4s)
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.05 },
  { freq: N.E3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  { freq: N.G3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  // Em (4s)
  { freq: N.E2, dur: 4.0, type: 'sine', vol: 0.05 },
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  { freq: N.B2, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  // Am (4s)
  { freq: N.A2, dur: 4.0, type: 'sine', vol: 0.05 },
  { freq: N.C3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  { freq: N.E3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  // G (4s)
  { freq: N.G2, dur: 4.0, type: 'sine', vol: 0.05 },
  { freq: N.B2, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
  { freq: N.D3, dur: 4.0, type: 'sine', vol: 0.04, overlap: true },
];
const RM_RANCH_RAIN_COUNTER: Note[] = [
  // HARMONICA 0809-68A — gotas melancólicas (24s). Volume baixo (0.08-0.10), frases curtas com pausas longas.
  // A menor, sombrio (chuva).
  // Phrase 1 — Am (gota cai)
  { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.08, instrument: 'harmonica' },
  { freq: 0, dur: 5.0 },
  // Phrase 2 — F
  { freq: N.C5, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.08, instrument: 'harmonica' },
  { freq: 0, dur: 5.0 },
  // Phrase 3 — Am (gota aguda)
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: N.A4, dur: 0.5, type: 'triangle', vol: 0.08, instrument: 'harmonica' },
  { freq: 0, dur: 5.0 },
  // Phrase 4 — G → Am (resolução)
  { freq: N.G4, dur: 0.5, type: 'triangle', vol: 0.09, instrument: 'harmonica' }, { freq: N.E4, dur: 0.5, type: 'triangle', vol: 0.08, instrument: 'harmonica' },
  { freq: N.A4, dur: 1.0, type: 'triangle', vol: 0.10, instrument: 'harmonica' }, { freq: 0, dur: 4.0 },
];

// ===== BATTLE REMASTER — A menor, allegro, BRASS + sawtooth chords + perc =====
// Task 0809-68B: melodia agora em BRASS (fatsawtooth + filtro lowpass, som de trompa).
// Chords em SAWTOOTH (oscilador puro, tensão harmônica). Aceleração, fast attacks, tensão.
// Engine A: instrument 'brass' roteia para brassSynth. Engine C: usa type 'square' (fallback).
const RM_BATTLE_MELODY: Note[] = [
  // Frase A — arpejo Am descendo
  { freq: N.A5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' }, { freq: N.A4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.A5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.C5, dur: 0.25, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: 0, dur: 0.125 },
  // Frase B — arpejo G
  { freq: N.G5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.D5, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' },
  { freq: N.B4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' }, { freq: N.G4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' },
  { freq: N.D5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.G5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' },
  { freq: N.D5, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.B4, dur: 0.25, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: 0, dur: 0.125 },
  // Frase C — arpejo F
  { freq: N.F5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' }, { freq: N.F4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.F5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.A4, dur: 0.25, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: 0, dur: 0.125 },
  // Frase D — clímax (A4-C5-E5-A5-E5-C5-A4)
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.A5, dur: 0.25, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' },
  { freq: N.A4, dur: 0.5, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: 0, dur: 0.5 },
  // Frase E — ponte (notas longas, tensão)
  { freq: N.E4, dur: 0.5, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.D4, dur: 0.5, type: 'square', vol: 0.22, instrument: 'brass' },
  { freq: N.C4, dur: 0.5, type: 'square', vol: 0.22, instrument: 'brass' }, { freq: N.B3, dur: 0.5, type: 'square', vol: 0.20, instrument: 'brass' },
  { freq: N.A3, dur: 1.0, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: 0, dur: 0.5 },
  // Frase F — resolução (arpejo Am subindo, notas longas)
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.C5, dur: 0.25, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.E5, dur: 0.5, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.A5, dur: 0.5, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.5, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.A4, dur: 1.0, type: 'square', vol: 0.28, instrument: 'brass' },
  // Frase G — coda de tensão (4s) [NOVO — 0809-47]
  { freq: N.B4, dur: 0.25, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.D5, dur: 0.25, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.E5, dur: 0.5, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.D5, dur: 0.25, type: 'square', vol: 0.24, instrument: 'brass' },
  { freq: N.B4, dur: 0.25, type: 'square', vol: 0.22, instrument: 'brass' }, { freq: N.A4, dur: 0.5, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.E5, dur: 0.5, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.A4, dur: 1.5, type: 'square', vol: 0.30, instrument: 'brass' },
];
const RM_BATTLE_BASS: Note[] = [
  // Ostinato A — Am-Em-G-D (2s)
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.20 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.18 }, { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.G2, dur: 0.125, type: 'sawtooth', vol: 0.20 }, { freq: N.G2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.D2, dur: 0.125, type: 'sawtooth', vol: 0.18 }, { freq: N.G2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.F2, dur: 0.125, type: 'sawtooth', vol: 0.20 }, { freq: N.F2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.C2, dur: 0.125, type: 'sawtooth', vol: 0.18 }, { freq: N.F2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.20 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.B2, dur: 0.125, type: 'sawtooth', vol: 0.18 }, { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  // Ostinato B — variação Dm-Am-C-G (2s) [NOVO — 0809-47]
  { freq: N.D2, dur: 0.125, type: 'sawtooth', vol: 0.20 }, { freq: N.D2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.A2, dur: 0.125, type: 'sawtooth', vol: 0.18 }, { freq: N.D2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.C2, dur: 0.125, type: 'sawtooth', vol: 0.20 }, { freq: N.C2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.G2, dur: 0.125, type: 'sawtooth', vol: 0.18 }, { freq: N.C2, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.B1, dur: 0.125, type: 'sawtooth', vol: 0.20 }, { freq: N.B1, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.Fs2, dur: 0.125, type: 'sawtooth', vol: 0.18 }, { freq: N.B1, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.A1, dur: 0.125, type: 'sawtooth', vol: 0.20 }, { freq: N.A1, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  { freq: N.E2, dur: 0.125, type: 'sawtooth', vol: 0.18 }, { freq: N.A1, dur: 0.125, type: 'sawtooth', vol: 0.16 },
  // Ostinato C — pedais longos (4s) [NOVO — 0809-47]
  { freq: N.A1, dur: 1.0, type: 'sawtooth', vol: 0.22 },
  { freq: N.E2, dur: 1.0, type: 'sawtooth', vol: 0.18 },
  { freq: N.F2, dur: 1.0, type: 'sawtooth', vol: 0.20 },
  { freq: N.C2, dur: 1.0, type: 'sawtooth', vol: 0.18 },
  // Ostinato D — resolução comwalk (8s) [NOVO — 0809-47]
  { freq: N.E2, dur: 0.25, type: 'sawtooth', vol: 0.20 }, { freq: N.A2, dur: 0.25, type: 'sawtooth', vol: 0.16 },
  { freq: N.E2, dur: 0.25, type: 'sawtooth', vol: 0.18 }, { freq: N.B2, dur: 0.25, type: 'sawtooth', vol: 0.16 },
  { freq: N.E2, dur: 0.25, type: 'sawtooth', vol: 0.20 }, { freq: N.A2, dur: 0.25, type: 'sawtooth', vol: 0.16 },
  { freq: N.E2, dur: 0.25, type: 'sawtooth', vol: 0.18 }, { freq: N.C3, dur: 0.25, type: 'sawtooth', vol: 0.16 },
  { freq: N.D2, dur: 0.25, type: 'sawtooth', vol: 0.20 }, { freq: N.A2, dur: 0.25, type: 'sawtooth', vol: 0.16 },
  { freq: N.D2, dur: 0.25, type: 'sawtooth', vol: 0.18 }, { freq: N.B2, dur: 0.25, type: 'sawtooth', vol: 0.16 },
  { freq: N.A1, dur: 0.5, type: 'sawtooth', vol: 0.22 }, { freq: N.E2, dur: 0.5, type: 'sawtooth', vol: 0.18 },
  { freq: N.A1, dur: 1.0, type: 'sawtooth', vol: 0.24 }, { freq: N.E2, dur: 1.0, type: 'sawtooth', vol: 0.18 },
];
const RM_BATTLE_CHORDS: Note[] = [
  // Seção A — Am-Em-G-D-F-C-Em-B (4s) — SAWTOOTH (oscilador p/ tensão harmônica)
  { freq: N.A3, dur: 0.5, type: 'sawtooth', vol: 0.07 }, { freq: N.E4, dur: 0.5, type: 'sawtooth', vol: 0.06 },
  { freq: N.G3, dur: 0.5, type: 'sawtooth', vol: 0.07 }, { freq: N.D4, dur: 0.5, type: 'sawtooth', vol: 0.06 },
  { freq: N.F3, dur: 0.5, type: 'sawtooth', vol: 0.07 }, { freq: N.C4, dur: 0.5, type: 'sawtooth', vol: 0.06 },
  { freq: N.E3, dur: 0.5, type: 'sawtooth', vol: 0.07 }, { freq: N.B3, dur: 0.5, type: 'sawtooth', vol: 0.06 },
  // Seção B — Dm-Am-C-G-B-F#s-Am-Em (4s) [NOVO — 0809-47]
  { freq: N.D4, dur: 0.5, type: 'sawtooth', vol: 0.07 }, { freq: N.A3, dur: 0.5, type: 'sawtooth', vol: 0.06 },
  { freq: N.C4, dur: 0.5, type: 'sawtooth', vol: 0.07 }, { freq: N.G3, dur: 0.5, type: 'sawtooth', vol: 0.06 },
  { freq: N.B3, dur: 0.5, type: 'sawtooth', vol: 0.07 }, { freq: N.Fs4, dur: 0.5, type: 'sawtooth', vol: 0.06 },
  { freq: N.A3, dur: 0.5, type: 'sawtooth', vol: 0.07 }, { freq: N.E4, dur: 0.5, type: 'sawtooth', vol: 0.06 },
  // Seção C — pedais longos (4s) [NOVO — 0809-47]
  { freq: N.A3, dur: 1.0, type: 'sawtooth', vol: 0.08 }, { freq: N.E4, dur: 1.0, type: 'sawtooth', vol: 0.06 },
  { freq: N.F3, dur: 1.0, type: 'sawtooth', vol: 0.08 }, { freq: N.C4, dur: 1.0, type: 'sawtooth', vol: 0.06 },
  // Seção D — resolução Am-Em-Am-Em (4s) [NOVO — 0809-47]
  { freq: N.A3, dur: 1.0, type: 'sawtooth', vol: 0.07 }, { freq: N.E4, dur: 1.0, type: 'sawtooth', vol: 0.06 },
  { freq: N.A3, dur: 1.0, type: 'sawtooth', vol: 0.07 }, { freq: N.E4, dur: 1.0, type: 'sawtooth', vol: 0.06 },
];
const RM_BATTLE_PERC: Note[] = [
  // Padrão A — kick + snare (0.76s)
  { freq: 55, dur: 0.08, type: 'sine', vol: 0.12 },
  { freq: 0, dur: 0.125 },
  { freq: 250, dur: 0.05, type: 'square', vol: 0.06 },
  { freq: 0, dur: 0.125 },
  { freq: 55, dur: 0.08, type: 'sine', vol: 0.12 },
  { freq: 0, dur: 0.125 },
  { freq: 250, dur: 0.05, type: 'square', vol: 0.06 },
  { freq: 0, dur: 0.125 },
  // Padrão B — variação com hat (0.76s) [NOVO — 0809-47]
  { freq: 55, dur: 0.08, type: 'sine', vol: 0.12 },
  { freq: 0, dur: 0.0625 },
  { freq: 400, dur: 0.03, type: 'square', vol: 0.04 },
  { freq: 0, dur: 0.0625 },
  { freq: 250, dur: 0.05, type: 'square', vol: 0.06 },
  { freq: 0, dur: 0.125 },
  { freq: 55, dur: 0.08, type: 'sine', vol: 0.12 },
  { freq: 0, dur: 0.125 },
  // Padrão C — fill de tom (0.76s) [NOVO — 0809-47]
  { freq: 250, dur: 0.05, type: 'square', vol: 0.06 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.06 },
  { freq: 0, dur: 0.0625 },
  { freq: 150, dur: 0.05, type: 'square', vol: 0.05 },
  { freq: 0, dur: 0.0625 },
  { freq: 100, dur: 0.05, type: 'square', vol: 0.05 },
  { freq: 0, dur: 0.1875 },
  // Padrão D — kick + crash (1.5s) [NOVO — 0809-47]
  { freq: 55, dur: 0.08, type: 'sine', vol: 0.14 },
  { freq: 0, dur: 0.125 },
  { freq: 800, dur: 0.3, type: 'square', vol: 0.08 },
  { freq: 0, dur: 0.5 },
  { freq: 55, dur: 0.08, type: 'sine', vol: 0.12 },
  { freq: 0, dur: 0.125 },
  { freq: 250, dur: 0.05, type: 'square', vol: 0.06 },
  { freq: 0, dur: 0.625 },
];

// ===== BOSS REMASTER — A menor, GRAVE, frenético e impactante (Task 9.6-1+2 + 0809-68B) =====
// Task 0809-68B: melodia em BRASS (fatsawtooth + filtro lowpass, som de trompa).
// Chords em SAWTOOTH (oscilador puro, tensão). Counter em ÓRGÃO (gravitas, registro grave).
// Mais GRAVE que battle: baixo A1/E1, melodia em registro médio (A3-A5), counter oitava abaixo.
const RM_BOSS_MELODY: Note[] = [
  // Section A — driving ostinato (A3-E3 chug + chromatic Gs3 push + A4 hit)
  { freq: N.A3, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: N.E3, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.A3, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: N.Gs3, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.A3, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: N.E4, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: 0, dur: 0.125 },
  // Section B — descending chromatic tension (E5-D5-C5-B4-A4)
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.D5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: 0, dur: 0.125 },
  // Section C — rising climax (A4-C5-E5 + A5 sustained)
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: N.A5, dur: 0.5, type: 'square', vol: 0.30, instrument: 'brass' },
  // Section D — final frantic burst (A4-E5 ostinato + sustained A4)
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.A4, dur: 0.5, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: 0, dur: 0.25 },
  // Section E — desenvolvimento modal (C5-E5-G5) [NOVO — 0809-47]
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.G5, dur: 0.25, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: 0, dur: 0.125 },
  // Section F — variação ostinato com Fs5 [NOVO — 0809-47]
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: N.E4, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: N.Fs4, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' },
  { freq: N.A5, dur: 0.25, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: 0, dur: 0.125 },
  // Section G — descida cromática D5-C5-B4 [NOVO — 0809-47]
  { freq: N.D5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.B4, dur: 0.25, type: 'square', vol: 0.24, instrument: 'brass' },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.E4, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: 0, dur: 0.25 },
  // Section H — arpejo Am ascendente A4-C5-E5-A5 [NOVO — 0809-47]
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: N.A5, dur: 0.375, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.A4, dur: 0.5, type: 'square', vol: 0.30, instrument: 'brass' },
  // Section I — coda (hit final + sustain) [NOVO — 0809-47]
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.A5, dur: 1.0, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.5, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.A4, dur: 1.5, type: 'square', vol: 0.30, instrument: 'brass' },
];
const RM_BOSS_BASS: Note[] = [
  // Seção A — bordão A1-E1 + subida cromática (1.63s)
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.D2, dur: 0.125, type: 'sine', vol: 0.24 },
  { freq: N.E2, dur: 0.125, type: 'sine', vol: 0.26 }, { freq: N.A1, dur: 0.25, type: 'sine', vol: 0.28 },
  // Seção B — variação F1-C2 alternation (1.63s) [NOVO — 0809-47]
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.F1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.C2, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.G1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 },
  { freq: N.B1, dur: 0.125, type: 'sine', vol: 0.26 }, { freq: N.E1, dur: 0.25, type: 'sine', vol: 0.28 },
  // Seção C — pedais longos Am-Em-F-C (4s) [NOVO — 0809-47]
  { freq: N.A1, dur: 1.0, type: 'sine', vol: 0.26 },
  { freq: N.E1, dur: 1.0, type: 'sine', vol: 0.24 },
  { freq: N.F1, dur: 1.0, type: 'sine', vol: 0.26 },
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.24 },
  // Seção D — walk cromático A1-B1-C2-D2-E2-F2-E2-D2 (4s) [NOVO — 0809-47]
  { freq: N.A1, dur: 0.5, type: 'sine', vol: 0.24 }, { freq: N.B1, dur: 0.5, type: 'sine', vol: 0.22 },
  { freq: N.C2, dur: 0.5, type: 'sine', vol: 0.24 }, { freq: N.D2, dur: 0.5, type: 'sine', vol: 0.22 },
  { freq: N.E2, dur: 0.5, type: 'sine', vol: 0.26 }, { freq: N.F2, dur: 0.5, type: 'sine', vol: 0.24 },
  { freq: N.E2, dur: 0.5, type: 'sine', vol: 0.26 }, { freq: N.D2, dur: 0.5, type: 'sine', vol: 0.24 },
  // Seção E — ostinato final A1-E1 ×4 + resolve (4s) [NOVO — 0809-47]
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.125, type: 'sine', vol: 0.24 }, { freq: N.E1, dur: 0.125, type: 'sine', vol: 0.22 },
  { freq: N.A1, dur: 0.25, type: 'sine', vol: 0.28 }, { freq: N.E1, dur: 0.25, type: 'sine', vol: 0.26 },
  { freq: N.A1, dur: 1.25, type: 'sine', vol: 0.30 },
];
const RM_BOSS_CHORDS: Note[] = [
  // Seção A — Am-G-Am-F (4s) — SAWTOOTH (oscilador p/ tensão harmônica)
  { freq: N.A3, dur: 0.5, type: 'sawtooth', vol: 0.08 }, { freq: N.E4, dur: 0.5, type: 'sawtooth', vol: 0.07 },
  { freq: N.G3, dur: 0.5, type: 'sawtooth', vol: 0.08 }, { freq: N.D4, dur: 0.5, type: 'sawtooth', vol: 0.07 },
  { freq: N.A3, dur: 0.5, type: 'sawtooth', vol: 0.08 }, { freq: N.E4, dur: 0.5, type: 'sawtooth', vol: 0.07 },
  { freq: N.F3, dur: 0.5, type: 'sawtooth', vol: 0.08 }, { freq: N.C4, dur: 0.5, type: 'sawtooth', vol: 0.07 },
  // Seção B — Dm-Am-C-G (4s) [NOVO — 0809-47]
  { freq: N.D4, dur: 0.5, type: 'sawtooth', vol: 0.08 }, { freq: N.A3, dur: 0.5, type: 'sawtooth', vol: 0.07 },
  { freq: N.C4, dur: 0.5, type: 'sawtooth', vol: 0.08 }, { freq: N.G3, dur: 0.5, type: 'sawtooth', vol: 0.07 },
  { freq: N.B3, dur: 0.5, type: 'sawtooth', vol: 0.08 }, { freq: N.Fs4, dur: 0.5, type: 'sawtooth', vol: 0.07 },
  { freq: N.A3, dur: 0.5, type: 'sawtooth', vol: 0.08 }, { freq: N.E4, dur: 0.5, type: 'sawtooth', vol: 0.07 },
  // Seção C — pedais longos Am-Em-F-C (8s) [NOVO — 0809-47]
  { freq: N.A3, dur: 2.0, type: 'sawtooth', vol: 0.09 }, { freq: N.E4, dur: 2.0, type: 'sawtooth', vol: 0.07 },
  { freq: N.F3, dur: 2.0, type: 'sawtooth', vol: 0.09 }, { freq: N.C4, dur: 2.0, type: 'sawtooth', vol: 0.07 },
  // Seção D — resolução Am-Em-Am-Em (8s) [NOVO — 0809-47]
  { freq: N.A3, dur: 2.0, type: 'sawtooth', vol: 0.09 }, { freq: N.E4, dur: 2.0, type: 'sawtooth', vol: 0.07 },
  { freq: N.A3, dur: 2.0, type: 'sawtooth', vol: 0.09 }, { freq: N.E4, dur: 2.0, type: 'sawtooth', vol: 0.07 },
];
const RM_BOSS_COUNTER: Note[] = [
  // Task 0809-68B: ÓRGÃO em registro grave (oitava abaixo da versão anterior) — gravitas.
  // Engine A: instrument 'organ' (fatsine 3 osc detuned). Engine C: sawtooth fallback.
  // Frase A — contramelodia épica em registro grave (6s)
  { freq: N.A3, dur: 1.0, type: 'sawtooth', vol: 0.12, instrument: 'organ' },
  { freq: N.E4, dur: 1.0, type: 'sawtooth', vol: 0.12, instrument: 'organ' },
  { freq: N.G3, dur: 0.5, type: 'sawtooth', vol: 0.10, instrument: 'organ' },
  { freq: N.D4, dur: 0.5, type: 'sawtooth', vol: 0.11, instrument: 'organ' },
  { freq: N.A3, dur: 0.5, type: 'sawtooth', vol: 0.10, instrument: 'organ' },
  { freq: N.C4, dur: 0.5, type: 'sawtooth', vol: 0.11, instrument: 'organ' },
  { freq: N.E4, dur: 1.0, type: 'sawtooth', vol: 0.13, instrument: 'organ' },
  { freq: N.A3, dur: 1.0, type: 'sawtooth', vol: 0.11, instrument: 'organ' },
  // Frase B — resposta modal em registro grave (6s) [NOVO — 0809-47]
  { freq: N.E4, dur: 1.0, type: 'sawtooth', vol: 0.12, instrument: 'organ' },
  { freq: N.A4, dur: 1.0, type: 'sawtooth', vol: 0.13, instrument: 'organ' },
  { freq: N.G4, dur: 0.5, type: 'sawtooth', vol: 0.10, instrument: 'organ' },
  { freq: N.E4, dur: 0.5, type: 'sawtooth', vol: 0.11, instrument: 'organ' },
  { freq: N.C4, dur: 0.5, type: 'sawtooth', vol: 0.10, instrument: 'organ' },
  { freq: N.D4, dur: 0.5, type: 'sawtooth', vol: 0.11, instrument: 'organ' },
  { freq: N.E4, dur: 1.0, type: 'sawtooth', vol: 0.13, instrument: 'organ' },
  { freq: N.A3, dur: 1.0, type: 'sawtooth', vol: 0.11, instrument: 'organ' },
  // Frase C — desenvolvimento descendente grave (6s) [NOVO — 0809-47]
  { freq: N.A4, dur: 1.0, type: 'sawtooth', vol: 0.13, instrument: 'organ' },
  { freq: N.G4, dur: 1.0, type: 'sawtooth', vol: 0.12, instrument: 'organ' },
  { freq: N.E4, dur: 1.0, type: 'sawtooth', vol: 0.11, instrument: 'organ' },
  { freq: N.C4, dur: 1.0, type: 'sawtooth', vol: 0.12, instrument: 'organ' },
  { freq: N.B3, dur: 0.5, type: 'sawtooth', vol: 0.10, instrument: 'organ' },
  { freq: N.A3, dur: 1.5, type: 'sawtooth', vol: 0.13, instrument: 'organ' },
  // Frase D — resolução épica em registro grave (6s) [NOVO — 0809-47]
  { freq: N.E4, dur: 1.5, type: 'sawtooth', vol: 0.13, instrument: 'organ' },
  { freq: N.A4, dur: 1.5, type: 'sawtooth', vol: 0.14, instrument: 'organ' },
  { freq: N.E4, dur: 1.0, type: 'sawtooth', vol: 0.12, instrument: 'organ' },
  { freq: N.A3, dur: 2.0, type: 'sawtooth', vol: 0.13, instrument: 'organ' },
];
const RM_BOSS_PERC: Note[] = [
  // Padrão A — double kick + snare (1.24s)
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.18 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.0625 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.13 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.18 },
  { freq: 0, dur: 0.0625 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.18 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.0625 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.0625 },
  // Padrão B — variação com crash inicial (1.5s) [NOVO — 0809-47]
  { freq: 800, dur: 0.3, type: 'square', vol: 0.15 },
  { freq: 0, dur: 0.2 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.14 },
  { freq: 0, dur: 0.0625 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.18 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.0625 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.3 },
  // Padrão C — fill de toms (1.5s) [NOVO — 0809-47]
  { freq: 200, dur: 0.06, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.0625 },
  { freq: 150, dur: 0.06, type: 'square', vol: 0.12 },
  { freq: 0, dur: 0.0625 },
  { freq: 100, dur: 0.06, type: 'square', vol: 0.11 },
  { freq: 0, dur: 0.0625 },
  { freq: 80, dur: 0.08, type: 'sine', vol: 0.15 },
  { freq: 0, dur: 0.2 },
  { freq: 100, dur: 0.06, type: 'square', vol: 0.11 },
  { freq: 0, dur: 0.0625 },
  { freq: 150, dur: 0.06, type: 'square', vol: 0.12 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.5 },
  // Padrão D — blast beat (2s) [NOVO — 0809-47]
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 40, dur: 0.04, type: 'sine', vol: 0.18 }, { freq: 200, dur: 0.04, type: 'square', vol: 0.10 },
  { freq: 0, dur: 1.04 },
  // Padrão E — half-time groove (4s) [NOVO — 0809-47]
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 0, dur: 0.5 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.14 },
  { freq: 0, dur: 0.5 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.5 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.5 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 0, dur: 0.5 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.14 },
  { freq: 0, dur: 0.5 },
  // Padrão F — coda com crash final (13s) [NOVO — 0809-47]
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.24 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.15 },
  { freq: 0, dur: 0.0625 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.0625 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 0, dur: 0.5 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.5 },
  { freq: 800, dur: 0.5, type: 'square', vol: 0.18 },
  { freq: 0, dur: 1.5 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 0, dur: 0.5 },
  { freq: 200, dur: 0.06, type: 'square', vol: 0.14 },
  { freq: 0, dur: 0.5 },
  { freq: 40, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 1.0 },
  { freq: 800, dur: 1.0, type: 'square', vol: 0.20 },
  { freq: 0, dur: 3.0 },
];

// ===== TUNNEL REMASTER — A menor, marcha militar, BRASS + harpa + perc =====
// Task 0809-68B: melodia em BRASS (fatsawtooth + filtro lowpass, som de trompa militar).
// Chords em SAWTOOTH (oscilador puro, tensão). Mantém ostinato (sequential repetition).
// Engine A: instrument 'brass' roteia para brassSynth. Engine C: usa type 'square' (fallback).
const RM_TUNNEL_MELODY: Note[] = [
  // Frase A — rajada Am (16ths) — ostinato
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.A5, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' },
  { freq: N.A4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' }, { freq: 0, dur: 0.125 },
  // Frase B — rajada G
  { freq: N.G4, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.D5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.G5, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.D5, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.B4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' },
  { freq: N.G4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' }, { freq: 0, dur: 0.125 },
  // Frase C — rajada F
  { freq: N.F4, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.A4, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.F5, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.C5, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.A4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' },
  { freq: N.F4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' }, { freq: 0, dur: 0.125 },
  // Frase D — rajada E
  { freq: N.E4, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.G4, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.B4, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.E5, dur: 0.125, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.B4, dur: 0.125, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.G4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' },
  { freq: N.E4, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' }, { freq: 0, dur: 0.125 },
  // Frase E — clímax
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.28, instrument: 'brass' }, { freq: N.A5, dur: 0.25, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.125, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.C5, dur: 0.125, type: 'square', vol: 0.22, instrument: 'brass' },
  { freq: N.A4, dur: 0.25, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: 0, dur: 0.25 },
  // Frase F — ponte (notas longas)
  { freq: N.A4, dur: 0.5, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.G4, dur: 0.5, type: 'square', vol: 0.22, instrument: 'brass' },
  { freq: N.F4, dur: 0.5, type: 'square', vol: 0.22, instrument: 'brass' }, { freq: N.E4, dur: 0.5, type: 'square', vol: 0.20, instrument: 'brass' },
  { freq: N.A4, dur: 1.5, type: 'square', vol: 0.26, instrument: 'brass' },
  // Frase G — desenvolvimento modal ascendente [NOVO — 0809-47]
  { freq: N.C5, dur: 0.25, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.E5, dur: 0.25, type: 'square', vol: 0.28, instrument: 'brass' },
  { freq: N.G5, dur: 0.5, type: 'square', vol: 0.30, instrument: 'brass' },
  { freq: N.E5, dur: 0.25, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: N.C5, dur: 0.25, type: 'square', vol: 0.24, instrument: 'brass' },
  { freq: N.A4, dur: 0.5, type: 'square', vol: 0.26, instrument: 'brass' }, { freq: 0, dur: 0.25 },
  // Frase H — coda [NOVO — 0809-47]
  { freq: N.A4, dur: 0.5, type: 'square', vol: 0.24, instrument: 'brass' }, { freq: N.E5, dur: 0.5, type: 'square', vol: 0.28, instrument: 'brass' },
  { freq: N.A5, dur: 1.0, type: 'square', vol: 0.30, instrument: 'brass' }, { freq: N.E5, dur: 0.5, type: 'square', vol: 0.26, instrument: 'brass' },
  { freq: N.A4, dur: 1.5, type: 'square', vol: 0.30, instrument: 'brass' },
];
const RM_TUNNEL_BASS: Note[] = [
  // Ostinato A — Am pedais (0.5s)
  { freq: N.A2, dur: 0.0625, type: 'sine', vol: 0.18 }, { freq: N.A2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.E2, dur: 0.0625, type: 'sine', vol: 0.16 }, { freq: N.A2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.A2, dur: 0.0625, type: 'sine', vol: 0.18 }, { freq: N.A2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.E2, dur: 0.0625, type: 'sine', vol: 0.16 }, { freq: N.A2, dur: 0.0625, type: 'sine', vol: 0.14 },
  // Ostinato B — variação G pedais (0.5s) [NOVO — 0809-47]
  { freq: N.G2, dur: 0.0625, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.D2, dur: 0.0625, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.G2, dur: 0.0625, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.D2, dur: 0.0625, type: 'sine', vol: 0.16 }, { freq: N.G2, dur: 0.0625, type: 'sine', vol: 0.14 },
  // Ostinato C — F pedais (0.5s) [NOVO — 0809-47]
  { freq: N.F2, dur: 0.0625, type: 'sine', vol: 0.18 }, { freq: N.F2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.C2, dur: 0.0625, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.F2, dur: 0.0625, type: 'sine', vol: 0.18 }, { freq: N.F2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.C2, dur: 0.0625, type: 'sine', vol: 0.16 }, { freq: N.F2, dur: 0.0625, type: 'sine', vol: 0.14 },
  // Ostinato D — E pedais (0.5s) [NOVO — 0809-47]
  { freq: N.E2, dur: 0.0625, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.B1, dur: 0.0625, type: 'sine', vol: 0.16 }, { freq: N.E2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.E2, dur: 0.0625, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 0.0625, type: 'sine', vol: 0.14 },
  { freq: N.B1, dur: 0.0625, type: 'sine', vol: 0.16 }, { freq: N.E2, dur: 0.0625, type: 'sine', vol: 0.14 },
  // Seção E — pedais longos Am-Em-F-C (4s) [NOVO — 0809-47]
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.20 },
  { freq: N.E2, dur: 1.0, type: 'sine', vol: 0.18 },
  { freq: N.F2, dur: 1.0, type: 'sine', vol: 0.20 },
  { freq: N.C2, dur: 1.0, type: 'sine', vol: 0.18 },
  // Seção F — walk cromático final (10s) [NOVO — 0809-47]
  { freq: N.A2, dur: 0.5, type: 'sine', vol: 0.18 }, { freq: N.B2, dur: 0.5, type: 'sine', vol: 0.16 },
  { freq: N.C3, dur: 0.5, type: 'sine', vol: 0.18 }, { freq: N.D3, dur: 0.5, type: 'sine', vol: 0.16 },
  { freq: N.E2, dur: 0.5, type: 'sine', vol: 0.18 }, { freq: N.F2, dur: 0.5, type: 'sine', vol: 0.16 },
  { freq: N.E2, dur: 0.5, type: 'sine', vol: 0.18 }, { freq: N.A2, dur: 0.5, type: 'sine', vol: 0.16 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.20 }, { freq: N.E2, dur: 1.0, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 2.0, type: 'sine', vol: 0.22 }, { freq: N.E2, dur: 2.0, type: 'sine', vol: 0.18 },
  { freq: N.A2, dur: 1.0, type: 'sine', vol: 0.24 },
];
const RM_TUNNEL_CHORDS: Note[] = [
  // Seção A — Am-G-F-Em (8s) — SAWTOOTH (oscilador p/ tensão harmônica)
  { freq: N.A3, dur: 1.0, type: 'sawtooth', vol: 0.08 }, { freq: N.E4, dur: 1.0, type: 'sawtooth', vol: 0.07 },
  { freq: N.G3, dur: 1.0, type: 'sawtooth', vol: 0.08 }, { freq: N.D4, dur: 1.0, type: 'sawtooth', vol: 0.07 },
  { freq: N.F3, dur: 1.0, type: 'sawtooth', vol: 0.08 }, { freq: N.C4, dur: 1.0, type: 'sawtooth', vol: 0.07 },
  { freq: N.E3, dur: 1.0, type: 'sawtooth', vol: 0.08 }, { freq: N.B3, dur: 1.0, type: 'sawtooth', vol: 0.07 },
  // Seção B — Dm-Am-C-G (4s) [NOVO — 0809-47]
  { freq: N.D4, dur: 1.0, type: 'sawtooth', vol: 0.08 }, { freq: N.A3, dur: 1.0, type: 'sawtooth', vol: 0.07 },
  { freq: N.C4, dur: 1.0, type: 'sawtooth', vol: 0.08 }, { freq: N.G3, dur: 1.0, type: 'sawtooth', vol: 0.07 },
  // Seção C — resolução Am-Em (4s) [NOVO — 0809-47]
  { freq: N.A3, dur: 2.0, type: 'sawtooth', vol: 0.09 }, { freq: N.E4, dur: 2.0, type: 'sawtooth', vol: 0.08 },
];
const RM_TUNNEL_COUNTER: Note[] = [
  // Harpa (triangle) — arpejos ecoando a melodia
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.A5, dur: 0.125, type: 'triangle', vol: 0.16 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.12 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.A5, dur: 0.125, type: 'triangle', vol: 0.16 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.12 },
  { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.G5, dur: 0.125, type: 'triangle', vol: 0.16 },
  { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.B4, dur: 0.125, type: 'triangle', vol: 0.12 },
  { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.G5, dur: 0.125, type: 'triangle', vol: 0.16 },
  { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.B4, dur: 0.125, type: 'triangle', vol: 0.12 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.F5, dur: 0.125, type: 'triangle', vol: 0.16 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.A4, dur: 0.125, type: 'triangle', vol: 0.12 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.A5, dur: 0.125, type: 'triangle', vol: 0.18 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.A5, dur: 0.25, type: 'triangle', vol: 0.18 },
  { freq: 0, dur: 0.25 },
  // Frase B — variação F arpejos (2s) [NOVO — 0809-47]
  { freq: N.F5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.A5, dur: 0.125, type: 'triangle', vol: 0.16 },
  { freq: N.F5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.12 },
  { freq: N.F5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.A5, dur: 0.125, type: 'triangle', vol: 0.16 },
  { freq: N.F5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.12 },
  { freq: N.G5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.B5, dur: 0.125, type: 'triangle', vol: 0.16 },
  { freq: N.G5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.12 },
  { freq: N.G5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.B5, dur: 0.125, type: 'triangle', vol: 0.16 },
  { freq: N.G5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.D5, dur: 0.125, type: 'triangle', vol: 0.12 },
  // Frase C — desenvolvimento agudo (4s) [NOVO — 0809-47]
  { freq: N.A5, dur: 0.25, type: 'triangle', vol: 0.18 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.12 },
  { freq: N.A4, dur: 0.25, type: 'triangle', vol: 0.14 },
  { freq: N.E5, dur: 0.25, type: 'triangle', vol: 0.16 },
  { freq: N.A5, dur: 0.25, type: 'triangle', vol: 0.18 },
  { freq: N.C6, dur: 0.5, type: 'triangle', vol: 0.20 },
  { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.16 },
  { freq: N.A5, dur: 1.0, type: 'triangle', vol: 0.20 },
  // Frase D — resolução (6.5s) [NOVO — 0809-47]
  { freq: N.A5, dur: 0.125, type: 'triangle', vol: 0.16 },
  { freq: N.E5, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.C5, dur: 0.125, type: 'triangle', vol: 0.12 },
  { freq: N.A4, dur: 0.125, type: 'triangle', vol: 0.14 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.16 },
  { freq: N.A5, dur: 0.5, type: 'triangle', vol: 0.18 },
  { freq: N.E5, dur: 0.5, type: 'triangle', vol: 0.16 },
  { freq: N.A5, dur: 2.0, type: 'triangle', vol: 0.20 },
  { freq: N.E5, dur: 1.0, type: 'triangle', vol: 0.18 },
  { freq: N.A5, dur: 2.0, type: 'triangle', vol: 0.22 },
];
const RM_TUNNEL_PERC: Note[] = [
  // Padrão A — marcha militar kick + snare (1s)
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.18 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.12 },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.18 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.12 },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.18 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.12 },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.18 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.12 },
  { freq: 0, dur: 0.0625 },
  // Padrão B — variação com hat (1s) [NOVO — 0809-47]
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 400, dur: 0.03, type: 'square', vol: 0.06 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.12 },
  { freq: 400, dur: 0.03, type: 'square', vol: 0.06 },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.18 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.12 },
  { freq: 400, dur: 0.03, type: 'square', vol: 0.06 },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.18 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.12 },
  { freq: 0, dur: 0.0625 },
  // Padrão C — fill de toms (1s) [NOVO — 0809-47]
  { freq: 200, dur: 0.05, type: 'square', vol: 0.12 },
  { freq: 0, dur: 0.0625 },
  { freq: 150, dur: 0.05, type: 'square', vol: 0.11 },
  { freq: 0, dur: 0.0625 },
  { freq: 100, dur: 0.05, type: 'square', vol: 0.10 },
  { freq: 0, dur: 0.0625 },
  { freq: 80, dur: 0.08, type: 'sine', vol: 0.14 },
  { freq: 0, dur: 0.5 },
  { freq: 100, dur: 0.05, type: 'square', vol: 0.10 },
  { freq: 0, dur: 0.0625 },
  { freq: 150, dur: 0.05, type: 'square', vol: 0.11 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.12 },
  { freq: 0, dur: 0.5 },
  // Padrão D — double kick intenso (1s) [NOVO — 0809-47]
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.0625 },
  // Padrão E — half-time groove (4s) [NOVO — 0809-47]
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 0, dur: 0.5 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.14 },
  { freq: 0, dur: 0.5 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.5 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.5 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 0, dur: 0.5 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.14 },
  { freq: 0, dur: 0.5 },
  // Padrão F — coda com crash (8s) [NOVO — 0809-47]
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.24 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.15 },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.0625 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.0625 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 0, dur: 1.0 },
  { freq: 800, dur: 0.5, type: 'square', vol: 0.16 },
  { freq: 0, dur: 1.5 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.20 },
  { freq: 0, dur: 0.5 },
  { freq: 200, dur: 0.05, type: 'square', vol: 0.13 },
  { freq: 0, dur: 0.5 },
  { freq: 50, dur: 0.08, type: 'sine', vol: 0.22 },
  { freq: 0, dur: 1.0 },
  { freq: 800, dur: 1.0, type: 'square', vol: 0.18 },
  { freq: 0, dur: 2.0 },
];

// ===== TITLE REMASTER — A menor, acolhedor e fluido (flauta + órgão) =====
// Task 0809-68B: remaster com FLAUTA na melodia e ÓRGÃO nos acordes.
// Ritmo ~20% mais rápido que versão anterior (não tão lento/dirge) — mais movimento,
// sensação de boas-vindas. Mantém tonalidade Am, saltos ascendentes (E4→A4→C5→E5) uplifting.
const RM_TITLE_MELODY: Note[] = [
  // Frase A — tema principal (flauta, E4→A4, colcheias fluidas)
  { freq: N.E4, dur: 0.2, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: N.A4, dur: 0.2, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.C5, dur: 0.2, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.E4, dur: 0.2, type: 'triangle', vol: 0.20, instrument: 'flute' },
  { freq: N.A4, dur: 0.2, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.E4, dur: 0.2, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.C5, dur: 0.4, type: 'triangle', vol: 0.28, instrument: 'flute' }, { freq: N.E4, dur: 0.2, type: 'triangle', vol: 0.22, instrument: 'flute' },
  // Frase B — resposta (G→E→A)
  { freq: N.G4, dur: 0.2, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.E4, dur: 0.2, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.A4, dur: 0.4, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: N.B4, dur: 0.2, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.G4, dur: 0.2, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.E4, dur: 0.2, type: 'triangle', vol: 0.20, instrument: 'flute' },
  { freq: N.A4, dur: 0.4, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: 0, dur: 0.2 },
  // Frase C — ponte (descendo, mas com movimento)
  { freq: N.C5, dur: 0.2, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.B4, dur: 0.2, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.A4, dur: 0.2, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.G4, dur: 0.2, type: 'triangle', vol: 0.20, instrument: 'flute' },
  { freq: N.F4, dur: 0.2, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.E4, dur: 0.2, type: 'triangle', vol: 0.20, instrument: 'flute' },
  { freq: N.D4, dur: 0.4, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: 0, dur: 0.2 },
  // Frase D — clímax (E5 salto, notas fluidas)
  { freq: N.E4, dur: 0.2, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.A4, dur: 0.2, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: N.C5, dur: 0.2, type: 'triangle', vol: 0.28, instrument: 'flute' }, { freq: N.E5, dur: 0.4, type: 'triangle', vol: 0.30, instrument: 'flute' },
  { freq: N.A4, dur: 0.2, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: N.C5, dur: 0.2, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: N.E5, dur: 0.4, type: 'triangle', vol: 0.30, instrument: 'flute' }, { freq: N.A4, dur: 0.4, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: 0, dur: 0.4 },
  // Frase E — variação (arpejo Am, movimento fluido)
  { freq: N.A4, dur: 0.4, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.C5, dur: 0.4, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.E5, dur: 0.4, type: 'triangle', vol: 0.26, instrument: 'flute' }, { freq: N.A4, dur: 0.4, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.G4, dur: 0.4, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.E4, dur: 0.4, type: 'triangle', vol: 0.20, instrument: 'flute' },
  { freq: N.A4, dur: 0.8, type: 'triangle', vol: 0.26, instrument: 'flute' },
  { freq: 0, dur: 0.4 },
  // Frase F — resolução final (movimento contínuo, não lento)
  { freq: N.E4, dur: 0.4, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.A4, dur: 0.4, type: 'triangle', vol: 0.24, instrument: 'flute' },
  { freq: N.E4, dur: 0.8, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.E4, dur: 1.6, type: 'triangle', vol: 0.26, instrument: 'flute' },
];
const RM_TITLE_BASS: Note[] = [
  // Progressão Am-F-C-G (~6.4s) — notas mais curtas p/ movimento
  { freq: N.A1, dur: 0.8, type: 'sine', vol: 0.20 }, { freq: N.A2, dur: 0.8, type: 'sine', vol: 0.16 },
  { freq: N.F2, dur: 0.8, type: 'sine', vol: 0.18 }, { freq: N.A2, dur: 0.8, type: 'sine', vol: 0.16 },
  { freq: N.C2, dur: 0.8, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.8, type: 'sine', vol: 0.16 },
  { freq: N.E2, dur: 0.8, type: 'sine', vol: 0.20 }, { freq: N.A2, dur: 0.8, type: 'sine', vol: 0.16 },
  // Variação Dm-Am-C-G (~6.4s) [NOVO — 0809-47]
  { freq: N.D2, dur: 0.8, type: 'sine', vol: 0.18 }, { freq: N.A2, dur: 0.8, type: 'sine', vol: 0.16 },
  { freq: N.F2, dur: 0.8, type: 'sine', vol: 0.18 }, { freq: N.A2, dur: 0.8, type: 'sine', vol: 0.16 },
  { freq: N.C2, dur: 0.8, type: 'sine', vol: 0.18 }, { freq: N.G2, dur: 0.8, type: 'sine', vol: 0.16 },
  { freq: N.E2, dur: 0.8, type: 'sine', vol: 0.18 }, { freq: N.A2, dur: 0.8, type: 'sine', vol: 0.16 },
  // Resolução Am-Em-Am (~9.6s) [NOVO — 0809-47]
  { freq: N.A1, dur: 1.6, type: 'sine', vol: 0.22 }, { freq: N.E2, dur: 1.6, type: 'sine', vol: 0.18 },
  { freq: N.A1, dur: 1.6, type: 'sine', vol: 0.20 }, { freq: N.E2, dur: 1.6, type: 'sine', vol: 0.16 },
  { freq: N.A1, dur: 1.6, type: 'sine', vol: 0.22 }, { freq: N.A2, dur: 1.6, type: 'sine', vol: 0.18 },
];
const RM_TITLE_CHORDS: Note[] = [
  // Pad de órgão (fatsine sustentado, caloroso) — progressão Am-F-C-G-Am-Em-Am
  // Engine A: instrument 'organ' → órgão (fatsine 3 osc detuned). Engine C: sawtooth fallback.
  { freq: N.A2, dur: 1.6, type: 'sawtooth', vol: 0.08, instrument: 'organ' }, { freq: N.E3, dur: 1.6, type: 'sawtooth', vol: 0.07, instrument: 'organ' },
  { freq: N.F2, dur: 1.6, type: 'sawtooth', vol: 0.08, instrument: 'organ' }, { freq: N.A3, dur: 1.6, type: 'sawtooth', vol: 0.07, instrument: 'organ' },
  { freq: N.C3, dur: 1.6, type: 'sawtooth', vol: 0.08, instrument: 'organ' }, { freq: N.G3, dur: 1.6, type: 'sawtooth', vol: 0.07, instrument: 'organ' },
  { freq: N.E2, dur: 1.6, type: 'sawtooth', vol: 0.08, instrument: 'organ' }, { freq: N.B3, dur: 1.6, type: 'sawtooth', vol: 0.07, instrument: 'organ' },
];
const RM_TITLE_COUNTER: Note[] = [
  // Contramelodia suave em registro médio — flauta ecoando a melodia principal
  { freq: N.C4, dur: 1.6, type: 'triangle', vol: 0.10, instrument: 'flute' },
  { freq: N.E4, dur: 1.6, type: 'triangle', vol: 0.10, instrument: 'flute' },
  { freq: N.A3, dur: 1.6, type: 'triangle', vol: 0.09, instrument: 'flute' },
  { freq: N.C4, dur: 1.6, type: 'triangle', vol: 0.10, instrument: 'flute' },
  { freq: N.G3, dur: 1.6, type: 'triangle', vol: 0.09, instrument: 'flute' },
  { freq: N.E4, dur: 1.6, type: 'triangle', vol: 0.10, instrument: 'flute' },
  { freq: N.B3, dur: 1.6, type: 'triangle', vol: 0.09, instrument: 'flute' },
  { freq: N.A3, dur: 1.6, type: 'triangle', vol: 0.10, instrument: 'flute' },
];

// ===== DEATH REMASTER — A menor, melancólico mas com movimento (flauta + órgão) =====
// Task 0809-68B: remaster com FLAUTA na melodia e ÓRGÃO nos acordes.
// Ritmo ~25% mais rápido que versão anterior — ainda sombrio/mournful, mas com forward motion
// (não tão dirge-lento). Descida Am-G-F-E-D-C-B-A mantém a identidade melancólica.
const RM_DEATH_MELODY: Note[] = [
  // Frase A — descida Am (A4-G4-F4-E4-D4) com movimento contínuo
  { freq: N.A4, dur: 0.75, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.G4, dur: 0.4, type: 'triangle', vol: 0.20, instrument: 'flute' },
  { freq: N.F4, dur: 0.6, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.E4, dur: 0.4, type: 'triangle', vol: 0.18, instrument: 'flute' },
  { freq: N.D4, dur: 0.9, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: 0, dur: 0.4 },
  // Frase B — resolução C4-E4-A3
  { freq: N.C4, dur: 0.75, type: 'triangle', vol: 0.22, instrument: 'flute' }, { freq: N.E4, dur: 0.4, type: 'triangle', vol: 0.20, instrument: 'flute' },
  { freq: N.A3, dur: 1.2, type: 'triangle', vol: 0.24, instrument: 'flute' }, { freq: 0, dur: 0.75 },
  // Frase C — clímax: A4-C5-B4-A4 (movimento + sustentação)
  { freq: N.A4, dur: 0.6, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.C5, dur: 0.6, type: 'triangle', vol: 0.22, instrument: 'flute' },
  { freq: N.B4, dur: 0.75, type: 'triangle', vol: 0.20, instrument: 'flute' }, { freq: N.A4, dur: 2.0, type: 'triangle', vol: 0.24, instrument: 'flute' },
];
const RM_DEATH_BASS: Note[] = [
  // Pedais E-A (~3.2s) — notas mais curtas p/ movimento
  { freq: N.E2, dur: 1.6, type: 'sine', vol: 0.18 }, { freq: N.A2, dur: 1.6, type: 'sine', vol: 0.16 },
  // Variação F-E (~3.2s) [NOVO — 0809-47]
  { freq: N.F2, dur: 1.6, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 1.6, type: 'sine', vol: 0.16 },
  // Desenvolvimento D-C (~3.2s) [NOVO — 0809-47]
  { freq: N.D2, dur: 1.6, type: 'sine', vol: 0.18 }, { freq: N.C2, dur: 1.6, type: 'sine', vol: 0.16 },
  // Resolução A-E-A (~3.2s) [NOVO — 0809-47]
  { freq: N.A2, dur: 1.6, type: 'sine', vol: 0.18 }, { freq: N.E2, dur: 1.6, type: 'sine', vol: 0.16 },
];
const RM_DEATH_CHORDS: Note[] = [
  // Pad de órgão (fatsine sustentado, caloroso) — progressão Am-F-Em-Am
  // Engine A: instrument 'organ' → órgão. Engine C: sine fallback (mournful).
  { freq: N.A3, dur: 1.6, type: 'sine', vol: 0.08, instrument: 'organ' }, { freq: N.E4, dur: 1.6, type: 'sine', vol: 0.07, instrument: 'organ' },
  { freq: N.F3, dur: 1.6, type: 'sine', vol: 0.08, instrument: 'organ' }, { freq: N.A3, dur: 1.6, type: 'sine', vol: 0.07, instrument: 'organ' },
  { freq: N.E3, dur: 1.6, type: 'sine', vol: 0.08, instrument: 'organ' }, { freq: N.B3, dur: 1.6, type: 'sine', vol: 0.07, instrument: 'organ' },
  { freq: N.A3, dur: 1.6, type: 'sine', vol: 0.08, instrument: 'organ' }, { freq: N.E4, dur: 1.6, type: 'sine', vol: 0.07, instrument: 'organ' },
];
const RM_DEATH_COUNTER: Note[] = [
  // Frase A — cordas melancólicas (~6.4s)
  { freq: N.E5, dur: 1.6, type: 'sawtooth', vol: 0.10 },
  { freq: N.A4, dur: 1.6, type: 'sawtooth', vol: 0.09 },
  { freq: N.B4, dur: 1.6, type: 'sawtooth', vol: 0.10 },
  { freq: N.A4, dur: 1.6, type: 'sawtooth', vol: 0.09 },
  // Frase B — desenvolvimento descendente (~6.4s) [NOVO — 0809-47]
  { freq: N.G4, dur: 1.6, type: 'sawtooth', vol: 0.09 },
  { freq: N.F4, dur: 1.6, type: 'sawtooth', vol: 0.08 },
  { freq: N.E4, dur: 1.6, type: 'sawtooth', vol: 0.10 },
  { freq: N.A4, dur: 1.6, type: 'sawtooth', vol: 0.09 },
];

// ===== Registro final das trilhas REMASTER =====
export const REMASTER_TRACKS: Record<TrackName, { melody: Note[]; bass: Note[] } & TrackLayers> = {
  ranch_summer: { melody: RM_RANCH_MELODY, bass: RM_RANCH_BASS, chords: RM_RANCH_CHORDS, counterMelody: RM_RANCH_COUNTER, percussion: RM_RANCH_PERC },
  ranch_summer_night: { melody: RM_RANCH_NIGHT_MELODY, bass: RM_RANCH_NIGHT_BASS, chords: RM_RANCH_NIGHT_CHORDS, counterMelody: RM_RANCH_NIGHT_COUNTER },
  ranch_summer_rain: { melody: RM_RANCH_RAIN_MELODY, bass: RM_RANCH_RAIN_BASS, chords: RM_RANCH_RAIN_CHORDS, counterMelody: RM_RANCH_RAIN_COUNTER },
  // --- Seasonal ranch tracks (Task 0809-20) ---
  // Reutilizam os mesmos arrays do TRACKS (mesma instrumentação base) —
  // mesma decisão tomada para elemental_boss. Ambos engines os tocam
  // de forma ligeiramente distinta (Web Audio puro vs Tone.js).
  ranch_autumn: { melody: RANCH_AUTUMN_MELODY, bass: RANCH_AUTUMN_BASS, chords: RANCH_AUTUMN_CHORDS, counterMelody: RANCH_AUTUMN_COUNTER },
  ranch_autumn_night: { melody: RANCH_AUTUMN_NIGHT_MELODY, bass: RANCH_AUTUMN_NIGHT_BASS, chords: RANCH_AUTUMN_NIGHT_CHORDS, counterMelody: RANCH_AUTUMN_NIGHT_COUNTER },
  ranch_autumn_rain: { melody: RANCH_AUTUMN_RAIN_MELODY, bass: RANCH_AUTUMN_RAIN_BASS, chords: RANCH_AUTUMN_RAIN_CHORDS, counterMelody: RANCH_AUTUMN_RAIN_COUNTER },
  ranch_winter: { melody: RANCH_WINTER_MELODY, bass: RANCH_WINTER_BASS, chords: RANCH_WINTER_CHORDS, counterMelody: RANCH_WINTER_COUNTER },
  ranch_winter_night: { melody: RANCH_WINTER_NIGHT_MELODY, bass: RANCH_WINTER_NIGHT_BASS, chords: RANCH_WINTER_NIGHT_CHORDS, counterMelody: RANCH_WINTER_NIGHT_COUNTER },
  ranch_winter_rain: { melody: RANCH_WINTER_RAIN_MELODY, bass: RANCH_WINTER_RAIN_BASS, chords: RANCH_WINTER_RAIN_CHORDS, counterMelody: RANCH_WINTER_RAIN_COUNTER },
  ranch_spring: { melody: RANCH_SPRING_MELODY, bass: RANCH_SPRING_BASS, chords: RANCH_SPRING_CHORDS, counterMelody: RANCH_SPRING_COUNTER },
  ranch_spring_night: { melody: RANCH_SPRING_NIGHT_MELODY, bass: RANCH_SPRING_NIGHT_BASS, chords: RANCH_SPRING_NIGHT_CHORDS, counterMelody: RANCH_SPRING_NIGHT_COUNTER },
  ranch_spring_rain: { melody: RANCH_SPRING_RAIN_MELODY, bass: RANCH_SPRING_RAIN_BASS, chords: RANCH_SPRING_RAIN_CHORDS, counterMelody: RANCH_SPRING_RAIN_COUNTER },
  // FIX 0809-58: melodias de combate revertidas para rep() (preserva identidade).
  // As extensões que fiz perdiam o caráter da melodia original e ficavam dessincronizadas
  // com as outras camadas. Bass/chords/perc mantêm composição nova (progressões harmônicas
  // que funcionam em qualquer ordem, sem perder a identidade).
  battle: { melody: rep(RM_BATTLE_MELODY, 2), bass: RM_BATTLE_BASS, chords: RM_BATTLE_CHORDS, percussion: RM_BATTLE_PERC },
  boss: { melody: rep(RM_BOSS_MELODY, 2), bass: RM_BOSS_BASS, chords: RM_BOSS_CHORDS, counterMelody: rep(RM_BOSS_COUNTER, 4), percussion: RM_BOSS_PERC },
  tunnel: { melody: rep(RM_TUNNEL_MELODY, 2), bass: RM_TUNNEL_BASS, chords: RM_TUNNEL_CHORDS, counterMelody: rep(RM_TUNNEL_COUNTER, 5), percussion: RM_TUNNEL_PERC },
  title: { melody: RM_TITLE_MELODY, bass: RM_TITLE_BASS, chords: RM_TITLE_CHORDS, counterMelody: RM_TITLE_COUNTER },
  death: { melody: RM_DEATH_MELODY, bass: RM_DEATH_BASS, chords: RM_DEATH_CHORDS, counterMelody: RM_DEATH_COUNTER },
  // LIST-0609-BATCH3: elemental_boss reusa os mesmos arrays do TRACKS (eles já
  // foram escritos em estilo remaster — triangle + sine + counterMelody suave).
  // Não há versão RM_ separada porque a instrumentação é a mesma para os dois engines.
  elemental_boss: { melody: rep(ELEMENTAL_BOSS_MELODY, 2), bass: rep(ELEMENTAL_BOSS_BASS, 2), chords: ELEMENTAL_BOSS_CHORDS.slice(0, 6), counterMelody: rep(ELEMENTAL_BOSS_COUNTER, 2) },
};
