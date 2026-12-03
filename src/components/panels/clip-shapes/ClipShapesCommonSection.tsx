import { IconPlus } from '@tabler/icons-react';
import { Button, Collapsible, SegmentedControl } from '@treDeSpaceUI/widgets';
import { clipShapesActions as act } from '../../../state/viewer/clipShapes.actions';
import { clipShapesState, MAX_CLIP_SHAPES, supportsRotate } from '../../../state/viewer/clipShapes.state';
import { ribbonClippingBoxState } from '../ribbon-clipping-box/ribbonClippingBox.state';
import { GIZMO_MODES } from './clipShapeOptions';
import { ribbonClipShapesActions as ribbon } from './ribbonClipShapes.actions';

/** Clip Shapes → Common: add shapes, global toggles, gizmo mode. */
export function ClipShapesCommonSection() {
  const { shapes, muted, helpers, gizmoId, gizmoMode, sixAxis } = clipShapesState.use();
  const boxOn = ribbonClippingBoxState.use().boxOn;
  const armed = shapes.find((s) => s.id === gizmoId);

  return (
    <Collapsible
      title="Common"
      info="Add sphere/cylinder/box clip volumes — a new shape fits the current selection, or the whole scene when nothing is selected. Hide all, Hide main box and Helpers are global toggles; Save, Load and Delete all sit in the footer; the Gizmo row arms move/rotate/scale on whichever shape you've armed below."
    >
      <div className="grid grid-cols-3 gap-1.5">
        <Button
          className="w-full"
          icon={<IconPlus size={14} />}
          disabled={shapes.length >= MAX_CLIP_SHAPES}
          onClick={ribbon.addSphere}
          tooltip="Add a sphere clip shape (fits the selection when there is one)"
          shortcut="clip.shape.addSphere"
        >
          Sphere
        </Button>
        <Button
          className="w-full"
          icon={<IconPlus size={14} />}
          disabled={shapes.length >= MAX_CLIP_SHAPES}
          onClick={ribbon.addCylinder}
          tooltip="Add a cylinder clip shape (fits the selection when there is one)"
          shortcut="clip.shape.addCylinder"
        >
          Cylinder
        </Button>
        <Button
          className="w-full"
          icon={<IconPlus size={14} />}
          disabled={shapes.length >= MAX_CLIP_SHAPES}
          onClick={ribbon.addBox}
          tooltip="Add a box clip shape (fits the selection when there is one)"
          shortcut="clip.shape.addBox"
        >
          Box
        </Button>
        <Button
          className="w-full"
          active={muted}
          onClick={() => act.toggleMuted()}
          tooltip="Hide all shapes (keeps the list)"
          shortcut="clip.shape.mute"
        >
          Hide all
        </Button>
        <Button
          className="w-full"
          active={!boxOn}
          onClick={() => ribbonClippingBoxState.set((s) => ({ boxOn: !s.boxOn }))}
          tooltip="Hide the default clip box only (global clipping stays on)"
          shortcut="clip.shape.hideDefault"
        >
          Hide main box
        </Button>
        <Button
          className="w-full"
          active={helpers}
          onClick={() => act.toggleHelpers()}
          tooltip="Show / hide ALL shape outlines"
          shortcut="clip.shape.helpers"
        >
          Helpers
        </Button>
      </div>

      <div className="grid grid-cols-5 items-center gap-1.5">
        <span className="px-1 text-[11px] text-slate-400">Gizmo</span>
        <SegmentedControl
          grow
          className="col-span-3"
          disabled={armed == null}
          value={gizmoMode}
          options={GIZMO_MODES.map((o) => ({
            ...o,
            disabled: armed != null && o.value === 'rotate' && !supportsRotate(armed.kind),
          }))}
          onChange={act.setGizmoMode}
        />
        <Button
          className="w-full"
          active={sixAxis}
          disabled={armed == null || gizmoMode !== 'scale' || armed.kind === 'sphere'}
          onClick={act.toggleSixAxis}
          tooltip={
            'Scale handles of the armed shape: 6 axis = per face (a box), or diameter + top + bottom (a cylinder); 3 axis = symmetric'
          }
          shortcut="clip.shape.sixAxis"
        >
          {sixAxis ? '6 Axis' : '3 Axis'}
        </Button>
      </div>
    </Collapsible>
  );
}
