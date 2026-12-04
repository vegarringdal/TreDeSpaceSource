import { Button, Checkbox, CopyButton, NumberInput, RadioGroup } from '@treDeSpaceUI/widgets';
import { residency } from '../../../../state/viewer/residency';
import { getRenderer, viewerActions } from '../../../../state/viewer/viewer.actions';
import { useViewer } from '../../../../state/viewer/viewer.state';
import { SettingsSection } from '../SettingsSection';

const swapSpeeds = [
  { value: 'relaxed', label: 'Relaxed', hint: 'one swap at a time', shortcut: 'render.vramSwap.relaxed' },
  { value: 'normal', label: 'Normal', hint: 'balanced', shortcut: 'render.vramSwap.normal' },
  { value: 'fast', label: 'Fast', hint: 'shortest idle wait', shortcut: 'render.vramSwap.fast' },
];

/** Rendering → VRAM budget: an Enabled switch and the max GPU memory footprint. */
export function VramBudgetSection() {
  const v = useViewer();
  const act = viewerActions;

  return (
    <SettingsSection
      id="vramBudget"
      title="VRAM budget"
      info={
        <>
          Off by default: everything loads at full detail, nothing ever swaps. Enabled, models far from the camera drop
          to a coarse variant (or unload, for assets imported before coarse variants existed) while the camera stands
          still, and come back to full detail when you move close and stop. Max VRAM is the ceiling (default 2048 MB)
          and only applies while enabled.
          <br />
          <br />
          <strong>Set it too low and geometry you are looking at will be missing</strong> — the budget is a hard
          ceiling, so when even the visible zones do not fit, parts of them stay coarse or never load at all. Use it
          only when you need it: a weak or low-memory GPU, or a model too large to fit. On a strong PC, or for any model
          that fits comfortably, leave it off — it can only cost detail, never add it.
          <br />
          <br />
          Render targets count against the ceiling too (Stats shows the models / targets split), so raising MSAA or AO
          at a tight budget costs geometry. Swaps land in batches while the camera rests and the picture re-converges
          once per batch; a hi-res screenshot pauses swapping for its duration.
        </>
      }
    >
      <Checkbox
        label="Enabled"
        tooltip="Keep tracked GPU memory under Max VRAM by holding far zones coarse while the camera rests. Off: everything loads at full detail"
        shortcut="render.vramEnabled"
        checked={v.vramBudgetOn}
        onChange={(x) => act.update({ vramBudgetOn: x })}
      />
      <NumberInput
        label="Max VRAM"
        labelPosition="split"
        value={v.maxVramMb}
        min={256}
        max={65536}
        step={256}
        unit="MB"
        decShortcut="render.maxVram.dec"
        incShortcut="render.maxVram.inc"
        onChange={(x) => act.update({ maxVramMb: x })}
      />
      <RadioGroup
        options={swapSpeeds}
        value={v.vramSwapSpeed}
        onChange={(x) => act.update({ vramSwapSpeed: x === 'relaxed' || x === 'fast' ? x : 'normal' })}
      />
      <NumberInput
        label="Cut size"
        labelPosition="split"
        value={v.vramCutSizeM}
        min={0}
        max={10}
        step={0.1}
        precision={1}
        unit="m"
        decShortcut="render.vramCutSize.dec"
        incShortcut="render.vramCutSize.inc"
        onChange={(x) => act.update({ vramCutSizeM: x })}
      />
      <NumberInput
        label="Cut distance"
        labelPosition="split"
        value={v.vramCutDistM}
        min={0}
        step={25}
        unit="m"
        decShortcut="render.vramCutDist.dec"
        incShortcut="render.vramCutDist.inc"
        onChange={(x) => act.update({ vramCutDistM: x })}
      />
      <Checkbox
        label="Drop hidden items"
        tooltip="Hidden items are dropped from budget packs entirely — their VRAM goes to visible detail instead; they re-pack in when unhidden"
        shortcut="render.vramDropHidden"
        checked={v.vramDropHidden}
        onChange={(x) => act.update({ vramDropHidden: x })}
      />
      <Checkbox
        label="Exact clip test"
        tooltip="Decide whether a model is cut away by clipping from its box itself, with the clip box, planes and multi-box combined — instead of the sphere around it. A long model that misses a slice box then counts as unseen and gives its VRAM to what you look at. The same test Culling → Skip models outside view and clipping uses. Off = the sphere test"
        shortcut="render.vramBoxClip"
        checked={v.vramBoxClip}
        onChange={(x) => act.update({ vramBoxClip: x })}
      />
      <Checkbox
        label="Pause AO / TAA while optimizing"
        tooltip="While a burst of swaps lands, render single-sample frames (no TAA history, no AO) and converge once at the end — instead of re-converging a picture every commit throws away. Edges look aliased for those seconds."
        shortcut="render.vramHoldAccum"
        checked={v.vramHoldAccum}
        onChange={(x) => act.update({ vramHoldAccum: x })}
      />
      <Checkbox
        label="Show activity indicator"
        tooltip="Small top-right viewport chip while the budget is active: blue = swapping, green check = settled (done what's possible for this spot), grey = waiting for the camera to rest"
        shortcut="render.vramActivityHud"
        checked={v.vramActivityHud}
        onChange={(x) => act.update({ vramActivityHud: x })}
      />
      <Checkbox
        label="Show residency boxes"
        tooltip="Debug: draw each zone's visible-bounds box colored by residency — green full, purple mixed (near items sharp), orange coarse, red unloaded, blue while swapping"
        shortcut="render.vramBoxes"
        checked={v.vramDebugBoxes}
        onChange={(x) => act.update({ vramDebugBoxes: x })}
      />
      <div className="flex gap-1.5">
        <CopyButton
          value={() => residency.debugDump(getRenderer())}
          tooltip="Copy the current per-zone residency state and the recent swap events (with reasons) to the clipboard"
          shortcut="render.vramCopyLog"
        >
          Copy event log
        </CopyButton>
        <Button tooltip="Clear the residency event log" onClick={residency.clearLog}>
          Clear
        </Button>
      </div>
    </SettingsSection>
  );
}
