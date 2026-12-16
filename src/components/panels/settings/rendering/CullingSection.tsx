import { Checkbox, NumberInput } from '@treDeSpaceUI/widgets';
import { viewerActions } from '../../../../state/viewer/viewer.actions';
import { useViewer } from '../../../../state/viewer/viewer.state';
import { SettingsSection } from '../SettingsSection';
import { TransparencySection } from './TransparencySection';

/** The "New per frame" field reads in thousands; the setting itself counts meshlets. */
const MESHLETS_PER_K = 1000;

/** Rendering → Transparency, Culling and Picking. */
export function CullingSection() {
  const v = useViewer();
  const act = viewerActions;

  return (
    <>
      <TransparencySection />

      <SettingsSection
        id="culling"
        title="Culling"
        info={
          <>
            GPU-side culling and frame pacing. The FPS limit caps the render loop (a frame never starts before the
            previous one has finished on the GPU, so a slow GPU runs below it); Two frames in flight lets the next frame
            start while the GPU finishes the last one — smoother when the GPU is the limit, at one frame more latency
            and more GPU load; Skip models outside view and clipping tests each model's box first and leaves off-screen
            and clipped-away models out of the GPU cull (models with moved items are always culled); Cut size drops
            meshlets smaller than that many pixels while the camera moves, and Protect distance keeps the nearby ones;
            Freeze cull stops updating the visible set (debugging); Occlusion-cull moved items keeps the back-face and
            occlusion tests for moved and animated items (rigid moves only — scaled items are still always drawn);
            Vertex pull is the culling path that needs no multi-draw extension; Avoid indirect draws runs that path with
            counts from the CPU, for a GPU driver that hangs (device lost) on indirect draws.
          </>
        }
      >
        <NumberInput
          label="FPS limit"
          labelPosition="split"
          value={v.fpsLimit}
          min={5}
          max={240}
          step={5}
          unit="fps"
          decShortcut="render.fpsLimit.dec"
          incShortcut="render.fpsLimit.inc"
          onChange={(x) => act.update({ fpsLimit: x })}
        />
        <Checkbox
          label="Two frames in flight"
          checked={v.twoFramesInFlight}
          shortcut="render.twoFramesInFlight"
          tooltip="Let the GPU start the next frame before the last one has finished. When the GPU is the limit this can lift a frame rate stuck at half the FPS limit (or a third) to the full limit — at one frame more input latency, and the GPU rests less (more heat and power while the camera moves). Off = one frame at a time"
          onChange={(x) => act.update({ twoFramesInFlight: x })}
        />
        <Checkbox
          label="Skip models outside view and clipping"
          checked={v.modelCullSkip}
          shortcut="render.modelCullSkip"
          tooltip="Before the GPU cull, test each model's box: a model entirely off-screen, or cut away entirely by the clip planes or clip box, is left out of the cull passes instead of having every meshlet tested on the GPU. Pays off with many models, zoomed in or clipped down. Models with moved or animated items are always culled; Stats → models skipped shows the effect"
          onChange={(x) => act.update({ modelCullSkip: x })}
        />
        <Checkbox
          label="Freeze culling"
          checked={v.freezeCull}
          shortcut="render.freezeCull"
          onChange={(x) => act.update({ freezeCull: x })}
        />
        <Checkbox
          label="Occlusion-cull moved items"
          checked={v.cullMoved}
          shortcut="render.cullMoved"
          onChange={(x) => act.update({ cullMoved: x })}
        />
        <Checkbox
          label="Vertex-pull culling (no MDI needed)"
          checked={v.vertexPull}
          shortcut="render.vertexPull"
          onChange={(x) => act.update({ vertexPull: x })}
        />
        <Checkbox
          label="Avoid indirect draws"
          checked={v.avoidIndirect}
          shortcut="render.avoidIndirect"
          tooltip="Try this when the GPU hangs or the device is lost (seen on Intel Iris Xe / UHD). Draws with counts read back from the last frame instead of letting the GPU write them, and splits a heavy view over several submits. Uses vertex-pull culling whatever the setting above says. Newly visible parts appear one frame later while moving, Two frames in flight is ignored, and selection / hover outlines fall back to the selection tint"
          onChange={(x) => act.update({ avoidIndirect: x })}
        />
        <Checkbox
          label="Pixel cut while moving"
          checked={v.pxCutEnabled}
          shortcut="render.pxCut"
          onChange={(x) => act.update({ pxCutEnabled: x })}
        />
        <NumberInput
          label="Cut size"
          labelPosition="split"
          value={v.pxCut}
          min={1}
          max={32}
          step={1}
          unit="px"
          decShortcut="render.cutSize.dec"
          incShortcut="render.cutSize.inc"
          onChange={(x) => act.update({ pxCut: x })}
        />
        <NumberInput
          label="Protect distance"
          labelPosition="split"
          value={v.protectDist}
          min={0}
          step={5}
          unit="m"
          decShortcut="render.protectDist.dec"
          incShortcut="render.protectDist.inc"
          onChange={(x) => act.update({ protectDist: x })}
        />
        <NumberInput
          label="Always cut"
          labelPosition="split"
          value={v.pxCutAlways}
          min={0}
          max={8}
          step={1}
          unit="px"
          tooltip="Independent of the moving cut above: drop meshlets this small with the camera at rest too — a sub-pixel cluster cannot be seen, and skipping them caps what a mass unhide can throw at one frame. Protect distance shields near geometry from this cut as well. 0 = off"
          decShortcut="render.cutSizeAlways.dec"
          incShortcut="render.cutSizeAlways.inc"
          onChange={(x) => act.update({ pxCutAlways: x })}
        />
        <NumberInput
          label="Meshlets per frame"
          labelPosition="split"
          // the setting counts meshlets; the field reads in thousands (25k, 50k …)
          value={v.newMeshletCap / MESHLETS_PER_K}
          min={0}
          step={25}
          precision={0}
          unit="k"
          tooltip="Cap on meshlets the occlusion pass may newly draw in ONE frame, in thousands. Unhiding a lot at once makes everything visible against an empty depth pyramid — the single heaviest frame there is, enough to hang a weak GPU. The cap spreads it over a few frames, each cheaper than the last as the pyramid fills in. 0 = no cap"
          decShortcut="render.newMeshletCap.dec"
          incShortcut="render.newMeshletCap.inc"
          onChange={(x) => act.update({ newMeshletCap: Math.round(x * MESHLETS_PER_K) })}
        />
        <NumberInput
          label="Frames after stop"
          labelPosition="split"
          value={v.settleFrames}
          min={0}
          max={600}
          step={5}
          unit="frames"
          tooltip="Ceiling on the frames kept rendering once the view settles, so geometry the cap above deferred can finish arriving. The window normally ends well before it: the cull reports the frame its second pass draws nothing new, and the renderer stops there — so a slow machine is not billed a fixed number of full-cost redraws after every camera stop. Accumulation (AA) frames count toward this window rather than adding to it. 0 = off"
          decShortcut="render.settleFrames.dec"
          incShortcut="render.settleFrames.inc"
          onChange={(x) => act.update({ settleFrames: x })}
        />
      </SettingsSection>

      <SettingsSection
        id="picking"
        title="Picking"
        info={
          <>
            Items at/above this opacity are clickable and block clicks; below it, clicks pass through. Shift-click flips
            the band: faint items become selectable, visible glass passes through, opaque still blocks.
          </>
        }
      >
        <NumberInput
          label="Pick opacity ≥"
          labelPosition="split"
          value={v.pickOpacityPct}
          min={0}
          max={100}
          step={0.5}
          precision={1}
          unit="%"
          decShortcut="render.pickOpacity.dec"
          incShortcut="render.pickOpacity.inc"
          onChange={(x) => act.update({ pickOpacityPct: x })}
        />
      </SettingsSection>
    </>
  );
}
