import { toast } from '@treDeSpaceUI/widgets';
import { qRotate } from '../../../lib/animation/interp';
import { alignNearestAxis } from '../../../lib/transform/axes';
import type { Quat, V3 } from '../../../lib/transform/types';
import { gizmoAxesNow, gizmoPivotSync } from '../../../state/animation/gizmoPivotSync';
import { playerState } from '../../../state/animation/player.state';
import { currentFrameWorld, NEED_OBJECT, transformActions } from '../../../state/transform/transform.actions';
import { selectionState } from '../../../state/viewer/selection.state';
import { viewerActions } from '../../../state/viewer/viewer.actions';
import { consoleActions } from '../console/console.actions';
import { ensurePanelOpen, togglePanelById } from '../ribbon-panels/panelToggle';
import { type RibbonSelectionTransformState, ribbonSelectionTransformState } from './ribbonSelectionTransform.state';

const log = (label: string) => consoleActions.log('info', `SelectionTransform → ${label}`);

// Move faces -> axis + direction (same convention as the clipping box:
// L/R = ±x, F/B = ∓y — front faces the default camera at -y — Bt/T = ±z), of
// the object's own axes in Local, of the model's in World.
const FACE: Record<string, { axis: 0 | 1 | 2; dir: 1 | -1 }> = {
  L: { axis: 0, dir: -1 },
  R: { axis: 0, dir: 1 },
  F: { axis: 1, dir: -1 },
  B: { axis: 1, dir: 1 },
  Bt: { axis: 2, dir: -1 },
  T: { axis: 2, dir: 1 },
};

// Named 90° reorientations: which axis (own in Local, model's in World) takes
// face A onto face B (right-handed rotations; front = -y, so top(+z) -> front
// is +90° about x).
export const ROTATIONS: Record<string, { axis: 0 | 1 | 2; dir: 1 | -1 }> = {
  topToFront: { axis: 0, dir: 1 },
  topToBack: { axis: 0, dir: -1 },
  topToLeft: { axis: 1, dir: -1 },
  topToRight: { axis: 1, dir: 1 },
  frontToRight: { axis: 2, dir: 1 },
  frontToLeft: { axis: 2, dir: -1 },
};

const UNIT_SCALE = { m: 1, cm: 0.01, mm: 0.001 } as const;

const QUARTER_TURN_DEG = 90;

const NO_TURN: Quat = [0, 0, 0, 1];

