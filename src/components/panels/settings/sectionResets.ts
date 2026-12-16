// Per-section reset for the Settings panel: every collapsible section names
// the state it owns, so its header reset button can grey out while the
// section already equals its defaults, and reset exactly that state and
// nothing else. The hotkey table generates one `settings.reset.<id>` per
// entry from the same list.
import { hotkeysActions, hotkeysState } from '@treDeSpaceUI/hotkeys';
import { useCallback, useSyncExternalStore } from 'react';
import {
  DEFAULT_PICKER_SWATCHES,
  pickerSwatchesActions,
  pickerSwatchesState,
} from '../../../state/pickerSwatches.state';
import { DEFAULT_GIZMO_LABELS, gizmoLabelsActions, gizmoLabelsState } from '../../../state/viewer/gizmoLabels.state';
import { CAMERA_NAV_KEYS, NAV_DEFAULTS, type NavState, navActions, navState } from '../../../state/viewer/nav.state';
import { viewerActions } from '../../../state/viewer/viewer.actions';
import { initialViewerState, type ViewerState, viewerState } from '../../../state/viewer/viewer.state';
import { pickViewer, VIEWER_SECTION_KEYS } from '../../../state/viewer/viewerSettingsGroups';
import { consoleActions } from '../console/console.actions';
import { settingsActions } from './settings.actions';
import { SETTINGS_DEFAULTS, settingsState } from './settings.state';

// -----------------------------------------------------------------------------
// types
// -----------------------------------------------------------------------------

type Subscribable = Readonly<{ subscribe(fn: () => void): () => void }>;

interface SectionDef {
  /** Name used in tooltips, hotkey labels and the console line. */
  label: string;
  /** Stores whose changes can flip `isDirty` — the header button subscribes to them. */
  stores: readonly Subscribable[];
  isDirty(): boolean;
  reset(): void;
}

// -----------------------------------------------------------------------------
// helpers
// -----------------------------------------------------------------------------

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Any key of `defaults` whose value differs in `state` (extra keys ignored). */
function differs(state: object, defaults: object): boolean {
  const s: Record<string, unknown> = { ...state };
  const d: Record<string, unknown> = { ...defaults };
  return Object.keys(d).some((k) => !same(s[k], d[k]));
}

/** Whether any of `keys` differs from its default — `keep: false` checks
 *  every OTHER key instead (Navigation owns all nav keys but the Camera ones). */
function navDiffers(keys: readonly (keyof NavState)[], keep: boolean): boolean {
  const nav = navState.get();
  return Object.keys(NAV_DEFAULTS)
    .filter((k): k is keyof NavState => k in NAV_DEFAULTS)
    .filter((k) => keys.includes(k) === keep)
    .some((k) => !same(nav[k], NAV_DEFAULTS[k]));
}

/** The Camera section's keys at their defaults (its reset patch). */
function cameraNavDefaults(): Partial<NavState> {
  return { fovAxis: NAV_DEFAULTS.fovAxis, fovDeg: NAV_DEFAULTS.fovDeg };
}

/** A section made of viewer-state keys only (the common case). */
function viewerSection(label: string, keys: readonly (keyof ViewerState)[]): SectionDef {
  return {
    label,
    stores: [viewerState],
    isDirty: () => keys.some((k) => !same(viewerState.get()[k], initialViewerState[k])),
    reset: () => viewerActions.update(pickViewer(initialViewerState, keys)),
  };
}

// -----------------------------------------------------------------------------
// the sections
// -----------------------------------------------------------------------------

