// Lista de nomes para monstros do Runa Rancher
// Nomes simples (sem adjetivos/pronomes compostos) - cada nome e uma palavra unica.
// Nomes baseados na natureza do elemento + nomes comuns sem relacao elemental.
import type { ElementKey } from './types';

export const MONSTER_NAMES: Record<ElementKey, string[]> = {
  // Ignis: nomes evocando fogo, calor, chamas, vermelho
  ignis: [
    'Drako', 'Pyr', 'Vermil', 'Brasa', 'Cinza', 'Ifrit', 'Magma', 'Flama', 'Rubra', 'Ignis',
    'Vulcan', 'Piro', 'Scorch', 'Ember', 'Blaze', 'Cinder', 'Kindle', 'Tinder', 'Forge', 'Anvil',
    'Solaris', 'Phoenix', 'Pyros', 'Helios', 'Adar', 'Agni', 'Nuri', 'Seraphine', 'Vesta', 'Hephaestus',
  ],
  // Terra: nomes evocando pedra, terra, montanha, robustez
  terra: [
    'Goron', 'Tita', 'Granito', 'Onyx', 'Magna', 'Kronos', 'Pedra', 'Monolito', 'Garr', 'Boulder',
    'Terra', 'Geo', 'Atlas', 'Tecton', 'Crag', 'Bedrock', 'Golem', 'Obsidian', 'Slate', 'Flint',
    'Pebble', 'Cobble', 'Granite', 'Marble', 'Quartz', 'Basalt', 'Gabbro', 'Schist', 'Talus', 'Avalon',
  ],
  // Aqua: nomes evocando agua, mar, fluidez, azul
  aqua: [
    'Naiad', 'Marlin', 'Voda', 'Coral', 'Mira', 'Undin', 'Nerita', 'Maru', 'Ondina', 'Azul',
    'Aqua', 'Mar', 'Rio', 'Lago', 'Onda', 'Corrente', 'Mira', 'Nerita', 'Maru', 'Stream',
    'Brook', 'Creek', 'Ripple', 'Tide', 'Wave', 'Triton', 'Poseidon', 'Nereida', 'Coralie', 'Marina',
  ],
  // Ventus: nomes evocando vento, ar, ceu, leveza
  ventus: [
    'Sylph', 'Zefir', 'Aero', 'Brisa', 'Cirro', 'Fujin', 'Aeolus', 'Gale', 'Nimbus', 'Cael',
    'Ventus', 'Anemo', 'Aura', 'Zephyr', 'Mistral', 'Sirocco', 'Chinook', 'Levant', 'Tramont', 'Boreas',
    'Notus', 'Eurus', 'Auster', 'Caurus', 'Volant', 'Aether', 'Skye', 'Cumulus', 'Stratus', 'Cirrus',
  ],
  // Umbra: nomes evocando sombra, escuridao, noite, misterio
  umbra: [
    'Noctis', 'Nyx', 'Shade', 'Raven', 'Tenebris', 'Kael', 'Morwen', 'Erebus', 'Lilith', 'Vesper',
    'Umbra', 'Penumbra', 'Obsidian', 'Onyx', 'Eclipse', 'Dusk', 'Gloom', 'Hollow', 'Wraith', 'Specter',
    'Phantom', 'Revenant', 'Umbriel', 'Stygian', 'Erebo', 'Hades', 'Thanatos', 'Morpheus', 'Somnus', 'Noctua',
  ],
  // Lux: nomes evocando luz, brilho, dia, claridade
  lux: [
    'Lumen', 'Solis', 'Aura', 'Seraph', 'Eos', 'Helia', 'Claria', 'Apola', 'Aurora', 'Phos',
    'Lux', 'Clar', 'Splendor', 'Radiant', 'Lucia', 'Lucian', 'Elio', 'Apollon', 'Mithra', 'Savitr',
    'Dawn', 'Daybreak', 'Sunbeam', 'Starlight', 'Gleam', 'Glory', 'Halo', 'Nimbus', 'Lucere', 'Fulgur',
  ],
};

// Nomes comuns (sem relacao elemental) - usados quando o jogador quer um nome neutro.
// 30 nomes genericos que combinam com qualquer monstro.
export const COMMON_NAMES: string[] = [
  'Aria', 'Bolt', 'Echo', 'Frost', 'Glade', 'Haven', 'Iris', 'Jade', 'Kite', 'Luna',
  'Mist', 'Nova', 'Onyx', 'Pax', 'Quartz', 'Rune', 'Sage', 'Thorn', 'Umbra', 'Vale',
  'Wisp', 'Zen', 'Ash', 'Breeze', 'Crest', 'Dusk', 'Ember', 'Fawn', 'Glim', 'Hush',
];

// REMOVIDO: NAME_PREFIXES (adjetivos compostos) - usuario pediu para evitar nomes compostos.
// Agora generateRandomName retorna apenas nomes simples (uma palavra).

export const WILD_ADJECTIVES: string[] = [
  'Selvagem', 'Feroz', 'Antigo', 'Bravo', 'Mystico', 'Cruel', 'Primitivo', 'Sombrio',
];

export const WILD_NAMES: Record<ElementKey, string[]> = {
  ignis: ['Piranha', 'Brasa', 'Vulcao', 'Crispim', 'Escorpiao'],
  terra: ['Golem', 'Rochedo', 'Barreira', 'Monolito', 'Tita'],
  aqua: ['Tsunami', 'Mergulhao', 'Correnteza', 'Vortice', 'Abismo'],
  ventus: ['Tornado', 'Redemoinho', 'Zefiro', 'Furacao', 'Tempestade'],
  umbra: ['Sombra', 'Eclipse', 'Noturno', 'Espectro', 'Fantasma'],
  lux: ['Aurora', 'Esplendor', 'Radiante', 'Prisma', 'Celestial'],
};

// Gera um nome aleatorio simples (sem adjetivos/pronomes compostos).
// 70% chance: nome elemental do elemento do monstro.
// 30% chance: nome comum (sem relacao elemental).
export function generateRandomName(element: ElementKey): string {
  const names = MONSTER_NAMES[element];
  // 30% de chance de usar um nome comum (sem relacao elemental)
  if (Math.random() < 0.3) {
    return COMMON_NAMES[Math.floor(Math.random() * COMMON_NAMES.length)];
  }
  if (!names || names.length === 0) return 'Sem Nome';
  return names[Math.floor(Math.random() * names.length)];
}

export function generateWildName(element: ElementKey, isAlpha: boolean = false): string {
  const adj = WILD_ADJECTIVES[Math.floor(Math.random() * WILD_ADJECTIVES.length)];
  const animals = WILD_NAMES[element];
  const animal = animals[Math.floor(Math.random() * animals.length)];
  const prefix = isAlpha ? 'Alfa ' : '';
  return `${prefix}${adj} ${animal}`;
}
