// Mouse-wheel dolly: a notch never travels less than the min step (the wheel
// keeps moving at and through a surface, also right after flying), a spun
// wheel is capped at the max speed, and dolly to cursor / orbit around cursor
// keep their point where it is on screen.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type CameraPickKind, CameraController } from '../src/lib/render/camera';
import { enqueueDolly, notchStep, takeDolly, wheelNotches } from '../src/lib/render/cameraWheel';

const DT = 1 / 60;
const VIEW_W = 800;
const VIEW_H = 600;

type Pick = { x: number; y: number; kind: CameraPickKind };

function attachCamera(picks: Pick[] = []): { cam: CameraController; canvas: EventTarget } {
  // a press on the canvas drops any text selection (window.getSelection)
  vi.stubGlobal('window', Object.assign(new EventTarget(), { getSelection: () => null }));
  const canvas = Object.assign(new EventTarget(), {
    style: { touchAction: '' },
    clientWidth: VIEW_W,
    clientHeight: VIEW_H,
    setPointerCapture: () => undefined,
  });
  const cam = new CameraController();
  cam.attach(canvas as unknown as HTMLCanvasElement, (x, y, kind) => picks.push({ x, y, kind }));
  return { cam, canvas };
}

function wheel(canvas: EventTarget, notches: number, x = VIEW_W / 2, y = VIEW_H / 2, isShift = false): void {
  // with Shift, Chrome on Windows / Linux reports the wheel as deltaX
  const e = Object.assign(new Event('wheel', { cancelable: true }), {
    deltaY: isShift ? 0 : -notches * 100,
    deltaX: isShift ? -notches * 100 : 0,
    deltaMode: 0,
    offsetX: x,
    offsetY: y,
    shiftKey: isShift,
  });
  canvas.dispatchEvent(e);
}

function pointerDown(canvas: EventTarget, button: number, x: number, y: number, isShift = false): void {
  canvas.dispatchEvent(
    Object.assign(new Event('pointerdown'), {
      pointerType: 'mouse',
      button,
      offsetX: x,
      offsetY: y,
      shiftKey: isShift,
      pointerId: 1,
    }),
  );
}

function drag(canvas: EventTarget, dx: number, dy: number): void {
  canvas.dispatchEvent(Object.assign(new Event('pointermove'), { pointerType: 'mouse', movementX: dx, movementY: dy }));
}

function run(cam: CameraController, frames: number): void {
  for (let i = 0; i < frames; i++) {
    cam.update(DT);
  }
}

