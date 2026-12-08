// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, with both
// sides driven by the game's own AI, so the frame is what a real match looks
// like and the same seed always gives the same frame.
import { EVENT_GOAL_AWAY, EVENT_GOAL_HOME, EVENT_OVER, PHASE_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 24;
const GOAL_LIMIT_SECONDS = 180;
const SAMPLE = 1 / 60;

/**
 * Stage `world` to the named scene and return the screen to draw over it.
 * - start: the title screen over a match already underway behind it.
 * - play: mid-match, both sides playing, ball in motion.
 * - goal: the first goal of the match, frozen on its celebration banner.
 * - end: the full-time screen after a whole match has been played.
 */
export function stageShot(name, world) {
  const state = world.state;
  if (name !== 'play' && name !== 'goal' && name !== 'end') {
    world.startMatch('home');
    for (let i = 0; i < START_SECONDS / SAMPLE; i += 1) world.step(SAMPLE, null);
    return { screen: SCREEN_TITLE, best: 'Foxes 3 – 2 Herons' };
  }
  world.startMatch('home');
  if (name === 'play') {
    for (let i = 0; i < PLAY_SECONDS / SAMPLE; i += 1) {
      const events = world.step(SAMPLE, null);
      if (events & EVENT_OVER) break;
    }
    return { screen: SCREEN_PLAY, best: '' };
  }
  if (name === 'goal') {
    for (let i = 0; i < GOAL_LIMIT_SECONDS / SAMPLE; i += 1) {
      const events = world.step(SAMPLE, null);
      if (events & (EVENT_GOAL_HOME | EVENT_GOAL_AWAY)) {
        // Let the banner settle for half a second of celebration.
        for (let j = 0; j < 30; j += 1) world.step(SAMPLE, null);
        return { screen: SCREEN_PLAY, best: '' };
      }
      if (events & EVENT_OVER) break;
    }
    // No goal came in the window: show the play scene instead of an empty frame.
    return { screen: SCREEN_PLAY, best: '' };
  }
  // end: play the whole match through to the whistle. The clock only runs in
  // open play, so goal celebrations and kick-offs add steps beyond the match
  // length; the cap is generous and the loop stops at full time.
  const endCap = (state.matchLength + 600) / SAMPLE;
  for (let i = 0; i < endCap; i += 1) {
    const events = world.step(SAMPLE, null);
    if (events & EVENT_OVER || state.phase === PHASE_OVER) break;
  }
  return { screen: SCREEN_OVER, best: 'Foxes 3 – 2 Herons' };
}
