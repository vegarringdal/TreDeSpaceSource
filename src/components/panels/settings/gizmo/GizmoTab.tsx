import { ColorSelect, NumberInput, TextInput } from '@treDeSpaceUI/widgets';
import {
  DEFAULT_GIZMO_LABELS,
  type GizmoFaceName,
  gizmoLabelsActions,
  gizmoLabelsState,
} from '../../../../state/viewer/gizmoLabels.state';
import { viewerActions } from '../../../../state/viewer/viewer.actions';
import { useViewer } from '../../../../state/viewer/viewer.state';
import { SettingsSection } from '../SettingsSection';
import { GizmoNavSection } from './GizmoNavSection';

const EDIT_GIZMO_MIN_PCT = 50;
const EDIT_GIZMO_MAX_PCT = 300;
const EDIT_GIZMO_STEP_PCT = 10;

/** Settings → Gizmo tab: the navigation gizmo, face names, cube colours and
 *  the editing handles' size. */
export function GizmoTab() {
  const v = useViewer();
  const act = viewerActions;
  const gizmoLabels = gizmoLabelsState.use().labels;

  return (
    <div className="flex flex-col gap-1.5">
      <GizmoNavSection />
      <SettingsSection
        id="gizmoNames"
        title="Gizmo"
        info="View-cube face names — the colored face buttons on the ribbons and the axis balls use their first letters."
      >
        {(Object.keys(DEFAULT_GIZMO_LABELS) as GizmoFaceName[]).map((face) => (
          <TextInput
            key={face}
            label={face[0].toUpperCase() + face.slice(1)}
            labelPosition="split"
            value={gizmoLabels[face]}
            onChange={(x) => gizmoLabelsActions.set(face, x)}
          />
        ))}
      </SettingsSection>
      <SettingsSection
        id="cubeColors"
        title="Cube colours"
        info={
          <>
            The view cube's face, line, and label-text colours. <b>Sketch</b> mode uses its own set — see Edges → Sketch
            edges.
          </>
        }
      >
        <ColorSelect
          label="Faces"
          labelPosition="split"
          value={v.cubeFaceColor}
          onChange={(x) => act.update({ cubeFaceColor: x })}
        />
        <ColorSelect
          label="Lines"
          labelPosition="split"
          value={v.cubeLineColor}
          onChange={(x) => act.update({ cubeLineColor: x })}
        />
        <ColorSelect
          label="Text"
          labelPosition="split"
          value={v.cubeTextColor}
          onChange={(x) => act.update({ cubeTextColor: x })}
        />
        <ColorSelect
          label="Hover"
          labelPosition="split"
          value={v.cubeHoverColor}
          onChange={(x) => act.update({ cubeHoverColor: x })}
        />
      </SettingsSection>
      <SettingsSection
        id="editGizmo"
        title="Edit handles"
        info="The arrows, rings and squares you drag to move, turn and resize: the transform gizmo, the clip box and shapes, and the clip planes. They keep this size on screen whatever the zoom. Hovering or dragging an arrow or square shows the dashed guide line it moves along."
      >
        <NumberInput
          label="Size"
          labelPosition="split"
          tooltip="Size of the editing handles, in percent of the default (100)"
          value={v.editGizmoSize}
          min={EDIT_GIZMO_MIN_PCT}
          max={EDIT_GIZMO_MAX_PCT}
          step={EDIT_GIZMO_STEP_PCT}
          unit="%"
          onChange={(x) => act.update({ editGizmoSize: x })}
        />
        <ColorSelect
          label="Guide line"
          labelPosition="split"
          tooltip="Colour of the dashed line an arrow or square moves along, shown while you hover or drag it"
          value={v.editGizmoGuideColor}
          onChange={(x) => act.update({ editGizmoGuideColor: x })}
        />
      </SettingsSection>
    </div>
  );
}
