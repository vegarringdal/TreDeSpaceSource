import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconArrowsShuffle,
  IconDeselect,
  IconEraser,
  IconFocus2,
  IconHighlight,
  IconHighlightOff,
} from '@tabler/icons-react';
import { RibbonButton, RibbonSection } from '@treDeSpaceUI/widgets';
import { selectionState } from '../../../state/viewer/selection.state';
import { viewerActions as act } from '../../../state/viewer/viewer.actions';
import { useViewer } from '../../../state/viewer/viewer.state';

/** Selection utilities, the clear-all-overrides button, the Show Sel toggle
 *  and the per-domain coloring undo/redo history. */
export function ColorMiscGroups() {
  const sel = selectionState.use();
  const { showSelAfterReset } = useViewer();
  const none = sel.count === 0;

  return (
    <>
      <RibbonSection title="Misc">
        <RibbonButton
          size="mini"
          icon={<IconArrowsShuffle />}
          label="Invert Sel"
          tooltip="Select everything that is not selected"
          shortcut="selection.invert"
          onClick={() => void act.invertSelection()}
        />
        <RibbonButton
          size="mini"
          icon={<IconFocus2 />}
          label="Isolate"
          disabled={none}
          shortcut="selection.isolate"
          onClick={() => void act.isolateSelection()}
        />
        <RibbonButton
          size="mini"
          icon={<IconDeselect />}
          label="Clear Sel"
          disabled={none}
          shortcut="selection.clear"
          onClick={() => void act.clearSelection()}
        />
      </RibbonSection>

      <RibbonSection title="Reset">
        <RibbonButton
          size="big"
          icon={<IconEraser />}
          label="Clear All"
          tooltip="Unhide all + reset every color and opacity override (whole model)"
          shortcut="selection.clearOverrides"
          onClick={() => void act.clearAllOverrides()}
        />
        <RibbonButton
          size="big"
          icon={showSelAfterReset ? <IconHighlight /> : <IconHighlightOff />}
          label={showSelAfterReset ? 'Show Sel' : 'Hide Sel'}
          selected={showSelAfterReset}
          tooltip="On: after a reset, unhide, Clear All or color undo / redo the selected items show the selection color. Off: they show their own color until the next selection"
          shortcut="selection.toggleShowSelAfterReset"
          onClick={() => act.toggleShowSelAfterReset()}
        />
      </RibbonSection>

      <RibbonSection title="History">
        <RibbonButton
          size="medium"
          icon={<IconArrowBackUp />}
          label="Undo"
          disabled={sel.colorUndoDepth === 0}
          shortcut="color.undo"
          onClick={() => void act.undoColor()}
        />
        <RibbonButton
          size="medium"
          icon={<IconArrowForwardUp />}
          label="Redo"
          disabled={sel.colorRedoDepth === 0}
          shortcut="color.redo"
          onClick={() => void act.redoColor()}
        />
      </RibbonSection>
    </>
  );
}
