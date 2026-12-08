// Everything the eye sees, drawn on one canvas. The renderer scales the fixed
// 1280x720 logical field to the window, so the picture is the same at any size.
// Crowd dots and lanterns come from a fixed-seed generator, so a screenshot
// scene paints identically every time it is staged.
import { BALL, FIELD, GOAL, MATCH_LENGTHS, PALETTE, PITCH, PLAYER, TEAMS } from './config.js';
import { PHASE_GOAL, PHASE_KICKOFF, PHASE_OVER } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

// Deterministic speckles: a tiny LCG, seeded once, never Math.random().
function speckles(seed, count) {
  let s = seed >>> 0;
  const out = [];
  for (let i = 0; i < count; i += 1) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out.push(s / 4294967296);
  }
  return out;
}

const CROWD_COLOURS = ['#f87171', '#fbbf24', '#34d399', '#60a5fa', '#f472b6', '#e2e8f0', '#a78bfa'];
const LANTERN_COLOURS = ['#ffb454', '#ff8f5e', '#ffd166', '#ff6b81'];

export function createRenderer(canvas, seed = 7) {
  const ctx = canvas.getContext('2d');
  const crowd = speckles(seed, 420).map((v, i) => ({
    x: v,
    y: speckles(seed + 101, 420)[i],
    c: CROWD_COLOURS[i % CROWD_COLOURS.length],
    top: i % 2 === 0,
  }));
  const lanterns = speckles(seed + 7, 26).map((v, i) => ({
    x: 40 + v * (FIELD.width - 80),
    c: LANTERN_COLOURS[i % LANTERN_COLOURS.length],
    r: 5 + speckles(seed + 13, 26)[i] * 4,
    sway: speckles(seed + 29, 26)[i] * Math.PI * 2,
  }));
  const trail = [];

  function fit() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    ctx.setTransform(scale, 0, 0, scale, (canvas.width - FIELD.width * scale) / 2, (canvas.height - FIELD.height * scale) / 2);
  }

  function text(str, x, y, size, colour, align = 'center', weight = '700') {
    ctx.fillStyle = colour;
    ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawStands(time) {
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Stands above and below the pitch, dotted with a crowd.
    for (const band of [{ y: 0, h: PITCH.y - 8 }, { y: PITCH.y + PITCH.height + 8, h: FIELD.height - PITCH.y - PITCH.height - 8 }]) {
      ctx.fillStyle = PALETTE.stand;
      ctx.fillRect(0, band.y, FIELD.width, band.h);
      for (const dot of crowd) {
        if (!dot.top && band.y === 0) continue;
        if (dot.top && band.y !== 0) continue;
        const x = dot.x * FIELD.width;
        const y = band.y + dot.y * band.h;
        // Keep the scoreboard clear.
        if (band.y === 0 && x > 400 && x < 880 && y < 88) continue;
        ctx.fillStyle = dot.c;
        ctx.globalAlpha = 0.55 + 0.45 * Math.sin(time * 2 + dot.x * 40);
        ctx.fillRect(x, y, 4, 4);
      }
      ctx.globalAlpha = 1;
    }
    // A string of paper lanterns sways over the top stand.
    ctx.strokeStyle = 'rgba(255,180,84,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(20, 26);
    ctx.quadraticCurveTo(FIELD.width / 2, 52, FIELD.width - 20, 26);
    ctx.stroke();
    for (const lamp of lanterns) {
      const t = lamp.x / FIELD.width;
      const y = 26 + Math.sin(t * Math.PI) * 22 + Math.sin(time * 1.2 + lamp.sway) * 2;
      const glow = ctx.createRadialGradient(lamp.x, y, 1, lamp.x, y, lamp.r * 3);
      glow.addColorStop(0, lamp.c);
      glow.addColorStop(1, 'rgba(255,180,84,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lamp.x, y, lamp.r * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lamp.c;
      ctx.beginPath();
      ctx.arc(lamp.x, y, lamp.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPitch() {
    // Mown stripes.
    const stripes = 10;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      ctx.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes, PITCH.height);
    }
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 3;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    ctx.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.line;
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes and six-yard boxes, both ends.
    for (const left of [true, false]) {
      const x = left ? PITCH.x : PITCH.x + PITCH.width;
      const dir = left ? 1 : -1;
      ctx.strokeRect(left ? x : x - 168, PITCH.y + PITCH.height / 2 - 132, 168, 264);
      ctx.strokeRect(left ? x : x - 66, PITCH.y + PITCH.height / 2 - 78, 66, 156);
      ctx.beginPath();
      ctx.arc(x + dir * 132, PITCH.y + PITCH.height / 2, 6, 0, Math.PI * 2);
      ctx.fill();
      // Penalty arc.
      ctx.beginPath();
      ctx.arc(x + dir * 132, PITCH.y + PITCH.height / 2, 74, left ? -Math.PI / 3 : Math.PI - Math.PI / 3, left ? Math.PI / 3 : Math.PI + Math.PI / 3);
      ctx.stroke();
      // Corner arcs.
      for (const top of [true, false]) {
        ctx.beginPath();
        ctx.arc(x, top ? PITCH.y : PITCH.y + PITCH.height, 14, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    drawGoal(true);
    drawGoal(false);
  }

  function drawGoal(left) {
    const x = left ? PITCH.x - GOAL.depth : PITCH.x + PITCH.width;
    const cy = PITCH.y + PITCH.height / 2;
    const y = cy - GOAL.mouth / 2;
    // Net.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(x, y, GOAL.depth, GOAL.mouth);
    ctx.strokeStyle = PALETTE.net;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x, y + (i * GOAL.mouth) / 4);
      ctx.lineTo(x + GOAL.depth, y + (i * GOAL.mouth) / 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + (i * GOAL.depth) / 4, y);
      ctx.lineTo(x + (i * GOAL.depth) / 4, y + GOAL.mouth);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 5;
    ctx.strokeRect(x, y, GOAL.depth, GOAL.mouth);
  }

  function drawPlayer(p, controlled, time) {
    const team = TEAMS[p.team];
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + PLAYER.radius - 2, PLAYER.radius, PLAYER.radius * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled player: a marker above and a stamina arc below.
    if (controlled) {
      const bob = Math.sin(time * 5) * 3;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - PLAYER.radius - 16 + bob);
      ctx.lineTo(p.x - 8, p.y - PLAYER.radius - 28 + bob);
      ctx.lineTo(p.x + 8, p.y - PLAYER.radius - 28 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = p.stamina > 35 ? '#4ade80' : '#f87171';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius + 6, -Math.PI / 2, -Math.PI / 2 + (p.stamina / 100) * Math.PI * 2);
      ctx.stroke();
    }
    // Shirt.
    ctx.fillStyle = team.colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.role === 'GK' ? '#ffffff' : team.dark;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + p.fx * (PLAYER.radius - 3), p.y + p.fy * (PLAYER.radius - 3));
    ctx.stroke();
    text(String(p.num), p.x, p.y + 0.5, 13, p.team === 'home' ? '#3a2503' : '#042f2b', 'center', '800');
  }

  function drawBall(ball, phase) {
    if (phase !== 'play' && phase !== 'goal') return;
    if (phase === 'play') {
      trail.push({ x: ball.x, y: ball.y });
      if (trail.length > 14) trail.shift();
    }
    // Fading trail.
    for (let i = 0; i < trail.length; i += 1) {
      const t = trail[i];
      ctx.fillStyle = `rgba(255,255,255,${0.05 + (i / trail.length) * 0.18})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, BALL.radius * (0.4 + (i / trail.length) * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.ballShadow;
    ctx.beginPath();
    ctx.ellipse(ball.x + 3, ball.y + 5, BALL.radius, BALL.radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.ball;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  function clockText(seconds) {
    const s = Math.max(0, Math.ceil(seconds));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  function drawScoreboard(state) {
    const cx = FIELD.width / 2;
    ctx.fillStyle = PALETTE.panel;
    roundRect(cx - 250, 10, 500, 66, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(TEAMS.home.short, cx - 190, 32, 22, TEAMS.home.colour, 'center', '800');
    text(TEAMS.away.short, cx + 190, 32, 22, TEAMS.away.colour, 'center', '800');
    text(`${state.score.home}  —  ${state.score.away}`, cx, 34, 30, PALETTE.text, 'center', '800');
    text(clockText(state.clock), cx, 62, 16, state.clock <= 10 && state.phase === 'play' ? '#f87171' : PALETTE.muted, 'center', '700');
    text('LANTERN LEAGUE', cx - 250, 88, 11, PALETTE.muted, 'left', '700');
    text(state.twoPlayer ? '2 PLAYERS' : `vs AI · ${state.difficulty.toUpperCase()}`, cx + 250, 88, 11, PALETTE.muted, 'right', '700');
  }

  function drawHints() {
    text(
      'Move  WASD / Arrows      Shoot  Space (or click)      Pass  X      Sprint  Shift      Switch player  Tab      Pause  P      Mute  M',
      FIELD.width / 2, FIELD.height - 20, 14, PALETTE.muted, 'center', '600',
    );
  }

  function drawBanner(lines, sub, colour) {
    ctx.fillStyle = 'rgba(8,12,24,0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = colour;
    roundRect(FIELD.width / 2 - 330, 250, 660, 150, 18);
    ctx.fill();
    text(lines, FIELD.width / 2, 300, 54, '#1c1005', 'center', '900');
    if (sub) text(sub, FIELD.width / 2, 356, 20, '#3a2503', 'center', '700');
  }

  /** The title menu's buttons, in logical coordinates, for click handling. */
  function titleButtons(ui) {
    const cx = FIELD.width / 2;
    const buttons = [];
    const modes = [
      { id: 'mode-1p', label: '1 player vs AI', on: !ui.twoPlayer },
      { id: 'mode-2p', label: '2 players', on: ui.twoPlayer },
    ];
    modes.forEach((m, i) => buttons.push({ ...m, x: cx - 250 + i * 260, y: 372, w: 240, h: 46 }));
    const diffs = ['rookie', 'pro', 'legend'];
    diffs.forEach((d, i) => buttons.push({ id: `diff-${d}`, label: d[0].toUpperCase() + d.slice(1), on: ui.difficulty === d && !ui.twoPlayer, x: cx - 250 + i * 170, y: 438, w: 150, h: 46 }));
    MATCH_LENGTHS.forEach((len, i) => buttons.push({ id: `len-${len}`, label: `${len / 60}:00`, on: ui.matchLength === len, x: cx - 250 + i * 170, y: 504, w: 150, h: 46 }));
    buttons.push({ id: 'start', label: 'KICK OFF  ▶', on: true, x: cx - 150, y: 576, w: 300, h: 54, primary: true });
    return buttons;
  }

  function drawTitle(state, ui, time) {
    drawStands(time);
    drawPitch();
    for (const p of state.players) drawPlayer(p, false, time);
    drawBall(state.ball, 'play');
    ctx.fillStyle = 'rgba(8,12,24,0.62)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    text('LANTERN LEAGUE', FIELD.width / 2, 118, 58, '#fbbf24', 'center', '900');
    for (const side of [-1, 1]) {
      const lx = FIELD.width / 2 + side * 300;
      ctx.fillStyle = '#ff8f5e';
      ctx.beginPath();
      ctx.ellipse(lx, 116, 14, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(lx - 14, 110, 28, 3);
      ctx.fillRect(lx - 14, 120, 28, 3);
    }
    text('Five-a-side soccer under the festival lights', FIELD.width / 2, 168, 20, PALETTE.text, 'center', '600');
    text('Outplay the Herons. First to the final whistle wins.', FIELD.width / 2, 196, 16, PALETTE.muted, 'center', '600');
    text('MODE', FIELD.width / 2, 350, 13, PALETTE.muted, 'center', '800');
    text('DIFFICULTY', FIELD.width / 2, 416, 13, PALETTE.muted, 'center', '800');
    text('MATCH LENGTH', FIELD.width / 2, 482, 13, PALETTE.muted, 'center', '800');
    for (const b of titleButtons(ui)) {
      ctx.fillStyle = b.primary ? PALETTE.banner : b.on ? 'rgba(251,191,36,0.9)' : 'rgba(255,255,255,0.12)';
      roundRect(b.x, b.y, b.w, b.h, 10);
      ctx.fill();
      ctx.strokeStyle = b.on || b.primary ? '#fbbf24' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      text(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.primary ? 22 : 17, b.on || b.primary ? '#1c1005' : PALETTE.text, 'center', '800');
    }
    text('WASD / Arrows move · Space or click shoots toward the goal (or the mouse) · X passes · Shift sprints', FIELD.width / 2, 668, 14, PALETTE.muted, 'center', '600');
    if (ui.best) text(`Best result: ${ui.best}`, FIELD.width / 2, 240, 16, PALETTE.gold, 'center', '700');
  }

  function drawOver(state, ui) {
    const home = state.score.home;
    const away = state.score.away;
    const winner = home === away ? null : home > away ? 'home' : 'away';
    const totalPoss = Math.max(1, state.stats.possession.home + state.stats.possession.away);
    const line = winner ? `${TEAMS[winner].name} win ${home}–${away}!` : `A ${home}–${away} draw under the lanterns`;
    drawBanner('FULL TIME', line, PALETTE.gold);
    const rows = [
      ['Shots', state.stats.shots.home, state.stats.shots.away],
      ['Saves', state.stats.saves.home, state.stats.saves.away],
      ['Possession', `${Math.round((state.stats.possession.home / totalPoss) * 100)}%`, `${Math.round((state.stats.possession.away / totalPoss) * 100)}%`],
    ];
    const cx = FIELD.width / 2;
    ctx.fillStyle = PALETTE.panel;
    roundRect(cx - 250, 420, 500, 132, 12);
    ctx.fill();
    text('FOX', cx - 190, 448, 15, TEAMS.home.colour, 'center', '800');
    text('HER', cx + 190, 448, 15, TEAMS.away.colour, 'center', '800');
    rows.forEach((row, i) => {
      const y = 478 + i * 30;
      text(row[0], cx, y, 15, PALETTE.muted, 'center', '700');
      text(String(row[1]), cx - 190, y, 15, PALETTE.text, 'center', '700');
      text(String(row[2]), cx + 190, y, 15, PALETTE.text, 'center', '700');
    });
    text('Press R or Enter to play again', cx, 596, 17, PALETTE.text, 'center', '700');
    if (ui.best) text(`Best result: ${ui.best}`, cx, 626, 14, PALETTE.gold, 'center', '700');
  }

  function draw(state, screen, ui, time) {
    fit();
    if (screen === SCREEN_TITLE) {
      drawTitle(state, ui, time);
      return;
    }
    drawStands(time);
    drawPitch();
    for (const p of state.players) {
      // The marker shows only the sides a person plays: home in a 1-player
      // game, both in a 2-player game. The AI side's controlled player is
      // the AI's business, not the player's.
      const humanSide = p.team === 'home' || state.twoPlayer;
      const controlled = humanSide
        && state.players[state.controlled[p.team]] === p
        && state.phase !== PHASE_OVER;
      drawPlayer(p, controlled, time);
    }
    drawBall(state.ball, state.phase);
    drawScoreboard(state);
    if (screen === SCREEN_PLAY) {
      if (state.phase === PHASE_KICKOFF) {
        text('KICK-OFF!', FIELD.width / 2, 330, 44, '#ffffff', 'center', '900');
      } else if (state.phase === PHASE_GOAL) {
        const team = TEAMS[state.lastScorer];
        const pulse = 1 + Math.sin(time * 6) * 0.04;
        ctx.save();
        ctx.translate(FIELD.width / 2, 330);
        ctx.scale(pulse, pulse);
        text('GOAL!', 0, -14, 72, PALETTE.banner, 'center', '900');
        ctx.restore();
        text(`${team.name} score — ${state.score.home} : ${state.score.away}`, FIELD.width / 2, 392, 22, '#ffffff', 'center', '800');
      } else {
        drawHints();
      }
    }
    if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(8,12,24,0.6)';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      text('PAUSED', FIELD.width / 2, 330, 54, PALETTE.text, 'center', '900');
      text('Press P to resume · R to restart', FIELD.width / 2, 392, 18, PALETTE.muted, 'center', '600');
    }
    if (screen === SCREEN_OVER) drawOver(state, ui);
  }

  return { draw, titleButtons, clockText };
}
