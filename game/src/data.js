// Lantern Tide — the cove's fish, tackle and day palettes.
// Every name here is invented for this game; weights are kilograms, values are coins.

export const SPECIES = [
  // id, name, rarity 1..5, weight range, base value, preferred depth 0..1, strength, colours, note
  { id: 'minnow',   name: 'Copper Minnow',   rarity: 1, wMin: 0.1, wMax: 0.6,  value: 6,   depth: 0.15, strength: 0.25, body: '#c98a4b', belly: '#f2d5a0', fin: '#8a5a2b', shape: 'slim',  note: 'Darts at anything that glitters.' },
  { id: 'perch',    name: 'Lantern Perch',   rarity: 1, wMin: 0.3, wMax: 1.4,  value: 12,  depth: 0.35, strength: 0.4,  body: '#d9a441', belly: '#f7e3ae', fin: '#a86f1d', shape: 'round', note: 'Its stripes glow faintly at dusk.' },
  { id: 'mullet',   name: 'Grey Mullet',     rarity: 1, wMin: 0.4, wMax: 1.8,  value: 14,  depth: 0.25, strength: 0.45, body: '#8fa3ad', belly: '#dfe9ec', fin: '#5d707a', shape: 'slim',  note: 'A steady puller, never panics.' },
  { id: 'bream',    name: 'Velvet Bream',    rarity: 2, wMin: 0.6, wMax: 2.6,  value: 26,  depth: 0.5,  strength: 0.55, body: '#7d6ba8', belly: '#cfc3e8', fin: '#55457c', shape: 'round', note: 'Deep-bodied and stubborn in the current.' },
  { id: 'trout',    name: 'Ember Trout',     rarity: 2, wMin: 0.5, wMax: 2.2,  value: 30,  depth: 0.4,  strength: 0.65, body: '#b8543f', belly: '#f3c39a', fin: '#7e3423', shape: 'slim',  note: 'Leaps twice before it tires. Usually.' },
  { id: 'catfish',  name: 'Mudwhisker',      rarity: 2, wMin: 1.0, wMax: 4.5,  value: 34,  depth: 0.85, strength: 0.7,  body: '#5c6650', belly: '#b9c0a4', fin: '#3e4636', shape: 'long',  note: 'Lives in the cove floor mud, whiskers first.' },
  { id: 'koi',      name: 'Paper Koi',       rarity: 3, wMin: 0.8, wMax: 3.0,  value: 65,  depth: 0.3,  strength: 0.6,  body: '#e8e2d4', belly: '#ffffff', fin: '#c7432f', shape: 'round', note: 'White as a festival lantern, red as its seal.' },
  { id: 'pike',     name: 'Glass Pike',      rarity: 3, wMin: 1.2, wMax: 5.0,  value: 72,  depth: 0.55, strength: 0.85, body: '#4f8f86', belly: '#cfe8dd', fin: '#2f5f58', shape: 'long',  note: 'All teeth and bad temper. Mind the line.' },
  { id: 'eel',      name: 'Ribbon Eel',      rarity: 3, wMin: 0.7, wMax: 2.8,  value: 68,  depth: 0.9,  strength: 0.8,  body: '#3d4a7a', belly: '#93a5d8', fin: '#27335c', shape: 'eel',   note: 'Ties itself in knots around your patience.' },
  { id: 'sturgeon', name: 'Old Sturgeon',    rarity: 4, wMin: 3.0, wMax: 11.0, value: 150, depth: 0.8,  strength: 1.0,  body: '#6b6f7d', belly: '#c9ccd4', fin: '#454a57', shape: 'long',  note: 'Older than the pier. The pier knows it.' },
  { id: 'moonfish', name: 'Moonfish',        rarity: 4, wMin: 1.5, wMax: 4.0,  value: 165, depth: 0.45, strength: 0.9,  body: '#d8dce8', belly: '#ffffff', fin: '#9aa5c4', shape: 'disc',  note: 'A silver coin that swims. Only bites at dusk.' },
  { id: 'king',     name: 'Tide King',       rarity: 5, wMin: 5.0, wMax: 16.0, value: 420, depth: 0.65, strength: 1.25, body: '#274b73', belly: '#f0c75e', fin: '#c7432f', shape: 'round', note: 'Crowned in gold. One per season, if the cove agrees.' },
];

export const UPGRADES = [
  { id: 'rod',  name: 'Reed Rod',      icon: 'Rod', blurb: 'Reels fish in faster.',        prices: [60, 120, 220, 380, 600] },
  { id: 'line', name: 'Braided Line',  icon: 'Line', blurb: 'Holds more tension before it snaps.', prices: [50, 110, 200, 340, 540] },
  { id: 'lure', name: 'Glow Lure',     icon: 'Lure', blurb: 'Rarer fish notice your cast.', prices: [70, 140, 250, 420, 650] },
  { id: 'bait', name: 'Sweet Bait',    icon: 'Bait', blurb: 'Fish bite sooner.',            prices: [40, 90, 170, 300, 480] },
];

// Sky/water palettes as the day slides from afternoon to lantern-lit dusk (t: 0..1).
export const DAY_PHASES = [
  { at: 0.0, skyTop: '#7ec8e3', skyMid: '#cdeef5', skyLow: '#fdf3d8', sun: '#fff3b0', waterTop: '#3d9db8', waterDeep: '#14506e', hill: '#5d8a72' },
  { at: 0.45, skyTop: '#5a7fc4', skyMid: '#f2b880', skyLow: '#ffd9a0', sun: '#ffb347', waterTop: '#2f7d9e', waterDeep: '#0f4060', hill: '#46655c' },
  { at: 0.8, skyTop: '#2c3a6e', skyMid: '#b45a7a', skyLow: '#ff9e6b', sun: '#ff7e47', waterTop: '#256b8c', waterDeep: '#0a2f4d', hill: '#2f4a4a' },
  { at: 1.0, skyTop: '#141c3d', skyMid: '#3d3468', skyLow: '#7a4a6b', sun: '#e8ecf7', waterTop: '#17486b', waterDeep: '#061e33', hill: '#1d3238' },
];

export function quotaForDay(day) {
  return Math.round(110 * Math.pow(1.45, day - 1));
}

export const DAY_SECONDS = 150;
