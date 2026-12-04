// -----------------------------------------------------------------------------
// pivot axes (DESIGN.md › Transform objects › Pivot axes)
// -----------------------------------------------------------------------------
// Lining a set of axes up with what the user clicked — a face's normal or an
// edge's direction. Pure.

import { qMul, qNormalize, qRotate } from '../animation/interp';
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