const UNIT_AXES: readonly V3[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

/** While animating the pivot here is the picked key's (gizmoPivotSync keeps
 *  the two in step); otherwise it is the current transform object's own —
 *  placing it writes that object's pivot, so the ribbon and the Transform
 *  Objects list never hold two different pivots. */
function isAnimating(): boolean {
  return playerState.get().status !== 'off';
}

/** Which way the ribbon's arrows and turns point: the current object's own
 *  axes in Local (the model's without an object; while animating the ribbon
 *  does not move objects). */
function frameAxes(): Quat {
  if (ribbonSelectionTransformState.get().space === 'world' || isAnimating()) {
    return NO_TURN;
  }
  return currentFrameWorld()?.axes ?? NO_TURN;
}

/** Axis `axis` of the ribbon's frame, as a world direction. */
function frameAxis(axis: 0 | 1 | 2): V3 {
  return qRotate(frameAxes(), UNIT_AXES[axis]);
}

/** Selection center from the cached bounds (fallback for pivot init). */
function boundsCenter(): [number, number, number] | null {
  const b = selectionState.get().bounds;
  return b ? [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2] : null;
}

// Selection changed -> custom pivot back to the selection center (native
// selection.rs does the same reset).
let lastSelKey = '';
selectionState.subscribe(() => {
  const s = selectionState.get();
  const key = `${s.actives.join(',')}|${s.activeGroup ?? ''}|${s.count}`;
  if (key === lastSelKey) {
    return;
  }
  lastSelKey = key;
  const st = ribbonSelectionTransformState.get();
  if (st.pivot || st.pivotSetting) {
    ribbonSelectionTransformState.set({ pivot: null, pivotAxes: null, pivotSetting: false, pivotAligning: false });
  }
});

export const ribbonSelectionTransformActions = {
  setUnit(unit: RibbonSelectionTransformState['unit']) {
    ribbonSelectionTransformState.set({ unit });
    log(`Unit → ${unit}`);
  },
  setStep: (step: number) => ribbonSelectionTransformState.set({ step }),
  stepBump(dir: 1 | -1) {
    const step = Math.max(0.01, +(ribbonSelectionTransformState.get().step + dir * 0.25).toFixed(2));
    ribbonSelectionTransformState.set({ step });
  },
  /** The "Auto disable" preference (default on): leaving the ribbon disarms
   *  every mode that reacts to viewport clicks. */
  setOffOnRibbonSwitch(on: boolean) {
    ribbonSelectionTransformState.set({ offOnRibbonSwitch: on });
    log(`Auto disable → ${on ? 'on' : 'off'}`);
  },
  toggleOffOnRibbonSwitch() {
    ribbonSelectionTransformActions.setOffOnRibbonSwitch(!ribbonSelectionTransformState.get().offOnRibbonSwitch);
  },
  /** App startup feeds every active-ribbon change here: leaving the Transform
   *  ribbon with something armed disarms it (when the preference is on).
   *  Arriving on it, or moving between other ribbons, does nothing. */
  ribbonChanged(prev: string | undefined, next: string | undefined) {
    if (prev === 'ribbonSelectionTransform' && next !== 'ribbonSelectionTransform') {
      ribbonSelectionTransformActions.disarmForSwitch();
    }
  },
  /** A layout slot was activated (App Layout ribbon / F-keys) — same rule. */
  layoutSwitched() {
    ribbonSelectionTransformActions.disarmForSwitch();
  },
  /** Gizmo off, pivot placement cancelled, move-to-click disarmed. A LOCKED
   *  pivot is a value rather than an armed mode, so it stays. */
  disarmForSwitch() {
    const s = ribbonSelectionTransformState.get();
    if (!s.offOnRibbonSwitch) {
      return;
    }
    if (s.gizmoMode === 'none' && !s.pivotSetting && !s.pivotFromItem && !s.pivotAligning && !s.moveToClickArmed) {
      return;
    }
    ribbonSelectionTransformState.set({
      gizmoMode: 'none',
      pivotSetting: false,
      pivotAxes: null,
      pivotFromItem: false,
      pivotAligning: false,
      moveToClickArmed: false,
    });
    log('Auto disable → disarmed on ribbon switch');
  },
  /** Toggle the viewport gizmo; clicking the active mode hides it. */
  setGizmoMode(mode: 'move' | 'rotate' | 'scale') {
    const cur = ribbonSelectionTransformState.get().gizmoMode;
    const gizmoMode = cur === mode ? 'none' : mode;
    ribbonSelectionTransformState.set({ gizmoMode });
    log(`Gizmo → ${gizmoMode}`);
  },
  /** Local: the gizmo, the arrows and the turns follow the object's own
   *  axes; World: the model's. */
  setSpace(space: RibbonSelectionTransformState['space']) {
    ribbonSelectionTransformState.set({ space });
    log(`Axes → ${space === 'local' ? "Local (the object's own)" : "World (the model's)"}`);
  },
  toggleSpace() {
    ribbonSelectionTransformActions.setSpace(ribbonSelectionTransformState.get().space === 'local' ? 'world' : 'local');
  },
  /** Move the current object one step in the face direction. */
  nudge(side: string) {
    const f = FACE[side];
    if (!f) {
      return;
    }
    const { step, unit } = ribbonSelectionTransformState.get();
    transformActions.nudge(frameAxis(f.axis), f.dir * step * UNIT_SCALE[unit]);
  },
  /** Even scale about the pivot: the selection's largest side grows or
   *  shrinks by one step (in the chosen unit). */
  scale(dir: 1 | -1) {
    const { step, unit, pivot } = ribbonSelectionTransformState.get();
    transformActions.scaleBy(dir * step * UNIT_SCALE[unit], pivot);
  },
  /** 90° reorientation about the locked pivot, else the object's own (keys
   *  of ROTATIONS). */
  rotate(name: string) {
    const r = ROTATIONS[name];
    if (!r) {
      return;
    }
    transformActions.rotate(frameAxis(r.axis), r.dir * QUARTER_TURN_DEG, ribbonSelectionTransformState.get().pivot);
  },
  // -----------------------------------------------------------------------------
  // custom pivot (native T6 pivot origin: set → drag arrows → lock)
  // -----------------------------------------------------------------------------
  /** Start placing the pivot: the arrows and the rings that turn its axes
   *  appear on the current object's pivot (while animating: on the pivot
   *  already here, else the selection center; the rings only with an
   *  animation object row current — they set that object's axes). */
  startSetPivot() {
    const st = ribbonSelectionTransformState.get();
    const animating = isAnimating();
    const frame = animating ? null : currentFrameWorld();
    const start = animating ? (st.pivot ?? boundsCenter() ?? [0, 0, 0]) : frame?.point;
    if (!start) {
      toast.info(NEED_OBJECT);
      return;
    }
    const axes = animating ? gizmoAxesNow() : (frame?.axes ?? null);
    ribbonSelectionTransformState.set({
      pivotSetting: true,
      pivot: [start[0], start[1], start[2]],
      pivotAxes: axes ? [...axes] : null,
    });
    log(
      axes
        ? 'Pivot placement — drag the arrows, turn the rings (or Align on a face / edge), then Lock'
        : 'Pivot placement — drag the arrows, then Lock',
    );
  },
  /** Keep the placed pivot. Outside animation it becomes the current
   *  object's pivot (its offset and axes in the list) and nothing is held
   *  here; while animating the point stays the key's (gizmoPivotSync) and the
   *  axes become the animation object's own. */
  lockPivot() {
    const { pivot: p, pivotAxes } = ribbonSelectionTransformState.get();
    const done = { pivotSetting: false, pivotFromItem: false, pivotAligning: false, pivotAxes: null };
    if (p && !isAnimating()) {
      const wrote = transformActions.setCurrentPivotWorld([p[0], p[1], p[2]], pivotAxes ?? undefined);
      ribbonSelectionTransformState.set({ ...done, pivot: null });
      log(wrote ? `Object pivot placed at (${p.map((v) => v.toFixed(2)).join(', ')})` : 'Pivot placement dropped');
      return;
    }
    if (pivotAxes) {
      gizmoPivotSync.lockAxes(pivotAxes);
    }
    ribbonSelectionTransformState.set(done);
    if (p) {
      log(`Pivot locked at (${p.map((v) => v.toFixed(2)).join(', ')})`);
    }
  },
  cancelPivot() {
    ribbonSelectionTransformState.set({
      pivotSetting: false,
      pivot: null,
      pivotAxes: null,
      pivotFromItem: false,
      pivotAligning: false,
    });
    log('Pivot placement cancelled');
  },
  /** Drop a hand-placed pivot: the current object's goes back on the side
   *  the list names, with the model's axes (while animating: the key's
   *  own). */
  resetPivot() {
    if (!isAnimating()) {
      transformActions.resetCurrentPivot();
    }
    ribbonSelectionTransformState.set({
      pivot: null,
      pivotAxes: null,
      pivotSetting: false,
      pivotFromItem: false,
      pivotAligning: false,
    });
    log('Pivot reset');
  },
  /** The pivot axes being placed, turned by a ring drag (world). */
  turnPivotAxes(axes: Quat) {
    ribbonSelectionTransformState.set({ pivotAxes: axes });
  },
  /** Placement-mode helper: while on, clicking a face lines the nearest
   *  pivot axis up with its normal, clicking an edge with its direction. */
  togglePivotAlign() {
    const on = !ribbonSelectionTransformState.get().pivotAligning;
    ribbonSelectionTransformState.set({ pivotAligning: on, ...(on ? { pivotFromItem: false } : {}) });
    log(`Align ${on ? 'on — click a face or an edge to line the nearest axis up with it' : 'off'}`);
  },
  /** Called from the viewport on a face / edge click while Align is on. */
  alignPivotTo(dir: V3, what: 'face' | 'edge') {
    const axes = ribbonSelectionTransformState.get().pivotAxes;
    if (!axes) {
      return;
    }
    ribbonSelectionTransformState.set({ pivotAxes: alignNearestAxis(axes, dir) });
    log(`Pivot axes lined up with the clicked ${what}`);
  },
  movePivot(p: [number, number, number]) {
    ribbonSelectionTransformState.set({ pivot: p });
  },
  /** Placement-mode helper: while on, clicking an item in the 3D view moves
   * the pivot to that item's center instead of dragging the arrows. The
   * click is consumed — the selection (and the pivot session) is untouched. */
  togglePivotFromItem() {
    const on = !ribbonSelectionTransformState.get().pivotFromItem;
    ribbonSelectionTransformState.set({ pivotFromItem: on, ...(on ? { pivotAligning: false } : {}) });
    log(`Item pivot ${on ? 'on — click an item to move the pivot to its center' : 'off'}`);
  },
  /** Called from the viewport on item click while the helper is active. */
  setPivotFromItem(center: [number, number, number]) {
    ribbonSelectionTransformState.set({ pivot: center });
    log(`Pivot → item center (${center.map((v) => v.toFixed(2)).join(', ')})`);
  },
  /** One-shot arm: the next viewport click moves the selection there. */
  toggleMoveToClick() {
    const armed = !ribbonSelectionTransformState.get().moveToClickArmed;
    ribbonSelectionTransformState.set({ moveToClickArmed: armed });
    log(armed ? 'Move to click armed — click a point in the 3D view' : 'Move to click cancelled');
  },
  /** Move the selection so its bounds BOTTOM center lands on `target`. */
  moveSelectionBottomTo(target: [number, number, number]) {
    ribbonSelectionTransformState.set({ moveToClickArmed: false });
    const b = selectionState.get().bounds;
    if (!b) {
      return;
    }
    const from: [number, number, number] = [
      (b.min[0] + b.max[0]) / 2,
      (b.min[1] + b.max[1]) / 2,
      b.min[2], // bottom face
    ];
    const g = new Float32Array([
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      0,
      0,
      0,
      1,
      0,
      target[0] - from[0],
      target[1] - from[1],
      target[2] - from[2],
      1,
    ]);
    void viewerActions.bakeSelectionTransform(g);
    log('Selection moved to clicked point (bottom aligned)');
  },
  undo: () => transformActions.undo(),
  redo: () => transformActions.redo(),
  /** The selection as a new transform object (what the ribbon then moves);
   *  the Transform Objects panel opens when it was closed, so the new row
   *  shows. */
  newObject: () =>
    void transformActions.newFromSelection().then((id) => {
      if (id) {
        ensurePanelOpen('transformObjects');
      }
    }),
  /** The current object back where the model has it. */
  resetSel: () => transformActions.resetCurrent(),
  resetAll: () => void transformActions.resetAll(),
  /** Show / hide the Transform Objects panel. */
  list() {
    togglePanelById('transformObjects');
  },
};
