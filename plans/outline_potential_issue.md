# Hidden selection outline — possible GPU hang on large selections (OPEN, not confirmed)

> **Status: suspected, not reproduced.** Noted 2026-12-03 on branch `fix/fps`
> after a GPU hang report from one PC. Nothing is changed yet: the plan is
> to test first and pick a fix below only if this turns out to be the cause.

## Suspicion

The hidden (occluded) part of the selection outline is the one path that
draws meshlets **without the per-frame meshlet cap**. With a large selection
and the camera at rest, one frame can ask the GPU to draw every in-view
meshlet of the selection — including everything behind other geometry — in
a single depth pass. On a weak GPU that may run past the driver's timeout
(about 2 s on Windows), which shows up as a GPU hang / lost device.

## How the pieces fit today

- **The cap.** Settings → Culling → *Meshlets per frame* (`newMeshletCap`,
  default 175 000) limits how many meshlets cull pass 2 may *newly* draw in
  one frame. The ones it turns away are marked `VIS_IN_VIEW` ("in view, not
  drawn yet") and arrive over the next frames
  (`src/lib/render/shaders/cull.ts`, `CULL2_BODY`). This is what keeps a mass
  unhide from hanging the GPU.
- **The outline list.** `OutlinePass.encode` (`src/lib/render/outlinePass.ts`)
  runs a compute pass over every meshlet of every live model and emits the
  outlined items' meshlets into the model's outline list, then replays that
  list depth-only into the outline mask. Which meshlets it takes depends on
  `use_vis`:
  - `LIST_DRAWN` (1): only meshlets the scene drew (`VIS_DRAWN`). Bounded by
    what the scene draws, so it is safe.
  - `LIST_IN_VIEW` (2): drawn **and** `VIS_IN_VIEW` — every occluded meshlet
    of the selection, plus everything the cap deferred. **Not capped.**
- **When `LIST_IN_VIEW` is used.** With *Hidden when still* on (the default,
  `outlineHiddenWhenStill`), the list uses `LIST_DRAWN` while the camera moves
  and switches to `LIST_IN_VIEW` 150 ms after it stops
  (`OUTLINE_HIDDEN_STILL_MS`, `renderer.ts`). With it off, `LIST_IN_VIEW` is
  used on every frame.
- **Not a one-off.** The mask is re-drawn on every TAA accumulation frame
  until the picture converges, so the heavy frame repeats, it does not happen
  once.
- **What helps already.** The pixel cut applies (a meshlet below the cut size
  is not counted as in view), and hover outlines only one item.

### Rough size

On the 1028-model test scene (5.8 M meshlets, ~45 triangles each),
"select all" or a big hierarchy node can put hundreds of thousands to
millions of meshlets in the hidden list — tens of millions of triangles in one
pass, against a scene pass that normally draws ~190 000 meshlets.

## How to test whether this is the cause

On the PC that hung, with the same model:

1. Select what was selected when it hung (or a big hierarchy node / select
   all), let the camera stop. Does it hang or stutter badly after ~150 ms?
2. Same selection with the selection outline turned off. If the hang goes
   away, the outline is the cause. (There is no switch for the hidden part
   alone today.)
3. Same selection, camera kept moving: the outline then uses `LIST_DRAWN`; if
   that is fine and stopping is not, it points at the hidden part.
4. Turn on Settings → Stats → GPU timings and compare the outline's time
   (`outline` row) with a small and a large selection.

## Possible fixes (if it is a real problem)

### 1. All-or-nothing cap on the hidden part (preferred)

- In the same command buffer, a small compute pass first counts the outlined
  `VIS_IN_VIEW` meshlets (atomic counter), then the list pass emits the
  hidden ones only when the count is at or below a limit. Drawn meshlets are
  always emitted.
- Over the limit, that view shows the visible outline only. The picture is
  deterministic: a partial hidden outline would flicker between frames,
  because which threads win an atomic budget is not fixed.
- New setting, e.g. Settings → Outline → *Hidden outline limit*, default
  175 000 (the same as *Meshlets per frame*); 0 = no limit. On by default,
  since it is a safety guard, not a speed option.
- A stats row (or a note in the outline section) saying the hidden part was
  dropped for this view, so it is not mistaken for a bug.
- Cost: one extra early-out dispatch over the meshlets while something is
  selected; one atomic per hidden candidate.

### 2. Capped atomic budget (partial hidden outline)

- Like the cull's `emit_new`: emit hidden meshlets until a per-frame budget
  is used up. Simpler (one pass) but the hidden outline would be incomplete
  and could flicker, as above. Only worth it if (1) proves too costly.

### 3. A switch for the hidden part

- Settings → Outline → *Show hidden part* (on by default). Gives users on
  weak GPUs an escape hatch and makes the test above easier. Cheap, and
  useful together with (1).

### 4. Draw the hidden part only once per rest

- Build the hidden mask once when the camera stops and reuse it for the
  accumulation frames instead of re-drawing it each frame (the jitter would
  then not apply to the hidden part, so its edge would not anti-alias the
  same way). Lowers the repeated cost, not the first heavy frame — a
  companion to (1), not a fix on its own.

### 5. Skip models the cull skip set aside (independent, cheap)

- The outline list dispatches over every meshlet of every live model, like
  the cull did before *Skip models outside view and clipping*. With that
  option on, the list could use the same culled model list; the skipped
  models' visibility words are already cleared, so they emit nothing anyway.
  Saves a full-scene dispatch per frame while something is selected. Not a
  hang fix, just cost.

## Files involved

- `src/lib/render/outlinePass.ts` — list build (`use_vis`), mask replay.
- `src/lib/render/shaders/cull.ts` — `outlineListWgsl`, `VIS_DRAWN` /
  `VIS_IN_VIEW`, the pass-2 budget (`emit_new`).
- `src/lib/render/renderer.ts` — `OUTLINE_HIDDEN_STILL_MS`, where
  `showHidden` is decided and the outline is encoded.
- `src/state/viewer/viewer.state.ts` — `outlineHiddenWhenStill`,
  `newMeshletCap`.
