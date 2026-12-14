# Lantern Tide — a dusk fishing day

[![make.fun](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/Hoshine-yosa/best-fishing-game-20261213-1200-20261214/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/Hoshine-yosa/best-fishing-game-20261213-1200-20261214/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200)

Fish a quiet cove from afternoon to lantern-lit dusk. Aim at a spot on the
water, charge the cast so the rings meet, ignore the nibbles and strike the
plunge — then work the line tension: hold to reel, ease off when the fish
runs, keep the needle green and never let it snap. Sell the day's catch at
the lantern shop, meet the harbour quota before dark, upgrade your tackle,
and fill the catch log with all 12 species — from Copper Minnow to the
gold-crowned Tide King.

Static files under `game/`, no build step, no network requests, no assets:
every fish, lantern, wave and sound is drawn or synthesized in code
(Canvas 2D + WebAudio). Open `game/index.html` in desktop Chrome, or serve
`game/` with any static server. Add `?seed=1234` for a reproducible cove.

## How to play

| Input | Action |
|---|---|
| Mouse / `A` `D` | Aim the cast ring (farther water, rarer fish) |
| Hold `Space` / mouse, release | Charge and throw the cast — release when the dashed ring meets your aim ring for a perfect cast |
| `Space` / click on the plunge | Strike! (nibbles are a trap) |
| Hold / release `Space` or mouse | Reel in / ease off while the fish runs |
| `L` | Catch log (12 species, counts, best weights) |
| `B` | Lantern shop: sell the basket, upgrade rod / line / lure / bait |
| `P` / `M` | Pause / mute |

Each day lasts one afternoon-to-dusk arc. The harbour quota rises daily;
miss it and the season ends. Rarer fish bite farther out and later in the
light — the Moonfish only at dusk, the Tide King when the cove agrees.

## Layout

- `game/index.html` + `game/src/` — the game (`data.js` species & tackle,
  `audio.js` synthesized sound, `main.js` rules, art and screens)
- `main.ts` — entry program: copies `game/` + `screenshots/` to the output
  directory and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — real renders of the game (`?shot=title|reel|shop|dayend`)
- `shots.json` — the screenshot scenes

MIT licensed; see `LICENSE`.
