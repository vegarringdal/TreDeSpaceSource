import { describe, expect, it } from 'vitest';
import { m4Multiply, m4TransformPoint, qAxisAngle, qMul, qRotate } from '../src/lib/animation/interp';
import { alignNearestAxis, rotationFromAxes, rotationInAxes } from '../src/lib/transform/axes';
import { parseTransformDoc, serializeTransformDoc } from '../src/lib/transform/io';
import {
  applyWorld,
  decomposePose,
  drawnAxes,
  identityMatrix,
  nearestRotation,
  poseMatrix,
  reAxes,
  reParent,
  rePivot,
  worldMatrices,
} from '../src/lib/transform/pose';
import type { Pose, Quat, TransformObject, V3 } from '../src/lib/transform/types';

// -----------------------------------------------------------------------------
// helpers
// -----------------------------------------------------------------------------

const Q: V3 = [1, 2, 3];
const TURN_45Z = qAxisAngle([0, 0, 1], 45);
const SQRT_HALF = Math.SQRT1_2;

function object(id: string, patch: Partial<TransformObject> = {}): TransformObject {
  return {
    id,
    name: id,
    items: [`/${id}`],
    pivot: { at: 'center' },
    move: [0, 0, 0],
    rotate: [0, 0, 0, 1],
    scale: [1, 1, 1],
    ...patch,
  };
}

function expectPoint(got: readonly number[], want: readonly number[]): void {
  for (let k = 0; k < 3; k++) {
    expect(got[k]).toBeCloseTo(want[k], 4);
  }
}

function expectMatrix(got: ArrayLike<number>, want: ArrayLike<number>): void {
  for (let k = 0; k < 16; k++) {
    expect(got[k]).toBeCloseTo(want[k], 4);
  }
}

/** Same turn (q and −q alike). */
function expectTurn(got: Quat, want: Quat): void {
  const dot = got[0] * want[0] + got[1] * want[1] + got[2] * want[2] + got[3] * want[3];
  expect(Math.abs(dot)).toBeCloseTo(1, 6);
}

/** World matrix scaling by `f` along unit `dir` through point `c`. */
function scaleAlong(dir: V3, f: number, c: V3): Float64Array {
  const m = identityMatrix();
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 3; row++) {
      m[col * 4 + row] += (f - 1) * dir[row] * dir[col];
    }
  }
  const at = m4TransformPoint(m, c);
  m[12] = c[0] - at[0];
  m[13] = c[1] - at[1];
  m[14] = c[2] - at[2];
  return m;
}

// -----------------------------------------------------------------------------
// pose math with pivot axes
// -----------------------------------------------------------------------------

describe('pivot axes in the pose', () => {
  it('scales along the pivot axes, not the model axes', () => {
    const m = poseMatrix({ move: [0, 0, 0], rotate: [0, 0, 0, 1], scale: [2, 1, 1] }, Q, TURN_45Z);
    // one metre along the turned X doubles; along the turned Y it stays
    expectPoint(m4TransformPoint(m, [Q[0] + SQRT_HALF, Q[1] + SQRT_HALF, Q[2]]), [
      Q[0] + 2 * SQRT_HALF,
      Q[1] + 2 * SQRT_HALF,
      Q[2],
    ]);
    expectPoint(m4TransformPoint(m, [Q[0] - SQRT_HALF, Q[1] + SQRT_HALF, Q[2]]), [
      Q[0] - SQRT_HALF,
      Q[1] + SQRT_HALF,
      Q[2],
    ]);
  });

  it('leaves move and rotate meaning what they did', () => {
    const pose: Pose = { move: [1, 0, 0], rotate: qAxisAngle([1, 0, 0], 30), scale: [1, 1, 1] };
    expectMatrix(poseMatrix(pose, Q, TURN_45Z), poseMatrix(pose, Q));
  });

  it('decomposes what it composes', () => {
    const axes = qAxisAngle([1, 2, 3], 25);
    const pose: Pose = { move: [1.5, -2, 0.25], rotate: qAxisAngle([0, 1, 1], 40), scale: [1.5, 0.5, 2] };
    const back = decomposePose(poseMatrix(pose, Q, axes), Q, axes);
    expectMatrix(poseMatrix(back, Q, axes), poseMatrix(pose, Q, axes));
  });

  it('says the same placement about another pivot point and other axes', () => {
    const pose: Pose = { move: [1, 2, 3], rotate: qAxisAngle([0, 0, 1], 30), scale: [1, 2, 1] };
    const to: V3 = [3, 0, 1];
    expectMatrix(poseMatrix(rePivot(pose, Q, to, TURN_45Z), to, TURN_45Z), poseMatrix(pose, Q, TURN_45Z));
    const even: Pose = { ...pose, scale: [2, 2, 2] };
    const other = qAxisAngle([1, 0, 0], 60);
    const re = reAxes(even, { q: Q, axes: TURN_45Z }, { q: to, axes: other });
    expectMatrix(poseMatrix(re, to, other), poseMatrix(even, Q, TURN_45Z));
  });

  it('keeps the drawn object when the parent changes', () => {
    const above = poseMatrix({ move: [0, 5, 0], rotate: qAxisAngle([0, 0, 1], 90), scale: [1, 1, 1] }, [0, 0, 0]);
    const pose: Pose = { move: [1, 0, 0], rotate: qAxisAngle([0, 1, 0], 20), scale: [3, 1, 1] };
    const free = reParent(pose, Q, above, identityMatrix(), TURN_45Z);
    expectMatrix(poseMatrix(free, Q, TURN_45Z), m4Multiply(above, poseMatrix(pose, Q, TURN_45Z), new Float64Array(16)));
  });

  it('draws the object with its pivot axes (worldMatrices)', () => {
    const o = object('a', { pivot: { at: 'center', axes: TURN_45Z }, scale: [2, 1, 1] });
    const box = [0, 0, 0, 2, 2, 2];
    const w = worldMatrices([o], new Map([['a', box]])).get('a') ?? identityMatrix();
    expectMatrix(w, poseMatrix(o, [1, 1, 1], TURN_45Z));
  });
});

