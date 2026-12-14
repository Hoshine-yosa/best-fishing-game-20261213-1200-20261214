// Lantern Tide — a dusk fishing day on a quiet cove.
// Aim at a spot on the water, hold to charge the cast, release to throw the line,
// strike when the bobber plunges, then work the tension: hold to reel, ease off
// when the fish runs, and never let the line sing past its limit. Sell the day's
// catch at the lantern shop, meet the harbour quota, and fill the catch log.
//
// Everything is drawn on one canvas and every sound is synthesized; the game is
// static files only and makes no network request.

import { SPECIES, UPGRADES, DAY_PHASES, DAY_SECONDS, quotaForDay } from './data.js';
import { ensureAudio, toggleMute, isMuted, sfx } from './audio.js';

const W = 1280;
const H = 720;
const SURFACE = 432;          // waterline y
const PIER_END = 308;         // right edge of the pier deck
const DECK_Y = 402;
const FISHER_X = 252;
const CAST_MIN_X = 410;
const CAST_MAX_X = 1190;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
canvas.width = W;
canvas.height = H;

// ---------- small utilities ----------
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist2 = (x1, y1, x2, y2) => (x1 - x2) ** 2 + (y1 - y2) ** 2;

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function mixHex(a, b, t) {
  const ca = hexRgb(a); const cb = hexRgb(b);
  return `rgb(${ca.map((v, i) => Math.round(lerp(v, cb[i], t))).join(',')})`;
}

// Seeded RNG so ?seed= and the screenshot scenes are reproducible.
const params = new URLSearchParams(location.search);
let rngState = (parseInt(params.get('seed') || '20261214', 10) >>> 0) || 1;
function rand() {
  rngState ^= rngState << 13; rngState >>>= 0;
  rngState ^= rngState >> 17;
  rngState ^= rngState << 5; rngState >>>= 0;
  return rngState / 4294967296;
}
const randRange = (lo, hi) => lerp(lo, hi, rand());

function announce(text) { if (statusEl) statusEl.textContent = text; }

// ---------- game state ----------
const G = {
  screen: 'title',        // title | play | log | shop | dayend | gameover
  phase: 'aim',           // aim | charge | cast | wait | bite | reel | caught | escaped
  t: 0,
  day: 1,
  dayT: 0,                // 0..1 through the day
  coins: 40,
  earnedToday: 0,
  catchesToday: 0,
  totalCatches: 0,
  basket: [],             // {species, weight, value}
  log: {},                // speciesId -> {count, best}
  upgrades: { rod: 0, line: 0, lure: 0, bait: 0 },
  aimX: 820,
  power: 0,
  powerDir: 1,
  bobber: { x: 0, y: 0, vx: 0, vy: 0, landed: false },
  castQuality: 0,         // 0 normal, 1 perfect
  waitTimer: 0,
  biteTimer: 0,
  nibblesLeft: 0,
  approaching: null,      // ambient fish swimming to the bobber
  hooked: null,           // {species, weight, value, dist, tension, stamina, runT, running, x, y, thrash}
  lastCatch: null,
  message: '',
  messageT: 0,
  paused: false,
  shopReturn: 'play',
  daySummary: null,
  best: loadBest(),
  buttons: [],
  particles: [],
  ripples: [],
  ambient: [],
  stars: [],
  fireflies: [],
};

function loadBest() {
  try { return JSON.parse(localStorage.getItem('lantern-tide-best') || '{"day":0,"coins":0}'); }
  catch { return { day: 0, coins: 0 }; }
}
function saveBest() {
  try {
    G.best.day = Math.max(G.best.day, G.day);
    G.best.coins = Math.max(G.best.coins, G.coins);
    localStorage.setItem('lantern-tide-best', JSON.stringify(G.best));
  } catch { /* private mode: the cove keeps no records */ }
}

function palette() {
  const t = G.dayT;
  let a = DAY_PHASES[0]; let b = DAY_PHASES[DAY_PHASES.length - 1];
  for (let i = 0; i < DAY_PHASES.length - 1; i++) {
    if (t >= DAY_PHASES[i].at && t <= DAY_PHASES[i + 1].at) { a = DAY_PHASES[i]; b = DAY_PHASES[i + 1]; break; }
  }
  const f = b.at === a.at ? 0 : (t - a.at) / (b.at - a.at);
  const out = {};
  for (const k of Object.keys(a)) if (k !== 'at') out[k] = mixHex(a[k], b[k], f);
  return out;
}

// ---------- ambient life ----------
function spawnAmbient() {
  G.ambient = [];
  for (let i = 0; i < 15; i++) {
    const sp = SPECIES[Math.floor(rand() * 9)]; // common-to-rare swimmers
    G.ambient.push({
      species: sp,
      x: randRange(340, 1260),
      y: SURFACE + 40 + sp.depth * 210 + randRange(-24, 24),
      dir: rand() < 0.5 ? -1 : 1,
      speed: randRange(14, 34),
      size: randRange(0.5, 0.92) * (sp.shape === 'disc' ? 0.66 : sp.shape === 'round' ? 0.82 : 1),
      phase: rand() * Math.PI * 2,
    });
  }
  G.stars = Array.from({ length: 90 }, () => ({ x: rand() * W, y: rand() * 300, r: randRange(0.6, 1.8), tw: rand() * 6 }));
  G.fireflies = Array.from({ length: 26 }, () => ({ x: randRange(20, 500), y: randRange(240, 420), ph: rand() * 9 }));
}
spawnAmbient();

function splash(x, y, n = 16, colour = 'rgba(220,245,255,') {
  for (let i = 0; i < n; i++) {
    G.particles.push({
      x, y, vx: randRange(-70, 70), vy: randRange(-190, -40),
      life: randRange(0.35, 0.8), age: 0, r: randRange(1.4, 3.4), colour,
    });
  }
  G.ripples.push({ x, y: SURFACE + 3, r: 4, age: 0 });
}
function bubbles(x, y, n = 8) {
  for (let i = 0; i < n; i++) {
    G.particles.push({
      x: x + randRange(-14, 14), y: y + randRange(-8, 8),
      vx: randRange(-8, 8), vy: randRange(-46, -20),
      life: randRange(0.7, 1.5), age: 0, r: randRange(1.2, 3), colour: 'rgba(200,235,255,',
    });
  }
}
function say(text, seconds = 2.6) { G.message = text; G.messageT = seconds; announce(text); }

// ---------- fishing logic ----------
function rodTip() {
  // The rod bends with the phase: back while charging, forward on the cast,
  // deep arc while a fish pulls.
  let bend = 0;
  if (G.phase === 'charge') bend = -G.power * 46;
  if (G.phase === 'cast') bend = 30;
  if (G.phase === 'reel' && G.hooked) bend = 18 + G.hooked.tension * 0.45;
  if (G.phase === 'bite') bend = 16;
  return { x: FISHER_X + 96 + bend, y: DECK_Y - 148 + Math.abs(bend) * 0.55 };
}

function beginCharge() {
  if (G.screen !== 'play' || G.phase !== 'aim') return;
  G.phase = 'charge';
  G.power = 0;
  G.powerDir = 1;
}

function releaseCast() {
  if (G.phase !== 'charge') return;
  const landX = CAST_MIN_X + G.power * (CAST_MAX_X - CAST_MIN_X);
  G.castQuality = Math.abs(landX - G.aimX) < 30 ? 1 : 0;
  const tip = rodTip();
  const flight = 0.85 + G.power * 0.55;
  G.bobber = {
    x: tip.x, y: tip.y, landed: false, landX, flight, age: 0,
    vx: (landX - tip.x) / flight,
    vy: (SURFACE - tip.y) / flight - 0.5 * 620 * flight,
  };
  G.phase = 'cast';
  sfx.cast();
  if (G.castQuality) say('Perfect cast! The ring barely ripples.', 1.8);
}

function landBobber() {
  G.bobber.landed = true;
  G.bobber.x = G.bobber.landX;
  G.bobber.y = SURFACE;
  splash(G.bobber.x, SURFACE, 20);
  sfx.splash();
  G.phase = 'wait';
  const baitFactor = 1 - G.upgrades.bait * 0.13;
  G.waitTimer = randRange(2.6, 6.4) * baitFactor;
  G.waitTotal = G.waitTimer; // nibbles are scheduled as fractions of this
  G.nibblesLeft = 1 + Math.floor(rand() * 3);
  // Send the nearest ambient fish to investigate.
  let bestFish = null; let bestD = Infinity;
  for (const f of G.ambient) {
    const d = dist2(f.x, f.y, G.bobber.x, SURFACE + 60);
    if (d < bestD) { bestD = d; bestFish = f; }
  }
  G.approaching = bestFish;
}

