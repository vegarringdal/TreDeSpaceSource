import { planeWorld, sceneCenterOf, sph } from '../../../lib/math/clipPlane';
import { type PlaneAt, planesMeet, projectOntoPlane } from '../../../lib/math/clipPlaneTool';
import type { V3 } from '../../../lib/math/quat';
import { getRenderer } from '../../../state/viewer/viewer.actions';
import { consoleActions } from '../console/console.actions';
import {
  defaultClippingPlanes,
  type PlaneAxis,
  type PlaneState,
  ribbonClippingPlaneState,
} from './ribbonClippingPlane.state';

const log = (label: string) => consoleActions.log('info', `ClippingPlane → ${label}`);

const patch = (axis: PlaneAxis, p: Partial<PlaneState>) =>
  ribbonClippingPlaneState.set({ [axis]: { ...ribbonClippingPlaneState.get()[axis], ...p } });

const lastClick = (): [number, number, number] | null => getRenderer()?.lastClickWorld ?? null;

const AXIS_INDEX: Record<PlaneAxis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };
const PLANE_AXES: readonly PlaneAxis[] = ['x', 'y', 'z'];
/** Below this the plane's normal has no component along its own axis. */
const AXIS_EPS = 1e-6;

/** What − / + (and their hotkeys) add to the position step (m). */
export const POSITION_STEP_BUMP = 0.1;
/** Smallest position step — typed, below what − / + reach in one go (1 mm). */
export const MIN_POSITION_STEP = 0.001;
/** Decimals the position and its step keep: enough for a 1 mm step. */
export const POSITION_DECIMALS = 3;

/** Centre of the scene box — the anchor of a plane that has none (the same
 *  fallback clipPack uses). */
function sceneCenter(): V3 {
  const b = getRenderer()?.sceneBounds;
  return b ? sceneCenterOf(b) : [0, 0, 0];
}

/** The plane's reference point — its anchor, else the scene center. */
function planeBase(pl: PlaneState): V3 {
  return pl.anchor ?? sceneCenter();
}

/** The plane as a point + its unit (un-flipped) normal. */
export function planeAt(pl: PlaneState): PlaneAt {
  const w = planeWorld(pl, sceneCenter());
  return { point: w.point, normal: w.n0 };
}

/** Where the enabled planes meet — the shared plane tool's origin (see
 *  lib/math/clipPlaneTool); null while no plane is on. */
export function planeToolPoint(s = ribbonClippingPlaneState.get()): V3 | null {
  return planesMeet(PLANE_AXES.filter((a) => s[a].enabled).map((a) => planeAt(s[a])));
}

/** World coordinate of the plane's point along its own axis — the absolute
 *  position the ribbon shows and lets the user type, as opposed to the offset
 *  from the anchor the state stores (point = anchor + normal × position). */
export function planeAxisPosition(axis: PlaneAxis, pl: PlaneState = ribbonClippingPlaneState.get()[axis]): number {
  const i = AXIS_INDEX[axis];
  return planeBase(pl)[i] + sph(pl.el, pl.az)[i] * pl.position;
}

