/* Xbox / standard gamepad support for every Sweet Spot page.
   Translates controller input into the keyboard events the games already handle,
   so no game logic changes:
     A, RT, RB   -> Space (swing / kick / launch / start), or press the focused button in menus
     B           -> Escape (close leaderboard, back to menu)
     Y           -> L (leaderboard)
     View        -> M (mute)
     Menu/Start  -> Space (start / play again)
     D-pad, left stick -> Arrow keys in play (golf aim/club, initials);
                          move focus between buttons in menus
   Import once per page: import '/core/input/gamepad.js'; */

const STICK = 0.55;              // left stick deadzone for digital directions
const REPEAT_DELAY = 320, REPEAT_RATE = 110;

/* Edge on Xbox: ask for raw gamepad input instead of the mouse-cursor emulation. */
try { if ('gamepadInputEmulation' in navigator) navigator.gamepadInputEmulation = 'gamepad'; } catch (e) {}

const KEYS = {
  ' ': { key: ' ', code: 'Space', keyCode: 32 },
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  l: { key: 'l', code: 'KeyL', keyCode: 76 },
  m: { key: 'm', code: 'KeyM', keyCode: 77 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
};

function target() {
  const a = document.activeElement;
  return (a && a !== document.body && a.isConnected) ? a : document.body;
}
function fire(type, name, repeat = false) {
  const k = KEYS[name];
  const ev = new KeyboardEvent(type, { key: k.key, code: k.code, keyCode: k.keyCode, which: k.keyCode, repeat, bubbles: true, cancelable: true });
  target().dispatchEvent(ev);
}
const tap = (name, repeat = false) => { fire('keydown', name, repeat); fire('keyup', name, repeat); };

/* ---------- What state is the page in? ---------- */
const byId = id => document.getElementById(id);
function shown(el) {
  if (!el || el.hidden) return false;
  const cs = getComputedStyle(el);
  return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
}
const initialsOpen = () => shown(byId('ini'));
const isGamePage = () => !!byId('menu');
function menuUp() {
  if (!isGamePage()) return true;                       // landing page: always navigate
  const app = byId('app') || document.body;
  return byId('menu').classList.contains('show') ||
         (byId('over') && byId('over').classList.contains('show')) ||
         app.classList.contains('panel-open') || document.body.classList.contains('panel-open');
}
/* A button inside a closed overlay still has layout during its fade, so check the overlay too. */
function usable(el) {
  if (!el || el === document.body || !shown(el)) return false;
  const ov = el.closest('#menu, #over');
  return !ov || ov.classList.contains('show');
}

/* ---------- Spatial focus navigation for menus ---------- */
const FOCUSABLE = 'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"]), input, select';
function focusables() {
  return [...document.querySelectorAll(FOCUSABLE)].filter(usable).filter(el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}
function moveFocus(dir) {
  const list = focusables();
  if (!list.length) return;
  const cur = usable(document.activeElement) ? document.activeElement : null;
  if (!cur) { focus(list[0]); return; }
  const c = center(cur.getBoundingClientRect());
  const [dx, dy] = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[dir];
  let best = null, bestScore = Infinity;
  for (const el of list) {
    if (el === cur) continue;
    const p = center(el.getBoundingClientRect());
    const vx = p.x - c.x, vy = p.y - c.y;
    const along = vx * dx + vy * dy;                    // distance in the pressed direction
    if (along <= 4) continue;
    const across = Math.abs(vx * dy - vy * dx);         // sideways drift, penalized
    const score = along + across * 2.5;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) focus(best);
}
const center = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
function focus(el) {
  el.focus({ preventScroll: false });
  if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

/* ---------- Actions ---------- */
function primary() {
  const el = document.activeElement;
  if (!initialsOpen() && menuUp() && usable(el) && (el.tagName === 'BUTTON' || el.tagName === 'A')) { el.click(); return; }
  tap(' ');
}
function direction(dir, repeat) {
  if (!initialsOpen() && menuUp()) moveFocus(dir);
  else tap(dir, repeat);
}

/* ---------- Polling ---------- */
// Standard mapping: 0 A, 1 B, 3 Y, 5 RB, 7 RT, 8 View, 9 Menu, 12-15 D-pad.
const BUTTONS = { 0: primary, 5: primary, 7: primary, 9: primary, 1: () => tap('Escape'), 3: () => tap('l'), 8: () => tap('m') };
const DIRS = { 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
const prev = {};                 // `${pad}:${btn}` -> pressed
const held = {};                 // direction -> { since, last }
let running = false;

function pressed(b) { return typeof b === 'object' ? (b.pressed || b.value > 0.5) : b > 0.5; }

function poll() {
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  if (!pads.length) { running = false; return; }
  const now = performance.now();
  const dirsDown = new Set();
  for (const p of pads) {
    for (const [i, fn] of Object.entries(BUTTONS)) {
      const id = p.index + ':' + i, on = !!p.buttons[i] && pressed(p.buttons[i]);
      if (on && !prev[id]) { document.documentElement.classList.add('gp'); fn(); }
      prev[id] = on;
    }
    for (const [i, d] of Object.entries(DIRS)) if (p.buttons[i] && pressed(p.buttons[i])) dirsDown.add(d);
    const [ax = 0, ay = 0] = p.axes;
    if (ax < -STICK) dirsDown.add('ArrowLeft'); else if (ax > STICK) dirsDown.add('ArrowRight');
    if (ay < -STICK) dirsDown.add('ArrowUp'); else if (ay > STICK) dirsDown.add('ArrowDown');
  }
  for (const d of Object.keys(KEYS).filter(k => k.startsWith('Arrow'))) {
    if (dirsDown.has(d)) {
      const h = held[d];
      if (!h) { held[d] = { since: now, last: now }; document.documentElement.classList.add('gp'); direction(d, false); }
      else if (now - h.since > REPEAT_DELAY && now - h.last > REPEAT_RATE) { h.last = now; direction(d, true); }
    } else delete held[d];
  }
  requestAnimationFrame(poll);
}
function start() { if (!running) { running = true; requestAnimationFrame(poll); } }

window.addEventListener('gamepadconnected', start);
start();                         // pads already connected before this page loaded
/* Hide the controller focus ring again once the mouse or touch is used. */
window.addEventListener('pointerdown', () => document.documentElement.classList.remove('gp'), true);

/* Make focus visible for controller users (focus() from script doesn't always trigger :focus-visible). */
const style = document.createElement('style');
style.textContent = 'html.gp :focus{outline:3px solid var(--amber,#f5b942)!important;outline-offset:3px}';
document.head.appendChild(style);