export const SETTINGS_SECTIONS = {
  antialiasing: viewerSection('Antialiasing', VIEWER_SECTION_KEYS.antialiasing),
  culling: viewerSection('Culling', VIEWER_SECTION_KEYS.culling),
  picking: viewerSection('Picking', VIEWER_SECTION_KEYS.picking),
  vramBudget: viewerSection('VRAM budget', VIEWER_SECTION_KEYS.vramBudget),
  selection: viewerSection('Background & selection', VIEWER_SECTION_KEYS.selection),
  outline: viewerSection('Outline', VIEWER_SECTION_KEYS.outline),
  transparency: viewerSection('Transparency', VIEWER_SECTION_KEYS.transparency),
  darkColors: viewerSection('Dark colours', VIEWER_SECTION_KEYS.darkColors),
  debug: viewerSection('Debug', VIEWER_SECTION_KEYS.debug),
  lighting: viewerSection('Lighting', VIEWER_SECTION_KEYS.lighting),
  sketchLighting: viewerSection('Sketch lighting', VIEWER_SECTION_KEYS.sketchLighting),
  edgesCommon: viewerSection('Edges — common', VIEWER_SECTION_KEYS.edgesCommon),
  edgesFlat: viewerSection('Edges — flat shading', VIEWER_SECTION_KEYS.edgesFlat),
  edgesSmooth: viewerSection('Edges — with normals', VIEWER_SECTION_KEYS.edgesSmooth),
  sketchEdges: viewerSection('Sketch edges', VIEWER_SECTION_KEYS.sketchEdges),
  ao: viewerSection('Ambient Occlusion', VIEWER_SECTION_KEYS.ao),
  cubeColors: viewerSection('Cube colours', VIEWER_SECTION_KEYS.cubeColors),
  stats: viewerSection('Stats', VIEWER_SECTION_KEYS.stats),
  navigation: {
    label: 'Navigation',
    stores: [navState, viewerState],
    isDirty: () => navDiffers(CAMERA_NAV_KEYS, false) || viewerState.get().fitDense !== initialViewerState.fitDense,
    reset: () => {
      // every nav key but Settings → Camera's, which has its own reset
      const camera: Partial<NavState> = { fovAxis: navState.get().fovAxis, fovDeg: navState.get().fovDeg };
      navActions.reset();
      navActions.update(camera);
      viewerActions.update({ fitDense: initialViewerState.fitDense });
    },
  },
  gizmoNames: {
    label: 'Gizmo',
    stores: [gizmoLabelsState],
    isDirty: () => differs(gizmoLabelsState.get().labels, DEFAULT_GIZMO_LABELS),
    reset: () => gizmoLabelsActions.reset(),
  },
  gpu: {
    label: 'GPU',
    stores: [settingsState],
    isDirty: () => settingsState.get().gpu !== SETTINGS_DEFAULTS.gpu,
    reset: () => settingsActions.setGpu(SETTINGS_DEFAULTS.gpu),
  },
  editor: {
    label: 'Editor',
    stores: [settingsState, pickerSwatchesState],
    isDirty: () =>
      settingsState.get().theme !== SETTINGS_DEFAULTS.theme ||
      !same(pickerSwatchesState.get().colors, DEFAULT_PICKER_SWATCHES),
    reset: () => {
      settingsActions.setTheme(SETTINGS_DEFAULTS.theme);
      pickerSwatchesActions.reset();
    },
  },
  shortcuts: {
    label: 'Shortcuts',
    stores: [hotkeysState],
    isDirty: () => Object.keys(hotkeysState.get().overrides).length > 0,
    reset: () => hotkeysActions.resetAll(),
  },
  // Sections added after the reset-hotkey range was full go LAST: the
  // `settings.reset.<id>` keys are positional (bindings.ts, ALT 1241 + i), so a
  // section inserted earlier would shift every later default key. Each late
  // section gets a fixed key in bindings.ts › LATE_SECTION_KEYS.
  navGizmo: viewerSection('Navigation gizmo', VIEWER_SECTION_KEYS.navGizmo),
  editGizmo: viewerSection('Edit handles', VIEWER_SECTION_KEYS.editGizmo),
  camera: {
    label: 'Camera',
    stores: [navState],
    isDirty: () => navDiffers(CAMERA_NAV_KEYS, true),
    reset: () => navActions.update(cameraNavDefaults()),
  },
} satisfies Record<string, SectionDef>;

export type SettingsSectionId = keyof typeof SETTINGS_SECTIONS;

/** Every section id, in panel order — the hotkey table maps over this. */
export const SETTINGS_SECTION_IDS: readonly SettingsSectionId[] = Object.keys(SETTINGS_SECTIONS).filter(
  (k): k is SettingsSectionId => k in SETTINGS_SECTIONS,
);

// -----------------------------------------------------------------------------
// actions + hook
// -----------------------------------------------------------------------------

/** Reset one section to its defaults (header button + `settings.reset.<id>`). */
export function resetSection(id: SettingsSectionId): void {
  const def = SETTINGS_SECTIONS[id];
  def.reset();
  consoleActions.log('info', `Settings → ${def.label} reset to defaults`);
}

/** True while the section differs from its defaults — subscribed to every
 *  store the section reads, so the header button updates live. */
export function useSectionDirty(id: SettingsSectionId): boolean {
  const def = SETTINGS_SECTIONS[id];
  const subscribe = useCallback(
    (cb: () => void) => {
      const offs = def.stores.map((s) => s.subscribe(cb));
      return () => {
        for (const off of offs) {
          off();
        }
      };
    },
    [def],
  );
  return useSyncExternalStore(subscribe, def.isDirty);
}