export const ribbonClippingPlaneActions = {
  toggleEnabled(axis: PlaneAxis) {
    const on = !ribbonClippingPlaneState.get()[axis].enabled;
    // enabling starts the plane at the last clicked point (native behavior);
    // the click point is also the rotation pivot
    patch(axis, on ? { enabled: on, anchor: lastClick(), position: 0 } : { enabled: on });
    log(`${axis.toUpperCase()} plane ${on ? 'enabled' : 'disabled'}`);
  },
  toggleHelper(axis: PlaneAxis) {
    const on = !ribbonClippingPlaneState.get()[axis].helper;
    patch(axis, { helper: on });
    log(`${axis.toUpperCase()} helper ${on ? 'on' : 'off'}`);
  },
  /** Show / hide the plane's viewport transform tool (independent of the helper). */
  toggleGizmo(axis: PlaneAxis) {
    const on = !ribbonClippingPlaneState.get()[axis].gizmo;
    patch(axis, { gizmo: on });
    log(`${axis.toUpperCase()} gizmo ${on ? 'on' : 'off'}`);
  },
  center(axis: PlaneAxis) {
    // bring the plane to the last click (falls back to the scene center)
    patch(axis, { anchor: lastClick(), position: 0 });
    log(`${axis.toUpperCase()} centred on last click`);
  },
  setPosition: (axis: PlaneAxis, position: number) => patch(axis, { position }),
  /** Type an absolute coordinate: the offset that puts the plane's point there
   *  along its axis (what the ribbon shows — see planeAxisPosition). A plane
   *  rotated parallel to its axis has no such coordinate; the value is then
   *  the plain offset. */
  setAxisPosition(axis: PlaneAxis, value: number) {
    const pl = ribbonClippingPlaneState.get()[axis];
    const i = AXIS_INDEX[axis];
    const n = sph(pl.el, pl.az)[i];
    patch(axis, { position: Math.abs(n) < AXIS_EPS ? value : (value - planeBase(pl)[i]) / n });
  },
  /** Bump a numeric plane field by ±delta (drives the number-input +/- hotkeys).
   *  A position step moves the plane's axis coordinate by exactly one step. */
  bump(axis: PlaneAxis, field: 'position' | 'step' | 'el' | 'az', delta: number) {
    const cur = ribbonClippingPlaneState.get()[axis];
    if (field === 'position') {
      ribbonClippingPlaneActions.setAxisPosition(
        axis,
        +(planeAxisPosition(axis, cur) + delta * cur.step).toFixed(POSITION_DECIMALS),
      );
      return;
    }
    const step = field === 'step' ? POSITION_STEP_BUMP : 5;
    const next = +(cur[field] + delta * step).toFixed(POSITION_DECIMALS);
    patch(axis, { [field]: field === 'step' ? Math.max(MIN_POSITION_STEP, next) : next });
  },
  setStep: (axis: PlaneAxis, step: number) => patch(axis, { step }),
  flip(axis: PlaneAxis) {
    patch(axis, { flipped: !ribbonClippingPlaneState.get()[axis].flipped });
    log(`${axis.toUpperCase()} flipped`);
  },
  /** Rotate: one plane at a time — turning it on for this plane turns it off
   * for the others, and clicking the plane already rotating turns it off. It
   * unlocks the el/az inputs and swaps the plane tool's arrows for this
   * plane's rings. An enabled plane is re-pivoted on the tool's point (it
   * lies on the plane, so the cut stays) so it turns about where the tool is. */
  rotate(axis: PlaneAxis) {
    const s = ribbonClippingPlaneState.get();
    if (s[axis].rotateMode) {
      patch(axis, { rotateMode: false });
      return;
    }
    const point = s[axis].enabled ? planeToolPoint(s) : null;
    const pivot = point ? projectOntoPlane(point, planeAt(s[axis])) : null;
    ribbonClippingPlaneState.set({
      x: { ...s.x, rotateMode: false },
      y: { ...s.y, rotateMode: false },
      z: { ...s.z, rotateMode: false },
      [axis]: { ...s[axis], rotateMode: true, ...(pivot ? { anchor: pivot, position: 0 } : {}) },
    });
  },
  /** A ring drag: the new angles, turning about `pivot` (a point on the
   *  plane, which becomes its anchor so the typed el/az turn about it too). */
  turnAbout(axis: PlaneAxis, el: number, az: number, pivot: V3) {
    patch(axis, { el, az, anchor: [...pivot], position: 0 });
  },
  /** A dotted-arrow drag: move the plane along its normal so it passes
   *  through `point` (only its cut moves). */
  movePlaneThrough(axis: PlaneAxis, point: V3) {
    const pl = ribbonClippingPlaneState.get()[axis];
    const base = planeBase(pl);
    const n = sph(pl.el, pl.az);
    patch(axis, { position: n[0] * (point[0] - base[0]) + n[1] * (point[1] - base[1]) + n[2] * (point[2] - base[2]) });
  },
  /** A solid-arrow drag: every enabled plane's anchor slides to the spot on
   *  it nearest `point`, so the tool, the helper squares and the rotation
   *  pivot move while no cut does. */
  slideTool(point: V3) {
    const s = ribbonClippingPlaneState.get();
    const next = { ...s };
    for (const a of PLANE_AXES) {
      if (!s[a].enabled) {
        continue;
      }
      const at = planeAt(s[a]);
      const onPlane = projectOntoPlane(point, at);
      const n = at.normal;
      const p = s[a].position;
      next[a] = { ...s[a], anchor: [onPlane[0] - n[0] * p, onPlane[1] - n[1] * p, onPlane[2] - n[2] * p] };
    }
    ribbonClippingPlaneState.set(next);
  },
  setEl: (axis: PlaneAxis, el: number) => patch(axis, { el }),
  setAz: (axis: PlaneAxis, az: number) => patch(axis, { az }),
  resetAll() {
    ribbonClippingPlaneState.set(defaultClippingPlanes());
    log('Reset all planes');
  },
};
