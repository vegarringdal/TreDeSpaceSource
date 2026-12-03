// Box-accurate CPU clip test for a whole model (the model-level cull skip,
// modelCullSkip.ts). Same clip semantics as the shaders and `clipCulledSphere`
// (clipCull.ts) — a point is cut away when it is behind an enabled plane,
// inside a hole shape, or (when any keep shape exists) outside every keep
// shape — but tested against the model's world AABB itself instead of a
// sphere around it, so a long model that only grazes a slicing box or plane
// is not kept just because its sphere is big.
//
// ClipData layout (clipPack.ts): planes[8 × vec4] @0, plane_mask @32, then 8
// shapes × 28 floats @36: inv_transform mat4 (column-major, rotation +
// translation only) @0, params0 @16, params1 @20, kind @24, hole flag @25.
// Kinds: 1 box (local [params0.xyz, params1.xyz]), 2 sphere (world centre
// params0.xyz, radius params0.w), 3 cylinder (world base params0.xyz,
// radius params0.w, unit axis params1.xyz, length params1.w).
//
// It runs for every model on every culled frame, so the shapes are unpacked
// once per clip change (`prepareClip`) and the per-model test allocates
// nothing.

// -----------------------------------------------------------------------------
// types
// -----------------------------------------------------------------------------

/** World AABB as [minX, minY, minZ, maxX, maxY, maxZ]. */
type Aabb = ArrayLike<number>;

/** One clip shape, unpacked for the per-model tests. */
type PreparedShape = Readonly<{
  kind: number;
  /** world → local rotation, row-major (boxes) */
  r: Float64Array;
  /** world → local translation (boxes) */
  t: Float64Array;
  /** box: local centre / half extents; sphere & cylinder: base + radius in c[0..3] */
  c: Float64Array;
  h: Float64Array;
  /** cylinder: unit axis and length in axis[0..3] */
  axis: Float64Array;
  /** world AABB of the shape */
  world: Float64Array;
}>;

/** The clip state unpacked once per change — see `prepareClip`. */
export type PreparedClip = Readonly<{
  /** enabled planes, 4 numbers each (n·p + d >= 0 is kept) */
  planes: Float64Array;
  keeps: readonly PreparedShape[];
  holes: readonly PreparedShape[];
}>;

// -----------------------------------------------------------------------------
// constants
// -----------------------------------------------------------------------------

const PLANE_COUNT = 8;
const PLANE_MASK_WORD = 32;
const SHAPES_OFFSET = 36;
const SHAPE_STRIDE = 28;
const SHAPE_COUNT = 8;
const KIND_BOX = 1;
const KIND_SPHERE = 2;
/** SAT slack for near-parallel axes (Ericson): never separates on noise. */
const SAT_EPS = 1e-6;

// per-call scratch (single-threaded, never held across calls)
const REGION = new Float64Array(6);
const LOCAL_C = new Float64Array(3);
const LOCAL_E = new Float64Array(3);
const ABS_R = new Float64Array(9);
const SAT_T = new Float64Array(3);
const SAT_B = new Float64Array(3);

// -----------------------------------------------------------------------------
// helpers — preparation
// -----------------------------------------------------------------------------

function prepareShape(d: Float32Array, at: number, kind: number): PreparedShape {
  const r = new Float64Array(9);
  const t = new Float64Array(3);
  const c = new Float64Array(4);
  const h = new Float64Array(3);
  const axis = new Float64Array(4);
  const world = new Float64Array(6);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      r[i * 3 + j] = d[at + j * 4 + i];
    }
    t[i] = d[at + 12 + i];
  }
  if (kind === KIND_BOX) {
    for (let i = 0; i < 3; i++) {
      c[i] = (d[at + 16 + i] + d[at + 20 + i]) / 2;
      h[i] = (d[at + 20 + i] - d[at + 16 + i]) / 2;
    }
    // local → world is the transposed rotation of (local − translation)
    for (let i = 0; i < 3; i++) {
      let w = 0;
      let e = 0;
      for (let j = 0; j < 3; j++) {
        w += r[j * 3 + i] * (c[j] - t[j]);
        e += Math.abs(r[j * 3 + i]) * h[j];
      }
      world[i] = w - e;
      world[i + 3] = w + e;
    }
    return { kind, r, t, c, h, axis, world };
  }
  c.set([d[at + 16], d[at + 17], d[at + 18], d[at + 19]]);
  axis.set([d[at + 20], d[at + 21], d[at + 22], d[at + 23]]);
  const rad = c[3];
  for (let i = 0; i < 3; i++) {
    if (kind === KIND_SPHERE) {
      world[i] = c[i] - rad;
      world[i + 3] = c[i] + rad;
      continue;
    }
    const end = c[i] + axis[i] * axis[3];
    const disc = rad * Math.sqrt(Math.max(0, 1 - axis[i] * axis[i]));
    world[i] = Math.min(c[i], end) - disc;
    world[i + 3] = Math.max(c[i], end) + disc;
  }
  return { kind, r, t, c, h, axis, world };
}

