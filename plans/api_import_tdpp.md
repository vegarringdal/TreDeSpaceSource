# Host API — import `.tdpp` laser scans (PLANNED, not scheduled)

> **Status: plan, 2026-12-05.** Nothing here is built. Function names and
> line positions were accurate then — **check them again before starting**.
> Keep the change small: step 1 is enough for hosts that upload, and step 2
> makes the URL import safe for large files.

## Today

The postMessage API imports assets through three commands, all in
`src/lib/messageApi/handlersAssets.ts`:

- `assets.import`: one file in the message (a transferable `File` / `Blob`).
- `assets.uploadBegin` / `uploadChunk` / `uploadFinish`: a file sent in
  chunks. Each chunk is appended to a staging file in browser storage
  (`uploadsTempDir()/<uploadId>.part`), so a multi-GB file never sits in
  memory.
- `assets.importUrl`: the app downloads one or more URLs itself.

All three route through `importAndReport(file, format, …)`, which accepts the
formats in `IMPORT_FORMATS`: `glb-merged`, `glb-standard`, `rvm`, `ifc`,
`step`, `tdp`. Anything else is rejected with `bad-payload` "unknown format".
The SDK mirrors that list as `ImportFormat` in `api/tredespace-client.ts`.

**`.tdpp` is not accepted** (neither are `nwd`, `lgsx`, `e57`).

In the app itself, `.tdpp` files are imported by
`assetsActions.importTdpp(files, { folder, store, …behaviour })`
(`src/state/assets/assets.actions.ts`). It validates the header and copies
the file into the store with `storeScanFile`, **streamed**, never read whole.

`assets.importUrl` downloads with `downloadBlob` (same file), which collects
the response body as chunks **in memory** and then builds a Blob from them.
That's fine for models, but a several-GB scan would likely crash the tab.

## Plan

### Step 1 — accept `format: 'tdpp'`

Small, and enough for `assets.import` and the chunked upload.

- `importAndReport`: add a case that calls
  `assetsActions.importTdpp([file], { folder, store, ...behaviour })`.
  - Make sure the name ends in `.tdpp`, the same way the `tdp` case
    guarantees `.tdp`.
  - Store the asset under its file name minus the extension, as the panel
    import does.
- Add `'tdpp'` to `IMPORT_FORMATS`.
- **Check:** `importTdpp` honours everything `behaviour` carries: `replace`,
  `load: false`, `temp: false`, `quiet`, `meta`. `meta` is applied in
  `importTdppLocked`. Also check whether its "keep the scan offset?" question
  (`keptScanOffset`) can come up when `replace` is set. A host call must not
  wait on a dialog, so with `quiet` it must take a default answer.
- The reported entries need nothing new: `kind: 'points'` already comes
  through the entry mapping at the end of `importAndReport` (and
  `toApiEntry` in the URL path).
- **SDK and docs (the build enforces this):**
  - add `'tdpp'` to `ImportFormat` in `api/tredespace-client.ts`, and mention
    it in the JSDoc of `assetsImport`, `assetsImportAndLoad`,
    `assetsImportUrl` (`assetsImport` switches to the private `chunkedImport`
    for large files by itself);
  - in `EVENTS.md`, list `'tdpp'` with the other formats under
    `### assets.import` and `### assets.importUrl`, with a line on what it is
    (an already-converted laser scan, copied as it is) and an example entry.

Files: `handlersAssets.ts`, `api/tredespace-client.ts`, `EVENTS.md`,
CHANGELOG. No Rust, no wasm.

### Step 2 — stream `assets.importUrl` downloads to browser storage

Needed before a host points `importUrl` at a multi-GB scan. It also helps the
large converter formats (RVM / IFC / STEP), which take the same path.

- A new `downloadToTemp(url, onBytes, signal): Promise<File>` next to
  `downloadBlob`. It pipes `res.body` into
  `uploadsTempDir()/<random>.part`, the same staging folder and writable
  pattern as the chunked upload, and returns `handle.getFile()`, a
  disk-backed File. Keep the existing progress throttle: every 5 % of a
  known length, else every 8 MB.
- Use it in the **serial** branch of `assets.importUrl` (the converters, and
  `tdpp` from step 1; put `tdpp` in the serial list, not the pooled cook
  list). The pooled `glb` / `tdp` branch can keep `downloadBlob`: it turns the
  bytes into an `ArrayBuffer` for the cooker worker anyway.
- Delete the `.part` file in a `finally`, whether the import worked, failed or
  was cancelled (`signal`). A cancelled download must also abort the
  writable.
- **Check:** the batch already holds the import lock while the serial branch
  runs, and `withImportLock` is re-entrant within the tab (`heldLocally`), so
  calling `importTdpp` inside it is fine. Keep it that way.

Files: `handlersAssets.ts` only.

### Not planned

- `nwd`, `lgsx`, `e57` over the API. They cook in the browser and have their
  own option sets (scan options, NWD simplify). Each needs its own options
  contract, so plan them separately if a host asks.
- Changing `assets.import` (single message). A host sending a GB scan should
  use the chunked upload, which already streams.

## Tests to add

- `importAndReport` with `format: 'tdpp'` (the `tests/fixtures/synthetic.tdpp`
  fixture): one entry with `kind: 'points'`, the store and folder passed, and
  `meta` stamped. `replace` drops the old scan only after the new one lands.
- An unknown format is still `bad-payload`; a non-TDPP file sent as `tdpp`
  fails with the importer's message, not `busy`.
- Step 2: `downloadToTemp` writes the body to the staging folder and returns a
  File of the right size, and the `.part` file is gone afterwards (success,
  failure, cancel).
- Browser check: `assets.importUrl` of a large `.tdpp` served locally. The
  tab's memory should stay flat during the download.
