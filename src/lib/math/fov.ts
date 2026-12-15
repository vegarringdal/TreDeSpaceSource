// Field-of-view conversions between the horizontal and vertical angle of a
// perspective camera. The renderer always works in vertical FOV (fovY); a
// horizontal setting is converted per viewport aspect, so it stays the same
// angle when the panel is resized.

/** Which angle a FOV setting fixes: the vertical one (the camera's native
 *  fovY) or the horizontal one (what lens / camera datasheets usually give). */
export type FovAxis = 'vertical' | 'horizontal';

/** Narrowest FOV the setting accepts, degrees. */
export const FOV_MIN_DEG = 1;
/** Widest FOV the setting accepts, degrees — a perspective projection
 *  degenerates as either angle approaches 180°. */
export const FOV_MAX_DEG = 170;

const DEG = Math.PI / 180;

/** Clamp a FOV in degrees to the accepted range (non-finite = the minimum). */
export function clampFovDeg(deg: number): number {
  if (!Number.isFinite(deg)) {
    return FOV_MIN_DEG;
  }

  return Math.min(FOV_MAX_DEG, Math.max(FOV_MIN_DEG, deg));
}

/** Vertical FOV (degrees) of a camera whose horizontal FOV is `hDeg` at
 *  width / height `aspect`: both half-angle tangents share one focal length. */
export function verticalFovFromHorizontal(hDeg: number, aspect: number): number {
  return (2 * Math.atan(Math.tan((hDeg * DEG) / 2) / aspect)) / DEG;
}

/** Horizontal FOV (degrees) of a camera whose vertical FOV is `vDeg` at
 *  width / height `aspect` — the inverse of {@link verticalFovFromHorizontal}. */
export function horizontalFovFromVertical(vDeg: number, aspect: number): number {
  return (2 * Math.atan(Math.tan((vDeg * DEG) / 2) * aspect)) / DEG;
}

/** The camera's vertical FOV in RADIANS for a FOV setting at the given
 *  aspect. The setting is clamped first, and so is the converted angle: a
 *  wide horizontal FOV in a tall viewport could otherwise ask for ≥180°. */
export function fovYRadians(axis: FovAxis, deg: number, aspect: number): number {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const set = clampFovDeg(deg);
  const vDeg = axis === 'horizontal' ? verticalFovFromHorizontal(set, safeAspect) : set;

  return clampFovDeg(vDeg) * DEG;
}

/** The angle on the OTHER axis (degrees) for a FOV setting at the given
 *  aspect — the Settings readout ("= 31.6° vertical at this viewport"). */
export function otherAxisFovDeg(axis: FovAxis, deg: number, aspect: number): number {
  const vDeg = fovYRadians(axis, deg, aspect) / DEG;

  return axis === 'horizontal' ? vDeg : horizontalFovFromVertical(vDeg, aspect);
}
