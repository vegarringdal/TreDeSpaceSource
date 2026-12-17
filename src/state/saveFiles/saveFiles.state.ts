import { createStore } from '@treDeSpaceUI/lib/createStore';

// -----------------------------------------------------------------------------
// types + kinds
// -----------------------------------------------------------------------------

/** Every panel that saves its content to a file under a name the user types. */
export const SAVE_FILE_KINDS = [
  'settings',
  'setColor',
  'measurements',
  'transformObjects',
  'labels',
  'viewpoints',
  'animations',
  'clipShapes',
  'sqlReports',
  'snapshot',
] as const;
export type SaveFileKind = (typeof SAVE_FILE_KINDS)[number];

export type SaveFilesState = Readonly<{
  /** The typed base name per kind; the date stamp is added at save time. */
  names: Readonly<Record<SaveFileKind, string>>;
  /** Per kind: Save asks where to save (the browser's save dialog) instead of
   *  downloading to the download folder. See SAVE_AS_DEFAULTS. */
  saveAs: Readonly<Record<SaveFileKind, boolean>>;
  /** Name (without extension) of the file last loaded, per slot: a kind, or a kind's own
   *  sub-slot (the viewpoint's Set Color). This session only. */
  loaded: Readonly<Record<string, string>>;
}>;

// -----------------------------------------------------------------------------
// constants
// -----------------------------------------------------------------------------

/** What each kind's Filename field starts with, and falls back to when emptied. */
export const SAVE_FILE_DEFAULTS: Readonly<Record<SaveFileKind, string>> = {
  settings: 'Tredespace_Settings',
  setColor: 'Set_Color',
  measurements: 'Measurements',
  transformObjects: 'Transform_Objects',
  labels: 'Labels',
  viewpoints: 'Viewpoints',
  animations: 'Animations',
  clipShapes: 'Clipping_Shapes',
  sqlReports: 'SQL_Reports',
  snapshot: 'State_Snapshot',
};

// -----------------------------------------------------------------------------
// store
// -----------------------------------------------------------------------------

/** Save as is off until the user turns it on — except the state snapshot, a
 *  file people keep and reload, which asks where to save by default. */
export const SAVE_AS_DEFAULTS: Readonly<Record<SaveFileKind, boolean>> = {
  settings: false,
  setColor: false,
  measurements: false,
  transformObjects: false,
  labels: false,
  viewpoints: false,
  animations: false,
  clipShapes: false,
  sqlReports: false,
  snapshot: true,
};

export const saveFilesState = createStore<SaveFilesState>({
  names: { ...SAVE_FILE_DEFAULTS },
  saveAs: { ...SAVE_AS_DEFAULTS },
  loaded: {},
});
