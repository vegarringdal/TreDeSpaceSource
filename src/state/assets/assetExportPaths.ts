// Where Model Assets → Export writes each asset: <store>/<library folders>/
// <name>.tdp (.tdpp for a laser scan) under the folder the user picks. Pure, so the layout is tested
// without a file system.

/** One asset's place in the export: the sub-folders and the file name. */
export type ExportTarget = Readonly<{ id: string; dirs: readonly string[]; fileName: string }>;

/** What the plan needs from an asset entry. `kind: 'points'` = a laser scan
 *  (`.tdpp`); anything else is a model (`.tdp`). */
type ExportSource = Readonly<{ id: string; store: string; folder: string; name: string; kind?: string }>;

/** The stored file's extension: what the export writes. */
export function exportExtension(kind: string | undefined): '.tdp' | '.tdpp' {
  return kind === 'points' ? '.tdpp' : '.tdp';
}

/** `name` without a trailing `ext` (any case) — so it is not added twice. */
const withoutExt = (name: string, ext: string): string =>
  name.toLowerCase().endsWith(ext) ? name.slice(0, -ext.length) : name;

/** A path segment without characters a file system refuses. */
export function cleanSegment(seg: string): string {
  return seg.replace(/[\\/:*?"<>|]/g, '_').trim() || '_';
}

/**
 * The export layout: every asset under a folder named after its store (so two
 * stores' same-named models never meet), then its library folders, as
 * `<name>.tdp` (`.tdpp` for a scan) — a name that already ends in it keeps
 * its one extension. A name already taken in the same folder (compared without
 * case, as Windows and macOS do) gets " (2)", " (3)"… instead of
 * overwriting the first.
 */
export function planAssetExport(entries: readonly ExportSource[]): ExportTarget[] {
  const taken = new Set<string>();
  return entries.map((a) => {
    const dirs = [a.store, ...a.folder.split('/').filter(Boolean)].map(cleanSegment);
    const ext = exportExtension(a.kind);
    const name = withoutExt(a.name.replace(/^\/+/, '').trim(), ext).trim();
    const base = name ? cleanSegment(name) : cleanSegment(a.id);
    let fileName = `${base}${ext}`;
    for (let n = 2; taken.has([...dirs, fileName].join('/').toLowerCase()); n++) {
      fileName = `${base} (${n})${ext}`;
    }
    taken.add([...dirs, fileName].join('/').toLowerCase());
    return { id: a.id, dirs, fileName };
  });
}
