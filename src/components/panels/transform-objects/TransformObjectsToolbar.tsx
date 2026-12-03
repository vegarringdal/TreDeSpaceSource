import { IconFoldDown, IconFoldUp, IconPlus } from '@tabler/icons-react';
import { Button } from '@treDeSpaceUI/widgets';
import { transformActions as act } from '../../../state/transform/transform.actions';
import { transformState } from '../../../state/transform/transform.state';
import { useTransformResting } from '../../../state/transform/useTransformResting';
import { selectionState } from '../../../state/viewer/selection.state';
import { transformObjectsUiActions as ui } from './transformObjectsUi.actions';

const ICON = 14;

/** The row above the list: New Object from the selection, and collapse /
 *  expand of every row of the list below. */
export function TransformObjectsToolbar() {
  const count = transformState.useSelect((s) => s.objects.length);
  const hasSelection = selectionState.useSelect((s) => s.count > 0);
  const isResting = useTransformResting();

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <Button
        icon={<IconPlus size={ICON} />}
        variant="primary"
        disabled={!hasSelection || isResting}
        onClick={() => void act.newFromSelection()}
        tooltip="Make the selection a transform object — what the Transform ribbon and the gizmo then move. A selection inside another object rides on it."
        shortcut="transform.object.new"
      >
        New Object
      </Button>
      <Button
        iconOnly
        icon={<IconFoldUp size={ICON} />}
        disabled={count === 0}
        onClick={() => ui.setAllOpen(false)}
        tooltip="Collapse all: close every object's row"
        shortcut="transform.list.collapseAll"
      />
      <Button
        iconOnly
        icon={<IconFoldDown size={ICON} />}
        disabled={count === 0}
        onClick={() => ui.setAllOpen(true)}
        tooltip="Expand all: open every object's row"
        shortcut="transform.list.expandAll"
      />
    </div>
  );
}
