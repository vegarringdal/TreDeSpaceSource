// Model-level cull skip (Settings → Culling → "Skip models outside view and
// clipping"): a CPU test per model, before the GPU cull passes, so a model
// whose whole box is off-screen or clipped away costs no cull threads at all.
// The GPU cull still tests every meshlet of the models that are kept.
import { boxInFrustum } from '../math/frustum';
import { clipCulledBox, type PreparedClip } from './clipCullBox';

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

/** True when a non-zero transform index sits in the first `words` words of a
 *  per-item state block ([flags, color, transform index] per item). */
export function hasTransformIndex(states: Uint32Array, words: number): boolean {
  for (let i = 2; i < words; i += 3) {
    if (states[i] !== 0) {
      return true;
    }
  }
  return false;
}

/**
 * True when nothing of the box `[minX, minY, minZ, maxX, maxY, maxZ]` can
 * reach the screen: it lies entirely outside the view (`vp`, column-major
 * view-projection), or every point of it is clipped away by the clip planes
 * and shapes (`clipCulledBox`; `clip` from `prepareClip`, null = no clipping). Conservative — it may keep a model a perfect
 * test would drop, never the reverse — so skipping a model this returns true
 * for never removes a visible pixel.
 */
export function boxSkippable(box: readonly number[], vp: Float32Array, clip: PreparedClip | null): boolean {
  if (box.length < 6 || !(box[0] <= box[3])) {
    return false; // no bounds (empty pack): leave it to the GPU
  }
  if (!boxInFrustum(vp, box)) {
    return true;
  }
  return clipCulledBox(clip, box);
}
