// The clipping planes' shared move tool (DESIGN.md › Clipping planes › Plane
// tool): it sits where the enabled planes meet, has one dotted arrow per
// plane (along its normal, moving that cut) and solid arrows along the
// directions no plane crosses (sliding the tool along the planes, no cut
// moves). Pure geometry, shared by the viewport and the ribbon actions.
import type { V3 } from './quat';

// -----------------------------------------------------------------------------
// types
// -----------------------------------------------------------------------------

export interface PlaneAt {
  /** a point on the plane */
  point: V3;
  /** its unit normal */
  normal: V3;
}

// -----------------------------------------------------------------------------
// constants
// -----------------------------------------------------------------------------

/** Pull toward the planes' mean point, against the planes' own pull of 1 —
 *  small enough that a plane is always met, it only fixes the directions
 *  no plane decides (along the line two planes share, across one plane). */
const MEAN_PULL = 1e-6;
/** Passes of planesMeet: three leave the pull's bias at ~1e-18 of the size. */
const REFINE_PASSES = 3;
/** Below this a direction counts as already spanned by the normals. */
const SPAN_EPS = 1e-6;

// -----------------------------------------------------------------------------
// helpers
// -----------------------------------------------------------------------------

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const axpy = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function unit(v: V3): V3 | null {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l < SPAN_EPS ? null : [v[0] / l, v[1] / l, v[2] / l];
}

/** Solve the symmetric 3×3 system m·x = b (Cramer); null when singular. */
function solve3(m: readonly number[], b: V3): V3 | null {
  const det3 = (c0: V3, c1: V3, c2: V3): number => dot(c0, cross(c1, c2));
  const c0: V3 = [m[0], m[3], m[6]];
  const c1: V3 = [m[1], m[4], m[7]];
  const c2: V3 = [m[2], m[5], m[8]];
  const det = det3(c0, c1, c2);
  if (Math.abs(det) < 1e-18) {
    return null;
  }
  return [det3(b, c1, c2) / det, det3(c0, b, c2) / det, det3(c0, c1, b) / det];
}

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

/**
 * Where the planes meet: the point nearest to every plane (least squares),
 * and among those the one nearest their mean point. Three planes give their
 * corner, two a point on their shared line, one a point on it. Parallel
 * planes that never meet give the point halfway. Null for no planes.
 */
export function planesMeet(planes: readonly PlaneAt[]): V3 | null {
  if (planes.length === 0) {
    return null;
  }
  let mean: V3 = [0, 0, 0];
  for (const p of planes) {
    mean = axpy(mean, p.point, 1 / planes.length);
  }
  // each pass pulls toward the last answer instead of the mean, so the
  // pull's bias on the planes shrinks by ~MEAN_PULL a pass while the free
  // directions stay at the mean; solved as an offset, so far-from-origin
  // models keep their precision: (Σ n nᵀ + λI) x = Σ n (n·(p − x₀))
  let at = mean;
  for (let pass = 0; pass < REFINE_PASSES; pass++) {
    const m = [MEAN_PULL, 0, 0, 0, MEAN_PULL, 0, 0, 0, MEAN_PULL];
    let b: V3 = [0, 0, 0];
    for (const { point, normal: n } of planes) {
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          m[r * 3 + c] += n[r] * n[c];
        }
      }
      b = axpy(b, n, dot(n, sub(point, at)));
    }
    const offset = solve3(m, b);
    if (!offset) {
      return at;
    }
    at = axpy(at, offset, 1);
  }
  return at;
}

/**
 * The unit directions no normal points along — the tool's solid arrows. One
 * plane leaves two (in the plane), two crossing planes one (their shared
 * line), three crossing planes none. Parallel planes count once.
 */
export function freeDirections(normals: readonly V3[]): V3[] {
  const basis: V3[] = [];
  for (const n of normals) {
    let r: V3 = [...n];
    for (const e of basis) {
      r = axpy(r, e, -dot(r, e));
    }
    const u = unit(r);
    if (u) {
      basis.push(u);
    }
  }
  if (basis.length === 0 || basis.length === 3) {
    return [];
  }
  if (basis.length === 2) {
    const line = unit(cross(basis[0], basis[1]));
    return line ? [line] : [];
  }
  const n = basis[0];
  const ref: V3 = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  const u = unit(cross(n, ref)) ?? [1, 0, 0];
  return [u, cross(n, u)];
}

/** `p` moved along `plane`'s normal onto the plane. */
export function projectOntoPlane(p: V3, plane: PlaneAt): V3 {
  return axpy(p, plane.normal, -dot(sub(p, plane.point), plane.normal));
}
