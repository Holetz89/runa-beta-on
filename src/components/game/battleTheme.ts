// Tema de batalha do modo Adaptativo (composição própria): Lá menor, 16 compassos.
// Unidades: 0.5 = 1 tempo; 2 = 1 compasso. Parte A (tema) + parte B (voo).
import type { Note } from './musicData';
import type { Chord } from './musicEngineN';

const SEMI: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const hz = (n: string) => 440 * Math.pow(2, (SEMI[n.slice(0, -1)] - 9) / 12 + (Number(n.slice(-1)) - 4));
// "A4:.25 C5:.75" -> notas
const line = (text: string, vol: number): Note[] => text.trim().split(/\s+/).map((tok) => {
  const [n, d] = tok.split(':');
  return { freq: hz(n), dur: Number(d), type: 'triangle', vol };
});

const MELODY = `
  A4:.25 C5:.25 E5:.75 D5:.25 C5:.25 D5:.25   E5:.75 C5:.25 A4:1
  A4:.25 C5:.25 F5:.75 E5:.25 D5:.25 C5:.25   D5:.75 B4:.25 G4:.5 B4:.25 D5:.25
  A4:.25 C5:.25 E5:.75 D5:.25 E5:.25 G5:.25   A5:1 G5:.25 E5:.25 C5:.25 E5:.25
  F5:.75 E5:.25 D5:.5 C5:.5                   B4:.75 C5:.25 B4:.25 G#4:.25 E4:.5
  G5:1 E5:.5 G5:.5                            D5:.75 B4:.25 D5:.5 G5:.5
  A5:1 E5:.5 C5:.5                            B4:.75 C5:.25 B4:.5 G4:.5
  A4:.5 C5:.5 F5:.5 A5:.5                     G5:.75 F5:.25 E5:.5 C5:.5
  D5:.25 E5:.25 F5:.25 A5:.25 D5:.5 F5:.5     E5:.5 G#5:.5 B5:.5 G#5:.25 E5:.25
`;
// Segunda voz: uma nota longa por compasso.
const COUNTER = `E4:2 C4:2 C4:2 D4:2 E4:2 E4:2 C4:2 B3:2 E4:2 D4:2 E4:2 E4:2 F4:2 E4:2 F4:2 G#4:2`;
const PROGRESSION = 'Am Am F G Am Am F E C G Am Em F C Dm E';

export const BATTLE_THEME = {
  melody: line(MELODY, 0.26),
  counterMelody: line(COUNTER, 0.12),
  bass: line('A2:2', 0.2), // só indica a tônica; o baixo é gerado dos acordes
  chords: undefined as Note[] | undefined,
  percussion: undefined as Note[] | undefined,
};

const chordList = (progression: string): Chord[] => progression.split(' ').map((name, i) => {
  const root = SEMI[name.replace('m', '')];
  return { at: i * 2, len: 2, root, tones: [0, name.endsWith('m') ? 3 : 4, 7].map((d) => (root + d) % 12) };
});
export const BATTLE_CHORDS = chordList(PROGRESSION);

// Variação de sequência: mais NOTAS (bordaduras dentro do acorde), não só andamento.
// Nível 1 liga as notas longas com uma passagem; nível 2 desdobra as médias e longas em colcheias.
export function ornament(level: 1 | 2, alt = false): Note[] {
  const out: Note[] = [];
  let time = 0;
  const chords = alt ? BATTLE_B_CHORDS : BATTLE_CHORDS;
  for (const note of (alt ? BATTLE_B_THEME : BATTLE_THEME).melody) {
    const chord = chords[Math.floor(time / 2 + 1e-6) % chords.length];
    time += note.dur;
    // notas do acorde em duas oitavas ao redor da nota
    const near = chord.tones.flatMap((pc) => [3, 4, 5, 6].map((o) => 440 * Math.pow(2, (pc - 9) / 12 + (o - 4))));
    const up = Math.min(...near.filter((f) => f > note.freq * 1.03));
    const down = Math.max(...near.filter((f) => f < note.freq * 0.97));
    const add = (freq: number, dur: number, vol = note.vol) => out.push({ ...note, freq, dur, vol });
    if (level === 1 && note.dur >= 1) { // uma só nota de passagem, sem repique
      add(note.freq, note.dur - 0.5);
      add(up, 0.5, (note.vol || 0.2) * 0.8);
    } else if (level === 2 && note.dur >= 0.5) { // colcheias: cheio sem correria
      const figure = [note.freq, up, note.freq, down];
      for (let i = 0; i < Math.round(note.dur / 0.25); i++) add(figure[i % 4], 0.25, (note.vol || 0.2) * (i % 4 ? 0.8 : 1));
    } else add(note.freq, note.dur);
  }
  return out;
}

