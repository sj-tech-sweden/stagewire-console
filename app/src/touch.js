// Several fingers at once. A browser makes a click for one finger that taps while no other finger is down, so while a
// hand is on a fader nothing else could be pressed. Here every finger that taps presses what is under it.
// What follows a finger (faders, encoders, keys that are held) listens to pointers itself, each to its own finger.

const FAR = 14; // pixels that a finger can slip and still tap
const LONG = 450; // ms. After that a browser takes it for a long press, and makes no click either
const TWICE = 350; // ms
const PRESSABLE = 'button, a, label, input, select, summary, tr, li, [role], [tabindex], .q-item';

const fingers = new Map(); // what is down: { target, x, y, at, more, menus }
const made = new Map(); // pointer -> when its click was made, in case the browser makes one too
let last = null; // the tap before, for two in a row

const thing = (el) => el?.closest?.(PRESSABLE) ?? el;
const menus = () => document.querySelectorAll('.q-menu, .q-dialog').length;

function down(event) {
  if (event.pointerType !== 'touch') return;
  if (event.isPrimary) fingers.clear(); // one that was never heard of again
  fingers.set(event.pointerId, { target: event.target, x: event.clientX, y: event.clientY, at: event.timeStamp, more: false, menus: menus() });
  if (fingers.size > 1) for (const finger of fingers.values()) finger.more = true;
}
function move(event) {
  const finger = fingers.get(event.pointerId);
  if (finger && Math.hypot(event.clientX - finger.x, event.clientY - finger.y) > FAR) finger.moved = true;
}
function up(event) {
  const finger = fingers.get(event.pointerId);
  fingers.delete(event.pointerId);
  if (!finger || finger.moved || !finger.target.isConnected) return;
  if (!finger.more && event.timeStamp - finger.at < LONG) return; // the browser does this one
  if (menus() > finger.menus) return; // holding it opened something
  const { clientX, clientY, pointerId } = event;
  const at = thing(finger.target);
  if (at.disabled || thing(document.elementFromPoint(clientX, clientY)) !== at) return;
  const click = (type, detail) => finger.target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, clientX, clientY, detail }));
  // After the ones that listen to the finger itself
  setTimeout(() => {
    made.set(pointerId, performance.now());
    if (at.matches('input, select, textarea')) at.focus();
    click('click', 1);
    if (last?.at === at && event.timeStamp - last.time < TWICE) {
      last = null;
      click('dblclick', 2);
    } else last = { at, time: event.timeStamp };
  });
}
const gone = ({ pointerId }) => fingers.delete(pointerId);
function clicked(event) {
  if (!event.isTrusted || !made.size) return;
  const now = performance.now();
  for (const [id, at] of made) if (now - at > 1000) made.delete(id);
  if (!made.delete(event.pointerId)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}
// A long press on a key is a slow press, not a question for the browser's own menu
function menu(event) {
  if (fingers.size && !event.target.closest('input, textarea')) event.preventDefault();
}

export function listenToFingers() {
  for (const [name, what] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', gone], ['click', clicked]]) window.addEventListener(name, what, true);
  window.addEventListener('contextmenu', menu);
}
