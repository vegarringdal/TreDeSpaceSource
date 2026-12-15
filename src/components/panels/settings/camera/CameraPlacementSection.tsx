import { Button, Collapsible } from '@treDeSpaceUI/widgets';
import { viewerActions } from '../../../../state/viewer/viewer.actions';

/** Settings → Camera → Placement: move the camera eye to the selection's
 *  center or the last clicked point, keeping the view direction. */
export function CameraPlacementSection() {
  return (
    <Collapsible
      title="Placement"
      info={
        <>
          Move the camera eye to a point while looking the same way as now — e.g. stand at a camera or lens object and
          set its field of view above to check what it covers. Dragging afterwards looks around from that point. Hide
          the object first if its own geometry blocks the view.
        </>
      }
    >
      <div className="flex flex-wrap gap-1">
        <Button
          tooltip="Move the eye to the center of the selection's bounding box, keeping the view direction"
          shortcut="camera.eyeAtSelection"
          onClick={() => void viewerActions.placeEyeAtSelection()}
        >
          Eye at selection center
        </Button>
        <Button
          tooltip="Move the eye to the last point you clicked in the model, keeping the view direction"
          shortcut="camera.eyeAtClick"
          onClick={() => viewerActions.placeEyeAtLastClick()}
        >
          Eye at last click
        </Button>
      </div>
    </Collapsible>
  );
}
