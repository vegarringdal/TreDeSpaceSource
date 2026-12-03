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

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

/** Can this page show the save dialog? */
export function canPickSaveLocation(): boolean {
  return typeof window !== 'undefined' && hasSavePicker(window) && !isCrossOriginFrame();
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
  if (typeof window === 'undefined' || !hasSavePicker(window)) {
    return { error: { err: null, msg: 'This browser has no save dialog.' } };
  }
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName,
      types: [{ description: 'JSON file', accept: { [mime]: ['.json'] } }],
    });
    const out = await handle.createWritable();
    await out.write(text);
    await out.close();
    return { data: handle.name };
  } catch (err) {
    if (isAbort(err)) {
      return { data: null };
    }
    return { error: { err, msg: `Could not save the file: ${err instanceof Error ? err.message : String(err)}` } };
  }
}
