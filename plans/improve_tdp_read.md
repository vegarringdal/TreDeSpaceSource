# Import TDP — stream the file instead of reading it whole (PLANNED, not scheduled)

> **Status: plan, 2026-12-05.** Nothing here is built. Written after Model
> Assets → Export and Import TDPP were made to stream (Dec 2026). Function
> names and line positions were accurate then — **check them again before
> starting**. Keep the change small: each step below touches as few files as
> possible and can land on its own.

## Today

An Import Manager → Import TDP import (and any other `.tdp` source handed to
`assetsActions.importSources`) goes through `importSourcesLocked` in
`src/state/assets/assets.actions.ts`:

1. `src.bytes()` reads the **whole file** into an `ArrayBuffer` on the main
   thread (`useStagedImport.ts` builds it from `handle.getFile().arrayBuffer()`).
2. The header is checked on the main thread: magic `CADM`, version 7–9,
   bounds, and the per-color-group "has normals" flag. That uses only the
   first `headerSize + cgCount × 128` bytes (header 216 / 240 / 256 for
   v7 / v8 / v9).
3. The bytes are **transferred** to a cooker worker, `storeTdpToOpfs` in
   `src/lib/cooker/cookerWorker.ts`, which
   - hashes them (`md5Hex`) for the asset's `md5`,
   - writes `<store>/<id>.tdp` with a sync access handle (`opfsSyncWrite`),
   - writes the **coarse sibling** `<store>/<id>.coarse.tdp`, the low-detail
     copy the VRAM-budget residency swap uses. It takes the delivered one
     (`coarseBytes`, from the RVM / STEP / NWD converters, which cook both in
     one pass) or else **rebuilds it from the full file** (`coarsenTdp(u8)`,
     wasm).

So a `.tdp` exists whole in main-thread memory, then in the worker, then in
wasm memory for the coarse rebuild. For an ordinary model that is fine. For
a very large one it is the import's memory peak.

Laser scans (`.tdpp`) already stream: `importTdpp` → `storeScanFile` copies
the Blob into the store without reading it whole.

## Why it can't simply stream

Steps 1–3a (read, check, hash, write) can stream. The **coarse rebuild needs
the whole model**: `coarsenTdp` decimates the geometry and takes the cooked
bytes in one piece. A bare `.tdp` always needs that rebuild. Model Assets →
Export writes only `<name>.tdp`, not its stored coarse sibling, so an
exported-then-imported model always pays for it.

## Plan

### Step A — stream the copy (import side only)

Stream the main file, and let only the coarse rebuild read it whole, in the
worker.

- **Header:** read only `file.slice(0, 256)` (the largest v9 header), then a
  second slice for the color-group table (`cgCount × 128` bytes). Move the
  check out of `importSourcesLocked` into a small pure function, e.g.
  `readTdpHeader(head: ArrayBuffer): Result<{ bounds; hasNormals; headerSize }>`,
  so it can be unit-tested.
- **Hash + write:** one pass over `file.stream()`: feed each chunk to an
  incremental `Md5` (`src/lib/md5.ts`; `md5OfStream` in
  `sqlAssets.actions.ts` shows the pattern) and pipe it into
  `<store>/<id>.tdp` (`copyFileStream` in `src/lib/opfs/opfs.ts` already
  counts bytes; add the hash in its transform or tee the stream).
  **Check:** the streamed hash must equal `md5Hex` of the same bytes. Older
  assets' `md5` values are compared against new imports (duplicate / replace
  detection).
- **Coarse:** a new worker call, e.g. `coarsenStoredTdp(path, coarsePath)`,
  that reads the stored file from OPFS, runs `coarsenTdp`, and writes the
  coarse sibling. A delivered `coarseBytes` is still written as today.
- **Source type:** `ImportSource.bytes` stays for GLB and converter sources.
  Add an optional `file?: () => Promise<Blob>` for `.tdp` sources that can
  stream; `useStagedImport` sets it from the handle. A source without `file`
  takes today's path unchanged, so the URL import, the converters and the
  host API are untouched.

Files: `assets.actions.ts` (the `.tdp` branch only), `useStagedImport.ts`,
`cookerWorker.ts` / `cookerPool.ts` (one new call), `opfs.ts` (hash while
copying), one new pure helper plus its test. No Rust, no wasm rebuild.

Gain: the main thread never holds the file; the peak drops by about one copy.
The coarse rebuild still reads the file whole, in the worker.

### Step B — carry the coarse sibling through Export and Import (optional)

Removes the last whole read for files that came from this app.

- **Export** (`exportSelected`, `planAssetExport` in
  `src/state/assets/assetExportPaths.ts`): when an asset has `coarse`, also
  write `<name>.coarse.tdp` next to `<name>.tdp`, streamed like the main file.
- **Import TDP:** when a staged `<name>.tdp` has a `<name>.coarse.tdp` beside
  it, pass that as the source's coarse file (stream it too), and **don't
  stage the `.coarse.tdp` as an asset of its own**: `TDP_ONLY` in
  `scanDirectory.ts` matches it today, so filter it out of the staging tree.
- Then `storeTdpToOpfs` / the new call never runs `coarsenTdp` for those
  files, so nothing is read whole, and the import is faster.

Cost: one extra file per model in an export folder, which changes what
Export writes (it is a pure file export today). Decide that first. A `.tdp`
from anywhere else still takes step A's rebuild.

### Not planned

- Streaming the GLB cook. The wasm cooker needs the whole GLB, and that is a
  Rust change.
- Changing the host API's asset imports (`src/lib/messageApi/handlersAssets.ts`,
  which pass `bytes: () => file.arrayBuffer()` to `importSources`). They can
  adopt `file` later the same way.

## Tests to add

- `readTdpHeader`: v7 / v8 / v9 headers, a non-CADM file, a truncated file,
  the has-normals flag.
- Streamed md5 equals `md5Hex` for the same bytes (several chunk sizes).
- Step B: `<name>.coarse.tdp` is not staged as an asset, and is paired with
  its `.tdp`. Export plans `<name>.coarse.tdp` next to `<name>.tdp`, with the
  same " (2)" numbering.
- Browser check: import a large `.tdp` (several hundred MB) and watch the tab's
  memory. It should stay flat during the copy, then rise once for the
  coarse rebuild (step A) or not at all (step B).
