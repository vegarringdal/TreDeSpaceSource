import { dialogs } from '../../components/dialogs/dialogs.actions';
import { downloadText, fileBaseName, stampedFileName } from '../../lib/download';
import type { Result } from '../../lib/result';
import { canPickSaveLocation, saveTextViaPicker } from '../../lib/saveFilePicker';
import { storageKey } from '../../lib/storageKeys';
import {
  SAVE_AS_DEFAULTS,
  SAVE_FILE_DEFAULTS,
  SAVE_FILE_KINDS,
  type SaveFileKind,
  saveFilesState,
} from './saveFiles.state';

// -----------------------------------------------------------------------------
// types
// -----------------------------------------------------------------------------

/** What a save did: `saved` is false when the user cancelled the dialog. */
export type SaveOutcome = Readonly<{ saved: boolean; fileName: string }>;

type StoredPrefs = Readonly<{
  names: Record<SaveFileKind, string>;
  saveAs: Record<SaveFileKind, boolean>;
}>;

// -----------------------------------------------------------------------------
// persistence
// -----------------------------------------------------------------------------

const KEY = storageKey('saveFileNames');
const JSON_MIME = 'application/json';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The names and Save as choices from an earlier session over the defaults;
 *  a missing or foreign value keeps that kind's default. */
function readStoredPrefs(): StoredPrefs {
  const names: Record<SaveFileKind, string> = { ...SAVE_FILE_DEFAULTS };
  const saveAs: Record<SaveFileKind, boolean> = { ...SAVE_AS_DEFAULTS };
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    const savedNames = isRecord(saved) && isRecord(saved.names) ? saved.names : {};
    const savedSaveAs = isRecord(saved) && isRecord(saved.saveAs) ? saved.saveAs : {};
    for (const kind of SAVE_FILE_KINDS) {
      const name = savedNames[kind];
      if (typeof name === 'string') {
        names[kind] = name;
      }
      const isSaveAs = savedSaveAs[kind];
      if (typeof isSaveAs === 'boolean') {
        saveAs[kind] = isSaveAs;
      }
    }
  } catch {
    // storage unavailable or unreadable: the defaults
  }
  return { names, saveAs };
}

function storePrefs(): void {
  const { names, saveAs } = saveFilesState.get();
  try {
    localStorage.setItem(KEY, JSON.stringify({ names, saveAs }));
  } catch {
    // storage unavailable: the choices last for this session only
  }
}

saveFilesState.set(readStoredPrefs());

// -----------------------------------------------------------------------------
// actions
// -----------------------------------------------------------------------------

export const saveFilesActions = {
  /** The Filename field: the base name the next save of `kind` uses. */
  setName(kind: SaveFileKind, name: string): void {
    saveFilesState.set((s) => ({ names: { ...s.names, [kind]: name } }));
    storePrefs();
  },

  /** The folder toggle beside Filename: Save asks where to save, or downloads. */
  toggleSaveAs(kind: SaveFileKind): void {
    saveFilesState.set((s) => ({ saveAs: { ...s.saveAs, [kind]: !s.saveAs[kind] } }));
    storePrefs();
  },

  /** Will a save of `kind` ask where to save? (Save as on, and this page
   *  can show the dialog — otherwise it downloads.) */
  asksWhere(kind: SaveFileKind): boolean {
    return saveFilesState.get().saveAs[kind] && canPickSaveLocation();
  },

  /** The file name a save of `kind` writes now: the typed name (its default
   *  when empty) + `_YYYY_MM_DD_HHMM` + `ext`. */
  fileName(kind: SaveFileKind, ext = '.json'): string {
    return stampedFileName(saveFilesState.get().names[kind], SAVE_FILE_DEFAULTS[kind], ext);
  },

  /**
   * Save `text` as `kind`'s file under the stamped name: a download, or — with
   * Save as on and a browser that has the dialog — wherever the user picks.
   * Call it straight from the click / key press (the dialog needs that
   * gesture). A failed write is reported in a dialog here and returned.
   */
  async saveText(kind: SaveFileKind, text: string, ext = '.json'): Promise<Result<SaveOutcome>> {
    const fileName = saveFilesActions.fileName(kind, ext);
    if (!saveFilesActions.asksWhere(kind)) {
      downloadText(fileName, text, JSON_MIME);
      return { data: { saved: true, fileName } };
    }
    const r = await saveTextViaPicker(fileName, text, JSON_MIME);
    if (r.error) {
      dialogs.error(r.error.msg, 'Save');
      return { error: r.error };
    }
    return { data: r.data ? { saved: true, fileName: r.data } : { saved: false, fileName } };
  },

  /** Record the file a load just applied, shown (without its extension) as
   *  "Loaded: …" in the footer. */
  markLoaded(slot: string, fileName: string): void {
    saveFilesState.set((s) => ({ loaded: { ...s.loaded, [slot]: fileBaseName(fileName) } }));
  },
};