function dist(a: readonly number[], b: readonly number[]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Screen-plane offset of `p` from the view axis, as a fraction of depth
 *  (what decides where it projects in perspective). */
function screenSlope(cam: CameraController, p: readonly number[]): [number, number] {
  const e = cam.eye();
  const f = cam.forward();
  const d = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
  const depth = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  const rl = Math.hypot(f[0], f[1]);
  const sr = [f[1] / rl, -f[0] / rl, 0];
  const up = [(-f[0] * f[2]) / rl, (-f[1] * f[2]) / rl, (f[0] * f[0] + f[1] * f[1]) / rl];
  const dot = (v: readonly number[]) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
  return [dot(sr) / depth, dot(up) / depth];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('wheel dolly math', () => {
  it('counts a notch the same in pixel, line and page mode', () => {
    expect(wheelNotches(-100, 0)).toBeCloseTo(1);
    expect(wheelNotches(-3, 1)).toBeCloseTo(1);
    expect(wheelNotches(-1, 2)).toBeCloseTo(1);
    expect(wheelNotches(100, 0)).toBeCloseTo(-1);
  });

  it('never steps less than the min step', () => {
    expect(notchStep(0.001, 0.2)).toBe(0.2);
    expect(notchStep(100, 0.2)).toBeCloseTo(10);
  });

  it('drops queued travel on reversal and caps the queue', () => {
    expect(enqueueDolly(5, -1, 150, 100)).toBe(-1);
    expect(enqueueDolly(0, 1e6, 150, 100)).toBeCloseTo(150 * 0.4);
    expect(enqueueDolly(0, -1e6, 150, 100)).toBeCloseTo(-100 * 0.4);
  });

  it('drains no faster than the max speed', () => {
    const { take } = takeDolly(-1000, DT, 150, 100, 1e-3);
    expect(Math.abs(take)).toBeCloseTo(100 * DT);
  });
});

describe('camera wheel dolly', () => {
  it('keeps moving forward with the pivot at the eye (after flying)', () => {
    const { cam, canvas } = attachCamera();
    cam.setPose([0, 0, 0], 0, 0, 0.001);
    const before = cam.eye();
    wheel(canvas, 3);
    run(cam, 60);
    expect(cam.eye()[0] - before[0]).toBeCloseTo(3 * 0.2, 3);
  });

  it('grows the step again when backing away from the eye pivot', () => {
    const { cam, canvas } = attachCamera();
    cam.setPose([0, 0, 0], 0, 0, 0.001);
    for (let i = 0; i < 30; i++) {
      wheel(canvas, -1);
      run(cam, 10);
    }
    run(cam, 60);
    // min steps (0.2 m) up to 2 m out, then 10 % a notch: ~2 × 1.1^20 ≈ 13 m,
    // where min steps alone would give 6 m
    expect(cam.orbitDistance).toBeGreaterThan(10);
  });

  it('caps a spun wheel at the max speed out', () => {
    const { cam, canvas } = attachCamera();
    cam.wheelMaxOut = 100;
    cam.setPose([0, 0, 0], 0, 0, 500);
    for (let i = 0; i < 30; i++) {
      wheel(canvas, -20);
      cam.update(DT);
    }
    const travelled = cam.orbitDistance - 500;
    expect(travelled).toBeLessThanOrEqual(100 * 30 * DT + 1e-6);
    // and stops soon after the wheel does: at most the 0.4 s queue is left
    run(cam, 120);
    expect(cam.orbitDistance - 500).toBeLessThanOrEqual(100 * 30 * DT + 100 * 0.4 + 1e-6);
  });

  it('passes through the pivot instead of stalling at it', () => {
    const { cam, canvas } = attachCamera();
    cam.setPose([0, 0, 0], 0, 0, 1);
    const e0 = cam.eye();
    for (let i = 0; i < 20; i++) {
      wheel(canvas, 1);
      run(cam, 10);
    }
    run(cam, 60);
    expect(cam.eye()[0]).toBeGreaterThan(e0[0] + 1.5); // beyond the old pivot at x = 0
  });

  it('dolly to cursor keeps the picked point under the cursor', () => {
    const picks: Pick[] = [];
    const { cam, canvas } = attachCamera(picks);
    cam.dollyToCursor = true;
    cam.setPose([0, 0, 0], 0, 0, 20);
    wheel(canvas, 1, 600, 200);
    expect(picks).toEqual([{ x: 600, y: 200, kind: 'dolly' }]);
    const surface: [number, number, number] = [5, -3, 2];
    cam.setDollyAnchor(surface);
    const before = screenSlope(cam, surface);
    const d0 = dist(cam.eye(), surface);
    run(cam, 60);
    const after = screenSlope(cam, surface);
    expect(after[0]).toBeCloseTo(before[0], 6);
    expect(after[1]).toBeCloseTo(before[1], 6);
    expect(dist(cam.eye(), surface)).toBeLessThan(d0);
  });

  it('dolly to cursor backs straight off the pivot when zooming out', () => {
    const picks: Pick[] = [];
    const { cam, canvas } = attachCamera(picks);
    cam.dollyToCursor = true;
    cam.setPose([0, 0, 0], 0, 0, 20);
    wheel(canvas, -2, 700, 100);
    run(cam, 60);
    expect(picks).toEqual([]);
    expect(Array.from(cam.target)).toEqual([0, 0, 0]);
    expect(cam.orbitDistance).toBeGreaterThan(20);
  });

  it('dolly to cursor re-picks only when the cursor moves', () => {
    const picks: Pick[] = [];
    const { cam, canvas } = attachCamera(picks);
    cam.dollyToCursor = true;
    cam.setPose([0, 0, 0], 0, 0, 20);
    wheel(canvas, 1, 300, 300);
    wheel(canvas, 1, 301, 300);
    wheel(canvas, 1, 340, 300);
    expect(picks.length).toBe(2);
  });
});

describe('orbit around cursor', () => {
  it('turns around the picked point, keeping it fixed on screen', () => {
    const picks: Pick[] = [];
    const { cam, canvas } = attachCamera(picks);
    cam.orbitAroundCursor = true;
    cam.setPose([0, 0, 0], 0, 0, 20);
    canvas.dispatchEvent(
      Object.assign(new Event('pointerdown'), { pointerType: 'mouse', button: 0, offsetX: 500, offsetY: 250, pointerId: 1 }),
    );
    expect(picks.at(-1)?.kind).toBe('orbit');
    const p: [number, number, number] = [3, -4, 1];
    cam.setOrbitPoint(p);
    const before = screenSlope(cam, p);
    const d0 = dist(cam.eye(), p);
    canvas.dispatchEvent(Object.assign(new Event('pointermove'), { pointerType: 'mouse', movementX: 80, movementY: 30 }));
    run(cam, 120);
    const after = screenSlope(cam, p);
    expect(cam.azimuth).not.toBeCloseTo(0, 2);
    expect(after[0]).toBeCloseTo(before[0], 6);
    expect(after[1]).toBeCloseTo(before[1], 6);
    expect(dist(cam.eye(), p)).toBeCloseTo(d0, 6);
  });

  it('Shift + middle drag orbits', () => {
    const { cam, canvas } = attachCamera();
    cam.setPose([0, 0, 0], 0, 0, 20);
    canvas.dispatchEvent(
      Object.assign(new Event('pointerdown'), { pointerType: 'mouse', button: 1, shiftKey: true, pointerId: 1 }),
    );
    canvas.dispatchEvent(Object.assign(new Event('pointermove'), { pointerType: 'mouse', movementX: 80, movementY: 0 }));
    run(cam, 60);
    expect(cam.azimuth).not.toBeCloseTo(0, 2);
    expect(Array.from(cam.target)).toEqual([0, 0, 0]);
  });
});

describe('cursor options with Shift', () => {
  it('only aims at the cursor while Shift is held', () => {
    const picks: Pick[] = [];
    const { cam, canvas } = attachCamera(picks);
    cam.dollyToCursor = true;
    cam.orbitAroundCursor = true;
    cam.dollyNeedsShift = true;
    cam.orbitNeedsShift = true;
    cam.setPose([0, 0, 0], 0, 0, 20);
    wheel(canvas, 1, 600, 200);
    pointerDown(canvas, 0, 600, 200);
    expect(picks).toEqual([]);
    wheel(canvas, 1, 600, 200, true);
    pointerDown(canvas, 0, 600, 200, true);
    expect(picks.map((p) => p.kind)).toEqual(['dolly', 'orbit']);
  });

  it('gates the dolly and the orbit each on its own', () => {
    const picks: Pick[] = [];
    const { cam, canvas } = attachCamera(picks);
    cam.dollyToCursor = true;
    cam.orbitAroundCursor = true;
    cam.dollyNeedsShift = true; // Shift for the dolly only
    cam.setPose([0, 0, 0], 0, 0, 20);
    wheel(canvas, 1, 600, 200);
    pointerDown(canvas, 0, 600, 200);
    expect(picks.map((p) => p.kind)).toEqual(['orbit']);
    cam.dollyNeedsShift = false;
    cam.orbitNeedsShift = true; // Shift for the orbit only
    wheel(canvas, 1, 650, 250);
    pointerDown(canvas, 0, 650, 250);
    expect(picks.map((p) => p.kind)).toEqual(['orbit', 'dolly']);
  });

  it('reads the Shift+wheel sideways scroll as the wheel', () => {
    const { cam, canvas } = attachCamera();
    cam.setPose([0, 0, 0], 0, 0, 20);
    wheel(canvas, 1, 400, 300, true);
    run(cam, 60);
    expect(cam.orbitDistance).toBeLessThan(20);
  });
});

describe('pivot after dolly to cursor', () => {
  it('orbits around the surface the wheel zoomed to', () => {
    const { cam, canvas } = attachCamera();
    cam.dollyToCursor = true;
    cam.setPose([0, 0, 0], 0, 0, 20);
    wheel(canvas, 1, 600, 200);
    const surface: [number, number, number] = [5, -3, 2];
    cam.setDollyAnchor(surface);
    run(cam, 60);
    pointerDown(canvas, 0, 400, 300);
    const before = screenSlope(cam, surface);
    const d0 = dist(cam.eye(), surface);
    drag(canvas, 60, 20);
    run(cam, 120);
    const after = screenSlope(cam, surface);
    expect(after[0]).toBeCloseTo(before[0], 6);
    expect(after[1]).toBeCloseTo(before[1], 6);
    expect(dist(cam.eye(), surface)).toBeCloseTo(d0, 6);
  });

  it('forgets it after a pan', () => {
    const { cam, canvas } = attachCamera();
    cam.dollyToCursor = true;
    cam.setPose([0, 0, 0], 0, 0, 20);
    wheel(canvas, 1, 600, 200);
    cam.setDollyAnchor([5, -3, 2]);
    run(cam, 60);
    pointerDown(canvas, 2, 400, 300);
    drag(canvas, 10, 0);
    run(cam, 2);
    canvas.dispatchEvent(Object.assign(new Event('pointerup'), { pointerType: 'mouse', pointerId: 1 }));
    const target = Array.from(cam.target);
    pointerDown(canvas, 0, 400, 300);
    drag(canvas, 60, 0);
    run(cam, 60);
    expect(Array.from(cam.target)).toEqual(target); // plain orbit around the pivot
  });
});

describe('pivot marker hint', () => {
  it('is set by an orbit drag and cleared by SpaceMouse input', () => {
    const { cam, canvas } = attachCamera();
    cam.setPose([0, 0, 0], 0, 0, 20);
    pointerDown(canvas, 0, 400, 300);
    drag(canvas, 30, 0);
    cam.update(DT);
    expect(cam.pivotHint?.point).toEqual([0, 0, 0]);
    cam.spaceLook = [0.5, 0];
    cam.update(DT);
    expect(cam.pivotHint).toBeNull();
  });

  it('is not set while the SpaceMouse moves', () => {
    const { cam, canvas } = attachCamera();
    cam.setPose([0, 0, 0], 0, 0, 20);
    cam.spaceMove = [0, 0.5, 0];
    wheel(canvas, 1);
    run(cam, 10);
    expect(cam.pivotHint).toBeNull();
  });
});
