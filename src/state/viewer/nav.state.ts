import { createStore } from '@treDeSpaceUI/lib/createStore';
import { clampFovDeg, type FovAxis } from '../../lib/math/fov';
import { storageKey } from '../../lib/storageKeys';

/** Camera navigation settings — fly vs walk mode and per-mode speeds
 *  (units/second), with a separate speed while Shift is held, plus the
 *  camera's field of view (Settings → Camera). Persisted. */
export interface NavState {
  mode: 'orbit' | 'fly' | 'walk';
  flySpeed: number;
  flyShift: number;
  walkSpeed: number;
  walkShift: number;
  /** Mouse sensitivity multipliers (1 = native feel). */
  orbitSens: number;
  panSens: number;
  /** Flip the vertical of the left-button mouse drag (look/orbit). */
  mouseInvertY: boolean;
  /** Arrow-key pan sensitivity multiplier. */
  keyPanSens: number;
  /** When movement keys wake the camera out of orbit, enter walk instead of fly. */
  keysDefaultWalk: boolean;
  /** SpaceMouse: turn-rate multiplier (move speed follows the fly/walk speed). */
  spaceLookSens: number;
  /** SpaceMouse: fraction of full deflection ignored around rest. */
  spaceDeadzone: number;
  /** SpaceMouse: act on the most-deflected axis only. */
  spaceDominant: boolean;
  spaceInvertPitch: boolean;
  spaceInvertYaw: boolean;
  spaceInvertForward: boolean;
  /** SpaceMouse: show the centre crosshair (the buttons' aim point) while in use. */
  spaceCrosshair: boolean;
  /** SpaceMouse: seconds the crosshair stays after the device goes still, then fades. */
  spaceCrosshairHoldSec: number;
  /** Zooming in, the mouse wheel heads for the surface under the cursor
   *  instead of the pivot; zooming out backs straight off the pivot. */
  dollyToCursor: boolean;
  /** An orbit drag turns around the surface under the cursor where it starts. */
  orbitAroundCursor: boolean;
  /** Dolly to cursor acts only while Shift is held. */
  dollyNeedsShift: boolean;
  /** Orbit around cursor acts only while Shift is held. */
  orbitNeedsShift: boolean;
  /** Show a dot at the point the view turns or zooms around, while it does. */
  pivotMarker: boolean;
  /** Wheel: least metres one notch travels (the wheel never stalls near a surface). */
  wheelMinStep: number;
  /** Wheel: max speed toward / away from the scene, m/s (a spun wheel is capped). */
  wheelMaxIn: number;
  wheelMaxOut: number;
  /** Which angle `fovDeg` fixes; a horizontal FOV is converted to the
   *  camera's vertical one per viewport aspect (Settings → Camera). */
  fovAxis: FovAxis;
  /** Field of view in degrees on `fovAxis`. */
  fovDeg: number;
}

/** The nav keys Settings → Camera owns — its own section reset; the
 *  Navigation section's reset leaves them alone. */
export const CAMERA_NAV_KEYS = ['fovAxis', 'fovDeg'] as const satisfies readonly (keyof NavState)[];

/** Nav fields the number-input +/- hotkeys can step. */
export type NavStepField =
  | 'flySpeed'
  | 'flyShift'
  | 'walkSpeed'
  | 'walkShift'
  | 'orbitSens'
  | 'panSens'
  | 'keyPanSens'
  | 'wheelMinStep'
  | 'wheelMaxIn'
  | 'wheelMaxOut';

export const NAV_DEFAULTS: NavState = {
  mode: 'fly',
  flySpeed: 6,
  flyShift: 18,
  walkSpeed: 4,
  walkShift: 10,
  orbitSens: 1,
  panSens: 3.5,
  mouseInvertY: false,
  keyPanSens: 0.3,
  keysDefaultWalk: false,
  spaceLookSens: 1,
  spaceDeadzone: 0.1,
  spaceDominant: false,
  spaceInvertPitch: false,
  spaceInvertYaw: false,
  spaceInvertForward: true,
  spaceCrosshair: true,
  spaceCrosshairHoldSec: 2.5,
  dollyToCursor: false,
  orbitAroundCursor: false,
  dollyNeedsShift: false,
  orbitNeedsShift: false,
  pivotMarker: false,
  wheelMinStep: 0.2,
  wheelMaxIn: 150,
  wheelMaxOut: 100,
  fovAxis: 'vertical',
  fovDeg: 55,
};

/** Lowest value a +/- hotkey may step a field down to. */
const STEP_MIN: Readonly<Record<NavStepField, number>> = {
  flySpeed: 0.5,
  flyShift: 0.5,
  walkSpeed: 0.5,
  walkShift: 0.5,
  orbitSens: 0.1,
  panSens: 0.1,
  keyPanSens: 0.1,
  wheelMinStep: 0.01,
  wheelMaxIn: 1,
  wheelMaxOut: 1,
};
const DEFAULTS = NAV_DEFAULTS;
const KEY = storageKey('nav');

function load(): NavState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<NavState>) };
    }
  } catch {
    // defaults
  }
  return DEFAULTS;
}

export const navState = createStore<NavState>(load());

navState.subscribe(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify(navState.get()));
  } catch {
    // storage unavailable — non-fatal
  }
});

export const navActions = {
  reset: () => navState.set(DEFAULTS),
  update: (patch: Partial<NavState>) => navState.set(patch),
  setMode: (mode: NavState['mode']) => navState.set({ mode }),
  toggleMode: () => navState.set((s) => ({ mode: s.mode === 'fly' ? 'walk' : 'fly' })),
  /** WASD/QE pressed while in orbit → hop into fly (or walk, per setting). */
  keysActivate: () => navState.set((s) => (s.mode === 'orbit' ? { mode: s.keysDefaultWalk ? 'walk' : 'fly' } : s)),
  /** SpaceMouse moved while in orbit → fly (the SpaceMouse steers the eye; walk is kept). */
  spaceActivate: () => {
    if (navState.get().mode === 'orbit') {
      navState.set({ mode: 'fly' });
    }
  },
  /** Orbit-style input (alt+click, wheel dolly, space+click) → back to orbit. */
  orbitActivate: () => navState.set((s) => (s.mode === 'orbit' ? s : { mode: 'orbit' })),
  /** Clamp-bump a numeric field (drives the number-input +/- hotkeys), down
   *  to the field's STEP_MIN. */
  /** Step the field of view by `delta` degrees, within the accepted range. */
  bumpFov: (delta: number) => navState.set((s) => ({ fovDeg: clampFovDeg(+(s.fovDeg + delta).toFixed(2)) })),
  bump: (field: NavStepField, delta: number) =>
    navState.set((s) => {
      const patch: Partial<NavState> = {};
      patch[field] = Math.max(STEP_MIN[field], +(s[field] + delta).toFixed(2));
      return patch;
    }),
};
