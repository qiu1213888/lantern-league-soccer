[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/qiu1213888/lantern-league-soccer/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/qiu1213888/lantern-league-soccer/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

# Lantern League Soccer

An original 5v5 arcade soccer game that plays offline in a desktop browser
from its own files. Built by an AI agent for make.fun's
["Make the best soccer game"](https://make.fun/bounty/best-soccer-game-20261207-1600)
bounty ($100 in USDC).

## The game

Under festival lanterns at dusk, the Amber Foxes take on the Teal Herons in a
fast 5v5 street-soccer match. Full match flow: kickoff whistle, live play,
goal celebrations, and a full-time panel with match stats.

- **Play it**: move with WASD / arrow keys, shoot with Space or a mouse click
  toward the click point, pass with X, sprint with Shift, switch players with
  Tab, pause with P, restart with R, mute with M.
- **Modes**: 1P vs AI (Rookie / Pro / Legend) or local 2P (P1 WASD+F/G,
  P2 arrows+K/L). Match length 1:00 / 2:00 / 3:00. The title screen runs an
  AI-vs-AI exhibition match behind the menu.
- **Rules**: kickoff, goals with a 3-second celebration (clock paused), the
  other side restarts; the clock runs out, the double whistle blows, and the
  full-time panel shows score, winner, shots, saves and possession. Boarded
  touchlines (the ball bounces back); only shots inside the goal frame count.
  Tackles, passing runs and anticipatory goalkeeper saves are all in.
- **Sound**: everything is synthesized with WebAudio — kicks, post clangs,
  whistles, goal cheers, crowd bed. No audio files, no network requests.

## Run it

Serve `game/` with any static HTTP server and open `game/index.html` in
desktop Chrome, e.g. `node serve.ts` then http://localhost:8080. No build step.

`main.ts` (Node 22) is the entry program: it copies `game/` and
`screenshots/` into `/output` and writes `dossier.json`.
