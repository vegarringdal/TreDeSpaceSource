import { NumberInput, RadioGroup, type RadioOption } from '@treDeSpaceUI/widgets';
import { FOV_MAX_DEG, FOV_MIN_DEG, type FovAxis, otherAxisFovDeg } from '../../../../lib/math/fov';
import { navActions, navState } from '../../../../state/viewer/nav.state';
import { SettingsSection } from '../SettingsSection';
import { useViewportAspect } from './useViewportAspect';

// -----------------------------------------------------------------------------
// constants
// -----------------------------------------------------------------------------

const FOV_AXES: readonly RadioOption<FovAxis>[] = [
  {
    value: 'vertical',
    label: 'Vertical',
    info: 'The angle from the top to the bottom of the viewport stays fixed; the horizontal angle follows the viewport width.',
  },
  {
    value: 'horizontal',
    label: 'Horizontal',
    info: 'The angle from the left to the right edge stays fixed whatever the viewport shape — how lens and camera datasheets usually give it.',
  },
];

// -----------------------------------------------------------------------------
// helpers
// -----------------------------------------------------------------------------

/** "= 31.6° horizontal at this viewport", or nothing while there is no viewport. */
function describeOtherAxis(axis: FovAxis, deg: number, aspect: number | null): string {
  if (aspect === null) {
    return '';
  }

  const other = axis === 'vertical' ? 'horizontal' : 'vertical';
  return `= ${otherAxisFovDeg(axis, deg, aspect).toFixed(1)}° ${other} at this viewport`;
}

// -----------------------------------------------------------------------------
// component
// -----------------------------------------------------------------------------

/** Settings → Camera → Field of view: which axis the angle fixes, the angle,
 *  and the matching angle on the other axis for the current viewport. */
export function CameraFovSection() {
  const nav = navState.use();
  const aspect = useViewportAspect();

  return (
    <SettingsSection
      id="camera"
      title="Field of view"
      info={
        <>
          The perspective camera's viewing angle. The default is 55° vertical. Pick <b>Horizontal</b> to enter the
          horizontal angle of a real camera or lens, so the view matches what it sees; that angle is kept when the
          viewport is resized. Orthographic views scale with it too.
        </>
      }
    >
      <RadioGroup options={FOV_AXES} value={nav.fovAxis} onChange={(fovAxis) => navActions.update({ fovAxis })} />
      <NumberInput
        label="Field of view"
        labelPosition="split"
        value={nav.fovDeg}
        min={FOV_MIN_DEG}
        max={FOV_MAX_DEG}
        step={1}
        precision={1}
        unit="°"
        tooltip={`Viewing angle on the chosen axis, ${FOV_MIN_DEG}–${FOV_MAX_DEG}°`}
        decShortcut="camera.fov.dec"
        incShortcut="camera.fov.inc"
        onChange={(fovDeg) => navActions.update({ fovDeg })}
      />
      <div className="text-slate-500 text-xs">{describeOtherAxis(nav.fovAxis, nav.fovDeg, aspect)}</div>
    </SettingsSection>
  );
}
