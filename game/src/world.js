// The match itself: players, the ball, the clock and the rules. The world knows
// nothing about the screen or the keyboard: each step takes one input per side
// ({mx, my, sprint, shoot, shootAt, pass}) and returns an event bitmask, so the
// same code runs a human game, a two-player game and the autopilot scenes.
import { BALL, CELEBRATION_SECONDS, DIFFICULTY, FORMATION, GOAL, KICKOFF_SECONDS, PASS, PITCH, PLAYER, SHOOT, STEP } from './config.js';

export const EVENT_GOAL_HOME = 1;
export const EVENT_GOAL_AWAY = 2;
export const EVENT_OVER = 4;
export const EVENT_KICK = 8;
export const EVENT_BOUNCE = 16;
export const EVENT_WHISTLE = 32;
export const EVENT_SAVE = 64;

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_OVER = 'over';

const CENTRE = { x: PITCH.x + PITCH.width / 2, y: PITCH.y + PITCH.height / 2 };
const GOAL_CY = PITCH.y + PITCH.height / 2;

/** Where a team's goal is: home defends the left line, away the right. */
function goalX(team) {
  return team === 'home' ? PITCH.x : PITCH.x + PITCH.width;
}
function attackDir(team) {
  return team === 'home' ? 1 : -1;
}

function makePlayer(team, index, formation) {
  const anchor = formation[index];
  return {
    team, index, role: anchor.role, num: index + 1,
    x: 0, y: 0, vx: 0, vy: 0, fx: attackDir(team), fy: 0,
    stamina: 100, cooldown: 0, tackleTimer: 0, shield: 0,
    anchorX: anchor.x, anchorY: anchor.y,
  };
}

