import { describe, expect, it } from 'vitest';
import { clipCulledSphere, clipDiscardsPoint } from '../src/lib/render/clipCull';
import { clipCulledBox, prepareClip } from '../src/lib/render/clipCullBox';

// -----------------------------------------------------------------------------
// clip data builders (clipPack.ts layout)
// -----------------------------------------------------------------------------

type Clip = { data: Float32Array; words: Uint32Array; planes: number; shapes: number };

function emptyClip(): Clip {
  const data = new Float32Array(260);
  return { data, words: new Uint32Array(data.buffer), planes: 0, shapes: 0 };
}

/** Keep the side where n·p + d >= 0. */
function addPlane(c: Clip, n: readonly number[], d: number): Clip {
  c.data.set([n[0], n[1], n[2], d], c.planes * 4);
  c.words[32] |= 1 << c.planes;
  c.planes++;
  return c;
}

/** Box shape: local [lo, hi], rotated `angle` radians about world Z. */
function addBox(c: Clip, lo: readonly number[], hi: readonly number[], hole = false, angle = 0): Clip {
  const at = 36 + c.shapes * 28;
  const cs = Math.cos(-angle);
  const sn = Math.sin(-angle);
  // world → local rotation about Z, column-major
  c.data.set([cs, sn, 0, 0, -sn, cs, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], at);
  c.data.set([...lo, 0, ...hi, 0], at + 16);
  c.words[at + 24] = 1;
  c.words[at + 25] = hole ? 1 : 0;
  c.shapes++;
  return c;
}

function addSphere(c: Clip, p: readonly number[], r: number, hole = false): Clip {
  const at = 36 + c.shapes * 28;
  c.data.set([...p, r], at + 16);
  c.words[at + 24] = 2;
  c.words[at + 25] = hole ? 1 : 0;
  c.shapes++;
  return c;
}

function addCylinder(c: Clip, base: readonly number[], r: number, axis: readonly number[], len: number, hole = false) {
  const at = 36 + c.shapes * 28;
  c.data.set([...base, r, ...axis, len], at + 16);
  c.words[at + 24] = 3;
  c.words[at + 25] = hole ? 1 : 0;
  c.shapes++;
  return c;
}

const culled = (c: Clip, box: readonly number[]): boolean => clipCulledBox(prepareClip(c.data, c.words), box);

// -----------------------------------------------------------------------------
// tests
// -----------------------------------------------------------------------------

describe('clipCulledBox — single shapes', () => {
  it('culls nothing without clipping', () => {
    expect(culled(emptyClip(), [0, 0, 0, 1, 1, 1])).toBe(false);
  });

  it('culls a box wholly behind a plane, keeps one it straddles', () => {
    const c = addPlane(emptyClip(), [1, 0, 0], -2); // keep x >= 2
    expect(culled(c, [-5, 0, 0, 1.9, 1, 1])).toBe(true);
    expect(culled(c, [-5, 0, 0, 2.1, 1, 1])).toBe(false);
  });

  it('culls a long model that misses a slice box, which its sphere cannot', () => {
    const c = addBox(emptyClip(), [-1, 0, -1], [1, 2, 1]);
    const rack = [-100, 5, -0.5, 100, 6, 0.5]; // long along x, beside the box in y
    expect(culled(c, rack)).toBe(true);
    const sphere = clipCulledSphere(c.data, c.words, [0, 5.5, 0], Math.hypot(200, 1, 1) / 2);
    expect(sphere).toBe(false);
  });

  it('keeps a model that reaches into the slice box', () => {
    const c = addBox(emptyClip(), [-1, 0, -1], [1, 2, 1]);
    expect(culled(c, [-100, 1.5, -0.5, 100, 6, 0.5])).toBe(false);
  });

  it('separates a rotated box by its own axes (not just its world AABB)', () => {
    const c = addBox(emptyClip(), [-1, -1, -1], [1, 1, 1], false, Math.PI / 4);
    expect(culled(c, [1, 1, -0.5, 1.5, 1.5, 0.5])).toBe(true); // in the AABB corner, outside the diamond
    expect(culled(c, [0.2, 0.2, -0.5, 0.4, 0.4, 0.5])).toBe(false);
  });

  it('culls a model wholly inside a hole box, keeps one sticking out', () => {
    const c = addBox(emptyClip(), [-2, -2, -2], [2, 2, 2], true);
    expect(culled(c, [-1, -1, -1, 1, 1, 1])).toBe(true);
    expect(culled(c, [-1, -1, -1, 3, 1, 1])).toBe(false);
  });

  it('handles sphere and cylinder keeps', () => {
    const s = addSphere(emptyClip(), [0, 0, 0], 1);
    expect(culled(s, [0.8, 0.8, 0.8, 2, 2, 2])).toBe(true); // nearest corner is √1.92 away
    expect(culled(s, [0.5, 0.5, 0.5, 2, 2, 2])).toBe(false);
    const cy = addCylinder(emptyClip(), [0, 0, 0], 1, [0, 0, 1], 5);
    expect(culled(cy, [-0.5, -0.5, 6, 0.5, 0.5, 7])).toBe(true); // past the cylinder's end
    expect(culled(cy, [-0.5, -0.5, 4, 0.5, 0.5, 7])).toBe(false);
  });
});