function pickSpecies() {
  // Farther casts, later light, a glow lure and a perfect cast all tilt the
  // table toward rarer fish; depth follows the cast distance.
  const far = (G.bobber.x - CAST_MIN_X) / (CAST_MAX_X - CAST_MIN_X);
  const luck = far * 1.5 + G.dayT * 1.1 + G.upgrades.lure * 0.32 + G.castQuality * 0.55 + (G.day - 1) * 0.12;
  const weights = SPECIES.map((sp) => {
    const rarityW = Math.pow(0.42, sp.rarity - 1) * Math.pow(1 + luck, (sp.rarity - 1) * 0.85);
    const depthW = 1.15 - Math.abs(sp.depth - (0.2 + far * 0.7));
    return Math.max(0.001, rarityW * depthW);
  });
  let total = weights.reduce((a, b) => a + b, 0);
  let roll = rand() * total;
  for (let i = 0; i < SPECIES.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return SPECIES[i];
  }
  return SPECIES[0];
}

function startBite() {
  G.phase = 'bite';
  G.biteTimer = 0.9;
  splash(G.bobber.x, SURFACE, 12);
  sfx.bite();
  say('A bite! Strike now — Space or click!', 1.2);
}

function strike() {
  if (G.phase === 'wait') {
    // Struck at a nibble: the fish bolts.
    splash(G.bobber.x, SURFACE, 10);
    sfx.escape();
    say('Too soon — you struck at a nibble and scared it off.');
    resetToAim();
    return;
  }
  if (G.phase !== 'bite') return;
  const species = pickSpecies();
  const weight = +(species.wMin + (species.wMax - species.wMin) * Math.pow(rand(), 1.6)).toFixed(2);
  const value = Math.round(species.value * (0.55 + (weight / species.wMax) * 0.9));
  G.hooked = {
    species, weight, value,
    dist: 55 + species.strength * 38,
    tension: 30,
    stamina: 1,
    running: false,
    runT: randRange(0.8, 1.6),
    x: G.bobber.x, y: SURFACE + 60 + species.depth * 130,
    thrash: 0,
  };
  G.phase = 'reel';
  sfx.hook();
  bubbles(G.hooked.x, G.hooked.y, 12);
  say(`Hooked! Something ${species.rarity >= 4 ? 'heavy' : 'lively'} is on the line…`, 2);
}

function tensionCap() { return 100 + G.upgrades.line * 14; }

let reelClickT = 0;
function updateReel(dt, holding) {
  const h = G.hooked;
  if (!h) return;
  h.thrash += dt * (h.running ? 14 : 7);
  h.runT -= dt;
  if (h.runT <= 0) {
    h.running = !h.running;
    h.runT = h.running ? randRange(0.7, 1.5) * (0.6 + h.species.strength * 0.6) : randRange(0.9, 1.8);
    if (h.running) bubbles(h.x, h.y, 6);
  }
  const tired = 1.25 - h.stamina * 0.55; // a tired fish comes in easier
  if (holding) {
    h.dist -= (13 + G.upgrades.rod * 3.2) * tired * dt;
    h.tension += (h.running ? 34 + h.species.strength * 26 : 15 + h.species.strength * 9) * dt;
    reelClickT -= dt;
    if (reelClickT <= 0) { sfx.reelClick(); reelClickT = 0.09; }
    if (h.tension > tensionCap() * 0.82 && rand() < dt * 6) sfx.strain();
  } else {
    h.tension -= 42 * dt;
    if (h.running) h.dist += (7 + h.species.strength * 7) * dt;
  }
  // Keeping tension in the green band wears the fish out fastest.
  const cap = tensionCap();
  const inGreen = h.tension > cap * 0.34 && h.tension < cap * 0.76;
  h.stamina -= dt * (inGreen ? 0.16 : 0.045) * (holding ? 1 : 0.5);
  h.tension = clamp(h.tension, 0, cap + 30);
  // Fish position: distance maps to how far right/deep it fights.
  const targetX = FISHER_X + 130 + h.dist * 7.4;
  h.x = lerp(h.x, clamp(targetX, 400, 1210), 1 - Math.pow(0.001, dt));
  h.y = SURFACE + 46 + h.species.depth * 150 + Math.sin(h.thrash * 0.7) * 16 - (100 - h.dist) * 0.22;

  if (h.tension >= cap) {
    sfx.snap();
    splash(h.x, SURFACE, 18);
    say(`The line snapped! The ${h.species.name} keeps the lure as a trophy.`, 3.2);
    G.hooked = null;
    G.phase = 'escaped';
    G.waitTimer = 1.4;
    return;
  }
  if (h.dist > 138) {
    sfx.escape();
    say(`It shook the hook and vanished into the deep.`, 3);
    G.hooked = null;
    G.phase = 'escaped';
    G.waitTimer = 1.4;
    return;
  }
  if (h.dist <= 0 || h.stamina <= 0 && h.dist < 26) landCatch();
}

function landCatch() {
  const h = G.hooked;
  const entry = { species: h.species, weight: h.weight, value: h.value };
  G.basket.push(entry);
  G.catchesToday += 1;
  G.totalCatches += 1;
  const rec = G.log[h.species.id] || { count: 0, best: 0 };
  rec.count += 1;
  rec.best = Math.max(rec.best, h.weight);
  G.log[h.species.id] = rec;
  G.lastCatch = entry;
  if (!G.basketBestToday || entry.value > G.basketBestToday.value) G.basketBestToday = entry;
  G.hooked = null;
  G.phase = 'caught';
  splash(FISHER_X + 120, SURFACE, 26);
  sfx.caught(h.species.rarity);
  announce(`Caught a ${h.species.name}, ${h.weight} kilograms, worth ${h.value} coins. Catch number ${G.catchesToday} today.`);
}

function resetToAim() {
  G.phase = 'aim';
  G.approaching = null;
  G.hooked = null;
}

function basketValue() { return G.basket.reduce((a, c) => a + c.value, 0); }

function sellBasket() {
  const v = basketValue();
  if (v <= 0) { sfx.denied(); return 0; }
  G.coins += v;
  G.earnedToday += v;
  G.basket = [];
  sfx.coin();
  saveBest();
  return v;
}

function buyUpgrade(id) {
  const up = UPGRADES.find((u) => u.id === id);
  const lvl = G.upgrades[id];
  if (lvl >= up.prices.length) { sfx.denied(); return; }
  const price = up.prices[lvl];
  if (G.coins < price) { sfx.denied(); say('Not enough coins yet — sell some fish first.', 2); return; }
  G.coins -= price;
  G.upgrades[id] += 1;
  sfx.buy();
  say(`${up.name} improved to level ${G.upgrades[id]}.`, 2);
}

function endDay() {
  const sold = sellBasketSilent();
  const quota = quotaForDay(G.day);
  const met = G.earnedToday >= quota;
  G.daySummary = {
    day: G.day, catches: G.catchesToday, earned: G.earnedToday, quota, met,
    coins: G.coins, soldAtClose: sold,
    best: G.basketBestToday || null,
  };
  G.screen = met ? 'dayend' : 'gameover';
  sfx.dayEnd(met);
  saveBest();
  announce(met
    ? `Day ${G.day} complete. Earned ${G.earnedToday} of ${quota} coins.`
    : `The quota was missed. Earned ${G.earnedToday} of ${quota} coins.`);
}
function sellBasketSilent() {
  const v = basketValue();
  if (v > 0) { G.coins += v; G.earnedToday += v; G.basket = []; }
  return v;
}

function nextDay() {
  G.day += 1;
  G.dayT = 0;
  G.earnedToday = 0;
  G.catchesToday = 0;
  G.basketBestToday = null;
  resetToAim();
  spawnAmbient();
  G.screen = 'play';
  say(`Day ${G.day}. The harbour wants ${quotaForDay(G.day)} coins by lantern-light.`, 3.4);
}

function newGame() {
  G.day = 1; G.dayT = 0; G.coins = 40; G.earnedToday = 0;
  G.catchesToday = 0; G.totalCatches = 0; G.basket = []; G.log = {};
  G.upgrades = { rod: 0, line: 0, lure: 0, bait: 0 };
  G.basketBestToday = null;
  resetToAim();
  spawnAmbient();
  G.screen = 'play';
  say(`Day 1. Earn ${quotaForDay(1)} coins before dusk. Aim with the mouse, hold Space to charge.`, 4);
}

