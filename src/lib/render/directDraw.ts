// -----------------------------------------------------------------------------
// "Avoid indirect draws" (Settings → Culling): the vertex-pull path without a
// single GPU-written draw or dispatch argument, for drivers that hang on them
// (DESIGN.md "Direct draws"). The CPU supplies every instance count, from what
// it read back of the LAST frame. Pure bookkeeping — no GPU calls — so the
// rules that keep the picture complete are unit-tested.
// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

/** Instances a model's lists are drawn with: upper bounds of what the cull
 *  wrote, the slots past the real count holding LIST_PAD. */
export type DirectCounts = Readonly<{ opaque: number; transparent: number }>;

/** A run of one model's opaque list. */
export type DirectRange = Readonly<{ model: number; first: number; count: number }>;

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

/** List entry that draws nothing: the vertex shader collapses it. */
export const LIST_PAD = 0xffffffff;

/** Threads per workgroup of the pad pass (shaders/cull.ts padListWgsl). */
export const PAD_WORKGROUP = 256;

/** Vertices per meshlet instance on the vertex-pull path (124 triangles). */
export const VERTICES_PER_MESHLET = 372;

/** Meshlets drawn per submit. The driver watchdog resets the GPU when one
 *  submit runs for about two seconds; this keeps a heavy view far from it. */
export const MESHLETS_PER_SUBMIT = 100_000;

/** Nothing to draw: a model that is new to the mode, or was not culled. */
export const NO_DIRECT: DirectCounts = { opaque: 0, transparent: 0 };

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

/**
 * Upper bound of the meshlets pass 1 can emit next frame. Pass 1 replays only
 * meshlets marked drawn, and a meshlet is marked drawn only when one of this
 * frame's passes emitted it, so the sum of the three counts covers them all.
 * Clamped to the model: a count is never trusted beyond what can exist.
 */
export function visibleBound(pass1: number, pass2: number, transparent: number, meshletCount: number): number {
  return Math.min(pass1 + pass2 + transparent, meshletCount);
}

/**
 * Has every meshlet found visible also been DRAWN? Pass 2 only finds them in
 * this mode; the next frame's pass 1 draws them. So a scene change takes two
 * frames, and so does the frame after one whose new-meshlet cap turned some
 * away (that frame finds the rest, the one after draws them).
 *
 * `frame` is the number of the last encoded frame, `keyChangeFrame` the
 * number BEFORE the frame that first saw the current scene, `cappedFrame` the
 * last frame that hit the cap.
 */
export function isFilled(frame: number, keyChangeFrame: number, cappedFrame: number): boolean {
  return frame >= keyChangeFrame + 2 && frame >= cappedFrame + 2;
}

/** Split the models' opaque counts into submits of at most `budget` meshlets,
 *  in order; a model larger than what is left continues in the next one. */
export function planSubmits(counts: readonly number[], budget: number): DirectRange[][] {
  const out: DirectRange[][] = [[]];
  let room = budget;
  counts.forEach((total, model) => {
    for (let first = 0; first < total; ) {
      if (room === 0) {
        out.push([]);
        room = budget;
      }
      const count = Math.min(total - first, room);
      out[out.length - 1].push({ model, first, count });
      first += count;
      room -= count;
    }
  });
  return out;
}
