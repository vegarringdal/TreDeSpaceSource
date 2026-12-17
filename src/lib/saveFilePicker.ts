// The browser's "Save as" dialog (File System Access `showSaveFilePicker`):
// the user picks the folder and may change the name. Chromium-only today, and
// blocked inside a cross-origin iframe (an embedding host page) — callers
// check `canPickSaveLocation()` and fall back to a plain download.
import type { Result } from './result';

// -----------------------------------------------------------------------------
// types
// -----------------------------------------------------------------------------

type SavePickerOptions = Readonly<{
  suggestedName: string;
  types: readonly Readonly<{ description: string; accept: Readonly<Record<string, readonly string[]>> }>[];
}>;

type WithSavePicker = { showSaveFilePicker: (options: SavePickerOptions) => Promise<FileSystemFileHandle> };

// -----------------------------------------------------------------------------
// helpers
// -----------------------------------------------------------------------------

function hasSavePicker(w: object): w is WithSavePicker {
  return 'showSaveFilePicker' in w && typeof w.showSaveFilePicker === 'function';
}

/** True inside a frame whose top page is another origin — where the picker throws. */
function isCrossOriginFrame(): boolean {
  if (window.top === window.self) {
    return false;
  }
  try {
    void window.top?.location.href;
    return false;
  } catch {
    return true;
  }
}

const isAbort = (err: unknown): boolean => err instanceof DOMException && err.name === 'AbortError';

const describe = (err: unknown): string => (err instanceof Error ? err.message : String(err));

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

/** Can this page show the save dialog? */
export function canPickSaveLocation(): boolean {
  return typeof window !== 'undefined' && hasSavePicker(window) && !isCrossOriginFrame();
}

/** What the save dialog offers as the file type: `Snapshot file` + `.tdsnap`. */
export type SaveFileType = Readonly<{ description: string; mime: string; ext: string }>;

const JSON_FILE: SaveFileType = { description: 'JSON file', mime: 'application/json', ext: '.json' };

/**
 * Show the save dialog with `suggestedName` and return the file the user
 * picked, or null when they cancelled. Must run inside the click / key press
 * that asked for it (the browser needs that user gesture) — so a save whose
 * content takes a while to build asks FIRST, then writes into the handle.
 */
export async function pickSaveFile(
  suggestedName: string,
  type: SaveFileType,
): Promise<Result<FileSystemFileHandle | null>> {
  if (typeof window === 'undefined' || !hasSavePicker(window)) {
    return { error: { err: null, msg: 'This browser has no save dialog.' } };
  }
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName,
      types: [{ description: type.description, accept: { [type.mime]: [type.ext] } }],
    });
    return { data: handle };
  } catch (err) {
    if (isAbort(err)) {
      return { data: null };
    }
    return { error: { err, msg: `Could not save the file: ${describe(err)}` } };
  }
}

/** Write `data` into a file the save dialog returned. A Blob / File streams
 *  from its source (an OPFS file is never copied into JS memory). */
export async function writeSaveFile(handle: FileSystemFileHandle, data: string | Blob): Promise<Result<string>> {
  try {
    const out = await handle.createWritable();
    if (typeof data === 'string') {
      await out.write(data);
      await out.close();
    } else {
      // pipeTo closes the writable when the stream ends
      await data.stream().pipeTo(out);
    }
    return { data: handle.name };
  } catch (err) {
    return { error: { err, msg: `Could not save the file: ${describe(err)}` } };
  }
}

/**
 * Show the save dialog with `suggestedName` and write `text` where the user
 * points. Must run inside the click / key press that asked for it (the
 * browser needs that user gesture). `data` is the name the file got, or null
 * when the user cancelled the dialog.
 */
export async function saveTextViaPicker(
  suggestedName: string,
  text: string,
  mime: string,
): Promise<Result<string | null>> {
  const picked = await pickSaveFile(suggestedName, { ...JSON_FILE, mime });
  if (picked.error) {
    return { error: picked.error };
  }
  if (!picked.data) {
    return { data: null };
  }

  return writeSaveFile(picked.data, text);
}
