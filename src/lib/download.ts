/** How long a download's object URL lives — the browser has the bytes long before. */
const DOWNLOAD_URL_MS = 60_000;

/** Trigger a browser download of a Blob or File — a file from OPFS streams
 *  from disk, nothing is copied into memory. */
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_MS);
}

/** Trigger a browser download of a text file (JSON exports etc). */
export function downloadText(filename: string, text: string, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Trigger a browser download of a binary file (GLB export etc). */
export function downloadBinary(filename: string, data: ArrayBuffer, mime = 'model/gltf-binary') {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Characters a file name may keep; anything else becomes `_`. */
const UNSAFE_FILE_CHARS = /[^\w\-. ]+/g;

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** `YYYY_MM_DD_HHMM` in local time — the stamp every saved file carries. */
export function fileStamp(now: Date = new Date()): string {
  const date = `${now.getFullYear()}_${pad2(now.getMonth() + 1)}_${pad2(now.getDate())}`;
  return `${date}_${pad2(now.getHours())}${pad2(now.getMinutes())}`;
}

/**
 * The name a save writes: the user's base name made file-safe, then the date
 * stamp and the extension — `Labels` → `Labels_2026_12_03_1412.json`. A
 * typed extension is dropped (the stamp goes before it); an empty (or
 * all-unsafe) base falls back to `fallback`.
 */
export function stampedFileName(base: string, fallback: string, ext = '.json', now: Date = new Date()): string {
  const trimmed = base.trim();
  const bare = trimmed.toLowerCase().endsWith(ext) ? trimmed.slice(0, -ext.length) : trimmed.replace(/\.json$/i, '');
  const safe = bare.replace(UNSAFE_FILE_CHARS, '_').trim();
  const name = safe.replace(/^[_.]+$/, '') || fallback;
  return `${name}_${fileStamp(now)}${ext}`;
}

/** A loaded file's name without its extension — `Labels_2026_12_03_1412.json`
 *  → `Labels_2026_12_03_1412` (`.tdanim.json` counts as one extension). */
export function fileBaseName(fileName: string): string {
  return fileName.replace(/(\.tdanim)?\.[^./\\]+$/i, '');
}
