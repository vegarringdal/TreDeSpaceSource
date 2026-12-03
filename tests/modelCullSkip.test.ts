import { describe, expect, it } from 'vitest';
import { prepareClip } from '../src/lib/render/clipCullBox';
import { boxSkippable, hasTransformIndex } from '../src/lib/render/modelCullSkip';

// identity view-projection: clip space = world space, so the view is the
// [-1, 1] cube (minus the near plane, which the test leaves alone)
const VP = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const NO_CLIP = null;

/** Clip uniform with one enabled plane n·p + d >= 0 kept (clipPack layout). */
function planeClip(n: [number, number, number], d: number) {
  const data = new Float32Array(260);
  data.set([...n, d], 0);
  const words = new Uint32Array(data.buffer);
  words[32] = 1; // plane mask: plane 0 on
  return prepareClip(data, words);
}

describe('boxSkippable', () => {
  it('keeps a box inside the view', () => {
    expect(boxSkippable([-0.5, -0.5, 0.1, 0.5, 0.5, 0.5], VP, NO_CLIP)).toBe(false);
  });

  it('skips a box entirely off-screen', () => {
    expect(boxSkippable([3, 0, 0.1, 4, 0.5, 0.5], VP, NO_CLIP)).toBe(true);
  });

  it('keeps a box that straddles the edge of the view', () => {
    expect(boxSkippable([0.5, 0, 0.1, 4, 0.5, 0.5], VP, NO_CLIP)).toBe(false);
  });

  it('skips a box the clip plane cuts away entirely', () => {
    // keep x >= 0.9: the box spans x 0..0.4, its sphere stays below 0.9
    expect(boxSkippable([0, 0, 0.1, 0.4, 0.1, 0.2], VP, planeClip([1, 0, 0], -0.9))).toBe(true);
  });

  it('keeps a box the clip plane only cuts through', () => {
    expect(boxSkippable([0, 0, 0.1, 0.4, 0.1, 0.2], VP, planeClip([1, 0, 0], -0.2))).toBe(false);
  });

  it('never skips a model without bounds', () => {
    expect(boxSkippable([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], VP, NO_CLIP)).toBe(false);
  });
});

describe('hasTransformIndex', () => {
  it('finds a non-zero transform index in the third word of an item', () => {
    expect(hasTransformIndex(new Uint32Array([1, 0xff, 0, 0, 0xff, 4]), 6)).toBe(true);
  });

  it('ignores flags and colours', () => {
    expect(hasTransformIndex(new Uint32Array([7, 0xffffffff, 0, 3, 9, 0]), 6)).toBe(false);
  });

  it('looks only at the first `words` words', () => {
    expect(hasTransformIndex(new Uint32Array([0, 0, 0, 0, 0, 5]), 3)).toBe(false);
  });
});