// ---------- update ----------
const keys = new Set();
let pointer = { x: 820, y: SURFACE, down: false };

function holdingReel() { return keys.has(' ') || keys.has('enter') || pointer.down; }

function update(dt) {
  G.t += dt;
  if (G.messageT > 0) G.messageT -= dt;
  // particles & ripples always drift
  for (const p of G.particles) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.colour.includes('220') ? 520 : -30) * dt; }
  G.particles = G.particles.filter((p) => p.age < p.life);
  for (const r of G.ripples) { r.age += dt; r.r += 46 * dt; }
  G.ripples = G.ripples.filter((r) => r.age < 1.4);
  // ambient fish swim
  for (const f of G.ambient) {
    f.phase += dt * 6;
    if (G.approaching === f && (G.phase === 'wait' || G.phase === 'bite')) {
      const tx = G.bobber.x - 26; const ty = SURFACE + 34;
      f.x = lerp(f.x, tx, 1 - Math.pow(0.02, dt));
      f.y = lerp(f.y, ty, 1 - Math.pow(0.02, dt));
      f.dir = tx >= f.x ? 1 : -1;
    } else {
      f.x += f.dir * f.speed * dt;
      f.y += Math.sin(f.phase * 0.6) * 6 * dt;
      if (f.x < 330) f.dir = 1;
      if (f.x > 1250) f.dir = -1;
      f.y = clamp(f.y, SURFACE + 26, H - 40);
    }
  }
  if (G.screen !== 'play' || G.paused) return;

  // the day slides by; reeling a fish slows the light a little
  G.dayT += dt / DAY_SECONDS * (G.phase === 'reel' ? 0.45 : 1);
  if (G.dayT >= 1) { G.dayT = 1; endDay(); return; }

  if (keys.has('a') || keys.has('arrowleft')) G.aimX = clamp(G.aimX - 420 * dt, CAST_MIN_X, CAST_MAX_X);
  if (keys.has('d') || keys.has('arrowright')) G.aimX = clamp(G.aimX + 420 * dt, CAST_MIN_X, CAST_MAX_X);

  switch (G.phase) {
    case 'charge':
      G.power += G.powerDir * dt * 0.85;
      if (G.power >= 1) { G.power = 1; G.powerDir = -1; }
      if (G.power <= 0) { G.power = 0; G.powerDir = 1; }
      break;
    case 'cast': {
      const b = G.bobber;
      b.age += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vy += 620 * dt;
      if (b.y >= SURFACE && b.vy > 0) landBobber();
      break;
    }
    case 'wait': {
      G.bobber.y = SURFACE + Math.sin(G.t * 2.4) * 2.5;
      G.waitTimer -= dt;
      // Nibbles land at fractions of the total wait, so a short wait (good
      // bait) still spaces them out instead of firing them all on splashdown.
      const nibbleAt = [0.68, 0.42, 0.18];
      if (G.nibblesLeft > 0 && G.waitTimer < nibbleAt[3 - G.nibblesLeft] * (G.waitTotal || G.waitTimer)) {
        G.nibblesLeft -= 1;
        G.bobber.y = SURFACE + 7;
        G.ripples.push({ x: G.bobber.x, y: SURFACE + 3, r: 3, age: 0 });
        sfx.nibble();
      }
      if (G.waitTimer <= 0) startBite();
      break;
    }
    case 'bite':
      G.bobber.y = SURFACE + 13 + Math.sin(G.t * 26) * 3;
      G.biteTimer -= dt;
      if (G.biteTimer <= 0) {
        sfx.escape();
        say('It spat the hook and was gone. Strike faster next time.');
        resetToAim();
      }
      break;
    case 'reel':
      updateReel(dt, holdingReel());
      break;
    case 'escaped':
      G.waitTimer -= dt;
      if (G.waitTimer <= 0) resetToAim();
      break;
    default:
      break;
  }
}

// ---------- input ----------
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}

canvas.addEventListener('pointermove', (e) => {
  pointer = { ...pointer, ...canvasPos(e) };
  if (G.screen === 'play' && G.phase === 'aim') G.aimX = clamp(pointer.x, CAST_MIN_X, CAST_MAX_X);
});
canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  pointer = { ...canvasPos(e), down: true };
  if (clickButtons(pointer.x, pointer.y)) return;
  pressAction();
});
window.addEventListener('pointerup', () => {
  const wasDown = pointer.down;
  pointer.down = false;
  if (wasDown && G.screen === 'play' && G.phase === 'charge') releaseCast();
});

function pressAction() {
  if (G.screen === 'title') { newGame(); return; }
  if (G.screen !== 'play' || G.paused) return;
  if (G.phase === 'aim') beginCharge();
  else if (G.phase === 'wait' || G.phase === 'bite') strike();
  else if (G.phase === 'caught') resetToAim();
}

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  ensureAudio();
  keys.add(k);
  if (k === 'm') { say(toggleMute() ? 'Sound off.' : 'Sound on.', 1.2); return; }
  if (G.screen === 'title' && (k === 'enter' || k === ' ')) { newGame(); return; }
  if (k === 'p' && G.screen === 'play') { G.paused = !G.paused; say(G.paused ? 'Paused.' : 'Back to the water.', 1.2); return; }
  if (k === 'l') { togglePanel('log'); return; }
  if (k === 'b') { togglePanel('shop'); return; }
  if (k === 'escape') {
    if (G.screen === 'log' || G.screen === 'shop') closePanel();
    else if (G.phase === 'charge') { G.phase = 'aim'; }
    return;
  }
  if (G.screen === 'dayend' && k === 'enter') { nextDay(); return; }
  if (G.screen === 'gameover' && k === 'enter') { newGame(); return; }
  if (k === ' ' || k === 'enter') pressAction();
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys.delete(k);
  if ((k === ' ' || k === 'enter') && G.screen === 'play' && G.phase === 'charge') releaseCast();
});
// Losing focus mid-hold would otherwise leave Space "stuck down" (the keyup
// never arrives) and the fish would reel itself into a snapped line.
window.addEventListener('blur', () => {
  keys.clear();
  pointer.down = false;
  if (G.screen === 'play' && G.phase === 'charge') G.phase = 'aim';
});

function togglePanel(name) {
  if (G.screen === name) { closePanel(); return; }
  if (G.screen === 'play' || G.screen === 'log' || G.screen === 'shop') {
    if (G.screen === 'play') G.shopReturn = 'play';
    G.screen = name;
    sfx.ui();
  }
}
function closePanel() { G.screen = G.shopReturn || 'play'; sfx.ui(); }

function clickButtons(x, y) {
  for (const b of G.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      ensureAudio();
      b.action();
      return true;
    }
  }
  return false;
}

// ---------- drawing ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function panel(x, y, w, h, fill = 'rgba(10,24,40,0.88)') {
  rr(x, y, w, h, 16);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
}
function text(str, x, y, size = 20, colour = '#fdf6e3', align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}
function button(x, y, w, h, label, action, opts = {}) {
  const hover = pointer.x >= x && pointer.x <= x + w && pointer.y >= y && pointer.y <= y + h;
  rr(x, y, w, h, 12);
  ctx.fillStyle = opts.disabled ? 'rgba(70,80,95,0.85)' : hover ? '#e8a34c' : '#c97e35';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,230,180,0.8)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 19, opts.disabled ? '#aab4c0' : '#2a1a08', 'center', 700);
  if (!opts.disabled) G.buttons.push({ x, y, w, h, action });
}

