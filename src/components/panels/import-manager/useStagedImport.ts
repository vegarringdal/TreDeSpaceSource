import type { TreeFile } from '@treDeSpaceUI/widgets';
import { useState } from 'react';
import { assetsActions as act, type ImportSource } from '../../../state/assets/assets.actions';
import { allStagedPaths, type Staged, selectedStagedFiles, splitStagedImport, stagedFolder } from './staging';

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

/** Shared staging state + import flow for the merged-GLB and TDP sections:
 *  one staged tree/pick-list at a time, a selection set over it, and the
 *  folder name imports land under. A TDP staging may hold laser scans
 *  (.tdpp) too: those go through the scan import (streamed, its own store). */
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
    const { models, scans } = splitStagedImport(staged, folder, picked);
    const sources: ImportSource[] = models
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
    if (sources.length > 0) {
      const store = await act.importTargetStore(staged?.kind === 'tdp' ? 'tdp' : 'glb');
      await act.importSources(sources, { folder, store });
    }
    for (const [scanFolder, scanFiles] of scans) {
      // disk-backed Files from their handles: the scan import streams them
      const opened = await Promise.all(scanFiles.flatMap((f) => (f.handle ? [f.handle.getFile()] : [])));
      await act.importTdpp(opened, { folder: scanFolder });
    }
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