// -----------------------------------------------------------------------------
// helpers — AABB tests
// -----------------------------------------------------------------------------

/** The model box's centre and extents along a box shape's local axes (exact:
 *  the extremes of its corners along each local axis) → LOCAL_C / LOCAL_E. */
function toLocal(s: PreparedShape, b: Aabb): void {
  for (let i = 0; i < 3; i++) {
    let v = s.t[i];
    let e = 0;
    for (let j = 0; j < 3; j++) {
      const rij = s.r[i * 3 + j];
      v += rij * (b[j] + b[j + 3]) * 0.5;
      e += Math.abs(rij) * (b[j + 3] - b[j]) * 0.5;
    }
    LOCAL_C[i] = v;
    LOCAL_E[i] = e;
  }
}

/** The whole box is on the cut side of an enabled plane (n·p + d < 0 everywhere). */
function behindAnyPlane(planes: Float64Array, b: Aabb): boolean {
  for (let p = 0; p < planes.length; p += 4) {
    // the corner furthest along n decides
    let top = planes[p + 3];
    for (let k = 0; k < 3; k++) {
      const n = planes[p + k];
      top += n * (n >= 0 ? b[k + 3] : b[k]);
    }
    if (top < 0) {
      return true;
    }
  }
  return false;
}

/** A point is inside the (finite) cylinder. */
function inCylinder(s: PreparedShape, x: number, y: number, z: number): boolean {
  const rx = x - s.c[0];
  const ry = y - s.c[1];
  const rz = z - s.c[2];
  const t = rx * s.axis[0] + ry * s.axis[1] + rz * s.axis[2];
  if (t < 0 || t > s.axis[3]) {
    return false;
  }
  const ax = rx - t * s.axis[0];
  const ay = ry - t * s.axis[1];
  const az = rz - t * s.axis[2];
  return ax * ax + ay * ay + az * az < s.c[3] * s.c[3];
}

/** Every point of the box lies inside the (convex) hole shape. */
function insideHole(s: PreparedShape, b: Aabb): boolean {
  if (s.kind === KIND_BOX) {
    toLocal(s, b);
    for (let i = 0; i < 3; i++) {
      if (LOCAL_C[i] - LOCAL_E[i] < s.c[i] - s.h[i] || LOCAL_C[i] + LOCAL_E[i] > s.c[i] + s.h[i]) {
        return false;
      }
    }
    return true;
  }
  if (s.kind === KIND_SPHERE) {
    let far = 0;
    for (let i = 0; i < 3; i++) {
      far += Math.max(Math.abs(b[i] - s.c[i]), Math.abs(b[i + 3] - s.c[i])) ** 2;
    }
    return far < s.c[3] * s.c[3];
  }
  for (let k = 0; k < 8; k++) {
    if (!inCylinder(s, b[k & 1 ? 3 : 0], b[k & 2 ? 4 : 1], b[k & 4 ? 5 : 2])) {
      return false;
    }
  }
  return true;
}

/**
 * Separating-axis test between the model AABB and an oriented clip box (all
 * 15 axes, Ericson's OBB–OBB): true when they cannot touch. Run in the clip
 * box's local frame, where the clip box is axis-aligned and the model box is
 * the rotated one.
 */
