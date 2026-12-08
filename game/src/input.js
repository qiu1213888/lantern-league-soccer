// Keyboard and mouse state, read fresh every frame. Movement keys are held;
// action keys (shoot, pass, sprint is held) report a single press per keydown.
// The game listens on the window so clicks on the canvas and keys both work.
export const ACTION_SHOOT = 'shoot';
export const ACTION_PASS = 'pass';
export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_RESTART = 'restart';
export const ACTION_MUTE = 'mute';
export const ACTION_SWITCH = 'switch';

const MOVE_KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
};

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, inside: false, clicked: false, clickedAt: null };

  function codeOf(event) {
    return event.code;
  }

  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) pressed.add(codeOf(event));
    held.add(codeOf(event));
  });
  window.addEventListener('keyup', (event) => held.delete(codeOf(event)));
  window.addEventListener('blur', () => { held.clear(); pressed.clear(); });

  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.inside = true;
  });
  canvas.addEventListener('mouseleave', () => { mouse.inside = false; });
  canvas.addEventListener('mousedown', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.clicked = true;
    mouse.clickedAt = { x: mouse.x, y: mouse.y, button: event.button };
  });

  function moveVector(playerTwo) {
    // Player two uses the arrows only; player one uses WASD or the arrows.
    const keys = playerTwo
      ? { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] }
      : MOVE_KEYS;
    let x = 0;
    let y = 0;
    if (keys.left.some((k) => held.has(k))) x -= 1;
    if (keys.right.some((k) => held.has(k))) x += 1;
    if (keys.up.some((k) => held.has(k))) y -= 1;
    if (keys.down.some((k) => held.has(k))) y += 1;
    if (x !== 0 && y !== 0) {
      const len = Math.hypot(x, y);
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  function wasPressed(codes) {
    return codes.some((c) => pressed.has(c));
  }

  return {
    mouse,
    moveVector,
    sprint(playerTwo) {
      return playerTwo ? held.has('ShiftRight') : held.has('ShiftLeft') || held.has('ShiftRight');
    },
    actionPressed(action, playerTwo = false) {
      if (action === ACTION_SHOOT) return playerTwo ? wasPressed(['KeyK', 'Numpad0']) : wasPressed(['Space', 'KeyF']);
      if (action === ACTION_PASS) return playerTwo ? wasPressed(['KeyL']) : wasPressed(['KeyX', 'KeyG']);
      if (action === ACTION_CONFIRM) return wasPressed(['Enter', 'Space', 'NumpadEnter']);
      if (action === ACTION_PAUSE) return wasPressed(['KeyP', 'Escape']);
      if (action === ACTION_RESTART) return wasPressed(['KeyR']);
      if (action === ACTION_MUTE) return wasPressed(['KeyM']);
      if (action === ACTION_SWITCH) return wasPressed(['Tab', 'KeyQ']);
      return false;
    },
    keyPressed(code) {
      return pressed.has(code);
    },
    /** Called at the end of each frame: presses only count once. */
    endFrame() {
      pressed.clear();
      mouse.clicked = false;
      mouse.clickedAt = null;
    },
  };
}
