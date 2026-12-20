# whiteout-ledger

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/jacksonlu188/whiteout-ledger/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/jacksonlu188/whiteout-ledger/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**WHITEOUT LEDGER: 9 missions, 27 stages, 4 aircraft, 18 upgrades, 24 feats — Resolute Bay medevac before the polar storm seals the runway.**

You fly skiplane medevac and supply routes out of Resolute Bay in the polar night: aurora overhead, −38°C, blowing snow, and a storm clock counting down on every run. One core loop, done deep — take off, navigate the beacon chain, mind fuel and wing ice, decide at the storm cell, land for a grade, then read the WHAT HAPPENED report.

## The loop

1. **Take off** from the Resolute Bay ice strip (orange edge lights, beacon tower, lit settlement).
2. **Navigate** — thread beacon rings over the frozen bay, or drop cargo by parachute onto the flare target.
3. **Survive the systems** — fuel burn and reserves, freezing-fog icing that raises your stall speed, crosswind and turbulence, per-part airframe damage (engines, wings, tail, skis, props, hull).
4. **Decide** — a storm cell blocks the direct line mid-route: reroute (burns clock and fuel, clean wing) or press through (ice and turbulence, bonus pay).
5. **Land for a grade** — touchdown judged S–D on sink rate, centreline, alignment, speed and flare, with a scored breakdown.
6. **Read the report** — every flight, landed or crashed, ends with a WHAT HAPPENED investigation: the finding, the key moments from the telemetry log, and what to do next time.

## Content (all counts real)

- **9 missions × 3 stages = 27 stages** — Grise Fiord insulin run to "Night the Sky Closed", escalating wind, icing and storm pressure.
- **4 aircraft** — Ptarmigan P-2 twin, Kittiwake K-7 courier, Musk Ox M-4 heavy lifter, Aurora A-1 de-ice experimental.
- **18 upgrades** — 6 systems (de-ice boots, engine tuning, long-range tank, reinforced skis, glass avionics, cold-soak hull) × 3 tiers.
- **24 feats** — Greased It, On Fumes, Ice Runner, Dead Stick, Storm Beater, Bullseye…
- **Career ledger** — credits, XP, six ranks from Ramp Rat to Keeper of the Night Sky, saved between sessions.

## Controls

- `W`/`S` throttle · `↑`/`↓` climb/descend · `←`/`→` or `A`/`D` bank and turn (or drag the mouse)
- `SPACE` drop cargo / brake · `F` flaps · `G` skis up/down · `C` cockpit/chase camera · `P` pause · `M` mute

Chase view shows the skiplane over recognisable terrain with a full HUD (speed/altitude tapes, compass, storm clock, fuel, icing, damage diagram); cockpit view is a lit six-gauge panel with warning lamps on final approach. All sound is synthesized (twin-engine drone, wind, stall horn, tower beeps). Key art is generated for this game; everything else is hand-written canvas code, no libraries, no network.

## Systems in the code

`game/src/flightModel.js` (energy, stall, ground effect) · `weatherSystem.js` (storm clock, icing, reroute/press decision) · `damageModel.js` (per-part damage) · `fuelSystem.js` · `navigationSystem.js` (beacon chain) · `landingGrader.js` (S–D touchdown grading) · `crashInvestigator.js` (WHAT HAPPENED report) · `careerSystem.js` (ledger, feats) · `chaseCamera.js` (lagged chase + cockpit projection) · `renderer.js` (aurora sky, terrain mesh, lit strips, HUD, gauges) · `audioSynth.js` · `data.js` (missions/aircraft/upgrades/feats). An autopilot (`?bot=1`) flies the full loop for headless verification; `?shot=flight|cockpit|debrief|title` stages screenshots.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
