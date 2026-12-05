// Import Manager → Import TDP: a staged folder tree split into the model
// import and the laser-scan import, each file in the library folder its
// subfolders give it.
import type { TreeDir, TreeFile } from '@treDeSpaceUI/widgets';
import { describe, expect, it } from 'vitest';
import { type Staged, splitStagedImport } from '../src/components/panels/import-manager/staging';

const file = (path: string): TreeFile => ({ kind: 'file', name: path.split('/').pop() ?? path, path });
const tree: TreeDir = { kind: 'dir', name: 'export', path: '', children: [] };
const staged = (kind: Staged['kind'], withTree = true): Staged => ({
  tree: withTree ? tree : null,
  files: [],
  defaultName: 'export',
  kind,
});

describe('splitStagedImport', () => {
  it('sends .tdpp scans to the scan import, grouped by folder, and the rest to the model import', () => {
    const files = [file('aa/HA.RVM/_HA.tdp'), file('aa/scans/Deck A.tdpp'), file('aa/scans/Deck B.TDPP'), file('bb/x.tdpp')];
    const { models, scans } = splitStagedImport(staged('tdp'), 'export', files);
    expect(models.map((f) => f.path)).toEqual(['aa/HA.RVM/_HA.tdp']);
    expect([...scans].map(([folder, fs]) => [folder, fs.map((f) => f.name)])).toEqual([
      ['export/aa/scans', ['Deck A.tdpp', 'Deck B.TDPP']],
      ['export/bb', ['x.tdpp']],
    ]);
  });

  it('puts flat picks in the base folder, and never splits a GLB staging', () => {
    expect([...splitStagedImport(staged('tdp', false), 'misc', [file('s.tdpp')]).scans.keys()]).toEqual(['misc']);
    expect(splitStagedImport(staged('glb'), 'misc', [file('s.tdpp')]).models).toHaveLength(1);
  });
});
