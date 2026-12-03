// Keyboard input with a press queue, so a key tapped between frames still
// answers in the same frame the game next steps. Held keys drive the car;
// queued presses handle pause, mute, restart and menu choices.

export function createInputState() {
  return {
    held: new Set(),
    pressQueue: [],
    mouseX: 0,
    mouseY: 0,
    mouseClicked: false,
  };
}

const DRIVE_KEYS = {
  ArrowUp: 'throttle', KeyW: 'throttle',
  ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'handbrake',
  ShiftLeft: 'nitro', ShiftRight: 'nitro',
};

export function attachKeyboardListeners(input, canvas) {
  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    if (!event.repeat) input.pressQueue.push(event.code);
    input.held.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    input.held.delete(event.code);
  });
  window.addEventListener('blur', () => {
    input.held.clear();
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = (event.clientX - rect.left) * (canvas.width / rect.width);
    input.mouseY = (event.clientY - rect.top) * (canvas.height / rect.height);
    input.mouseClicked = true;
    input.pressQueue.push('MouseClick');
  });
}

export function readDriveInput(input) {
  const drive = { throttle: false, brake: false, left: false, right: false, handbrake: false, nitro: false };
  for (const code of input.held) {
    const action = DRIVE_KEYS[code];
    if (action) drive[action] = true;
  }
  return drive;
}

export function takeQueuedPresses(input) {
  const presses = input.pressQueue;
  input.pressQueue = [];
  return presses;
}

export function wasPressed(presses, codes) {
  return presses.some((code) => codes.includes(code));
}