describe('drawn axes and gizmo drags', () => {
  it('sees no turn in a stretch along a turned axis', () => {
    const dir: V3 = [SQRT_HALF, 0.5, 0.5];
    expectTurn(nearestRotation(scaleAlong(dir, 2.5, Q)), [0, 0, 0, 1]);
    const turned = m4Multiply(
      poseMatrix({ move: [0, 0, 0], rotate: TURN_45Z, scale: [1, 1, 1] }, [0, 0, 0]),
      scaleAlong(dir, 0.4, Q),
      new Float64Array(16),
    );
    expectTurn(nearestRotation(turned), TURN_45Z);
  });

  it('turns the pivot axes by the object and its parent', () => {
    const above = poseMatrix({ move: [0, 0, 0], rotate: qAxisAngle([1, 0, 0], 90), scale: [1, 1, 1] }, [0, 0, 0]);
    const o = object('a', { rotate: qAxisAngle([0, 1, 0], 30), pivot: { at: 'center', axes: TURN_45Z } });
    expectTurn(drawnAxes(o, above), qMul(qMul(qAxisAngle([1, 0, 0], 90), qAxisAngle([0, 1, 0], 30)), TURN_45Z));
  });

  it('takes a scale along a drawn own axis exactly', () => {
    const o = object('a', { rotate: qAxisAngle([1, 0, 0], 20), pivot: { at: 'center', axes: TURN_45Z } });
    const axis = qRotate(drawnAxes(o, identityMatrix()), [1, 0, 0]);
    const g = scaleAlong(axis, 1.5, Q);
    const pose = applyWorld(o, Q, identityMatrix(), g);
    expect(pose.scale[0]).toBeCloseTo(1.5, 4);
    expectMatrix(poseMatrix(pose, Q, TURN_45Z), m4Multiply(g, poseMatrix(o, Q, TURN_45Z), new Float64Array(16)));
  });
});

// -----------------------------------------------------------------------------
// align
// -----------------------------------------------------------------------------

describe('alignNearestAxis', () => {
  it('lines the nearest axis up with a face normal', () => {
    const n: V3 = [0.1, -0.2, 0.97];
    const axes = alignNearestAxis([0, 0, 0, 1], n);
    const z = qRotate(axes, [0, 0, 1]);
    const len = Math.hypot(...n);
    expectPoint(z, [n[0] / len, n[1] / len, n[2] / len]);
  });

  it('twists the other two about it on an edge of that face', () => {
    const face = alignNearestAxis([0, 0, 0, 1], [0, 0, 1]);
    const edge: V3 = [Math.cos(0.5), Math.sin(0.5), 0];
    const axes = alignNearestAxis(face, edge);
    expectPoint(qRotate(axes, [0, 0, 1]), [0, 0, 1]);
    expectPoint(qRotate(axes, [1, 0, 0]), edge);
  });

  it('takes either sign of a direction, turning the least', () => {
    const dir: V3 = [-0.95, 0.1, 0];
    const axes = alignNearestAxis([0, 0, 0, 1], dir);
    expectTurn(alignNearestAxis([0, 0, 0, 1], [0.95, -0.1, 0]), axes);
    const x = qRotate(axes, [1, 0, 0]);
    const len = Math.hypot(...dir);
    expectPoint(x, [-dir[0] / len, -dir[1] / len, 0]);
  });

  it('ignores a zero direction', () => {
    expect(alignNearestAxis(TURN_45Z, [0, 0, 0])).toEqual(TURN_45Z);
  });
});

// -----------------------------------------------------------------------------
// rotate about the own axes (the panels' Rotate X / Y / Z)
// -----------------------------------------------------------------------------

describe('rotation about the own axes', () => {
  it('turns about the own axis, not the model axis', () => {
    const axes = qAxisAngle([1, 0, 0], 30); // own Z tipped 30° about model X
    const own = qAxisAngle([0, 0, 1], 90);
    const stored = rotationFromAxes(own, axes);
    const ownZ = qRotate(axes, [0, 0, 1]);
    expectPoint(qRotate(stored, ownZ), ownZ); // the own Z stays put
    expectTurn(stored, qAxisAngle(ownZ, 90));
  });

  it('reads back what it writes, and passes through without axes', () => {
    const axes = qAxisAngle([1, 2, 3], 40);
    const own = qAxisAngle([0, 1, 1], 25);
    expectTurn(rotationInAxes(rotationFromAxes(own, axes), axes), own);
    expect(rotationInAxes(own, undefined)).toEqual(own);
    expect(rotationFromAxes(own, undefined)).toEqual(own);
  });
});

// -----------------------------------------------------------------------------
// file
// -----------------------------------------------------------------------------

describe('pivot axes in the file', () => {
  it('round-trips', () => {
    const list = [object('a', { pivot: { at: 'bottom', offset: [0, 0, 0.5], axes: [0, 0, 0.5, 0.8660254] } })];
    const parsed = parseTransformDoc(serializeTransformDoc(list));
    expect(parsed.error).toBeUndefined();
    expect(parsed.doc?.objects).toEqual(list);
  });

  it('names a broken axes field', () => {
    const doc = { format: 'tredespace.transforms', version: 1, objects: [{ items: ['/a'], pivot: { at: 'center', axes: [0, 0, 0, 0] } }] };
    expect(parseTransformDoc(JSON.stringify(doc)).error).toContain('objects[0].pivot.axes');
  });
});
