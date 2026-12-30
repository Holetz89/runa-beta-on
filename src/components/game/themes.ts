// Temas de lugar (composições próprias): cidade, masmorra e coliseu.
// Unidades: 0.5 = 1 tempo; 2 = 1 compasso. 16 compassos; cada trecho do player = 4.
import type { Note } from './musicData';

const SEMI: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const hz = (n: string) => 440 * Math.pow(2, (SEMI[n.slice(0, -1).replace('Bb', 'A#').replace('Eb', 'D#').replace('Ab', 'G#')] - 9) / 12 + (Number(n.slice(-1)) - 4));
const note = (n: string, dur: number, vol: number, instrument: string, overlap = false): Note =>
  ({ freq: n === '-' ? 0 : hz(n), dur, type: 'sine', vol, instrument, overlap });
const line = (text: string, vol: number, instrument: string): Note[] => text.trim().split(/\s+/).map((tok) => {
  const [n, d] = tok.split(':');
  return note(n, Number(d), vol, instrument);
});
// Um compasso por item: "baixo quinta voz voz voz"
const bars = (text: string) => text.split(/[|\n]/).map((b) => b.trim()).filter(Boolean).map((b) => b.split(/\s+/));
// Bateria de um compasso em colcheias: B bumbo, C caixa/tambor, p prato, . pausa
const beatBar = (pattern: string, count = 16): Note[] => Array.from({ length: count }, () => pattern.split('')).flat()
  .map((k) => ({ freq: k === 'B' ? 60 : k === 'C' ? 200 : k === 'p' ? 800 : 0, dur: 0.25, type: 'sine' as const, vol: k === 'B' ? 0.2 : k === 'C' ? 0.13 : 0.05 }));

// ===== Cidade: praça de encontro, calorosa e animada (Sol maior) =====
const CITY_BARS = bars(`
  G2 D3 B3 D4 G4 | C3 G3 C4 E4 G4 | G2 D3 B3 D4 G4 | D3 A3 A3 D4 F#4
  E3 B3 B3 E4 G4 | C3 G3 C4 E4 G4 | A2 E3 C4 E4 A4 | D3 A3 C4 D4 F#4
  G2 D3 B3 D4 G4 | B2 F#3 B3 D4 F#4 | C3 G3 C4 E4 G4 | D3 A3 A3 D4 F#4
  E3 B3 B3 E4 G4 | C3 G3 C4 E4 G4 | D3 A3 C4 D4 F#4 | G2 D3 B3 D4 G4
`);
export const CITY_THEME = {
  melody: line(`
    D5:.75 B4:.25 G4:.5 A4:.25 B4:.25   C5:.75 E5:.25 G5:.5 E5:.5
    D5:.5 B4:.25 D5:.25 G5:.75 F#5:.25   E5:.5 D5:.5 A4:1
    B4:.75 E5:.25 G5:.5 F#5:.25 E5:.25   E5:.5 C5:.5 G4:.5 C5:.5
    A4:.25 C5:.25 E5:.5 A5:.75 G5:.25   F#5:.75 E5:.25 D5:1
    G5:.75 D5:.25 B4:.5 D5:.5   F#5:.75 D5:.25 B4:1
    E5:.25 F#5:.25 G5:.5 E5:.5 C5:.5   D5:.5 F#5:.5 A5:1
    G5:.5 E5:.25 G5:.25 B5:.75 G5:.25   E5:.5 G5:.5 C5:.5 E5:.5
    A4:.25 B4:.25 C5:.25 E5:.25 D5:.5 F#4:.5   G4:1.5 -:.5
  `, 0.22, 'flute'),
  bass: CITY_BARS.flatMap(([r, f]) => [note(r, 0.75, 0.2, 'bass'), note(r, 0.25, 0.12, 'bass'), note(f, 1, 0.16, 'bass')]),
  // dedilhado: pausa no tempo forte, acorde no contratempo
  chords: CITY_BARS.flatMap(([, , a, b, c]) => [0, 1].flatMap(() => [note('-', 0.5, 0, 'pluck'), note(a, 0.5, 0.07, 'pluck'), note(b, 0.5, 0.07, 'pluck', true), note(c, 0.5, 0.07, 'pluck', true)])),
  counterMelody: CITY_BARS.map((bar) => note(bar[3], 2, 0.07, 'harmonica')),
  percussion: beatBar('BpCpBBCp'),
};

