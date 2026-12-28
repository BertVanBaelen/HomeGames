// Turns what a finger, a mouse or a keyboard does on the field into an aim, and into a shot.
import type { Push } from '../../../shared/games/golf/ball.ts';
import { FULL, pushOf } from './drag.ts';

const KEYS: Record<string, [turn: number, force: number]> = { ArrowLeft: [3, 0], ArrowRight: [-3, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05], ' ': [0, 0] };

export function createInput(canvas: HTMLCanvasElement, { can, yaw, shoot }: { can(): boolean; yaw(): number; shoot(push: Push): void }) {
  let drag: { id: number; x: number; y: number } | null = null, keys: { turn: number; force: number } | null = null, aim: Push | null = null;
  const drop = () => void (drag = keys = aim = null);
  const pull = (e: PointerEvent) => pushOf(e.clientX - drag!.x, e.clientY - drag!.y, yaw());
  function fire(push: Push | null) {
    drop();
    if (push && can()) shoot(push);
  }
  canvas.onpointerdown = (e) => {
    // Another finger does nothing while the first one pulls.
    if (!can() || drag || !e.isPrimary || e.button !== 0) return;
    drop();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => { if (e.pointerId === drag?.id) aim = pull(e); };
  canvas.onpointerup = (e) => { if (e.pointerId === drag?.id) fire(pull(e)); };
  // A normal release has already shot by the time the capture is lost.
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => { if (e.pointerId === drag?.id) drop(); };
  // Also without the focus on the field, but the keys of a setting are for that one, and space is for a button.
  const onKey = (e: KeyboardEvent) => {
    const key = KEYS[e.key];
    if (!key || e.ctrlKey || e.altKey || e.metaKey || drag || !can() || (e.target as Element).closest?.(e.key === ' ' ? 'button, input, dialog' : 'input, dialog')) return;
    e.preventDefault();
    if (e.key === ' ') return fire(aim);
    // Or space would press the button that still has the focus.
    canvas.focus({ preventScroll: true });
    keys ??= { turn: yaw(), force: 0.5 };
    keys.turn += (key[0] * Math.PI) / 180;
    keys.force = Math.max(0.1, Math.min(1, keys.force + key[1]));
    aim = pushOf(0, keys.force * FULL, keys.turn);
  };
  addEventListener('keydown', onKey);
  return {
    /** What to draw. A shot that is no longer possible is forgotten. */
    aim() {
      if (aim && !can()) drop();
      return aim;
    },
    stop: () => removeEventListener('keydown', onKey),
  };
}
