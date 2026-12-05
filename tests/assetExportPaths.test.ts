// Model Assets → Export: where each stored .tdp lands under the picked folder.
import { describe, expect, it } from 'vitest';
import { cleanSegment, planAssetExport } from '../src/state/assets/assetExportPaths';

const asset = (id: string, store: string, folder: string, name: string) => ({ id, store, folder, name });

describe('planAssetExport', () => {
  it('puts every model under its store, then its library folders', () => {
    const [a] = planAssetExport([asset('1', 'aa', 'HA-STRU.RVM/sub', '_HA-STRU')]);
    expect(a).toEqual({ id: '1', dirs: ['aa', 'HA-STRU.RVM', 'sub'], fileName: '_HA-STRU.tdp' });
  });

  it('keeps two stores apart even with the same folder and name', () => {
    const out = planAssetExport([asset('1', 'aa', 'HA-STRU.RVM', '_HA-STRU'), asset('2', 'bb', 'HA-STRU.RVM', '_HA-STRU')]);
    expect(out.map((t) => [...t.dirs, t.fileName].join('/'))).toEqual([
      'aa/HA-STRU.RVM/_HA-STRU.tdp',
      'bb/HA-STRU.RVM/_HA-STRU.tdp',
    ]);
  });

  it('numbers a name already taken in one folder instead of overwriting it, ignoring case', () => {
    const out = planAssetExport([asset('1', 'aa', '', 'Pump'), asset('2', 'aa', '', 'pump'), asset('3', 'aa', '', 'Pump')]);
    expect(out.map((t) => t.fileName)).toEqual(['Pump.tdp', 'pump (2).tdp', 'Pump (3).tdp']);
  });

  it('does not add .tdp to a name that already ends in it, and numbers before the extension', () => {
    const out = planAssetExport([asset('1', 'aa', '', '_HA-STRU.tdp'), asset('2', 'aa', '', '_HA-STRU.TDP')]);
    expect(out.map((t) => t.fileName)).toEqual(['_HA-STRU.tdp', '_HA-STRU (2).tdp']);
  });

  it('writes a laser scan as .tdpp, without doubling it', () => {
    const out = planAssetExport([
      { ...asset('1', 'aa', 'scans', 'Deck A.tdpp'), kind: 'points' },
      { ...asset('2', 'aa', 'scans', 'Deck A'), kind: 'points' },
    ]);
    expect(out.map((t) => [...t.dirs, t.fileName].join('/'))).toEqual(['aa/scans/Deck A.tdpp', 'aa/scans/Deck A (2).tdpp']);
  });

  it('cleans characters a file system refuses, and falls back to the id for an empty name', () => {
    expect(cleanSegment('a:b*c')).toBe('a_b_c');
    expect(planAssetExport([asset('id9', 'aa', '', '/')])[0].fileName).toBe('id9.tdp');
  });
});