// ===== Masmorra: exploração, passos cautelosos e ecos (Ré menor) =====
const DUNGEON_BARS = bars(`
  D2 A2 D3 F3 A3 | D2 A2 D3 F3 A3 | A#1 F2 D3 F3 A#3 | A1 E2 C#3 E3 A3
  D2 A2 D3 F3 A3 | G1 D2 D3 G3 A#3 | D#2 A#2 D#3 G3 A#3 | A1 E2 C#3 E3 A3
  G1 D2 D3 G3 A#3 | D2 A2 D3 F3 A3 | A#1 F2 D3 F3 A#3 | F2 C3 C3 F3 A3
  G1 D2 D3 G3 A#3 | D#2 A#2 D#3 G3 A#3 | A1 E2 C#3 E3 G3 | A1 E2 C#3 E3 A3
`);
export const DUNGEON_THEME = {
  melody: line(`
    -:.5 D4:.5 A4:1   G4:.25 F4:.25 E4:.5 D4:1
    -:.5 F4:.5 D5:1   C#5:.75 E4:.25 A4:1
    -:.5 A4:.5 F5:.75 E5:.25   D5:.5 A#4:.5 G4:1
    -:.5 G4:.5 D#5:.75 D5:.25   C#5:1.5 -:.5
    G4:.5 A#4:.5 D5:1   F5:.75 E5:.25 D5:.5 A4:.5
    -:.5 D5:.5 A#4:.5 F4:.5   A4:1.5 C5:.5
    A#4:.75 A4:.25 G4:1   D#4:.5 G4:.5 A#4:1
    A4:.5 G4:.5 E4:.5 C#4:.5   A3:1.5 -:.5
  `, 0.18, 'bell'),
  bass: DUNGEON_BARS.flatMap(([r, f]) => [note(r, 0.5, 0.2, 'bass'), note('-', 0.5, 0, 'bass'), note(r, 0.5, 0.12, 'bass'), note(f, 0.5, 0.12, 'bass')]),
  chords: DUNGEON_BARS.flatMap(([, , a, b, c]) => [a, b, c].map((n, i) => note(n, 2, 0.045, 'strings', i > 0))),
  // gotejar de notas curtas subindo e descendo o acorde
  counterMelody: DUNGEON_BARS.flatMap(([, , a, b, c]) => [a, b, c, b, a, b, c, b].map((n) => ({ ...note(n, 0.25, 0.05, 'pluck'), freq: hz(n) * 2 }))),
  percussion: beatBar('B.....p.'),
};

// ===== Coliseu: desafio de líder, fanfarra e marcha rápida (Dó menor) =====
const COLISEUM_BARS = bars(`
  C2 G2 D#3 G3 C4 | C2 G2 D#3 G3 C4 | G#1 D#2 C3 D#3 G#3 | A#1 F2 D3 F3 A#3
  C2 G2 D#3 G3 C4 | F2 C3 F3 G#3 C4 | G1 D2 D3 F3 B3 | G1 D2 D3 G3 B3
  G#1 D#2 C3 D#3 G#3 | A#1 F2 D3 F3 A#3 | D#2 A#2 D#3 G3 A#3 | C2 G2 D#3 G3 C4
  F2 C3 F3 G#3 C4 | G#1 D#2 C3 D#3 G#3 | G1 D2 D3 F3 B3 | G1 D2 D3 G3 B3
`);
export const COLISEUM_THEME = {
  melody: line(`
    C5:.25 C5:.25 G4:.25 C5:.25 D#5:.75 D5:.25   C5:.25 D5:.25 D#5:.25 F5:.25 G5:1
    G#5:.75 G5:.25 D#5:.5 C5:.5   D5:.25 D#5:.25 F5:.5 A#5:1
    G5:.25 G5:.25 D#5:.25 G5:.25 C6:.75 A#5:.25   G#5:.5 F5:.5 C5:.5 F5:.5
    G5:.75 F5:.25 D5:.5 B4:.5   G4:.25 B4:.25 D5:.25 F5:.25 G5:1
    C5:.5 D#5:.5 G#5:.75 G5:.25   F5:.5 D5:.5 A#4:1
    D#5:.25 F5:.25 G5:.5 A#5:.5 G5:.5   C6:1.5 G5:.5
    F5:.5 G#5:.5 C6:.5 G#5:.5   D#5:.5 G5:.5 G#5:.5 C6:.5
    B5:.75 G#5:.25 G5:.5 F5:.5   D5:.25 D#5:.25 F5:.25 G5:.25 B5:1
  `, 0.24, 'brass'),
  bass: COLISEUM_BARS.flatMap(([r, f]) => [r, r, f, r, r, r, f, f].map((n, i) => note(n, 0.25, i % 4 ? 0.14 : 0.2, 'bass'))),
  chords: COLISEUM_BARS.flatMap(([, , a, b, c]) => [0.75, 0.75, 0.5].flatMap((d) => [note(a, d, 0.055, 'strings'), note(b, d, 0.055, 'strings', true), note(c, d, 0.055, 'strings', true)])),
  counterMelody: COLISEUM_BARS.map((bar) => note(bar[4], 2, 0.09, 'harmonica')),
  percussion: beatBar('BpCpBBCC'),
};