function boxSeparated(s: PreparedShape, b: Aabb): boolean {
  toLocal(s, b);
  const a = s.h;
  const R = s.r;
  const A = ABS_R;
  for (let k = 0; k < 9; k++) {
    A[k] = Math.abs(R[k]) + SAT_EPS;
  }
  const t = SAT_T;
  const bh = SAT_B;
  for (let i = 0; i < 3; i++) {
    t[i] = LOCAL_C[i] - s.c[i];
    bh[i] = (b[i + 3] - b[i]) * 0.5;
  }
  const [t0, t1, t2] = t;
  const [bh0, bh1, bh2] = bh;

  for (let i = 0; i < 3; i++) {
    if (Math.abs(t[i]) > a[i] + bh0 * A[i * 3] + bh1 * A[i * 3 + 1] + bh2 * A[i * 3 + 2]) {
      return true;
    }
  }
  for (let j = 0; j < 3; j++) {
    const ra = a[0] * A[j] + a[1] * A[3 + j] + a[2] * A[6 + j];
    if (Math.abs(t0 * R[j] + t1 * R[3 + j] + t2 * R[6 + j]) > ra + bh[j]) {
      return true;
    }
  }
  // cross products of clip-box axis i and model-box axis j
  for (let i = 0; i < 3; i++) {
    const i1 = (i + 1) % 3;
    const i2 = (i + 2) % 3;
    for (let j = 0; j < 3; j++) {
      const j1 = (j + 1) % 3;
      const j2 = (j + 2) % 3;
      const ra = a[i1] * A[i2 * 3 + j] + a[i2] * A[i1 * 3 + j];
      const rb = bh[j1] * A[i * 3 + j2] + bh[j2] * A[i * 3 + j1];
      if (Math.abs(t[i2] * R[i1 * 3 + j] - t[i1] * R[i2 * 3 + j]) > ra + rb) {
        return true;
      }
    }
  }
  return false;
}

/** The model box and a keep shape cannot share a point. */
function outsideKeep(s: PreparedShape, b: Aabb): boolean {
  if (s.kind === KIND_BOX) {
    return boxSeparated(s, b);
  }
  for (let i = 0; i < 3; i++) {
    if (b[i] > s.world[i + 3] || b[i + 3] < s.world[i]) {
      return true;
    }
  }
  if (s.kind === KIND_SPHERE) {
    let d = 0;
    for (let i = 0; i < 3; i++) {
      d += Math.max(b[i] - s.c[i], 0, s.c[i] - b[i + 3]) ** 2;
    }
    return d > s.c[3] * s.c[3];
  }
  // cylinder: the box's span along the axis misses the [0, length] slab
  let mid = 0;
  let ext = 0;
  for (let i = 0; i < 3; i++) {
    mid += ((b[i] + b[i + 3]) * 0.5 - s.c[i]) * s.axis[i];
    ext += Math.abs(s.axis[i]) * (b[i + 3] - b[i]) * 0.5;
  }
  return mid + ext < 0 || mid - ext > s.axis[3];
}

/** The region (part of the model box) is wholly cut by a plane or a hole. */
function regionCut(clip: PreparedClip, r: Aabb): boolean {
  if (behindAnyPlane(clip.planes, r)) {
    return true;
  }
  for (const h of clip.holes) {
    if (insideHole(h, r)) {
      return true;
    }
  }
  return false;
}

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

/** Unpack the clip floats for `clipCulledBox`; null when nothing clips. */
export function prepareClip(data: Float32Array, words: Uint32Array): PreparedClip | null {
  const mask = words[PLANE_MASK_WORD];
  const planes: number[] = [];
  for (let i = 0; i < PLANE_COUNT; i++) {
    if ((mask & (1 << i)) !== 0) {
      planes.push(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], data[i * 4 + 3]);
    }
  }
  const keeps: PreparedShape[] = [];
  const holes: PreparedShape[] = [];
  for (let si = 0; si < SHAPE_COUNT; si++) {
    const at = SHAPES_OFFSET + si * SHAPE_STRIDE;
    const kind = words[at + 24];
    if (kind === 0) {
      continue;
    }
    (words[at + 25] !== 0 ? holes : keeps).push(prepareShape(data, at, kind));
  }
  if (planes.length === 0 && keeps.length === 0 && holes.length === 0) {
    return null;
  }
  return { planes: Float64Array.from(planes), keeps, holes };
}

/**
 * True when every point of the world AABB `box` is provably clipped away.
 * The visible part of the model lies inside the union of (box ∩ keep) over
 * the keep shapes (the whole box when there are none); each such region is
 * narrowed to the keep's world AABB and then tested on its own against the
 * planes and the holes, so a slice box combined with planes, or several
 * boxes, can drop models that no single shape covers. Conservative: never
 * true while any point of the box may stay visible.
 */
export function clipCulledBox(clip: PreparedClip | null, box: Aabb): boolean {
  if (!clip) {
    return false;
  }
  if (clip.keeps.length === 0) {
    return regionCut(clip, box);
  }
  for (const k of clip.keeps) {
    if (outsideKeep(k, box)) {
      continue;
    }
    // overlap proven: the shape's world AABB bounds the shared part
    for (let i = 0; i < 3; i++) {
      REGION[i] = Math.max(box[i], k.world[i]);
      REGION[i + 3] = Math.min(box[i + 3], k.world[i + 3]);
    }
    if (!regionCut(clip, REGION)) {
      return false;
    }
  }
  return true;
}
