// Where Model Assets → Export writes each asset: <store>/<library folders>/
// <name>.tdp under the folder the user picks. Pure, so the layout is tested
// without a file system.

/** One asset's place in the export: the sub-folders and the file name. */
export type ExportTarget = Readonly<{ id: string; dirs: readonly string[]; fileName: string }>;

/** What the plan needs from an asset entry. */
type ExportSource = Readonly<{ id: string; store: string; folder: string; name: string }>;

const TDP_EXT = '.tdp';
/** A name that already ends in .tdp (any case) — the extension is not added again. */
const TDP_EXT_RE = /\.tdp$/i;

/** A path segment without characters a file system refuses. */
export function cleanSegment(seg: string): string {
  return seg.replace(/[\\/:*?"<>|]/g, '_').trim() || '_';
}

/**
 * The export layout: every asset under a folder named after its store (so two
 * stores' same-named models never meet), then its library folders, as
 * `<name>.tdp` — a name that already ends in .tdp keeps its one extension. A name already taken in the same folder (compared without
 * case, as Windows and macOS do) gets " (2)", " (3)"… instead of
 * overwriting the first.
 */
export function planAssetExport(entries: readonly ExportSource[]): ExportTarget[] {
  const taken = new Set<string>();
  return entries.map((a) => {
    const dirs = [a.store, ...a.folder.split('/').filter(Boolean)].map(cleanSegment);
    const name = a.name.replace(/^\/+/, '').trim().replace(TDP_EXT_RE, '').trim();
    const base = name ? cleanSegment(name) : cleanSegment(a.id);
    let fileName = `${base}${TDP_EXT}`;
    for (let n = 2; taken.has([...dirs, fileName].join('/').toLowerCase()); n++) {
      fileName = `${base} (${n})${TDP_EXT}`;
    }
    taken.add([...dirs, fileName].join('/').toLowerCase());
    return { id: a.id, dirs, fileName };
  });
}
