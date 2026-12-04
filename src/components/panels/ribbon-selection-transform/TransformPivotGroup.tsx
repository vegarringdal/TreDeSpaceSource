import { IconAngle, IconCrosshair, IconFocusCentered, IconLock, IconRestore, IconX } from '@tabler/icons-react';
import { RibbonButton, RibbonSection } from '@treDeSpaceUI/widgets';
import { playerState } from '../../../state/animation/player.state';
import { transformState } from '../../../state/transform/transform.state';
import { ribbonSelectionTransformActions as act } from './ribbonSelectionTransform.actions';
import { ribbonSelectionTransformState } from './ribbonSelectionTransform.state';

/** The transform ribbon's Pivot section: Set Pivot / Adjust and Reset, and
 *  while placing — Lock, Cancel, Item Pivot and Align (when the pivot has
 *  axes: a transform object, or the animation object being authored). */
export function TransformPivotGroup({ noTarget }: { noTarget: boolean }) {
  const s = ribbonSelectionTransformState.use();
  const isAnimating = playerState.useSelect((p) => p.status !== 'off');
  // outside animation the pivot is the current object's own: "placed by
  // hand" is its Pivot offset or Pivot axes in the Transform Objects list
  const isObjectPivotPlaced = transformState.useSelect((t) => {
    const pivot = t.objects.find((o) => o.id === t.currentId)?.pivot;
    return pivot?.offset !== undefined || pivot?.axes !== undefined;
  });
  const hasPivot = isAnimating ? s.pivot !== null : isObjectPivotPlaced;

  if (s.pivotSetting) {
    return (
      <RibbonSection title="Pivot">
        <RibbonButton
          size="mini"
          icon={<IconLock />}
          label="Lock"
          tooltip="Keep this pivot — its position and axes become the object's pivot: rotate and scale turn around it, scale runs along its axes"
          shortcut="transform.pivot.lock"
          onClick={act.lockPivot}
        />
        <RibbonButton
          size="mini"
          icon={<IconX />}
          label="Cancel"
          tooltip="Discard this placement — the pivot stays where it was"
          shortcut="transform.pivot.cancel"
          onClick={act.cancelPivot}
        />
        <RibbonButton
          size="mini"
          icon={<IconFocusCentered />}
          label="Item Pivot"
          selected={s.pivotFromItem}
          tooltip="While on, click an item in the 3D view to move the pivot to its center instead of dragging the arrows"
          shortcut="transform.pivot.item"
          onClick={act.togglePivotFromItem}
        />
        {s.pivotAxes && (
          <RibbonButton
            size="mini"
            icon={<IconAngle />}
            label="Align"
            selected={s.pivotAligning}
            tooltip="While on, click a face in the 3D view to line the nearest pivot axis up with its normal, or an edge to line it up with the edge. Click a face, then one of its edges, to set all three axes. While animating they become the animation object's own axes."
            shortcut="transform.pivot.align"
            onClick={act.togglePivotAlign}
          />
        )}
      </RibbonSection>
    );
  }

  return (
    <RibbonSection title="Pivot">
      <RibbonButton
        size="medium"
        icon={<IconCrosshair />}
        label={hasPivot ? 'Adjust' : 'Set Pivot'}
        disabled={noTarget}
        tooltip={
          hasPivot
            ? "The object's pivot was placed by hand (its Pivot offset or axes in the Transform Objects list) — drag the arrows and turn the rings to adjust it"
            : "Place the object's pivot by hand: drag the arrows to move it, turn the rings (or Align on a face / edge) to set its axes, then Lock. Rotate and scale turn around it, scale runs along its axes, the gizmo sits on it, and the Transform Objects list shows it as the Pivot offset and axes."
        }
        shortcut="transform.pivot.set"
        onClick={act.startSetPivot}
      />
      <RibbonButton
        size="medium"
        icon={<IconRestore />}
        label="Reset"
        disabled={!hasPivot}
        tooltip="Drop the hand-placed pivot: back on the side picked under Pivot in the Transform Objects list (the centre by default), with the model's axes"
        shortcut="transform.pivot.reset"
        onClick={act.resetPivot}
      />
    </RibbonSection>
  );
}
