// The clipping planes' shared move tool as the gizmo draws it (DESIGN.md ›
// Clipping planes › Plane tool): one origin where the enabled planes meet,
// a dotted arrow per plane whose Gizmo toggle is on, solid arrows along the
// directions no plane crosses — or, while a plane is in Rotate mode, that
// plane's rings.

import { freeDirections } from '../../../lib/math/clipPlaneTool';
import type { GizmoTargets } from '../../../lib/overlay/ClipGizmo';
import {
  planeAt,
  planeToolPoint,
  ribbonClippingPlaneActions,
} from '../ribbon-clipping-plane/ribbonClippingPlane.actions';
import { type PlaneAxis, ribbonClippingPlaneState } from '../ribbon-clipping-plane/ribbonClippingPlane.state';

const PLANE_AXES: readonly PlaneAxis[] = ['x', 'y', 'z'];
/** The planes' colours, as the ribbon's legend dots show them. */
const PLANE_COLORS: Record<PlaneAxis, string> = { x: '#ef4444', y: '#16a34a', z: '#3b82f6' };

/** The plane tool target, or null when no enabled plane has its Gizmo on. */
export function planeToolTarget(): GizmoTargets['planeTool'] {
  const s = ribbonClippingPlaneState.get();
  const enabled = PLANE_AXES.filter((a) => s[a].enabled);
  const shown = enabled.filter((a) => s[a].gizmo);
  if (shown.length === 0) {
    return null;
  }

  const turning = shown.find((a) => s[a].rotateMode);
  if (turning) {
    // rings on the turning plane's own point: its anchor after Rotate's
    // re-pivot, so the drag and the typed el/az turn about the same spot
    const at = planeAt(s[turning]);
    return {
      point: at.point,
      arrows: [],
      free: [],
      onSlide: () => {},
      rotating: {
        normal: at.normal,
        color: PLANE_COLORS[turning],
        onRotate: (el, az) => ribbonClippingPlaneActions.turnAbout(turning, el, az, at.point),
      },
    };
  }

  const point = planeToolPoint(s);
  if (!point) {
    return null;
  }
  return {
    point,
    arrows: shown.map((a) => ({
      normal: planeAt(s[a]).normal,
      color: PLANE_COLORS[a],
      onMove: (p) => ribbonClippingPlaneActions.movePlaneThrough(a, p),
    })),
    free: freeDirections(enabled.map((a) => planeAt(s[a]).normal)),
    onSlide: (p) => ribbonClippingPlaneActions.slideTool(p),
    rotating: null,
  };
}
