// Merging what several Navisworks conversion workers hand back
// (src/lib/nwd2tdp/nwdShards.ts).
import { describe, expect, it } from 'vitest';
import { mergeNwdOutputs, mergeNwdStatus } from '../src/lib/nwd2tdp/nwdShards';

const status = (models: string[], warnings: string[], notes?: string[]) =>
  JSON.stringify({
    models: models.map((file_name) => ({ file_name })),
    warnings,
    header: { date: 'd', user: 'u' },
    ...(notes ? { notes } : {}),
  });

describe('mergeNwdStatus', () => {
  it('keeps every model, in worker order, and each warning and note once', () => {
    const merged = mergeNwdStatus([
      status(['a.tdp', 'c.tdp'], ['w1'], ['Stored in feet']),
      null,
      status(['b.tdp'], ['w1', 'w2'], ['Stored in feet']),
    ]);
    expect(JSON.parse(merged ?? 'null')).toEqual({
      models: [{ file_name: 'a.tdp' }, { file_name: 'c.tdp' }, { file_name: 'b.tdp' }],
      warnings: ['w1', 'w2'],
      notes: ['Stored in feet'],
      header: { date: 'd', user: 'u' },
    });
  });

  it('returns a single status unchanged, and none as null', () => {
    const one = status(['a.tdp'], []);
    expect(mergeNwdStatus([null, one, null])).toBe(one);
    expect(mergeNwdStatus([null, null])).toBeNull();
  });

  it('adds no notes key when no worker had a note', () => {
    const merged = JSON.parse(mergeNwdStatus([status(['a.tdp'], []), status(['b.tdp'], [])]) ?? '{}');
    expect(merged).not.toHaveProperty('notes');
    expect(merged.models).toHaveLength(2);
  });

  it('skips a status that is not JSON', () => {
    const good = status(['a.tdp'], ['w']);
    const merged = JSON.parse(mergeNwdStatus(['{not json', good, status(['b.tdp'], [])]) ?? '{}');
    expect(merged.models).toEqual([{ file_name: 'a.tdp' }, { file_name: 'b.tdp' }]);
    expect(merged.warnings).toEqual(['w']);
  });
});

describe('mergeNwdOutputs', () => {
  it('concatenates the files and merges the status', () => {
    const merged = mergeNwdOutputs([
      { files: [{ name: 'a.tdp', size: 1 }], status: status(['a.tdp'], []) },
      { files: [], status: null },
      { files: [{ name: 'b.tdp', size: 2 }], status: status(['b.tdp'], []) },
    ]);
    expect(merged.files.map((f) => f.name)).toEqual(['a.tdp', 'b.tdp']);
    expect(JSON.parse(merged.status ?? '{}').models).toHaveLength(2);
  });
});
