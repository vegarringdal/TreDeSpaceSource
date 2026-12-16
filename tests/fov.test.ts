import { describe, expect, it } from 'vitest';
import {
  clampFovDeg,
  FOV_MAX_DEG,
  FOV_MIN_DEG,
  fovYRadians,
  horizontalFovFromVertical,
  otherAxisFovDeg,
  verticalFovFromHorizontal,
} from '../src/lib/math/fov';

const DEG = Math.PI / 180;

describe('FOV conversions', () => {
  it('match the horizontal → vertical formula the old viewer used', () => {
    const legacy = (h: number, aspect: number): number => (Math.atan(Math.tan((h * Math.PI) / 360) / aspect) * 360) / Math.PI;
    for (const [h, aspect] of [
      [30, 16 / 9],
      [60, 1],
      [90, 4 / 3],
      [120, 0.5],
    ]) {
      expect(verticalFovFromHorizontal(h, aspect)).toBeCloseTo(legacy(h, aspect), 10);
    }
  });

  it('are inverses of each other', () => {
    expect(horizontalFovFromVertical(verticalFovFromHorizontal(48, 1.7), 1.7)).toBeCloseTo(48, 10);
  });

  it('leave a vertical setting untouched by the aspect', () => {
    expect(fovYRadians('vertical', 55, 0.3)).toBeCloseTo(55 * DEG, 12);
    expect(fovYRadians('vertical', 55, 3)).toBeCloseTo(55 * DEG, 12);
  });

  it('give the same angle on both axes in a square viewport', () => {
    expect(fovYRadians('horizontal', 70, 1)).toBeCloseTo(70 * DEG, 12);
    expect(otherAxisFovDeg('vertical', 70, 1)).toBeCloseTo(70, 10);
  });

  it('clamp the setting and the converted angle', () => {
    expect(clampFovDeg(0)).toBe(FOV_MIN_DEG);
    expect(clampFovDeg(400)).toBe(FOV_MAX_DEG);
    expect(clampFovDeg(Number.NaN)).toBe(FOV_MIN_DEG);
    // 160° horizontal in a very tall viewport would need ~178° vertical
    expect(fovYRadians('horizontal', 160, 0.1)).toBeCloseTo(FOV_MAX_DEG * DEG, 12);
    // a broken aspect falls back to square instead of NaN
    expect(fovYRadians('horizontal', 60, 0)).toBeCloseTo(60 * DEG, 12);
  });
});
