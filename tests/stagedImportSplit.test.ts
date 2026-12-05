// Import Manager → Import TDP / Import TDPP: where staged cooked files land in
// the library — a folder tree keeps its subfolders under the base folder, and
// scans are grouped per folder for the scan import.
import type { TreeDir, TreeFile } from '@treDeSpaceUI/widgets';
import { describe, expect, it } from 'vitest';
import { groupByFolder, type Staged, stagedFolder } from '../src/components/panels/import-manager/staging';

const file = (path: string): TreeFile => ({ kind: 'file', name: path.split('/').pop() ?? path, path });
const tree: TreeDir = { kind: 'dir', name: 'export', path: '', children: [] };
const staged = (kind: Staged['kind'], withTree = true): Staged => ({
  tree: withTree ? tree : null,
  files: [],
  defaultName: 'export',
  kind,
});

describe('stagedFolder', () => {
  it('keeps a tree pick subfolders under the base folder, for .tdp and .tdpp alike', () => {
    expect(stagedFolder(staged('tdp'), 'export', file('aa/HA.RVM/_HA.tdp'))).toBe('export/aa/HA.RVM');
    expect(stagedFolder(staged('tdpp'), 'export', file('aa/scans/Deck.tdpp'))).toBe('export/aa/scans');
  });

  it('leaves flat picks and merged GLB to the import folder', () => {
    expect(stagedFolder(staged('tdpp', false), 'misc', file('Deck.tdpp'))).toBeUndefined();
    expect(stagedFolder(staged('glb'), 'x', file('a/b.glb'))).toBeUndefined();
  });
});

describe('groupByFolder', () => {
  it('groups scans by the folder they land in; flat picks go to the base folder', () => {
    const groups = groupByFolder(staged('tdpp'), 'export', [file('aa/s/A.tdpp'), file('aa/s/B.tdpp'), file('bb/C.tdpp')]);
    expect([...groups].map(([f, fs]) => [f, fs.map((x) => x.name)])).toEqual([
      ['export/aa/s', ['A.tdpp', 'B.tdpp']],
      ['export/bb', ['C.tdpp']],
    ]);
    expect([...groupByFolder(staged('tdpp', false), 'misc', [file('A.tdpp')]).keys()]).toEqual(['misc']);
  });
});
