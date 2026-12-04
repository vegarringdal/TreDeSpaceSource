// The clipping planes' shared tool: where the planes meet, the directions left
// free, and the ribbon actions behind its arrows and Rotate (one plane at a
// time, turning about the tool's point).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { freeDirections, planesMeet, projectOntoPlane } from '../src/lib/math/clipPlaneTool';
import type { V3 } from '../src/lib/math/quat';

const renderer = vi.hoisted(() => ({
  lastClickWorld: null as [number, number, number] | null,
  sceneBounds: { min: [0, 0, 0], max: [20, 20, 20] },
}));

vi.mock('../src/state/viewer/viewer.actions', () => ({ getRenderer: () => renderer }));
vi.mock('../src/components/panels/console/console.actions', () => ({ consoleActions: { log: () => undefined } }));

const { planeAt, planeToolPoint, ribbonClippingPlaneActions: act } = await import(
  '../src/components/panels/ribbon-clipping-plane/ribbonClippingPlane.actions'
);
const { defaultClippingPlanes, ribbonClippingPlaneState: planes } = await import(
  '../src/components/panels/ribbon-clipping-plane/ribbonClippingPlane.state'
);

const close = (a: readonly number[], b: readonly number[]) => {
  a.forEach((v, i) => {
    expect(v).toBeCloseTo(b[i], 6);
  });
};
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const X: V3 = [1, 0, 0];
const Y: V3 = [0, 1, 0];
const Z: V3 = [0, 0, 1];

describe('planesMeet', () => {
  it('is the corner of three planes', () => {
    const p = planesMeet([
      { point: [2, 9, 9], normal: X },
      { point: [9, 3, 9], normal: Y },
      { point: [9, 9, 4], normal: Z },
    ]);
    close(p ?? [], [2, 3, 4]);
  });

  it('is on both of two planes, at their mean along the shared line', () => {
    const p = planesMeet([
      { point: [2, 0, 6], normal: X },
      { point: [0, 3, 0], normal: Y },
    ]);
    close(p ?? [], [2, 3, 3]);
  });

  it('is the plane point for one plane', () => {
    close(planesMeet([{ point: [1, 2, 3], normal: Z }]) ?? [], [1, 2, 3]);
  });

  it('keeps its precision far from the origin', () => {
    const far = 1e6;
    const p = planesMeet([
      { point: [far + 0.25, 0, 0], normal: X },
      { point: [0, far + 0.5, 0], normal: Y },
      { point: [0, 0, 0.75], normal: Z },
    ]);
    close(p ?? [], [far + 0.25, far + 0.5, 0.75]);
  });

  it('is null for no planes', () => {
    expect(planesMeet([])).toBeNull();
  });
});

describe('freeDirections', () => {
  it('leaves two in-plane directions for one plane', () => {
    const f = freeDirections([Z]);
    expect(f).toHaveLength(2);
    for (const d of f) {
      expect(dot(d, Z)).toBeCloseTo(0, 9);
    }
    expect(dot(f[0], f[1])).toBeCloseTo(0, 9);
  });

  it('leaves the shared line for two crossing planes, none for three', () => {
    const f = freeDirections([X, Y]);
    expect(f).toHaveLength(1);
    expect(Math.abs(f[0][2])).toBeCloseTo(1, 9);
    expect(freeDirections([X, Y, Z])).toEqual([]);
  });

  it('counts parallel planes once', () => {
    expect(freeDirections([Z, [0, 0, -1]])).toHaveLength(2);
  });
});

describe('projectOntoPlane', () => {
  it('drops a point along the normal onto the plane', () => {
    close(projectOntoPlane([5, 6, 7], { point: [0, 0, 2], normal: Z }), [5, 6, 2]);
  });
});

describe('plane tool actions', () => {
  beforeEach(() => {
    planes.set(defaultClippingPlanes());
  });

  const enable = (anchors: Record<'x' | 'y' | 'z', V3>) => {
    const s = planes.get();
    planes.set({
      x: { ...s.x, enabled: true, anchor: anchors.x },
      y: { ...s.y, enabled: true, anchor: anchors.y },
      z: { ...s.z, enabled: true, anchor: anchors.z },
    });
  };

  it('starts Z flipped, so a level cut keeps what is below it', () => {
    const s = planes.get();
    expect([s.x.flipped, s.y.flipped, s.z.flipped]).toEqual([false, false, true]);
  });

  it('turns Rotate on for one plane at a time, and off on a second click', () => {
    act.rotate('x');
    act.rotate('z');
    let s = planes.get();
    expect([s.x.rotateMode, s.y.rotateMode, s.z.rotateMode]).toEqual([false, false, true]);
    act.rotate('z');
    s = planes.get();
    expect([s.x.rotateMode, s.y.rotateMode, s.z.rotateMode]).toEqual([false, false, false]);
  });

  it('re-pivots a rotating plane on the tool point without moving its cut', () => {
    enable({ x: [2, 9, 9], y: [9, 3, 9], z: [9, 9, 4] });
    act.rotate('x');
    const x = planes.get().x;
    expect(x.position).toBe(0);
    close(x.anchor ?? [], [2, 3, 4]);
  });

  it('moves one cut with a dotted arrow, the tool following the corner', () => {
    enable({ x: [2, 9, 9], y: [9, 3, 9], z: [9, 9, 4] });
    act.movePlaneThrough('y', [2, 7, 4]);
    close(planeAt(planes.get().y).point.slice(1, 2), [7]);
    close(planeToolPoint() ?? [], [2, 7, 4]);
  });

  it('keeps every plane on the tool point when one cut moves', () => {
    enable({ x: [2, 9, 9], y: [9, 3, 9], z: [9, 9, 4] });
    act.setAxisPosition('x', 5);
    for (const a of ['x', 'y', 'z'] as const) {
      close(planeAt(planes.get()[a]).point, [5, 3, 4]);
    }
  });

  it('starts the first plane at the last click, the next ones at the tool point', () => {
    renderer.lastClickWorld = [1, 2, 3];
    act.toggleEnabled('x');
    close(planeAt(planes.get().x).point, [1, 2, 3]);
    renderer.lastClickWorld = [7, 8, 9];
    act.toggleEnabled('z');
    close(planeAt(planes.get().z).point, [1, 2, 3]);
    act.center('z');
    close([planeAt(planes.get().z).point[2]], [9]);
    renderer.lastClickWorld = null;
  });

  it('slides the tool along the planes without moving any cut', () => {
    enable({ x: [2, 9, 9], y: [9, 3, 9], z: [9, 9, 4] });
    const s0 = planes.get();
    planes.set({ z: { ...s0.z, enabled: false } });
    const before = planeToolPoint() ?? [0, 0, 0];
    act.slideTool([2, 3, 10]);
    const s = planes.get();
    close([planeAt(s.x).point[0], planeAt(s.y).point[1]], [2, 3]);
    close(planeToolPoint() ?? [], [2, 3, 10]);
    expect(before[2]).not.toBeCloseTo(10);
    expect(s.z.anchor).toEqual([9, 9, 4]);
  });
});
