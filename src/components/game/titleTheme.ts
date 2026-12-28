// Tema do título (composição própria): Ré maior, 16 compassos, aventura e nostalgia.
// Unidades: 0.5 = 1 tempo; 2 = 1 compasso. Cada trecho do player = 4 compassos.
import type { Note } from './musicData';

const SEMI: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const hz = (n: string) => 440 * Math.pow(2, (SEMI[n.slice(0, -1)] - 9) / 12 + (Number(n.slice(-1)) - 4));
// "A4:.25 C#5:.75" -> notas em sequência
const line = (text: string, vol: number, instrument: string): Note[] => text.trim().split(/\s+/).map((tok) => {
  const [n, d] = tok.split(':');
  return { freq: hz(n), dur: Number(d), type: 'triangle', vol, instrument };
});

const MELODY = `
  D4:.25 F#4:.25 A4:1 F#4:.25 A4:.25    E5:1.25 D5:.25 C#5:.5
  D5:.75 C#5:.25 B4:.5 F#4:.5           B4:1.5 A4:.25 G4:.25
  D4:.25 F#4:.25 A4:1 F#4:.25 A4:.25    F#5:1.25 E5:.25 C#5:.5
  D5:.5 B4:.5 G5:.75 F#5:.25            E5:2
  F#5:1 D5:.5 B4:.5                     G5:.75 F#5:.25 D5:1
  A5:1.25 F#5:.25 D5:.5                 E5:.75 C#5:.25 A4:1
  B4:.5 D5:.5 G5:.5 B5:.5               A5:1 F#5:.5 D5:.5
  G5:.5 F#5:.5 E5:.5 B4:.5              C#5:.5 E5:.5 A4:1
`;

// Um acorde por compasso: baixo (tônica e quinta), três vozes e a segunda voz.
const BARS = `
  D2 A2 D3 F#3 A3 F#4 | C#2 A2 C#3 E3 A3 E4 | B1 F#2 B2 D3 F#3 D4 | G1 D2 G2 B2 D3 B3
  D2 A2 D3 F#3 A3 F#4 | F#2 C#2 F#3 A3 C#4 A4 | G1 D2 G3 B3 D4 B4 | A1 E2 A2 C#3 E3 C#4
  B1 F#2 B2 D3 F#3 D4 | G1 D2 G3 B3 D4 B4 | D2 A2 D3 F#3 A3 F#4 | A1 E2 A2 C#3 E3 C#4
  G1 D2 G2 B2 D3 D4 | D2 A2 D3 F#3 A3 F#4 | E2 B2 E3 G3 B3 G4 | A1 E2 A2 C#3 E3 E4
`.split(/[|\n]/).map((b) => b.trim()).filter(Boolean).map((b) => b.split(/\s+/));

const note = (n: string, dur: number, vol: number, instrument: string, overlap = false): Note =>
  ({ freq: hz(n), dur, type: 'sine', vol, instrument, overlap });

export const TITLE_THEME = {
  melody: line(MELODY, 0.28, 'flute'),
  bass: BARS.flatMap(([root, fifth]) => [note(root, 1, 0.2, 'bass'), note(fifth, 1, 0.15, 'bass')]),
  chords: BARS.flatMap(([, , a, b, c]) => [a, b, c].map((n, i) => note(n, 2, 0.06, 'strings', i > 0))),
  counterMelody: BARS.map((bar) => note(bar[5], 2, 0.08, 'harmonica')),
};