export function createWorld(random, options = {}) {
  const difficulty = DIFFICULTY[options.difficulty] || DIFFICULTY.pro;
  const matchLength = options.matchLength || 120;
  const twoPlayer = !!options.twoPlayer;

  const players = [];
  for (let i = 0; i < 5; i += 1) players.push(makePlayer('home', i, FORMATION));
  for (let i = 0; i < 5; i += 1) players.push(makePlayer('away', i, FORMATION));

  const state = {
    phase: PHASE_KICKOFF,
    phaseTimer: KICKOFF_SECONDS,
    clock: matchLength,
    matchLength,
    score: { home: 0, away: 0 },
    ball: { x: CENTRE.x, y: CENTRE.y, vx: 0, vy: 0, owner: null, lastTouch: 'home' },
    players,
    controlled: { home: 3, away: 3 },
    stats: { shots: { home: 0, away: 0 }, saves: { home: 0, away: 0 }, possession: { home: 0, away: 0 } },
    lastScorer: null,
    difficulty: options.difficulty || 'pro',
    twoPlayer,
    time: 0,
  };

  function placeForKickoff(kickoffTeam) {
    for (const p of players) {
      // Anchors are fractions from the team's own goal: mirrored for the away side.
      const ax = PITCH.x + (p.team === 'home' ? p.anchorX : 1 - p.anchorX) * PITCH.width;
      const ay = PITCH.y + p.anchorY * PITCH.height;
      // The kick-off side lines up on its own half; the other side waits behind halfway.
      p.x = ax;
      if (p.team !== kickoffTeam && p.role !== 'GK') {
        p.x = CENTRE.x + (p.team === 'home' ? -40 : 40) + (p.anchorX - 0.5) * 260;
      }
      p.y = ay;
      p.vx = 0; p.vy = 0;
      p.fx = attackDir(p.team); p.fy = 0;
      p.cooldown = 0; p.tackleTimer = 0;
    }
    // The kick-off forward takes the ball at the centre spot.
    const taker = players.find((p) => p.team === kickoffTeam && p.role === 'FW');
    taker.x = CENTRE.x - attackDir(kickoffTeam) * 30;
    taker.y = CENTRE.y;
    state.ball.x = CENTRE.x;
    state.ball.y = CENTRE.y;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.owner = taker;
    state.ball.passTarget = null;
    state.ball.lastTouch = kickoffTeam;
    state.controlled.home = players.indexOf(players.find((p) => p.team === 'home' && p.role === 'FW'));
    state.controlled.away = players.indexOf(players.find((p) => p.team === 'away' && p.role === 'FW'));
  }

  function reset(kickoffTeam) {
    placeForKickoff(kickoffTeam);
    state.phase = PHASE_KICKOFF;
    state.phaseTimer = KICKOFF_SECONDS;
  }

  function goalCentre(team) {
    return { x: goalX(team), y: GOAL_CY };
  }

  function distToGoal(ball, team) {
    const g = goalCentre(team === 'home' ? 'away' : 'home');
    return Math.hypot(ball.x - g.x, ball.y - g.y);
  }

  function nearestTeammate(player, minAhead = -Infinity) {
    let best = null;
    let bestScore = Infinity;
    for (const p of players) {
      if (p.team !== player.team || p === player) continue;
      const dx = p.x - player.x;
      const ahead = dx * attackDir(player.team);
      if (ahead < minAhead) continue;
      const score = Math.hypot(dx, p.y - player.y) - ahead * 0.4;
      if (score < bestScore) { bestScore = score; best = p; }
    }
    return best;
  }

  function shootBall(player, target) {
    const ball = state.ball;
    const dx = target.x - ball.x;
    const dy = target.y - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    const power = SHOOT.power + (player.sprinting ? SHOOT.sprintBonus : 0);
    ball.vx = (dx / len) * power;
    ball.vy = (dy / len) * power;
    ball.owner = null;
    ball.passTarget = null;
    ball.lastTouch = player.team;
    player.cooldown = 0.25;
    state.stats.shots[player.team] += 1;
    return EVENT_KICK;
  }

  function passBall(player) {
    const mate = nearestTeammate(player, 0) || nearestTeammate(player);
    if (!mate) return 0;
    const ball = state.ball;
    const tx = mate.x + mate.vx * PASS.lead;
    const ty = mate.y + mate.vy * PASS.lead;
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    const power = Math.min(PASS.power, Math.max(280, len * 1.6));
    ball.vx = (dx / len) * power;
    ball.vy = (dy / len) * power;
    ball.owner = null;
    ball.lastTouch = player.team;
    // The intended receiver reads the pass and meets it first.
    ball.passTarget = mate;
    player.cooldown = 0.25;
    return EVENT_KICK;
  }

  /** Aim a shot: at the far corner when in range, else straight at the goal. */
  function aimAtGoal(player) {
    const targetGoal = player.team === 'home' ? 'away' : 'home';
    const gx = goalX(targetGoal);
    const corner = GOAL_CY + (state.ball.y < GOAL_CY ? 1 : -1) * (GOAL.mouth / 2 - 26);
    const inRange = distToGoal(state.ball, player.team) < SHOOT.aimRange;
    const err = random.range(-14, 14);
    return { x: gx, y: inRange ? corner + err : GOAL_CY + err };
  }

  // ---- AI: one desired move per player, per step ---------------------------
  function aiInput(player, dt) {
    const ball = state.ball;
    const out = { mx: 0, my: 0, sprint: false, shoot: false, shootAt: null, pass: false };
    const myGoal = goalX(player.team);
    const theirGoal = goalX(player.team === 'home' ? 'away' : 'home');
    const dir = attackDir(player.team);
    const speedScale = player.team === 'away' ? difficulty.aiSpeed : 1;

    if (player.role === 'GK') {
      // Hold the line, track the ball, and dive when a fast ball comes in:
      // predict where it crosses the goal line and get there first.
      const guardX = myGoal + (player.team === 'home' ? 26 : -26);
      // The ball's speed toward this keeper's own goal: home defends the left
      // line, so a ball moving left threatens it; away the reverse.
      const towardGoal = ball.vx * (player.team === 'home' ? -1 : 1);
      const closing = towardGoal > 300 && ball.owner === null
        && Math.abs(ball.x - myGoal) < 420 && Math.abs(ball.y - GOAL_CY) < GOAL.mouth * 1.4;
      if (closing) {
        const t = Math.abs((myGoal - ball.x) / ball.vx);
        // The keeper reads the shot but not perfectly: a seeded error keeps
        // well-placed shots scoring.
        const predY = ball.y + ball.vy * t + random.range(-26, 26);
        const targetY = Math.max(GOAL_CY - GOAL.mouth / 2 - 6, Math.min(GOAL_CY + GOAL.mouth / 2 + 6, predY));
        out.mx = (guardX - player.x) / 60;
        out.my = (targetY - player.y) / 60;
      } else {
        const targetY = Math.max(GOAL_CY - GOAL.mouth / 2 - 10, Math.min(GOAL_CY + GOAL.mouth / 2 + 10, ball.y));
        out.mx = (guardX - player.x) / 60;
        out.my = (targetY - player.y) / 60;
      }
      if (ball.owner === player) {
        // Caught it: roll it out to a teammate upfield, not a wild clearance.
        out.pass = true;
      }
      return { ...out, speedScale: speedScale * difficulty.gkReach };
    }

    const hasBall = ball.owner === player;
    if (hasBall) {
      // Dribble at the goal; shoot in range, pass when pressed.
      const dist = Math.hypot(theirGoal - ball.x, GOAL_CY - ball.y);
      let presser = null;
      let pressDist = Infinity;
      for (const p of players) {
        if (p.team === player.team) continue;
        const d = Math.hypot(p.x - player.x, p.y - player.y);
        if (d < pressDist) { pressDist = d; presser = p; }
      }
      // Shooting comes first: a carrier in range takes the shot, pressed or not.
      if (dist < 340 && random.next() < difficulty.aiShoot * dt * 6) {
        out.shoot = true;
        out.shootAt = aimAtGoal(player);
        return { ...out, speedScale };
      }
      if (pressDist < 70 && random.next() < dt * 2.5) { out.pass = true; return { ...out, speedScale }; }
      out.mx = dir;
      out.my = (GOAL_CY - player.y) / 300;
      out.sprint = dist > 300;
      return { ...out, speedScale };
    }

    // Off the ball: the closest outfield player chases; the rest hold a shape
    // that slides toward the ball.
    const myTeam = players.filter((p) => p.team === player.team && p.role !== 'GK');
    let chaser = null;
    let chaseDist = Infinity;
    for (const p of myTeam) {
      const d = Math.hypot(p.x - ball.x, p.y - ball.y);
      if (d < chaseDist) { chaseDist = d; chaser = p; }
    }
    const ballOurs = ball.owner && ball.owner.team === player.team;
    if (player === chaser && !ballOurs) {
      out.mx = (ball.x - player.x) / 120;
      out.my = (ball.y - player.y) / 120;
      out.sprint = chaseDist > 240;
    } else {
      // Hold a shape that slides toward the ball: the shift follows the ball
      // itself, so it is the same for both teams (no attack-direction factor).
      const ax = PITCH.x + (player.team === 'home' ? player.anchorX : 1 - player.anchorX) * PITCH.width + (ball.x - CENTRE.x) * 0.28;
      const ay = PITCH.y + player.anchorY * PITCH.height + (ball.y - CENTRE.y) * 0.32;
      out.mx = (ax - player.x) / 120;
      out.my = (ay - player.y) / 120;
    }
    return { ...out, speedScale };
  }

  function movePlayer(player, input, dt, speedScale = 1) {
    const mag = Math.hypot(input.mx, input.my);
    let mx = 0;
    let my = 0;
    if (mag > 0.01) {
      mx = input.mx / Math.max(1, mag);
      my = input.my / Math.max(1, mag);
    }
    const sprinting = input.sprint && player.stamina > 1 && mag > 0.01;
    player.sprinting = sprinting;
    if (sprinting) player.stamina = Math.max(0, player.stamina - PLAYER.sprintDrain * dt);
    else player.stamina = Math.min(100, player.stamina + PLAYER.sprintRegen * dt);
    let top = PLAYER.maxSpeed * speedScale;
    if (sprinting) top = PLAYER.sprintSpeed * speedScale;
    if (state.ball.owner === player) top *= 0.92;
    player.vx += (mx * top - player.vx) * Math.min(1, 10 * dt);
    player.vy += (my * top - player.vy) * Math.min(1, 10 * dt);
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    if (mag > 0.01) { player.fx = mx; player.fy = my; }
    player.x = Math.max(PITCH.x + PLAYER.radius, Math.min(PITCH.x + PITCH.width - PLAYER.radius, player.x));
    player.y = Math.max(PITCH.y + PLAYER.radius, Math.min(PITCH.y + PITCH.height - PLAYER.radius, player.y));
    if (player.cooldown > 0) player.cooldown -= dt;
  }

  function stepBall(dt) {
    const ball = state.ball;
    let events = 0;
    if (ball.owner) {
      // Dribble: the ball rides just ahead of its owner's feet.
      const o = ball.owner;
      ball.x = o.x + o.fx * (PLAYER.radius + BALL.radius + 2);
      ball.y = o.y + o.fy * (PLAYER.radius + BALL.radius + 2);
      ball.vx = o.vx;
      ball.vy = o.vy;
      return events;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const decay = Math.exp(-BALL.friction * dt);
    ball.vx *= decay;
    ball.vy *= decay;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > BALL.maxSpeed) {
      ball.vx = (ball.vx / speed) * BALL.maxSpeed;
      ball.vy = (ball.vy / speed) * BALL.maxSpeed;
    }
    // Top and bottom boards: always bounce.
    if (ball.y - BALL.radius < PITCH.y) { ball.y = PITCH.y + BALL.radius; ball.vy = Math.abs(ball.vy) * BALL.wallBounce; events |= EVENT_BOUNCE; }
    if (ball.y + BALL.radius > PITCH.y + PITCH.height) { ball.y = PITCH.y + PITCH.height - BALL.radius; ball.vy = -Math.abs(ball.vy) * BALL.wallBounce; events |= EVENT_BOUNCE; }
    // Goal lines: a goal inside the mouth, a bounce (off the post) outside it.
    const inMouth = Math.abs(ball.y - GOAL_CY) < GOAL.mouth / 2;
    if (ball.x - BALL.radius < PITCH.x) {
      if (inMouth) return EVENT_GOAL_AWAY;
      ball.x = PITCH.x + BALL.radius;
      ball.vx = Math.abs(ball.vx) * BALL.wallBounce;
      events |= EVENT_BOUNCE;
    }
    if (ball.x + BALL.radius > PITCH.x + PITCH.width) {
      if (inMouth) return EVENT_GOAL_HOME;
      ball.x = PITCH.x + PITCH.width - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * BALL.wallBounce;
      events |= EVENT_BOUNCE;
    }
    return events;
  }

  function contestBall(dt) {
    const ball = state.ball;
    let events = 0;
    if (ball.owner) {
      // Tackles: only the closest opponent, glued to the carrier, pokes the
      // ball loose — and a player who just received it has a short shield, so
      // possessions last long enough to build an attack.
      const carrier = ball.owner;
      if (carrier.shield > 0) carrier.shield -= dt;
      let tackler = null;
      let tacklerDist = Infinity;
      for (const p of players) {
        if (p.team === carrier.team || p.role === 'GK') continue;
        const d = Math.hypot(p.x - ball.x, p.y - ball.y);
        if (d < tacklerDist) { tacklerDist = d; tackler = p; }
      }
      if (tackler && tacklerDist < PLAYER.tackleRadius && carrier.shield <= 0) {
        tackler.tackleTimer += dt;
        if (tackler.tackleTimer > 0.8) {
          // The ball knocks on in the direction the carrier was running.
          const ang = Math.atan2(carrier.fy, carrier.fx) + random.range(-0.7, 0.7);
          ball.vx = Math.cos(ang) * 260;
          ball.vy = Math.sin(ang) * 260;
          ball.owner = null;
          ball.passTarget = null;
          carrier.cooldown = PLAYER.tackleCooldown;
          // The tackler cannot instantly reclaim it: the loose ball is a contest.
          tackler.cooldown = 0.45;
          tackler.tackleTimer = 0;
          events |= EVENT_KICK;
        }
      } else if (tackler) {
        tackler.tackleTimer = 0;
      }
      return events;
    }
    // A loose ball is claimed by the closest player close enough to control it.
    // The pass's intended receiver meets it first; keepers have safer hands.
    const speed = Math.hypot(ball.vx, ball.vy);
    let claimer = null;
    let claimDist = Infinity;
    const target = ball.passTarget;
    if (target && target.cooldown <= 0) {
      const d = Math.hypot(target.x - ball.x, target.y - ball.y);
      if (d < 46) { claimer = target; claimDist = d; }
    }
    if (!claimer) {
      for (const p of players) {
        if (p.cooldown > 0) continue;
        const reach = p.role === 'GK' ? PLAYER.controlRadius + 8 : PLAYER.controlRadius;
        const d = Math.hypot(p.x - ball.x, p.y - ball.y);
        if (d < reach && d < claimDist) { claimDist = d; claimer = p; }
      }
    }
    if (claimer) {
      const p = claimer;
      const trapSpeed = p.role === 'GK' ? 800 : 560;
      if (speed > trapSpeed) {
        // Too hot to trap: it deflects off the player (a save, for a keeper).
        ball.vx *= -0.35;
        ball.vy *= 0.35;
        ball.vx += random.range(-60, 60);
        ball.passTarget = null;
        if (p.role === 'GK') {
          state.stats.saves[p.team] += 1;
          events |= EVENT_SAVE;
        } else {
          events |= EVENT_BOUNCE;
        }
        p.cooldown = 0.3;
      } else {
        ball.owner = p;
        ball.vx = 0;
        ball.vy = 0;
        ball.passTarget = null;
        // A keeper smothering a shot counts as a save, like a deflection.
        if (p.role === 'GK' && speed > 500) {
          state.stats.saves[p.team] += 1;
          events |= EVENT_SAVE;
        }
        // A fresh touch is shielded briefly: the receiver can turn with it.
        p.shield = 0.7;
      }
    }
    return events;
  }

  function autoSwitch() {
    // Control follows the ball, but only when possession actually changes:
    // a teammate takes the ball, or it runs loose far from the controlled
    // player. A manual switch (Tab) holds until the next such change.
    const ball = state.ball;
    for (const team of ['home', 'away']) {
      const controlled = players[state.controlled[team]];
      let best = null;
      let bestDist = Infinity;
      for (let i = 0; i < players.length; i += 1) {
        const p = players[i];
        if (p.team !== team || p.role === 'GK') continue;
        const d = Math.hypot(p.x - ball.x, p.y - ball.y);
        if (d < bestDist) { bestDist = d; best = i; }
      }
      if (best === null) continue;
      if (ball.owner && ball.owner.team === team && ball.owner.role !== 'GK') {
        state.controlled[team] = players.indexOf(ball.owner);
      } else if (!ball.owner && controlled && Math.hypot(controlled.x - ball.x, controlled.y - ball.y) > 300) {
        state.controlled[team] = best;
      }
    }
  }

  function onGoal(scoringTeam) {
    state.score[scoringTeam] += 1;
    state.lastScorer = scoringTeam;
    state.phase = PHASE_GOAL;
    state.phaseTimer = CELEBRATION_SECONDS;
    state.ball.owner = null;
    state.ball.vx = 0;
    state.ball.vy = 0;
  }

  /**
   * Advance the world one fixed step. `human` carries the inputs for the sides
   * a person plays ({home, away}, either may be null for AI); in two-player
   * mode both are human. Returns an event bitmask.
   */
  function step(dt, human) {
    state.time += dt;
    let events = 0;
    if (state.phase === PHASE_KICKOFF) {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        state.phase = PHASE_PLAY;
        events |= EVENT_WHISTLE;
      }
      return events;
    }
    if (state.phase === PHASE_GOAL) {
      state.phaseTimer -= dt;
      // The crowd still bounces: the ball is dead, the players drift back.
      if (state.phaseTimer <= 0) {
        reset(state.lastScorer === 'home' ? 'away' : 'home');
        events |= EVENT_WHISTLE;
      }
      return events;
    }
    if (state.phase === PHASE_OVER) return events;

    // Play: the clock runs, possession is counted, then everyone moves.
    state.clock -= dt;
    const ownerTeam = state.ball.owner ? state.ball.owner.team : state.ball.lastTouch;
    state.stats.possession[ownerTeam] += dt;

    const inputs = new Array(players.length);
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      const isControlled = state.controlled[p.team] === i;
      const humanInput = human && human[p.team];
      if (humanInput && isControlled) {
        inputs[i] = { ...humanInput, speedScale: 1 };
      } else {
        inputs[i] = aiInput(p, dt);
      }
    }

    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      const input = inputs[i];
      movePlayer(p, input, dt, input.speedScale || 1);
      // Actions only for the ball carrier.
      if (state.ball.owner === p) {
        if (input.shoot) {
          const target = input.shootAt || aimAtGoal(p);
          events |= shootBall(p, target);
        } else if (input.pass) {
          events |= passBall(p);
        }
      }
    }

    events |= stepBall(dt);
    if (events & EVENT_GOAL_HOME) { onGoal('home'); return EVENT_GOAL_HOME; }
    if (events & EVENT_GOAL_AWAY) { onGoal('away'); return EVENT_GOAL_AWAY; }
    events |= contestBall(dt);
    autoSwitch();

    if (state.clock <= 0) {
      state.clock = 0;
      state.phase = PHASE_OVER;
      events |= EVENT_OVER | EVENT_WHISTLE;
    }
    return events;
  }

  function startMatch(kickoffTeam = 'home') {
    state.score = { home: 0, away: 0 };
    state.stats = { shots: { home: 0, away: 0 }, saves: { home: 0, away: 0 }, possession: { home: 0, away: 0 } };
    state.clock = matchLength;
    state.lastScorer = null;
    state.time = 0;
    reset(kickoffTeam);
  }

  reset('home');
  return { state, step, startMatch, reset, STEP };
}
