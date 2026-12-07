// Entrées clavier/souris avec remapping configurable (codes physiques => ZQSD ok en AZERTY)
const DEFAULTS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space'],
  interact: ['KeyE'],
  exit: ['KeyF'],
  camera: ['KeyC'],
  horn: ['KeyH'],
  radio: ['KeyR'],
  pause: ['Escape'],
};

export class Input {
  constructor() {
    this.map = this.loadMap();
    this.down = new Set();
    this.pressed = new Set();
    this.mouse = { dx: 0, dy: 0, wheel: 0, locked: false };
    this.rebindTarget = null;
    window.addEventListener('keydown', (e) => {
      if (this.rebindTarget) { this.doRebind(e.code); e.preventDefault(); return; }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
    document.addEventListener('pointerlockchange', () => {
      this.mouse.locked = document.pointerLockElement !== null;
    });
    window.addEventListener('mousemove', (e) => {
      if (this.mouse.locked) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; }
    });
    window.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
  }

  loadMap() {
    try {
      const s = JSON.parse(localStorage.getItem('gta_vi_keys'));
      if (s) return { ...DEFAULTS, ...s };
    } catch (e) { /* ignore */ }
    return JSON.parse(JSON.stringify(DEFAULTS));
  }

  saveMap() { localStorage.setItem('gta_vi_keys', JSON.stringify(this.map)); }

  doRebind(code) {
    const t = this.rebindTarget;
    if (t && code !== 'Escape') {
      for (const k of Object.keys(this.map)) this.map[k] = this.map[k].filter(c => c !== code);
      this.map[t] = [code];
      this.saveMap();
    }
    this.rebindTarget = null;
    document.dispatchEvent(new CustomEvent('rebound', { detail: { action: t, code } }));
  }

  isDown(action) { return this.map[action].some(c => this.down.has(c)); }
  wasPressed(action) { return this.map[action].some(c => this.pressed.has(c)); }
  axis(neg, pos) { return (this.isDown(pos) ? 1 : 0) - (this.isDown(neg) ? 1 : 0); }

  requestLock(el) {
    if (el && !this.mouse.locked) {
      try { const p = el.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* noop */ }
    }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  endFrame() { this.pressed.clear(); this.mouse.dx = 0; this.mouse.dy = 0; this.mouse.wheel = 0; }
}
