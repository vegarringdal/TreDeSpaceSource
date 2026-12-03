import { Collapsible } from '@treDeSpaceUI/widgets';
import { MAX_LABELS } from '../../../state/viewer/labels.state';
import { LabelsLayoutRows } from './LabelsLayoutRows';
import { LabelsPlacementRows } from './LabelsPlacementRows';

/** Labels → Common: place, mute, select, delete, explode/implode, undo. */
export function LabelsCommonSection() {
  return (
    <Collapsible
      title="Common"
      info={
        <>
          Click <b>New label</b>, then click in the model. Drag a label to move it (a leader line points back);
          ctrl+click a label to select it; alt+click arms Move (the next model click relocates its anchor). These rows
          place, mute, undo/redo, select, delete and explode/implode labels. Max {MAX_LABELS} labels.
        </>
      }
    >
      <LabelsPlacementRows />
      <LabelsLayoutRows />
    </Collapsible>
  );
}