// ===== Segundo tema de batalha: Ré menor, sincopado e saltado (aventura, menos marcha) =====
const MELODY_B = `
  D5:.75 A4:.75 D5:.5                         F5:.25 E5:.25 D5:.5 A4:.5 C5:.5
  A#4:.75 D5:.75 F5:.5                        G5:.5 E5:.25 C5:.25 G4:1
  D5:.75 A4:.75 D5:.5                         F5:.25 G5:.25 A5:.5 F5:.5 D5:.5
  G5:.75 A#5:.75 G5:.5                        A5:1 E5:.25 C#5:.25 A4:.5
  F5:.5 A5:.75 G5:.25 F5:.5                   E5:.5 G5:.75 E5:.25 C5:.5
  D5:.5 F5:.75 D5:.25 A#4:.5                  C5:.25 D5:.25 E5:.5 A5:1
  A#4:.25 D5:.25 G5:.75 F5:.25 D5:.5          C5:.25 E5:.25 A5:.75 G5:.25 E5:.5
  F5:.25 E5:.25 D5:.25 A#4:.25 D5:.5 F5:.5    E5:.5 C#5:.5 A4:.25 C#5:.25 E5:.5
`;
const COUNTER_B = `A4:2 D4:2 F4:2 E4:2 A4:2 D5:2 D5:2 C#5:2 C5:2 C5:2 A#4:2 A4:2 D5:2 C5:2 A#4:2 C#5:2`;
export const BATTLE_B_THEME = {
  melody: line(MELODY_B, 0.26),
  counterMelody: line(COUNTER_B, 0.12),
  bass: line('D2:2', 0.2),
  chords: undefined as Note[] | undefined,
  percussion: undefined as Note[] | undefined,
};
export const BATTLE_B_CHORDS = chordList('Dm Dm A# C Dm Dm Gm A F C A# Am Gm Am A# A');

// ===== Tema de chefe: Mi menor, motivo martelado com trítono (ameaça) =====
const BOSS_MELODY = `
  E4:.25 E4:.25 B4:.75 A#4:.25 B4:.25 G4:.25   E4:.25 G4:.25 B4:.5 E5:1
  C5:.25 C5:.25 G5:.75 F#5:.25 E5:.25 C5:.25   D#5:.75 F#5:.25 B4:1
  E4:.25 E4:.25 B4:.75 A#4:.25 B4:.25 G4:.25   E4:.25 G4:.25 B4:.5 E5:.5 G5:.5
  E5:.75 G5:.25 C6:.5 G5:.5                    F#5:.5 A5:.5 D5:.5 F#5:.5
  A5:1 E5:.5 C5:.5                             G5:1 B4:.5 E5:.5
  F5:1 C5:.5 A4:.5                             D#5:.5 F#5:.5 B5:1
  C6:.75 B5:.25 A5:.5 E5:.5                    G5:.75 E5:.25 C5:.5 E5:.5
  F#5:.25 D#5:.25 F#5:.25 B5:.25 A5:.5 F#5:.5  D#5:.25 E5:.25 F#5:.25 G5:.25 F#5:.25 D#5:.25 B4:.5
`;
export const BOSS_THEME = {
  melody: line(BOSS_MELODY, 0.28),
  counterMelody: undefined as Note[] | undefined,
  bass: line('E2:2', 0.2),
  chords: undefined as Note[] | undefined,
  percussion: undefined as Note[] | undefined,
};
export const BOSS_CHORDS = chordList('Em Em C B Em Em C D Am Em F B Am C B B');