describe('clipCulledBox — shapes together', () => {
  it('culls the part inside a slice box that a plane cuts away', () => {
    // the model passes through the box at x -1..1, the plane keeps x >= 2:
    // neither shape alone removes it, together nothing of it is left
    const c = addPlane(addBox(emptyClip(), [-1, -1, -1], [1, 1, 1]), [1, 0, 0], -2);
    expect(culled(c, [-10, -0.5, -0.5, 10, 0.5, 0.5])).toBe(true);
    expect(clipCulledSphere(c.data, c.words, [0, 0, 0], 10)).toBe(false);
  });

  it('treats several keep boxes as a union', () => {
    const c = addBox(addBox(emptyClip(), [-3, -1, -1], [-2, 1, 1]), [2, -1, -1], [3, 1, 1]);
    expect(culled(c, [-1, -0.5, -0.5, 1, 0.5, 0.5])).toBe(true); // in the gap
    expect(culled(c, [1.5, -0.5, -0.5, 2.5, 0.5, 0.5])).toBe(false); // into the second box
  });

  it('culls a model whose part inside the keep box is carved by a hole', () => {
    const c = addBox(addBox(emptyClip(), [-1, -1, -1], [1, 1, 1]), [-1.5, -1.5, -1.5], [1.5, 1.5, 1.5], true);
    expect(culled(c, [-10, -0.5, -0.5, 10, 0.5, 0.5])).toBe(true);
  });
});

// -----------------------------------------------------------------------------
// safety: never cull a box that has a visible point
// -----------------------------------------------------------------------------

/** Deterministic PRNG (mulberry32) so a failure reproduces. */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomClip(r: () => number): Clip {
  const c = emptyClip();
  const span = (): number => r() * 8 - 4;
  for (let i = Math.floor(r() * 3); i > 0; i--) {
    const n = [r() - 0.5, r() - 0.5, r() - 0.5];
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    addPlane(c, n.map((v) => v / len), span());
  }
  for (let i = Math.floor(r() * 4); i > 0; i--) {
    const hole = r() < 0.3;
    const kind = r();
    const p = [span(), span(), span()];
    if (kind < 0.6) {
      const h = [r() * 3, r() * 3, r() * 3];
      addBox(c, [p[0] - h[0], p[1] - h[1], p[2] - h[2]], [p[0] + h[0], p[1] + h[1], p[2] + h[2]], hole, r() * Math.PI);
    } else if (kind < 0.8) {
      addSphere(c, p, r() * 3 + 0.2, hole);
    } else {
      const a = [r() - 0.5, r() - 0.5, r() - 0.5];
      const al = Math.hypot(a[0], a[1], a[2]) || 1;
      addCylinder(c, p, r() * 2 + 0.2, a.map((v) => v / al), r() * 5 + 0.5, hole);
    }
  }
  return c;
}

describe('clipCulledBox — never culls a visible point', () => {
  it('agrees with the per-point clip on random scenes', () => {
    const r = rng(20261203);
    let culledCount = 0;
    for (let n = 0; n < 3000; n++) {
      const c = randomClip(r);
      const lo = [r() * 10 - 5, r() * 10 - 5, r() * 10 - 5];
      const box = [...lo, lo[0] + r() * 4, lo[1] + r() * 4, lo[2] + r() * 4];
      if (!culled(c, box)) {
        continue;
      }
      culledCount++;
      for (let k = 0; k < 200; k++) {
        const at = (i: number): number => box[i] + r() * (box[i + 3] - box[i]);
        const p: [number, number, number] = [at(0), at(1), at(2)];
        expect(clipDiscardsPoint(c.data, c.words, p)).toBe(true);
      }
    }
    expect(culledCount).toBeGreaterThan(100); // the scenes did exercise the culling path
  });
});
