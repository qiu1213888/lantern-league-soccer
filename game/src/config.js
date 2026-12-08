// Lantern League Soccer — every tuning number and colour in one place.
// The pitch is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

// The pitch itself sits inside the stands and the scoreboard bar.
export const PITCH = { x: 60, y: 96, width: 1160, height: 528 };
export const GOAL = { width: 26, mouth: 150, depth: 26 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Match lengths offered on the title screen, in seconds. */
export const MATCH_LENGTHS = [60, 120, 180];
export const DEFAULT_LENGTH = 120;

/** Seconds the goal banner shows (the clock is paused) before kick-off resumes. */
export const CELEBRATION_SECONDS = 3;

/** Seconds of the kick-off countdown whistle before play starts. */
export const KICKOFF_SECONDS = 1;

export const PLAYER = {
  radius: 15,
  accel: 1500,
  maxSpeed: 265,
  sprintSpeed: 350,
  sprintDrain: 34,
  sprintRegen: 22,
  tackleRadius: 26,
  /** Seconds a player who just lost the ball cannot take it back. */
  tackleCooldown: 0.55,
  /** How close the ball must be for a player to control it. */
  controlRadius: 24,
};

export const BALL = {
  radius: 9,
  /** Velocity kept per second (friction). */
  friction: 0.4,
  /** Restitution off the touchlines and the goal posts. */
  wallBounce: 0.62,
  maxSpeed: 900,
};

export const SHOOT = {
  /** Power of a shot, in px/s. */
  power: 780,
  /** Extra power when sprinting into the shot. */
  sprintBonus: 120,
  /** How far from the goal a shot is still aimed at the corner. */
  aimRange: 620,
};

export const PASS = {
  power: 520,
  /** A pass leads the receiver by this many seconds of their motion. */
  lead: 0.25,
};

/** Difficulty presets: how fast and how sharp the AI side is. */
export const DIFFICULTY = {
  rookie: { label: 'Rookie', aiSpeed: 0.82, aiReact: 0.5, aiShoot: 0.35, gkReach: 0.85 },
  pro: { label: 'Pro', aiSpeed: 0.97, aiReact: 0.28, aiShoot: 0.6, gkReach: 1.0 },
  legend: { label: 'Legend', aiSpeed: 1.08, aiReact: 0.14, aiShoot: 0.8, gkReach: 1.12 },
};

export const TEAMS = {
  home: { key: 'home', name: 'Amber Foxes', short: 'FOX', colour: '#f5a623', dark: '#b97a12', trim: '#fff3d6' },
  away: { key: 'away', name: 'Teal Herons', short: 'HER', colour: '#2dd4bf', dark: '#0f766e', trim: '#d6fff8' },
};

/** Formation anchors, as fractions of the pitch (x from the team's own goal). */
export const FORMATION = [
  { role: 'GK', x: 0.04, y: 0.5 },
  { role: 'DF', x: 0.26, y: 0.28 },
  { role: 'DF', x: 0.26, y: 0.72 },
  { role: 'FW', x: 0.52, y: 0.3 },
  { role: 'FW', x: 0.52, y: 0.7 },
];

export const PALETTE = {
  backdrop: '#0d1526',
  stand: '#131c33',
  grassA: '#2f8f4e',
  grassB: '#2a8146',
  line: 'rgba(255,255,255,0.85)',
  net: 'rgba(255,255,255,0.55)',
  ball: '#f8fafc',
  ballShadow: 'rgba(0,0,0,0.35)',
  text: '#f1f5f9',
  muted: '#94a3b8',
  panel: 'rgba(10,16,32,0.82)',
  gold: '#fbbf24',
  lantern: '#ffb454',
  banner: '#f59e0b',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'lantern-league.best';
