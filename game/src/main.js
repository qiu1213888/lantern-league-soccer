// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play,
// paused and full time.
//
// ?seed=N fixes the match. ?length=N sets the match length in seconds (the
// title screen offers 60/120/180; tests use short ones). ?shot=start|play|goal|end
// (with &seed=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.
import { BEST_KEY, DEFAULT_LENGTH, MATCH_LENGTHS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, ACTION_SWITCH, createInput } from './input.js';
import { createWorld, EVENT_BOUNCE, EVENT_GOAL_AWAY, EVENT_GOAL_HOME, EVENT_KICK, EVENT_OVER, EVENT_SAVE, EVENT_WHISTLE, PHASE_OVER, PHASE_PLAY } from './world.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const lengthParam = Number.parseInt(params.get('length') ?? '', 10);
const matchLength = MATCH_LENGTHS.includes(lengthParam) ? lengthParam : (Number.isInteger(lengthParam) && lengthParam >= 10 && lengthParam <= 600 ? lengthParam : DEFAULT_LENGTH);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const audio = createAudio();
const renderer = createRenderer(canvas, seed);

const ui = {
  twoPlayer: false,
  difficulty: 'pro',
  matchLength,
  best: '',
  muted: false,
};

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}
ui.best = readBest();

function makeWorld() {
  return createWorld(createRandom(seed), { difficulty: ui.difficulty, matchLength: ui.matchLength, twoPlayer: ui.twoPlayer });
}

let world = makeWorld();

function runShot(name) {
  const scene = stageShot(name, world);
  ui.best = scene.best || ui.best;
  // A fixed clock, not performance.now(): lantern sway, crowd shimmer and the
  // goal banner pulse all depend on it, and the same seed must paint the same frame.
  const FIXED_TIME = 12;
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, ui, FIXED_TIME);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      currentScreen = scene.screen;
      exposeTestState();
      window.__shotReady = true;
    }
  }
  requestAnimationFrame(paint);
}

/** The state tests and the outside world may read: the real game state, nothing staged. */
function exposeTestState() {
  const s = world.state;
  window.__game = {
    phase: s.phase,
    clock: s.clock,
    score: { ...s.score },
    ball: { x: s.ball.x, y: s.ball.y, owner: s.ball.owner ? `${s.ball.owner.team}${s.ball.owner.num}` : null },
    controlled: { home: s.controlled.home, away: s.controlled.away },
    players: s.players.map((p) => ({ team: p.team, num: p.num, role: p.role, x: Math.round(p.x), y: Math.round(p.y) })),
    stats: JSON.parse(JSON.stringify(s.stats)),
    screen: currentScreen,
    seed,
  };
}

let currentScreen = SCREEN_TITLE;

