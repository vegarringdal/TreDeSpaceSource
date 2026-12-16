// "Avoid indirect draws" bookkeeping: the counts the CPU draws with, when a
// scene is fully on screen, and how a frame is split over submits.
import { describe, expect, it } from 'vitest';
import { isFilled, planSubmits, visibleBound } from '../src/lib/render/directDraw';

describe('visibleBound', () => {
  it('sums the passes: each meshlet marked drawn was emitted by one of them', () => {
    expect(visibleBound(100, 20, 5, 1000)).toBe(125);
  });

  it('never exceeds the model, whatever was read back', () => {
    expect(visibleBound(0xffffffff, 0xffffffff, 7, 1000)).toBe(1000);
  });
});

describe('isFilled', () => {
  it('needs a second frame after a scene change', () => {
    expect(isFilled(11, 10, 0)).toBe(false); // the frame that found the meshlets
    expect(isFilled(12, 10, 0)).toBe(true); // the frame that drew them
  });

  it('needs two more frames after one that hit the cap', () => {
    expect(isFilled(40, 10, 40)).toBe(false);
    expect(isFilled(41, 10, 40)).toBe(false);
    expect(isFilled(42, 10, 40)).toBe(true);
  });
});

describe('planSubmits', () => {
  it('keeps a light frame in one submit and skips models with nothing to draw', () => {
    expect(planSubmits([10, 0, 20], 100)).toEqual([
      [
        { model: 0, first: 0, count: 10 },
        { model: 2, first: 0, count: 20 },
      ],
    ]);
  });

  it('splits a model larger than the budget and loses no meshlet', () => {
    expect(planSubmits([250, 30], 100)).toEqual([
      [{ model: 0, first: 0, count: 100 }],
      [{ model: 0, first: 100, count: 100 }],
      [
        { model: 0, first: 200, count: 50 },
        { model: 1, first: 0, count: 30 },
      ],
    ]);
  });

  it('still clears the targets when nothing is drawn', () => {
    expect(planSubmits([], 100)).toEqual([[]]);
    expect(planSubmits([0, 0], 100)).toEqual([[]]);
  });
});