function drawFishShape(sp, x, y, size, dir, wiggle, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * size, size);
  ctx.globalAlpha = alpha;
  const tailSwing = Math.sin(wiggle) * 0.35;
  const dims = {
    slim: [46, 15], round: [40, 24], long: [58, 14], eel: [64, 10], disc: [34, 32],
  }[sp.shape] || [44, 18];
  const [len, hei] = dims;
  // tail
  ctx.save();
  ctx.translate(-len * 0.92, 0);
  ctx.rotate(tailSwing);
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-len * 0.42, -hei * 0.95);
  ctx.lineTo(-len * 0.34, 0);
  ctx.lineTo(-len * 0.42, hei * 0.95);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // body
  const grad = ctx.createLinearGradient(0, -hei, 0, hei);
  grad.addColorStop(0, sp.body);
  grad.addColorStop(0.62, sp.body);
  grad.addColorStop(1, sp.belly);
  ctx.fillStyle = grad;
  ctx.beginPath();
  if (sp.shape === 'eel') {
    for (let i = 0; i <= 10; i++) {
      const px = -len + (i / 10) * len * 2;
      const py = Math.sin(wiggle + i * 0.9) * 7;
      if (i === 0) ctx.moveTo(px, py - hei * 0.5); else ctx.lineTo(px, py - hei * 0.5);
    }
    for (let i = 10; i >= 0; i--) {
      const px = -len + (i / 10) * len * 2;
      const py = Math.sin(wiggle + i * 0.9) * 7;
      ctx.lineTo(px, py + hei * 0.5);
    }
  } else {
    ctx.ellipse(0, 0, len, hei, 0, 0, Math.PI * 2);
  }
  ctx.closePath();
  ctx.fill();
  // dorsal + side fins
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.25, -hei * 0.8);
  ctx.quadraticCurveTo(len * 0.05, -hei * 1.65, len * 0.4, -hei * 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(len * 0.18, hei * 0.25);
  ctx.rotate(0.6 + Math.sin(wiggle * 1.4) * 0.3);
  ctx.beginPath();
  ctx.ellipse(0, hei * 0.4, len * 0.2, hei * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // markings: stripes for perch-like, spots for koi/trout, crown for the king
  if (sp.id === 'perch' || sp.id === 'pike') {
    ctx.strokeStyle = 'rgba(40,30,10,0.35)';
    ctx.lineWidth = 4;
    for (let i = -1; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * len * 0.32, -hei * 0.85);
      ctx.quadraticCurveTo(i * len * 0.32 + 6, 0, i * len * 0.32, hei * 0.85);
      ctx.stroke();
    }
  }
  if (sp.id === 'koi' || sp.id === 'trout' || sp.id === 'moonfish') {
    ctx.fillStyle = sp.id === 'koi' ? '#c7432f' : 'rgba(255,240,210,0.75)';
    for (const [sx, sy, sr] of [[-0.3, -0.3, 0.24], [0.15, 0.25, 0.3], [0.45, -0.35, 0.18]]) {
      ctx.beginPath();
      ctx.ellipse(sx * len, sy * hei, sr * len * 0.6, sr * hei, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (sp.id === 'catfish') {
    ctx.strokeStyle = sp.fin;
    ctx.lineWidth = 2.4;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(len * 0.92, s * hei * 0.25);
      ctx.quadraticCurveTo(len * 1.3, s * hei * 0.7, len * 1.5, s * hei * 0.35 + Math.sin(wiggle) * 3);
      ctx.stroke();
    }
  }
  if (sp.id === 'king') {
    ctx.fillStyle = '#f0c75e';
    ctx.beginPath();
    const cx = len * 0.55; const cy = -hei * 0.95;
    ctx.moveTo(cx - 14, cy);
    ctx.lineTo(cx - 14, cy - 16); ctx.lineTo(cx - 5, cy - 6);
    ctx.lineTo(cx + 2, cy - 20); ctx.lineTo(cx + 9, cy - 6);
    ctx.lineTo(cx + 16, cy - 16); ctx.lineTo(cx + 16, cy);
    ctx.closePath();
    ctx.fill();
  }
  // gill + eye + mouth
  ctx.strokeStyle = 'rgba(20,30,40,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(len * 0.48, 0, hei * 0.72, -1.1, 1.1);
  ctx.stroke();
  ctx.fillStyle = '#10202e';
  ctx.beginPath();
  ctx.arc(len * 0.68, -hei * 0.28, Math.max(2.4, hei * 0.17), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(len * 0.68 + 1.4, -hei * 0.28 - 1.4, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawScene(pal) {
  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, SURFACE);
  sky.addColorStop(0, pal.skyTop);
  sky.addColorStop(0.62, pal.skyMid);
  sky.addColorStop(1, pal.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, SURFACE);
  // stars fade in with dusk
  if (G.dayT > 0.55) {
    ctx.fillStyle = '#ffffff';
    for (const s of G.stars) {
      ctx.globalAlpha = (G.dayT - 0.55) * 1.8 * (0.55 + 0.45 * Math.sin(G.t * 2 + s.tw));
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // sun sinking / moon rising
  const sunX = lerp(240, 1060, G.dayT);
  const sunY = 96 + Math.pow(G.dayT, 1.6) * (SURFACE - 150);
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  glow.addColorStop(0, pal.sun);
  glow.addColorStop(1, 'rgba(255,180,90,0)');
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, G.dayT > 0.92 ? 30 : 40, 0, Math.PI * 2); ctx.fill();
  if (G.dayT > 0.92) { // crescent shadow for the moon
    ctx.fillStyle = pal.skyTop;
    ctx.beginPath(); ctx.arc(sunX + 16, sunY - 8, 27, 0, Math.PI * 2); ctx.fill();
  }
  // clouds
  ctx.fillStyle = 'rgba(255,244,230,0.5)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 317 + G.t * (4 + i)) % (W + 260)) - 130;
    const cy = 62 + i * 44;
    for (const [ox, oy, r] of [[0, 0, 34], [36, 6, 26], [-38, 8, 24], [8, -14, 26]]) {
      ctx.beginPath(); ctx.ellipse(cx + ox, cy + oy, r * 1.7, r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // far hills + lighthouse point
  ctx.fillStyle = pal.hill;
  ctx.beginPath();
  ctx.moveTo(0, SURFACE);
  for (let x = 0; x <= W; x += 40) {
    ctx.lineTo(x, SURFACE - 46 - Math.sin(x * 0.006 + 1.2) * 42 - Math.sin(x * 0.017) * 14);
  }
  ctx.lineTo(W, SURFACE);
  ctx.closePath();
  ctx.fill();
  drawLighthouse(1152, SURFACE - 66);
  // water body
  const water = ctx.createLinearGradient(0, SURFACE, 0, H);
  water.addColorStop(0, pal.waterTop);
  water.addColorStop(1, pal.waterDeep);
  ctx.fillStyle = water;
  ctx.fillRect(0, SURFACE, W, H - SURFACE);
  // sun glitter path
  ctx.fillStyle = 'rgba(255,214,150,0.13)';
  for (let i = 0; i < 30; i++) {
    const yy = SURFACE + 8 + i * 6.4;
    const spread = 26 + i * 3.4;
    const xx = sunX + Math.sin(G.t * 1.7 + i * 2.3) * spread * 0.5;
    ctx.fillRect(xx - spread / 2, yy, spread, 2.4);
  }
  // light rays under the surface
  ctx.save();
  ctx.globalAlpha = 0.07 + (1 - G.dayT) * 0.06;
  ctx.fillStyle = '#cfeeff';
  for (let i = 0; i < 6; i++) {
    const rx = 380 + i * 150 + Math.sin(G.t * 0.4 + i) * 18;
    ctx.beginPath();
    ctx.moveTo(rx, SURFACE);
    ctx.lineTo(rx + 44, SURFACE);
    ctx.lineTo(rx + 110, H);
    ctx.lineTo(rx - 30, H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // cove floor, weed and rocks
  ctx.fillStyle = 'rgba(8,34,50,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 32) ctx.lineTo(x, H - 26 - Math.sin(x * 0.011 + 4) * 13);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(46,140,110,0.75)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 17; i++) {
    const wx = 350 + i * 56 + (i % 3) * 13;
    const sway = Math.sin(G.t * 1.3 + i * 1.7) * 9;
    ctx.beginPath();
    ctx.moveTo(wx, H - 24);
    ctx.quadraticCurveTo(wx + sway, H - 66, wx + sway * 1.8, H - 96 - (i % 4) * 13);
    ctx.stroke();
  }
  // ambient fish
  for (const f of G.ambient) {
    drawFishShape(f.species, f.x, f.y, f.size, f.dir, f.phase, 0.92);
  }
  // surface wave line
  ctx.strokeStyle = 'rgba(235,250,255,0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 14) {
    const y = SURFACE + Math.sin(x * 0.035 + G.t * 2.6) * 2.6 + Math.sin(x * 0.011 - G.t * 1.4) * 2;
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // ripples
  for (const r of G.ripples) {
    ctx.strokeStyle = `rgba(230,250,255,${0.65 * (1 - r.age / 1.4)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.r, r.r * 0.24, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  drawPier(pal);
}

function drawLighthouse(x, baseY) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.fillStyle = '#e8e2d4';
  ctx.beginPath();
  ctx.moveTo(-17, 0); ctx.lineTo(-12, -108); ctx.lineTo(12, -108); ctx.lineTo(17, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c7432f';
  for (const yy of [-92, -58, -24]) ctx.fillRect(-15 + (yy + 108) * 0.04, yy, 30 - (yy + 108) * 0.08, 15);
  ctx.fillStyle = '#2a3444';
  ctx.fillRect(-13, -126, 26, 18);
  ctx.beginPath();
  ctx.moveTo(-16, -126); ctx.lineTo(0, -146); ctx.lineTo(16, -126);
  ctx.closePath(); ctx.fill();
  const lampOn = G.dayT > 0.5;
  ctx.fillStyle = lampOn ? '#ffe9a8' : '#9fb4c4';
  ctx.fillRect(-8, -122, 16, 11);
  if (lampOn) {
    const sweep = Math.sin(G.t * 0.55) * 0.5;
    ctx.save();
    ctx.translate(0, -116);
    ctx.rotate(sweep);
    const beam = ctx.createLinearGradient(0, 0, -430, 0);
    beam.addColorStop(0, 'rgba(255,233,168,0.4)');
    beam.addColorStop(1, 'rgba(255,233,168,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(-430, -34); ctx.lineTo(-430, 40);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawPier(pal) {
  // posts into the water
  ctx.fillStyle = '#4a3421';
  for (const px of [36, 128, 220, 292]) ctx.fillRect(px, DECK_Y, 15, SURFACE - DECK_Y + 120);
  // deck planks
  ctx.fillStyle = '#7a5636';
  ctx.fillRect(0, DECK_Y, PIER_END, 16);
  ctx.fillStyle = '#8d683f';
  for (let x = 4; x < PIER_END; x += 34) ctx.fillRect(x, DECK_Y + 2, 28, 5);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, DECK_Y + 13, PIER_END, 3);
  // crates, barrel, coiled rope, basket
  ctx.fillStyle = '#96683a';
  ctx.fillRect(28, DECK_Y - 44, 44, 44);
  ctx.strokeStyle = '#6d4a26'; ctx.lineWidth = 3;
  ctx.strokeRect(28, DECK_Y - 44, 44, 44);
  ctx.beginPath(); ctx.moveTo(28, DECK_Y - 44); ctx.lineTo(72, DECK_Y); ctx.stroke();
  ctx.fillStyle = '#7d4f2a';
  ctx.beginPath(); ctx.ellipse(104, DECK_Y - 24, 19, 25, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#54341a';
  for (const oy of [-38, -24, -10]) { ctx.beginPath(); ctx.ellipse(104, DECK_Y + oy, 19, 5, 0, 0, Math.PI); ctx.stroke(); }
  ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(168, DECK_Y - 5, 24, 7, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(168, DECK_Y - 10, 17, 5, 0, 0, Math.PI * 2); ctx.stroke();
  // catch basket with today's fish tails poking out
  ctx.fillStyle = '#a8763e';
  ctx.beginPath();
  ctx.moveTo(196, DECK_Y - 30); ctx.lineTo(238, DECK_Y - 30);
  ctx.lineTo(231, DECK_Y); ctx.lineTo(203, DECK_Y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#7d5527'; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(198 + i * 11, DECK_Y - 30); ctx.lineTo(205 + i * 8, DECK_Y); ctx.stroke(); }
  G.basket.slice(-3).forEach((c, i) => {
    drawFishShape(c.species, 208 + i * 13, DECK_Y - 36, 0.34, i % 2 ? -1 : 1, G.t * 3 + i, 1);
  });
  // lantern posts
  for (const lx of [58, 282]) drawLantern(lx, DECK_Y);
  drawFisher();
  // fireflies at dusk
  if (G.dayT > 0.62) {
    for (const f of G.fireflies) {
      const fx = f.x + Math.sin(G.t * 0.7 + f.ph) * 26;
      const fy = f.y + Math.cos(G.t * 0.9 + f.ph * 2) * 14;
      ctx.globalAlpha = (G.dayT - 0.62) * 2.4 * (0.4 + 0.6 * Math.abs(Math.sin(G.t * 1.6 + f.ph)));
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(fx, fy, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function drawLantern(x, deckY) {
  ctx.strokeStyle = '#3a2a18';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x, deckY); ctx.lineTo(x, deckY - 104); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, deckY - 104); ctx.lineTo(x + 22, deckY - 104); ctx.stroke();
  const sway = Math.sin(G.t * 1.8 + x) * 3;
  const lx = x + 22 + sway; const ly = deckY - 84;
  if (G.dayT > 0.35) {
    const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 86);
    glow.addColorStop(0, 'rgba(255,196,96,0.55)');
    glow.addColorStop(1, 'rgba(255,196,96,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lx - 90, ly - 90, 180, 180);
  }
  ctx.fillStyle = '#2e2114';
  rr(lx - 11, ly - 15, 22, 30, 5); ctx.fill();
  ctx.fillStyle = G.dayT > 0.35 ? '#ffd98a' : '#c8d4dc';
  rr(lx - 7, ly - 11, 14, 22, 4); ctx.fill();
  ctx.fillStyle = '#fff3cf';
  ctx.beginPath(); ctx.ellipse(lx, ly + 2, 3.4, 6 + Math.sin(G.t * 11 + x) * 1.2, 0, 0, Math.PI * 2); ctx.fill();
}

function drawFisher() {
  const x = FISHER_X; const feet = DECK_Y;
  const tip = rodTip();
  const lean = G.phase === 'reel' && G.hooked ? -0.14 - G.hooked.tension * 0.0012
    : G.phase === 'charge' ? -G.power * 0.16 : 0.04;
  ctx.save();
  ctx.translate(x, feet);
  ctx.rotate(lean);
  // legs + boots
  ctx.strokeStyle = '#31435c'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -52); ctx.lineTo(-13, -4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -52); ctx.lineTo(15, -4); ctx.stroke();
  ctx.fillStyle = '#26313f';
  ctx.fillRect(-24, -8, 20, 8); ctx.fillRect(6, -8, 20, 8);
  // coat
  ctx.fillStyle = '#c7432f';
  ctx.beginPath();
  ctx.moveTo(-17, -108); ctx.quadraticCurveTo(0, -120, 18, -108);
  ctx.lineTo(14, -48); ctx.quadraticCurveTo(0, -40, -14, -48);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a8361f';
  ctx.fillRect(-15, -72, 31, 7);
  // scarf
  ctx.fillStyle = '#f0c75e';
  ctx.beginPath(); ctx.ellipse(1, -112, 15, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-8, -110);
  ctx.quadraticCurveTo(-26 - Math.sin(G.t * 3) * 4, -88, -18, -70);
  ctx.lineTo(-4, -74);
  ctx.closePath(); ctx.fill();
  // head + hat
  ctx.fillStyle = '#f2c49b';
  ctx.beginPath(); ctx.arc(2, -128, 15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#31435c';
  ctx.beginPath(); ctx.ellipse(2, -140, 21, 6, -0.06, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(2, -146, 13, 9, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1d2733';
  ctx.beginPath(); ctx.arc(11, -128, 2.2, 0, Math.PI * 2); ctx.fill();
  // arms to the rod grip
  const grip = { x: 40, y: -96 };
  ctx.strokeStyle = '#c7432f'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(10, -102); ctx.quadraticCurveTo(30, -92, grip.x, grip.y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, -94); ctx.quadraticCurveTo(24, -80, grip.x - 12, grip.y + 12); ctx.stroke();
  ctx.fillStyle = '#f2c49b';
  ctx.beginPath(); ctx.arc(grip.x, grip.y, 6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // rod: grip to tip with a bend
  const gripAbs = { x: x + 40, y: feet - 96 };
  ctx.strokeStyle = '#5d4023'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(gripAbs.x - 16, gripAbs.y + 13);
  ctx.quadraticCurveTo((gripAbs.x + tip.x) / 2, Math.min(gripAbs.y, tip.y) - 26, tip.x, tip.y);
  ctx.stroke();
  ctx.strokeStyle = '#8d683f'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(gripAbs.x - 16, gripAbs.y + 13);
  ctx.quadraticCurveTo((gripAbs.x + tip.x) / 2, Math.min(gripAbs.y, tip.y) - 26, tip.x, tip.y);
  ctx.stroke();
  // reel
  ctx.fillStyle = '#31435c';
  ctx.beginPath(); ctx.arc(gripAbs.x - 4, gripAbs.y + 12, 8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#c9d4dc'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(gripAbs.x - 4, gripAbs.y + 12, 5, G.t * (G.phase === 'reel' ? 9 : 0), G.t * (G.phase === 'reel' ? 9 : 0) + 4); ctx.stroke();
}

function drawLineAndTackle() {
  const tip = rodTip();
  ctx.lineCap = 'round';
  if (G.phase === 'aim' || G.phase === 'charge') {
    // aim ring on the water + predicted landing while charging
    const pulse = 1 + Math.sin(G.t * 4) * 0.08;
    ctx.strokeStyle = 'rgba(255,233,168,0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(G.aimX, SURFACE + 4, 34 * pulse, 9 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(G.aimX, SURFACE + 4, 16 * pulse, 4.5 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    text('aim', G.aimX, SURFACE - 26, 15, 'rgba(255,240,210,0.9)', 'center', 700);
    if (G.phase === 'charge') {
      const landX = CAST_MIN_X + G.power * (CAST_MAX_X - CAST_MIN_X);
      const perfect = Math.abs(landX - G.aimX) < 30;
      ctx.strokeStyle = perfect ? '#7ee787' : 'rgba(160,220,255,0.9)';
      ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.ellipse(landX, SURFACE + 4, 26, 7.5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      if (perfect) text('PERFECT ZONE', landX, SURFACE - 48, 16, '#7ee787', 'center', 800);
    }
    // dangling lure
    const lureX = tip.x + Math.sin(G.t * 2.2) * 5;
    const lureY = tip.y + 44;
    ctx.strokeStyle = 'rgba(240,248,255,0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.lineTo(lureX, lureY); ctx.stroke();
    drawBobber(lureX, lureY);
  }
  if (G.phase === 'cast') {
    ctx.strokeStyle = 'rgba(240,248,255,0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + G.bobber.x) / 2, Math.min(tip.y, G.bobber.y) - 30, G.bobber.x, G.bobber.y);
    ctx.stroke();
    drawBobber(G.bobber.x, G.bobber.y);
  }
  if (G.phase === 'wait' || G.phase === 'bite') {
    ctx.strokeStyle = 'rgba(240,248,255,0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + G.bobber.x) / 2, (tip.y + G.bobber.y) / 2 + 42, G.bobber.x, G.bobber.y);
    ctx.stroke();
    // hook + bait under the bobber
    ctx.beginPath(); ctx.moveTo(G.bobber.x, G.bobber.y + 6); ctx.lineTo(G.bobber.x, G.bobber.y + 34); ctx.stroke();
    ctx.fillStyle = '#f0c75e';
    ctx.beginPath(); ctx.arc(G.bobber.x, G.bobber.y + 38, 5, 0, Math.PI * 2); ctx.fill();
    drawBobber(G.bobber.x, G.bobber.y);
    if (G.phase === 'bite') {
      const bx = G.bobber.x; const by = SURFACE - 74 + Math.sin(G.t * 10) * 5;
      ctx.fillStyle = '#ffdf5e';
      ctx.beginPath(); ctx.arc(bx, by, 25, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c7432f'; ctx.lineWidth = 3.5; ctx.stroke();
      text('!', bx, by + 2, 38, '#c7432f', 'center', 900);
      // shrinking strike window ring
      ctx.strokeStyle = '#ffdf5e'; ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(bx, by, 33, -Math.PI / 2, -Math.PI / 2 + (G.biteTimer / 0.9) * Math.PI * 2);
      ctx.stroke();
    }
  }
  if (G.phase === 'reel' && G.hooked) {
    const h = G.hooked;
    const mouthX = h.x - 52; // fish faces the pier while fighting
    // taut line, colour shifting with tension
    const frac = h.tension / tensionCap();
    ctx.strokeStyle = frac > 0.82 ? '#ff6b5e' : frac > 0.6 ? '#ffd98a' : 'rgba(245,250,255,0.95)';
    ctx.lineWidth = frac > 0.82 ? 2.6 : 1.8;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + mouthX) / 2, (tip.y + h.y) / 2 + 26 - frac * 30, mouthX, h.y - 4);
    ctx.stroke();
    drawFishShape(h.species, h.x, h.y, (h.species.shape === 'disc' ? 0.82 : 1.12) + h.weight * 0.04, -1, h.thrash, 1);
    if (h.running) { ctx.font='800 19px Georgia, serif'; ctx.textAlign='center'; ctx.lineWidth=5; ctx.strokeStyle='rgba(6,20,36,0.85)'; ctx.strokeText('IT RUNS — ease off!', h.x, h.y - 66); text('IT RUNS — ease off!', h.x, h.y - 66, 19, '#ffd98a', 'center', 800); }
  }
  // particles
  for (const p of G.particles) {
    ctx.fillStyle = `${p.colour}${clamp(1 - p.age / p.life, 0, 1)})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawBobber(x, y) {
  ctx.fillStyle = '#fdf6e3';
  ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c7432f';
  ctx.beginPath(); ctx.arc(x, y, 9, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2a3444';
  ctx.fillRect(x - 1.6, y - 17, 3.2, 9);
  ctx.fillStyle = '#ffdf5e';
  ctx.beginPath(); ctx.arc(x, y - 18, 3.4, 0, Math.PI * 2); ctx.fill();
}

function stars(n, x, y, size = 17) {
  ctx.font = `${size}px Georgia, serif`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i < n ? '#ffcf4d' : 'rgba(255,255,255,0.28)';
    ctx.fillText('★', x + i * (size + 2), y);
  }
}

function drawHUD() {
  G.buttons = G.buttons.filter((b) => b.hud);
  panel(14, 12, 1252, 62, 'rgba(8,20,36,0.82)');
  text(`Day ${G.day}`, 34, 44, 24, '#ffe9a8', 'left', 800);
  // day progress bar with sun marker
  const bx = 168; const bw = 300;
  rr(bx, 34, bw, 18, 9);
  const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  grad.addColorStop(0, '#7ec8e3'); grad.addColorStop(0.55, '#ffb347'); grad.addColorStop(1, '#3d3468');
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.arc(bx + G.dayT * bw, 43, 10, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e8a34c'; ctx.stroke();
  text(G.dayT < 0.45 ? 'afternoon' : G.dayT < 0.8 ? 'golden hour' : 'lantern dusk', bx + bw / 2, 66, 14, 'rgba(253,246,227,0.85)', 'center');
  const quota = quotaForDay(G.day);
  text(`Coins ${G.coins}`, 512, 36, 23, '#ffdf5e', 'left', 800);
  text(`quota ${G.earnedToday}/${quota}`, 512, 62, 16, G.earnedToday >= quota ? '#7ee787' : '#fdf6e3');
  text(`Catches today: ${G.catchesToday}`, 700, 36, 21, '#fdf6e3', 'left', 700);
  text(`Basket: ${G.basket.length} fish · ${basketValue()} coins`, 700, 62, 16, 'rgba(253,246,227,0.9)');
  const hudBtn = (x, label, action) => {
    button(x, 24, 104, 40, label, action, { size: 17 });
    G.buttons[G.buttons.length - 1].hud = true;
  };
  hudBtn(1012, 'Log (L)', () => togglePanel('log'));
  hudBtn(1128, 'Shop (B)', () => togglePanel('shop'));
  if (G.messageT > 0 && G.message) {
    ctx.font = '600 21px Georgia, serif';
    const w = ctx.measureText(G.message).width + 44;
    panel((W - w) / 2, 86, w, 42, 'rgba(8,20,36,0.85)');
    text(G.message, W / 2, 108, 21, '#fdf6e3', 'center');
  }
  // phase prompts + meters
  if (G.screen === 'play') {
    if (G.phase === 'aim') prompt('Move mouse / A,D to aim — hold SPACE or mouse to charge the cast');
    if (G.phase === 'charge') {
      prompt('Release when the dashed ring meets your aim ring!');
      const landX = CAST_MIN_X + G.power * (CAST_MAX_X - CAST_MIN_X);
      const aimFrac = (G.aimX - CAST_MIN_X) / (CAST_MAX_X - CAST_MIN_X);
      meter(440, 648, 400, 22, G.power, Math.abs(landX - G.aimX) < 30 ? '#7ee787' : '#ffb347', 'CAST POWER', aimFrac);
    }
    if (G.phase === 'wait') prompt('Watch the bobber… nibbles are not bites. Wait for the plunge!');
    if (G.phase === 'bite') prompt('STRIKE! Space or click — now!');
    if (G.phase === 'reel' && G.hooked) drawReelMeters();
    if (G.paused) {
      panel(490, 300, 300, 110);
      text('Paused', W / 2, 340, 34, '#ffe9a8', 'center', 800);
      text('Press P to return to the water', W / 2, 380, 17, '#fdf6e3', 'center');
    }
  }
}
function prompt(str) {
  ctx.font = '600 19px Georgia, serif';
  const w = ctx.measureText(str).width + 40;
  panel((W - w) / 2, 668, w, 40, 'rgba(8,20,36,0.8)');
  text(str, W / 2, 689, 19, '#fdf6e3', 'center');
}
function meter(x, y, w, h, frac, colour, label, markerFrac = null) {
  panel(x - 14, y - 30, w + 28, h + 48, 'rgba(8,20,36,0.85)');
  text(label, x + w / 2, y - 14, 15, '#ffe9a8', 'center', 800);
  rr(x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
  rr(x, y, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2);
  ctx.fillStyle = colour; ctx.fill();
  if (markerFrac !== null) {
    // tick showing where the aim ring sits, so release timing reads off the bar
    const mx = x + w * clamp(markerFrac, 0, 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mx - 2, y - 5, 4, h + 10);
    text('aim', mx, y + h + 12, 12.5, 'rgba(253,246,227,0.9)', 'center', 700);
  }
}
function drawReelMeters() {
  const h = G.hooked;
  const cap = tensionCap();
  const x = 390; const y = 596; const w = 500;
  panel(x - 18, y - 44, w + 36, 118, 'rgba(8,20,36,0.88)');
  text(`LINE TENSION — hold SPACE/mouse to reel, release when it runs`, x + w / 2, y - 26, 15.5, '#ffe9a8', 'center', 800);
  // tension track with green band
  rr(x, y, w, 24, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  ctx.fillStyle = 'rgba(126,231,135,0.4)';
  ctx.fillRect(x + w * 0.34, y + 2, w * (0.76 - 0.34), 20);
  ctx.fillStyle = 'rgba(255,107,94,0.55)';
  ctx.fillRect(x + w * 0.86, y + 2, w * 0.14, 20);
  const frac = clamp(h.tension / cap, 0, 1);
  rr(x, y, Math.max(24, w * frac), 24, 12);
  ctx.fillStyle = frac > 0.86 ? '#ff6b5e' : frac > 0.6 ? '#ffb347' : '#7ec8e3';
  ctx.fill();
  text('green = wears it out · red = snap!', x + w / 2, y + 40, 14.5, 'rgba(253,246,227,0.9)', 'center');
  // distance + stamina
  text(`distance ${Math.max(0, Math.round(h.dist))} m`, x + 4, y + 62, 16, '#fdf6e3');
  rr(x + 150, y + 54, 200, 14, 7);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
  rr(x + 150, y + 54, Math.max(14, 200 * clamp(1 - h.dist / 110, 0, 1)), 14, 7);
  ctx.fillStyle = '#7ee787'; ctx.fill();
  text(`fish stamina ${Math.round(clamp(h.stamina, 0, 1) * 100)}%`, x + 368, y + 62, 16, '#fdf6e3');
  if (frac > 0.86) {
    // edge-of-screen alarm: the line is about to snap, eyes may be on the fish
    const pulse = 0.35 + 0.3 * Math.abs(Math.sin(G.t * 9));
    ctx.strokeStyle = `rgba(255,80,64,${pulse})`;
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, W - 14, H - 14);
    ctx.font = '900 26px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(40,6,4,0.9)';
    ctx.strokeText('EASE OFF — LINE ABOUT TO SNAP!', W / 2, 128);
    text('EASE OFF — LINE ABOUT TO SNAP!', W / 2, 128, 26, '#ff8a7a', 'center', 900);
  }
}

// ---------- screens ----------
function drawTitle() {
  ctx.fillStyle = 'rgba(6,14,28,0.42)';
  ctx.fillRect(0, 0, W, H);
  text('✦ LANTERN TIDE ✦', W / 2, 128, 72, '#ffe9a8', 'center', 900);
  text('a dusk fishing day on the quiet cove', W / 2, 182, 26, '#fdf6e3', 'center', 600);
  panel(330, 222, 620, 252);
  const lines = [
    ['Aim', 'mouse or A / D — farther water, rarer fish'],
    ['Cast', 'hold SPACE, release when the rings meet'],
    ['Bite!', 'ignore nibbles; strike the plunge, fast'],
    ['Reel', 'hold to reel, ease off when it runs —'],
    ['', 'keep tension green, never let it snap'],
    ['Sell', 'the lantern shop buys the day’s catch;'],
    ['', 'meet the harbour quota before dark'],
  ];
  lines.forEach(([a, b], i) => {
    text(a, 386, 258 + i * 30, 20, '#ffdf5e', 'left', 800);
    text(b, 486, 258 + i * 30, 20, '#fdf6e3');
  });
  button(500, 502, 280, 58, '▶  Start Day 1', () => { ensureAudio(); newGame(); }, { size: 24 });
  text(`12 species in the log · L log · B shop · M mute · P pause${G.best.day ? ` · best: day ${G.best.day}` : ''}`,
    W / 2, 600, 17, 'rgba(253,246,227,0.9)', 'center');
  // species teaser row
  SPECIES.slice(6).forEach((sp, i) => {
    drawFishShape(sp, 330 + i * 124, 652, 0.72, 1, G.t * 5 + i * 2, 0.95);
  });
}

function drawCaughtCard() {
  const c = G.lastCatch;
  if (!c) return;
  ctx.fillStyle = 'rgba(6,14,28,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(390, 168, 500, 384);
  text(c.species.rarity >= 4 ? '✦ A LEGENDARY CATCH! ✦' : 'Caught!', W / 2, 212, 32, '#ffe9a8', 'center', 900);
  // watery disc behind the fish
  const disc = ctx.createRadialGradient(W / 2, 316, 10, W / 2, 316, 120);
  disc.addColorStop(0, 'rgba(90,180,215,0.75)');
  disc.addColorStop(1, 'rgba(20,80,110,0.25)');
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.arc(W / 2, 316, 104, 0, Math.PI * 2); ctx.fill();
  drawFishShape(c.species, W / 2, 316, 1.55, 1, G.t * 7, 1);
  text(c.species.name, W / 2, 448, 34, '#fdf6e3', 'center', 800);
  stars(c.species.rarity, W / 2 - 52, 482, 20);
  text(`${c.weight.toFixed(2)} kg · worth ${c.value} coins`, W / 2, 514, 21, '#ffdf5e', 'center', 700);
  text(`“${c.species.note}”`, W / 2, 544, 16.5, 'rgba(253,246,227,0.85)', 'center');
  button(520, 574, 240, 50, `Counted! Catch #${G.catchesToday} ✓`, () => resetToAim(), { size: 19 });
}

function drawLog() {
  ctx.fillStyle = 'rgba(6,14,28,0.62)';
  ctx.fillRect(0, 0, W, H);
  panel(150, 96, 980, 540);
  const found = SPECIES.filter((sp) => G.log[sp.id]).length;
  text(`Catch Log — ${found} of ${SPECIES.length} species`, W / 2, 140, 34, '#ffe9a8', 'center', 900);
  text(`total catches: ${G.totalCatches} · basket now: ${G.basket.length} fish (${basketValue()} coins)`, W / 2, 176, 18, '#fdf6e3', 'center');
  SPECIES.forEach((sp, i) => {
    const col = i % 3; const row = Math.floor(i / 3);
    const x = 196 + col * 318; const y = 214 + row * 98;
    const rec = G.log[sp.id];
    rr(x, y, 296, 86, 12);
    ctx.fillStyle = rec ? 'rgba(38,74,104,0.85)' : 'rgba(30,40,56,0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,0.35)'; ctx.lineWidth = 1.4; ctx.stroke();
    if (rec) {
      drawFishShape(sp, x + 62, y + 42, 0.62, 1, G.t * 4 + i, 1);
      text(sp.name, x + 122, y + 26, 19, '#fdf6e3', 'left', 800);
      stars(sp.rarity, x + 122, y + 50, 14);
      text(`×${rec.count} · best ${rec.best.toFixed(2)} kg`, x + 122, y + 72, 15, 'rgba(253,246,227,0.9)');
    } else {
      drawFishShape(sp, x + 62, y + 42, 0.62, 1, G.t * 4 + i, 0.16);
      text('? ? ?', x + 122, y + 30, 20, 'rgba(253,246,227,0.6)', 'left', 800);
      stars(sp.rarity, x + 122, y + 56, 14);
      text(sp.rarity >= 4 ? 'something legendary…' : 'not yet caught', x + 122, y + 76, 14.5, 'rgba(253,246,227,0.55)');
    }
  });
  button(540, 656, 200, 46, 'Back to fishing', () => closePanel(), { size: 18 });
}

function drawShop() {
  ctx.fillStyle = 'rgba(6,14,28,0.62)';
  ctx.fillRect(0, 0, W, H);
  panel(240, 84, 800, 560);
  text('✦ The Lantern Shop ✦', W / 2, 128, 36, '#ffe9a8', 'center', 900);
  text(`${G.coins} coins · earned today ${G.earnedToday}/${quotaForDay(G.day)} quota`, W / 2, 164, 19, '#fdf6e3', 'center');
  // sell row
  rr(290, 190, 700, 74, 14);
  ctx.fillStyle = 'rgba(38,74,104,0.9)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.4)'; ctx.stroke();
  text(`Basket: ${G.basket.length} fish`, 322, 216, 22, '#fdf6e3', 'left', 800);
  text(G.basket.length
    ? G.basket.slice(-4).map((c) => `${c.species.name} ${c.value}c`).join(' · ')
    : 'empty — the cove provides, go cast a line',
    322, 244, 15.5, 'rgba(253,246,227,0.85)');
  button(800, 204, 164, 46, `Sell all · ${basketValue()}c`, () => { sellBasket(); }, { size: 18, disabled: G.basket.length === 0 });
  // upgrades
  UPGRADES.forEach((up, i) => {
    const y = 286 + i * 78;
    const lvl = G.upgrades[up.id];
    const maxed = lvl >= up.prices.length;
    rr(290, y, 700, 66, 14);
    ctx.fillStyle = 'rgba(24,48,72,0.9)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,0.3)'; ctx.stroke();
    text(up.name, 322, y + 24, 21, '#fdf6e3', 'left', 800);
    text(up.blurb, 322, y + 48, 15.5, 'rgba(253,246,227,0.85)');
    for (let p = 0; p < 5; p++) {
      ctx.fillStyle = p < lvl ? '#ffcf4d' : 'rgba(255,255,255,0.22)';
      ctx.beginPath(); ctx.arc(660 + p * 26, y + 33, 9, 0, Math.PI * 2); ctx.fill();
    }
    button(800, y + 11, 164, 44,
      maxed ? 'MAX ★' : `Upgrade · ${up.prices[lvl]}c`,
      () => buyUpgrade(up.id),
      { size: 17, disabled: maxed || G.coins < up.prices[lvl] });
  });
  button(520, 664 - 74, 240, 48, 'Back to fishing', () => closePanel(), { size: 19 });
}

function drawDayEnd() {
  const s = G.daySummary;
  if (!s) return;
  ctx.fillStyle = 'rgba(6,14,28,0.55)';
  ctx.fillRect(0, 0, W, H);
  panel(360, 130, 560, 460);
  if (s.met) {
    text(`Day ${s.day} complete!`, W / 2, 186, 38, '#ffe9a8', 'center', 900);
    text('The harbour lanterns are lit, and so is your purse.', W / 2, 226, 18, '#fdf6e3', 'center');
  } else {
    text('The quota was missed…', W / 2, 186, 36, '#ffb0a0', 'center', 900);
    text('The harbour master shakes her head, kindly but firmly.', W / 2, 226, 18, '#fdf6e3', 'center');
  }
  const rows = [
    ['Fish caught', `${s.catches}`],
    ['Earned today', `${s.earned} coins`],
    ['Harbour quota', `${s.quota} coins ${s.met ? '✓ met' : '✗ missed'}`],
    ['Purse', `${s.coins} coins`],
    ['Species in log', `${SPECIES.filter((sp) => G.log[sp.id]).length} / ${SPECIES.length}`],
    ['Best day reached', `${Math.max(G.best.day, s.day)}`],
  ];
  rows.forEach(([a, b], i) => {
    text(a, 440, 282 + i * 42, 21, '#fdf6e3');
    text(b, 840, 282 + i * 42, 21, '#ffdf5e', 'right', 800);
  });
  if (s.met) {
    button(400, 548, 220, 52, 'Shop first', () => { G.shopReturn = 'dayend'; G.screen = 'shop'; }, { size: 19 });
    button(660, 548, 220, 52, `▶ Day ${s.day + 1}`, () => nextDay(), { size: 20 });
    text(`Tomorrow's quota: ${quotaForDay(s.day + 1)} coins — rarer fish bite at dusk.`, W / 2, 632, 16, 'rgba(253,246,227,0.9)', 'center');
  } else {
    button(520, 548, 240, 52, '↻ Fish again', () => newGame(), { size: 20 });
    text('Tip: far casts + golden hour + a glow lure find the valuable ones.', W / 2, 632, 16, 'rgba(253,246,227,0.9)', 'center');
  }
}

function render() {
  G.buttons = [];
  const pal = palette();
  drawScene(pal);
  drawLineAndTackle();
  if (G.screen === 'title') drawTitle();
  else {
    drawHUD();
    if (G.phase === 'caught' && G.screen === 'play') drawCaughtCard();
    if (G.screen === 'log') drawLog();
    if (G.screen === 'shop') drawShop();
    if (G.screen === 'dayend' || G.screen === 'gameover') drawDayEnd();
  }
  // fit canvas to window keeping 16:9
  const scale = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.width = `${W * scale}px`;
  canvas.style.height = `${H * scale}px`;
  canvas.style.left = `${(innerWidth - W * scale) / 2}px`;
  canvas.style.top = `${(innerHeight - H * scale) / 2}px`;
}

// ---------- screenshot scenes (?shot=title|reel|shop|dayend) ----------
// Each scene stages a real mid-game state through the same state the rules use,
// so the frame is what playing actually looks like.
function stageShot(name) {
  const give = (id, weight) => {
    const sp = SPECIES.find((s) => s.id === id);
    const value = Math.round(sp.value * (0.55 + (weight / sp.wMax) * 0.9));
    G.basket.push({ species: sp, weight, value });
    const rec = G.log[id] || { count: 0, best: 0 };
    rec.count += 1; rec.best = Math.max(rec.best, weight);
    G.log[id] = rec;
    G.catchesToday += 1; G.totalCatches += 1;
    return { species: sp, weight, value };
  };
  if (name === 'title') {
    G.screen = 'title'; G.dayT = 0.72; G.t = 12;
    return;
  }
  G.screen = 'play';
  G.day = 2; G.dayT = 0.66; G.t = 30;
  G.coins = 186; G.earnedToday = 96;
  G.upgrades = { rod: 2, line: 1, lure: 2, bait: 1 };
  give('perch', 1.1); give('trout', 1.7); give('bream', 2.1);
  give('koi', 2.4); give('mullet', 1.3); give('pike', 3.2);
  if (name === 'reel') {
    const sp = SPECIES.find((s) => s.id === 'moonfish');
    G.phase = 'reel';
    G.hooked = {
      species: sp, weight: 3.1, value: 148, dist: 44, tension: 58,
      stamina: 0.55, running: true, runT: 1, x: 815, y: SURFACE + 76, thrash: 4.2,
    };
    G.message = 'Hooked! Something heavy is on the line…';
    G.messageT = 99;
  } else if (name === 'shop') {
    G.screen = 'shop';
    G.phase = 'aim';
  } else if (name === 'dayend') {
    G.daySummary = { day: 2, catches: 9, earned: 214, quota: quotaForDay(2), met: true, coins: 400, soldAtClose: 118 };
    G.screen = 'dayend';
    G.dayT = 0.97;
    G.phase = 'aim';
  } else if (name === 'caught') {
    G.lastCatch = give('moonfish', 3.1);
    G.phase = 'caught';
  }
}

window.__game = G;
const shot = params.get('shot');
if (shot) stageShot(shot);

// ---------- main loop ----------
let lastTs = performance.now();
function frame(ts) {
  const dt = clamp((ts - lastTs) / 1000, 0, 0.05);
  lastTs = ts;
  if (!shot) update(dt);
  else { G.t += dt; } // screenshot scenes: gentle motion only, state stays staged
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
