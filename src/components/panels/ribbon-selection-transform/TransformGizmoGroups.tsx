import { IconArrowsExchange } from '@tabler/icons-react';
import { RibbonButton, RibbonSection } from '@treDeSpaceUI/widgets';
import { playerState } from '../../../state/animation/player.state';
import { transformState } from '../../../state/transform/transform.state';
import { selectionState } from '../../../state/viewer/selection.state';
import { ribbonSelectionTransformActions as act } from './ribbonSelectionTransform.actions';
import { ribbonSelectionTransformState } from './ribbonSelectionTransform.state';
import { TransformPivotGroup } from './TransformPivotGroup';

const GIZMO_MODES = ['move', 'rotate', 'scale'] as const;

/** Gizmo mode selection, Local / World axes and custom-pivot placement for
 *  the transform ribbon. */
export function TransformGizmoGroups() {
  const s = ribbonSelectionTransformState.use();
  const none = selectionState.useSelect((sel) => sel.count === 0);
  const hasObject = transformState.useSelect((t) => t.currentId !== null);
  const isAnimating = playerState.useSelect((p) => p.status !== 'off');
  // a gizmo drag needs something to move: the current object, or (while
  // animating) the object the drag poses
  const noTarget = none || !(hasObject || isAnimating);

  return (
    <>
      <RibbonSection title="On/Off">
        {GIZMO_MODES.map((m) => (
          <RibbonButton
            key={m}
            size="mini"
            label={m[0].toUpperCase() + m.slice(1)}
            selected={s.gizmoMode === m}
            disabled={noTarget}
            tooltip={`Show the ${m} gizmo on the current object in the viewport (make the selection an object first: New Object)`}
            shortcut={`transform.gizmo.${m}`}
            onClick={() => act.setGizmoMode(m)}
          />
        ))}
        <RibbonButton
          size="mini"
          label="Local"
          selected={s.space === 'local'}
          tooltip="Local: the gizmo, the arrow steps and the 90° turns follow the object's own axes — its turn and its pivot axes — so a turned item tips about its own axes. Off: the model's axes (World). While animating it follows the animation object's own axes (Key panel › Object › Axes)."
          shortcut="transform.gizmo.local"
          onClick={act.toggleSpace}
        />
      </RibbonSection>

      <TransformPivotGroup noTarget={noTarget} />

      <RibbonSection title="Options">
        <RibbonButton
          icon={<IconArrowsExchange />}
          label="Auto Disable"
          selected={s.offOnRibbonSwitch}
          tooltip="Automatically disarm the gizmo, pivot placement and move-to-click when you leave this ribbon: switching to another ribbon tab, or changing layout via the App Layout ribbon or the F-keys. Keeps a mode that reacts to viewport clicks from staying armed while you work elsewhere. A locked pivot is kept — it is a position, not a mode. Default on."
          shortcut="transform.offOnSwitch"
          onClick={() => act.toggleOffOnRibbonSwitch()}
        />
      </RibbonSection>
    </>
  );
}
