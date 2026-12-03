import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconLock,
  IconLockOpen,
} from '@tabler/icons-react';
import { Button, SegmentedControl } from '@treDeSpaceUI/widgets';
import { labelsActions as act } from '../../../state/viewer/labels.actions';
import { labelsState } from '../../../state/viewer/labels.state';

const EXPLODE_SHAPES = [
  { value: 'circle', label: 'Circle', tooltip: 'Explode the labels onto a circle around the anchors' },
  { value: 'box', label: 'Box', tooltip: 'Explode the labels onto a rectangle around the anchors' },
] as const;

/** Labels → Common, rows 3-4: explode/implode with layout shape, drag lock,
 *  undo/redo. Save / load live in the panel's footer. */
export function LabelsLayoutRows() {
  const s = labelsState.use();

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          icon={<IconArrowsMaximize size={14} />}
          disabled={s.items.length === 0}
          tooltip="Fan the labels outward from the cluster center (press again to push further)"
          shortcut="labels.explode"
          onClick={act.explode}
        >
          Explode
        </Button>
        <Button
          icon={<IconArrowsMinimize size={14} />}
          disabled={s.items.every((l) => l.offset[0] === 0 && l.offset[1] === 0)}
          tooltip="Move every label back onto its anchor point (undoes explode and manual drags)"
          shortcut="labels.implode"
          onClick={act.implode}
        >
          Implode
        </Button>
        <SegmentedControl options={EXPLODE_SHAPES} value={s.explodeShape} onChange={act.setExplodeShape} />
        <Button
          icon={s.dragLocked ? <IconLock size={14} /> : <IconLockOpen size={14} />}
          active={s.dragLocked}
          tooltip="Lock the labels in place: dragging them in the viewport does nothing while on. Ctrl+click still selects and Alt+click still moves the anchor"
          shortcut="labels.dragLock"
          onClick={() => act.toggleDragLock()}
        >
          Lock drag
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          icon={<IconArrowBackUp size={14} />}
          disabled={s.undoDepth === 0}
          tooltip="Undo the last label change"
          shortcut="labels.undo"
          onClick={act.undo}
        >
          Undo
        </Button>
        <Button
          icon={<IconArrowForwardUp size={14} />}
          disabled={s.redoDepth === 0}
          tooltip="Redo the last undone label change"
          shortcut="labels.redo"
          onClick={act.redo}
        >
          Redo
        </Button>
      </div>
    </>
  );
}
