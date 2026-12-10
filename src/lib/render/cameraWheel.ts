// Mouse-wheel dolly math for CameraController, kept free of camera state so
// it can be tested on its own.
//
// A wheel notch becomes metres of travel: a fraction of the distance to what
// the wheel heads for, but never less than a minimum step — so the dolly
// keeps moving right up to (and through) the surface instead of crawling
// toward it. The metres go into a queue that each frame drains with an
// exponential ease, capped at a max speed per direction. The queue holds at
// most QUEUE_SEC of travel, so a free-spinning wheel is cut off instead of
// carrying the camera on for seconds after the wheel stops.

export type Vec3 = [number, number, number];

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

/** One notch travels this fraction of the distance to the dolly anchor. */
export const WHEEL_NOTCH_FRACTION = 0.1;
/** The queue holds at most this many seconds of travel at the max speed. */
const QUEUE_SEC = 0.4;
/** Exponential drain rate, 1/s (the native camera's settle rate). */
const DRAIN_RATE = 10;
/** Pixel-mode wheels (Chrome, Edge) send about this many px per notch. */
const PX_PER_NOTCH = 100;
/** Line-mode wheels (Firefox) send this many lines per notch. */
const LINES_PER_NOTCH = 3;
const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;

// -----------------------------------------------------------------------------
// Helper functions
// -----------------------------------------------------------------------------

/** A wheel event's deltaY as notches, + = toward the scene (wheel up).
 *  Browsers report a notch as ~100 px or 3 lines; both count as one here. */
export function wheelNotches(deltaY: number, deltaMode: number): number {
  if (deltaMode === DOM_DELTA_LINE) {
    return -deltaY / LINES_PER_NOTCH;
  }
  if (deltaMode === DOM_DELTA_PAGE) {
    return -deltaY;
  }
  return -deltaY / PX_PER_NOTCH;
}

/** Metres one notch travels at `dist` from the anchor. */
export function notchStep(dist: number, minStep: number): number {
  return Math.max(dist * WHEEL_NOTCH_FRACTION, minStep);
}

/** Add `metres` (+ = forward) to the travel queue. Turning the wheel the
 *  other way drops what was still queued; the queue is capped at QUEUE_SEC
 *  of travel at that direction's max speed (m/s). */
export function enqueueDolly(queue: number, metres: number, maxIn: number, maxOut: number): number {
  const base = Math.sign(queue) === -Math.sign(metres) ? 0 : queue;
  const sum = base + metres;
  const cap = (sum >= 0 ? maxIn : maxOut) * QUEUE_SEC;
  return Math.max(-cap, Math.min(cap, sum));
}

/** This frame's share of the queue: an exponential ease, at most the max
 *  speed × dt. A remainder smaller than `eps` is taken at once so the
 *  ease ends. */
export function takeDolly(
  queue: number,
  dt: number,
  maxIn: number,
  maxOut: number,
  eps: number,
): Readonly<{ take: number; rest: number }> {
  if (Math.abs(queue) <= eps) {
    return { take: queue, rest: 0 };
  }
  const limit = (queue > 0 ? maxIn : maxOut) * dt;
  const eased = queue * (1 - Math.exp(-DRAIN_RATE * dt));
  const take = Math.sign(queue) * Math.min(Math.abs(eased), limit);
  return { take, rest: queue - take };
}

/** The world point a cursor dolly heads for until the depth pick lands: on
 *  the cursor's sight line, level with the pivot (the plane through the
 *  pivot facing the camera). `ndcX`/`ndcY` are −1..1, +y up. The same point
 *  serves ortho: there the sight line is parallel to `f`, and the screen
 *  offset at the pivot plane is the same (ortho half-height = pivot
 *  distance × tanHalfFov). */
export function provisionalAnchor(
  eye: Readonly<Vec3>,
  f: Readonly<Vec3>,
  ndcX: number,
  ndcY: number,
  aspect: number,
  tanHalfFov: number,
  pivotDist: number,
): Vec3 {
  const rl = Math.hypot(f[0], f[1]) || 1;
  const sr: Vec3 = [f[1] / rl, -f[0] / rl, 0];
  const up: Vec3 = [(-f[0] * f[2]) / rl, (-f[1] * f[2]) / rl, (f[0] * f[0] + f[1] * f[1]) / rl];
  const sx = ndcX * tanHalfFov * aspect;
  const sy = ndcY * tanHalfFov;
  // the sight line f + sr·sx + up·sy reaches depth pivotDist at t = pivotDist
  const at = (i: number): number => eye[i] + (f[i] + sr[i] * sx + up[i] * sy) * pivotDist;
  return [at(0), at(1), at(2)];
}
