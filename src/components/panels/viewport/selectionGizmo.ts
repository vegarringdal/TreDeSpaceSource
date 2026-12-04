// The Transform ribbon's selection gizmo mapped onto the gizmo overlay's
// `sel` target, plus the display-only axes the Transform Objects list shows.
// In Local the gizmo follows the current object's own axes (its turn and its
// pivot axes), in World the model's; pivot placement shows the pivot axes
// being placed. Drags preview via model_global and bake on release.

import { m4TransformPoint, qMul, qNormalize, rotationOf } from '../../../lib/animation/interp';
import type { GizmoTargets } from '../../../lib/overlay/ClipGizmo';
import type { Quat, V3 } from '../../../lib/transform/types';
import { animationUiState } from '../../../state/animation/animationUi.state';
import { gizmoAxesNow } from '../../../state/animation/gizmoPivotSync';
import { playerState } from '../../../state/animation/player.state';
import { currentFrameWorld, shownAxesWorld } from '../../../state/transform/transform.actions';
import { transformState } from '../../../state/transform/transform.state';
import { selectionState } from '../../../state/viewer/selection.state';
import { gizmoCommitIntercepted, viewerActions } from '../../../state/viewer/viewer.actions';
import { ribbonSelectionTransformActions } from '../ribbon-selection-transform/ribbonSelectionTransform.actions';
import { ribbonSelectionTransformState } from '../ribbon-selection-transform/ribbonSelectionTransform.state';

// -----------------------------------------------------------------------------
// types + constants
// -----------------------------------------------------------------------------

export interface SelectionGizmo {
  /** The `sel` target; `isDragging` = a gizmo handle drag is in progress. */
  target(isDragging: boolean): GizmoTargets['sel'];
  /** The axes the Transform Objects list shows (none while animating). */
  shownAxes(): GizmoTargets['axes'];
}

const NO_TURN: Quat = [0, 0, 0, 1];

// -----------------------------------------------------------------------------
// helpers
// -----------------------------------------------------------------------------

/** The gizmo moves something only when the selection is an object: while
 *  animating an animation object owning selected items (a drag poses it),
 *  else the current transform object. */
function selectionMovable(): boolean {
  return gizmoCommitIntercepted()
    ? animationUiState.get().objectSelection.length > 0
    : transformState.get().currentId !== null;
}

function boundsCenter(min: readonly number[], max: readonly number[]): V3 {
  return [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
}

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

/** The selection gizmo with its drag bookkeeping: the live preview matrix
 *  (the gizmo rides along) and the pivot / frame frozen at drag start. */
export function createSelectionGizmo(): SelectionGizmo {
  let liveMatrix: Float32Array | null = null;
  let pivotDragBase: V3 = [0, 0, 0];
  let selCenterBase: V3 = [0, 0, 0];
  let selAxesBase: Quat = NO_TURN;

  /** Pivot placement: the same arrows move the PIVOT instead of the
   *  geometry; outside animation rings turn the pivot axes. */
  const pivotTarget = (pivot: V3, axes: Quat | null, isDragging: boolean): GizmoTargets['sel'] => {
    if (!isDragging) {
      pivotDragBase = [...pivot];
    }
    return {
      mode: 'pivot',
      center: [...pivot],
      rotation: axes ?? NO_TURN,
      // g is a pure translation relative to drag start; the gizmo captured
      // `center` at pointerdown so base+g is the new pivot
      onDrag: (g) =>
        ribbonSelectionTransformActions.movePivot([
          pivotDragBase[0] + g[12],
          pivotDragBase[1] + g[13],
          pivotDragBase[2] + g[14],
        ]),
      // nothing to bake — the base re-syncs to the pivot once the drag ends
      onCommit: () => {},
      ...(axes ? { onTurnAxes: (q: Quat) => ribbonSelectionTransformActions.turnPivotAxes(q) } : {}),
    };
  };

  /** Where the gizmo rests: the locked pivot (rotate / scale), else the
   *  current transform object's own pivot, else the selection center; its
   *  axes in Local the transform object's own — or, while animating, the
   *  authored animation object's as posed now. Frozen while a drag is
   *  previewed or being committed — the object's pose lands a moment before
   *  the preview is dropped. */
  const restFrame = (min: readonly number[], max: readonly number[]) => {
    const tr = ribbonSelectionTransformState.get();
    const animating = gizmoCommitIntercepted();
    const frame = animating ? null : currentFrameWorld();
    selCenterBase =
      tr.pivot && tr.gizmoMode !== 'move' ? [...tr.pivot] : frame ? [...frame.point] : boundsCenter(min, max);
    const axes = animating ? gizmoAxesNow() : (frame?.axes ?? null);
    selAxesBase = tr.space === 'local' && axes ? [...axes] : NO_TURN;
  };

  const target = (isDragging: boolean): GizmoTargets['sel'] => {
    const tr = ribbonSelectionTransformState.get();
    if (tr.pivotSetting && tr.pivot) {
      return pivotTarget(tr.pivot, tr.pivotAxes, isDragging);
    }
    const selSt = selectionState.get();
    if (tr.gizmoMode === 'none' || selSt.count === 0 || !selSt.bounds || !selectionMovable()) {
      return null;
    }
    if (!liveMatrix) {
      restFrame(selSt.bounds.min, selSt.bounds.max);
    }
    let center: V3 = [...selCenterBase];
    let rotation: Quat = selAxesBase;
    // live drag: the gizmo rides along with the previewed group transform
    // (its axes turn with a rotate drag; a scale drag stretches, not turns)
    if (liveMatrix) {
      center = m4TransformPoint(liveMatrix, center);
      if (tr.gizmoMode === 'rotate') {
        rotation = qNormalize(qMul(rotationOf(liveMatrix), selAxesBase));
      }
    }
    return {
      mode: tr.gizmoMode,
      center,
      rotation,
      onDrag: (g) => {
        liveMatrix = g;
        viewerActions.liveSelectionTransform(g);
      },
      onCommit: (g) =>
        void viewerActions.bakeSelectionTransform(g).then(() => {
          liveMatrix = null; // bounds are refreshed; drop the preview offset
        }),
    };
  };

  const shownAxes = (): GizmoTargets['axes'] => {
    if (playerState.get().status !== 'off') {
      return [];
    }
    const currentId = transformState.get().currentId;
    const live = liveMatrix;
    const turnsLive = ribbonSelectionTransformState.get().gizmoMode === 'rotate';
    return shownAxesWorld().map((f) => {
      if (!live || f.id !== currentId) {
        return { center: f.point, rotation: f.axes };
      }
      return {
        center: m4TransformPoint(live, f.point),
        rotation: turnsLive ? qNormalize(qMul(rotationOf(live), f.axes)) : f.axes,
      };
    });
  };

  return { target, shownAxes };
}
