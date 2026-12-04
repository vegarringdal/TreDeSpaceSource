// -----------------------------------------------------------------------------
// pivot axes (DESIGN.md › Transform objects › Pivot axes)
// -----------------------------------------------------------------------------
// Lining a set of axes up with what the user clicked — a face's normal or an
// edge's direction — and saying a rotation about an object's own axes (the
// panels' Rotate X / Y / Z). Shared by transform and animation objects. Pure.

import { qConj, qMul, qNormalize, qRotate } from '../animation/interp';
import type { Quat, V3 } from './types';

// -----------------------------------------------------------------------------
// constants
// -----------------------------------------------------------------------------

const UNIT_AXES: readonly V3[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

/** Below this a direction (or the turn onto it) counts as nothing. */
const TINY = 1e-9;

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

/**
 * `axes` turned the shortest way so the axis nearest to `dir` (either sign)
 * lies along it. A face normal or an edge direction lines up one axis and
 * moves the others as little as possible, so a second click on an edge of
 * the face just aligned twists the other two about the first — never more
 * than ~55° from where they were. A zero `dir` leaves `axes` as they are.
 */
export function alignNearestAxis(axes: Quat, dir: V3): Quat {
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  if (len < TINY) {
    return axes;
  }
  const d: V3 = [dir[0] / len, dir[1] / len, dir[2] / len];
  let best: V3 = [0, 0, 1];
  let bestDot = -1;
  for (const unit of UNIT_AXES) {
    const a = qRotate(qNormalize(axes), unit);
    const dot = a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
    if (Math.abs(dot) > bestDot) {
      bestDot = Math.abs(dot);
      best = dot < 0 ? [-a[0], -a[1], -a[2]] : a;
    }
  }
  return qNormalize(qMul(shortestArc(best, d), axes));
}

/** `rotate` (in model axes) said about the own axes `axes` — A⁻¹ · R · A —
 *  so Rotate X / Y / Z in a panel turn the object about its own axes. No
 *  axes: `rotate` as it is. */
export function rotationInAxes(rotate: Quat, axes: Quat | undefined): Quat {
  if (!axes) {
    return rotate;
  }
  const a = qNormalize(axes);
  return qNormalize(qMul(qMul(qConj(a), qNormalize(rotate)), a));
}

/** The inverse of rotationInAxes: a turn about the own axes `axes` as the
 *  rotation in model axes that is stored — A · own · A⁻¹. */
export function rotationFromAxes(own: Quat, axes: Quat | undefined): Quat {
  if (!axes) {
    return own;
  }
  const a = qNormalize(axes);
  return qNormalize(qMul(qMul(a, qNormalize(own)), qConj(a)));
}

/** The shortest turn taking unit `a` onto unit `b`, where `b` is never more
 *  than 90° away (alignNearestAxis picks the sign to make it so). */
function shortestArc(a: V3, b: V3): Quat {
  const c: V3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (Math.hypot(c[0], c[1], c[2]) < TINY) {
    return [0, 0, 0, 1];
  }
  // half-angle form: q = normalize(a × b, 1 + a·b)
  return qNormalize([c[0], c[1], c[2], 1 + dot]);
}
