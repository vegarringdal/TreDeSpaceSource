import type { TreeFile } from '@treDeSpaceUI/widgets';
import { useState } from 'react';
import { assetsActions as act, type ImportSource } from '../../../state/assets/assets.actions';
import { allStagedPaths, groupByFolder, type Staged, selectedStagedFiles, stagedFolder } from './staging';

export type StagedImport = Readonly<{
  staged: Staged | null;
  treeSel: Set<string>;
  setTreeSel: (s: Set<string>) => void;
  folder: string;
  setFolder: (f: string) => void;
  stage: (s: Staged | null) => void;
  clear: () => void;
  allPaths: () => string[];
  selectedFiles: () => TreeFile[];
  doImport: () => Promise<void>;
}>;

/** Import staged laser scans one at a time, each into its library folder.
 *  A file is opened from its handle right before its own import — never
 *  earlier, so a long batch never reads a stale snapshot — and the File is
 *  disk-backed, so the copy into the store streams. */
async function importScans(groups: ReadonlyMap<string, readonly TreeFile[]>): Promise<void> {
  for (const [folder, files] of groups) {
    for (const f of files) {
      if (f.handle) {
        await act.importTdpp([await f.handle.getFile()], { folder });
      }
    }
  }
}

/** Shared staging state + import flow for the merged-GLB, TDP and TDPP sections:
 *  one staged tree/pick-list at a time, a selection set over it, and the
 *  folder name imports land under. A TDPP staging goes through the scan
 *  import (streamed into the scan store), one call per library folder. */
export function useStagedImport(): StagedImport {
  const [staged, setStaged] = useState<Staged | null>(null);
  const [treeSel, setTreeSel] = useState<Set<string>>(new Set());
  const [folder, setFolder] = useState('');

  const stage = (s: Staged | null) => {
    if (!s) {
      return;
    }
    setStaged(s);
    // flat file picks start fully selected; a tree starts empty (pick in it)
    setTreeSel(new Set(s.files.map((f) => f.path)));
    // folder defaults: picked directory's name for trees, "misc" for file picks
    setFolder(s.defaultName);
  };

  const selectedFiles = () => selectedStagedFiles(staged, treeSel);

  const doImport = async () => {
    const picked = selectedFiles();
    if (picked.length === 0) {
      return;
    }
    if (staged?.kind === 'tdpp') {
      await importScans(groupByFolder(staged, folder, picked));
      setStaged(null);
      return;
    }
    const sources: ImportSource[] = picked
      .filter((f) => f.handle != null)
      .map((f) => ({
        name: f.name,
        folder: stagedFolder(staged, folder, f),
        bytes: async () => {
          const h = f.handle;
          if (!h) {
            throw new Error('missing file handle');
          }
          return (await h.getFile()).arrayBuffer();
        },
      }));
    const store = await act.importTargetStore(staged?.kind === 'tdp' ? 'tdp' : 'glb');
    await act.importSources(sources, { folder, store });
    setStaged(null);
  };

  return {
    staged,
    treeSel,
    setTreeSel,
    folder,
    setFolder,
    stage,
    clear: () => setStaged(null),
    allPaths: () => allStagedPaths(staged),
    selectedFiles,
    doImport,
  };
}
