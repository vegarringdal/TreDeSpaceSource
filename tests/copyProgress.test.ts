// Progress text and throttling shared by the streamed copies (Model Assets →
// Export, SQL Assets → Export / Import).
import { describe, expect, it } from 'vitest';
import { COPY_PROGRESS_STEP, copyProgressLabel, throttledProgress } from '../src/lib/copyProgress';

describe('copyProgressLabel', () => {
  it('shows the file and, for several files, the whole batch', () => {
    const label = copyProgressLabel(1, 3, 'plant.db', 50, 100, 150, 300);
    expect(label.split('\n')).toEqual([
      'File 2 of 3 — plant.db',
      expect.stringMatching(/^50 % — /),
      'All files: 50 %',
    ]);
  });

  it('leaves out the batch line for one file, and never shows over 100 %', () => {
    const label = copyProgressLabel(0, 1, 'a.db', 120, 100, 120, 100);
    expect(label.split('\n')).toHaveLength(2);
    expect(label).toContain('100 %');
  });
});

describe('throttledProgress', () => {
  it('reports only after another step of the file', () => {
    const seen: number[] = [];
    const onBytes = throttledProgress(1000, (w) => seen.push(w));
    const step = 1000 * COPY_PROGRESS_STEP;
    for (let w = 1; w <= 1000; w++) {
      onBytes(w);
    }
    // about one report per step (float rounding may skip one now and then)
    expect(seen.length).toBeGreaterThan(0.9 * (1000 / step));
    expect(seen.length).toBeLessThanOrEqual(1000 / step);
    expect(seen.slice(1).every((w, i) => w - seen[i] >= step - 1)).toBe(true);
  });
});