function runGame() {
  const input = createInput(canvas);
  let screen = currentScreen;
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    world = makeWorld();
    world.startMatch('home');
    screen = SCREEN_PLAY;
    currentScreen = screen;
    audio.unlock();
    audio.startCrowd();
    announce(`Kick-off! ${world.state.twoPlayer ? 'Two players.' : 'Amber Foxes against the Teal Herons.'}`);
  }

  function endMatch() {
    screen = SCREEN_OVER;
    currentScreen = screen;
    audio.stopCrowd();
    const s = world.state;
    const result = s.score.home === s.score.away
      ? `Draw ${s.score.home}–${s.score.away}`
      : (s.score.home > s.score.away ? 'Foxes' : 'Herons') + ` ${Math.max(s.score.home, s.score.away)}–${Math.min(s.score.home, s.score.away)}`;
    if (!ui.best || s.score.home > s.score.away) {
      ui.best = `Foxes ${s.score.home} – ${s.score.away} Herons`;
      saveBest(ui.best);
    }
    announce(`Full time. ${result}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_KICK) audio.kick(1);
    if (events & EVENT_BOUNCE) audio.bounce();
    if (events & EVENT_SAVE) { audio.bounce(); announce('Saved!'); }
    if (events & EVENT_WHISTLE) audio.whistle(events & EVENT_OVER ? 2 : 1);
    if (events & EVENT_GOAL_HOME || events & EVENT_GOAL_AWAY) {
      audio.goal();
      const scorer = events & EVENT_GOAL_HOME ? 'home' : 'away';
      const team = scorer === 'home' ? 'Amber Foxes' : 'Teal Herons';
      announce(`Goal! ${team} score. ${world.state.score.home}–${world.state.score.away}.`);
    }
    if (events & EVENT_OVER) endMatch();
  }

  /** Canvas (CSS) pixels to logical 1280x720 coordinates, undoing the letterbox. */
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / 1280, rect.height / 720);
    const ox = (rect.width - 1280 * scale) / 2;
    const oy = (rect.height - 720 * scale) / 2;
    return { x: (clientX - ox) / scale, y: (clientY - oy) / scale };
  }

  /** One human's input for this frame: movement, sprint, and actions. */
  function humanInput(playerTwo) {
    const controlled = world.state.players[world.state.controlled[playerTwo ? 'away' : 'home']];
    const move = input.moveVector(playerTwo);
    const out = {
      mx: move.x,
      my: move.y,
      sprint: input.sprint(playerTwo),
      shoot: false,
      shootAt: null,
      pass: false,
    };
    if (!controlled || world.state.ball.owner !== controlled) return out;
    const { mouse } = input;
    if (input.actionPressed('shoot', playerTwo) || (mouse.clicked && !playerTwo)) {
      out.shoot = true;
      if (!playerTwo && mouse.inside) {
        // A mouse click shoots toward the click; a key shoots at the goal.
        const at = mouse.clickedAt ? toLogical(mouse.clickedAt.x, mouse.clickedAt.y) : toLogical(mouse.x, mouse.y);
        out.shootAt = { x: at.x, y: at.y };
      }
    }
    if (input.actionPressed('pass', playerTwo)) out.pass = true;
    return out;
  }

  function clickTitle(button) {
    audio.unlock();
    if (button.id === 'mode-1p') ui.twoPlayer = false;
    else if (button.id === 'mode-2p') ui.twoPlayer = true;
    else if (button.id.startsWith('diff-')) ui.difficulty = button.id.slice(5);
    else if (button.id.startsWith('len-')) ui.matchLength = Number(button.id.slice(4));
    else if (button.id === 'start') { audio.click(); startMatch(); return; }
    audio.click();
  }

  function frame(now) {
    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    const time = now / 1000;

    if (input.actionPressed(ACTION_MUTE)) {
      ui.muted = audio.toggleMute();
      announce(ui.muted ? 'Sound off.' : 'Sound on.');
    }

    if (screen === SCREEN_TITLE) {
      // Attract mode: the two AI sides play behind the menu. Events are
      // ignored here (no sounds before a gesture, no full-time screen).
      accumulator += elapsed;
      while (accumulator >= STEP) {
        world.step(STEP, null);
        accumulator -= STEP;
        if (world.state.phase === PHASE_OVER) world.startMatch('home');
      }
      if (input.actionPressed(ACTION_CONFIRM)) { audio.unlock(); startMatch(); }
      const click = input.mouse.clickedAt;
      if (click) {
        const at = toLogical(click.x, click.y);
        for (const b of renderer.titleButtons(ui)) {
          if (at.x >= b.x && at.x <= b.x + b.w && at.y >= b.y && at.y <= b.y + b.h) { clickTitle(b); break; }
        }
      }
      // Keyboard shortcuts for the menu: 1/2 mode, D difficulty, L length.
      if (input.keyPressed('Digit1')) { ui.twoPlayer = false; audio.click(); }
      if (input.keyPressed('Digit2')) { ui.twoPlayer = true; audio.click(); }
      if (input.keyPressed('KeyD')) {
        ui.difficulty = ui.difficulty === 'rookie' ? 'pro' : ui.difficulty === 'pro' ? 'legend' : 'rookie';
        audio.click();
      }
      if (input.keyPressed('KeyL')) {
        const i = MATCH_LENGTHS.indexOf(ui.matchLength);
        ui.matchLength = MATCH_LENGTHS[(i + 1) % MATCH_LENGTHS.length];
        audio.click();
      }
    } else if (screen === SCREEN_PLAY) {
      if (input.actionPressed(ACTION_PAUSE)) {
        screen = SCREEN_PAUSED;
        currentScreen = screen;
        announce('Paused.');
      } else if (input.actionPressed(ACTION_RESTART)) {
        startMatch();
      } else {
        if (input.actionPressed(ACTION_SWITCH)) {
          // Cycle control to the next outfield teammate.
          const team = 'home';
          const order = world.state.players
            .map((p, i) => ({ p, i }))
            .filter(({ p }) => p.team === team && p.role !== 'GK')
            .sort((a, b) => Math.hypot(a.p.x - world.state.ball.x, a.p.y - world.state.ball.y) - Math.hypot(b.p.x - world.state.ball.x, b.p.y - world.state.ball.y));
          const current = world.state.controlled[team];
          const at = order.findIndex(({ i }) => i === current);
          world.state.controlled[team] = order[(at + 1) % order.length].i;
        }
        audio.unlock();
        accumulator += elapsed;
        while (accumulator >= STEP) {
          const human = { home: humanInput(false), away: null };
          if (world.state.twoPlayer) human.away = humanInput(true);
          handleEvents(world.step(STEP, human));
          accumulator -= STEP;
          if (screen !== SCREEN_PLAY) break;
        }
      }
    } else if (screen === SCREEN_PAUSED) {
      if (input.actionPressed(ACTION_PAUSE) || input.actionPressed(ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        currentScreen = screen;
        last = performance.now();
        announce('Playing.');
      } else if (input.actionPressed(ACTION_RESTART)) {
        startMatch();
      }
    } else if (screen === SCREEN_OVER) {
      if (input.actionPressed(ACTION_RESTART) || input.actionPressed(ACTION_CONFIRM)) {
        screen = SCREEN_TITLE;
        currentScreen = screen;
        world = makeWorld();
        announce('Lantern League. Choose your match.');
      }
    }

    renderer.draw(world.state, screen, ui, time);
    exposeTestState();
    input.endFrame();
    requestAnimationFrame(frame);
  }

  announce('Lantern League. Choose your match.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
