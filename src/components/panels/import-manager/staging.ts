import type { TreeDir, TreeFile } from '@treDeSpaceUI/widgets';
import { scanDirectory, TDP_ONLY, TDPP_ONLY } from '../model-assets/scanDirectory';

/** Staging: either a scanned directory tree (tree multi-select) or a flat
 *  list of individually picked files, tagged with the section that staged it. */
export interface Staged {
  tree: TreeDir | null;
  files: TreeFile[]; // flat picks (from the file picker)
  defaultName: string;
  kind: 'glb' | CookedKind;
}

/** The cooked files imported verbatim: models (.tdp) or laser scans (.tdpp). */
export type CookedKind = 'tdp' | 'tdpp';

const COOKED: Readonly<Record<CookedKind, Readonly<{ ext: string; pattern: RegExp; description: string }>>> = {
  tdp: { ext: '.tdp', pattern: TDP_ONLY, description: 'TreDeSpace models' },
  tdpp: { ext: '.tdpp', pattern: TDPP_ONLY, description: 'TreDeSpace laser scans' },
};

/** Pick + scan a folder into a tree (dot-dirs are skipped). */
export async function pickFolder(): Promise<Staged | null> {
  try {
    const dir = await (
      window as unknown as { showDirectoryPicker(): Promise<FileSystemDirectoryHandle> }
    ).showDirectoryPicker();
    const tree = await scanDirectory(dir);
    return { tree, files: [], defaultName: dir.name, kind: 'glb' };
  } catch {
    return null;
  }
}

/** Pick individual cooked files of one kind — File System Access picker, so
 *  each file keeps a handle the import can stream from. */
export async function pickCookedFiles(kind: CookedKind): Promise<Staged | null> {
  try {
    const handles = await (
      window as unknown as { showOpenFilePicker(o: object): Promise<FileSystemFileHandle[]> }
    ).showOpenFilePicker({
      multiple: true,
      types: [{ description: COOKED[kind].description, accept: { 'application/octet-stream': [COOKED[kind].ext] } }],
    });
    if (handles.length === 0) {
      return null;
    }
    const files: TreeFile[] = handles.map((h) => ({ kind: 'file', name: h.name, path: h.name, handle: h }));
    return { tree: null, files, defaultName: 'misc', kind };
  } catch {
    return null;
  }
}

/** Pick a folder of cooked files of one kind — top level only, or the whole subtree. */
export async function pickCookedFolder(kind: CookedKind, recurse: boolean): Promise<Staged | null> {
  try {
    const dir = await (
      window as unknown as { showDirectoryPicker(): Promise<FileSystemDirectoryHandle> }
    ).showDirectoryPicker();
    const tree = await scanDirectory(dir, '', { pattern: COOKED[kind].pattern, recurse });
    return { tree, files: [], defaultName: dir.name, kind };
  } catch {
    return null;
  }
}

/** Every file path in a staged tree/pick list (for select-all). */
export function allStagedPaths(staged: Staged | null): string[] {
  if (!staged) {
    return [];
  }

  if (staged.tree) {
    const out: string[] = [];
    const walk = (n: TreeDir | TreeFile) => {
      if (n.kind === 'file') {
        out.push(n.path);
      } else {
        for (const c of n.children) {
          walk(c);
        }
      }
    };
    walk(staged.tree);
    return out;
  }

  return staged.files.map((f) => f.path);
}

/** Every staged file matching the selection set. */
export function selectedStagedFiles(staged: Staged | null, sel: ReadonlySet<string>): TreeFile[] {
  if (!staged) {
    return [];
  }

  if (staged.tree) {
    const out: TreeFile[] = [];
    const walk = (n: TreeDir | TreeFile) => {
      if (n.kind === 'file') {
        if (sel.has(n.path)) {
          out.push(n);
        }
      } else {
        for (const c of n.children) {
          walk(c);
        }
      }
    };
    walk(staged.tree);
    return out;
  }

  return staged.files.filter((f) => sel.has(f.path));
}

/** The library folder a staged file lands in: tree picks of cooked files
 *  keep the scanned subfolder structure under the base folder (the Folder
 *  input, defaulting to the picked directory's name); anything else:
 *  undefined (the import's own folder). */
export function stagedFolder(staged: Staged | null, base: string, file: TreeFile): string | undefined {
  if (!staged?.tree || staged.kind === 'glb') {
    return undefined;
  }
  return [base, ...file.path.split('/').slice(0, -1)].filter(Boolean).join('/');
}

/** Staged files grouped by the library folder they land in — the scan
 *  import takes one folder per call. */
export function groupByFolder(
  staged: Staged | null,
  base: string,
  files: readonly TreeFile[],
): Map<string, TreeFile[]> {
  const groups = new Map<string, TreeFile[]>();
  for (const f of files) {
    const folder = stagedFolder(staged, base, f) ?? base;
    groups.set(folder, [...(groups.get(folder) ?? []), f]);
  }
  return groups;
}
