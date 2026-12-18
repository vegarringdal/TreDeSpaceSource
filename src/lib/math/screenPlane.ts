// Screen pixel → world point on a camera-facing plane: how a 2D drag (or a
// screen-space layout) becomes a world-space displacement.
import type { V3 } from './quat';

export type Ray = Readonly<{ origin: V3; dir: V3 }>;

/** World-space sight line through a viewport CSS pixel (Renderer.screenRay). */
export type RayAt = (cssX: number, cssY: number) => Ray | null;

/** Ray/plane intersection point (plane through `o` with normal `n`); null
 *  when the ray runs parallel to the plane or the plane lies behind it. */
export function rayPlane(ro: V3, rd: V3, o: V3, n: V3): V3 | null {
  const denom = rd[0] * n[0] + rd[1] * n[1] + rd[2] * n[2];
  if (Math.abs(denom) < 1e-6) {
    return null;
  }
  const t = ((o[0] - ro[0]) * n[0] + (o[1] - ro[1]) * n[1] + (o[2] - ro[2]) * n[2]) / denom;
  if (t < 0) {
    return null;
  }

  return [ro[0] + rd[0] * t, ro[1] + rd[1] * t, ro[2] + rd[2] * t];
}

/** The world point under viewport pixel (x, y) on the plane through
 *  `through` that faces the camera — parallel to the screen, so moving along
 *  it never changes the point's depth. The view direction is the sight line
 *  through the viewport centre (`w × h` CSS px), exact for perspective and
 *  ortho alike. */
export function screenToPlane(rayAt: RayAt, w: number, h: number, x: number, y: number, through: V3): V3 | null {
  const forward = rayAt(w / 2, h / 2);
  const ray = rayAt(x, y);
  if (!forward || !ray) {
    return null;
  }

  return rayPlane(ray.origin, ray.dir, through, forward.dir);
}

/** a + b */
export function addV3(a: readonly number[], b: readonly number[]): V3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/** a − b */
export function subV3(a: readonly number[], b: readonly number[]): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
