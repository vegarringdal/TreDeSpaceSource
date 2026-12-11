import { Checkbox, NumberInput, RadioGroup, type RadioOption } from '@treDeSpaceUI/widgets';
import { type NavState, navActions, navState } from '../../../../state/viewer/nav.state';
import { viewerActions } from '../../../../state/viewer/viewer.actions';
import { useViewer } from '../../../../state/viewer/viewer.state';
import { SettingsSection } from '../SettingsSection';
import { MouseNavSettings } from './MouseNavSettings';
import { buildSpeedRows } from './navigationSpeedRows';
import { SpaceMouseSettings } from './SpaceMouseSettings';

const NAV_MODES: readonly RadioOption<NavState['mode']>[] = [
  {
    value: 'orbit',
    label: 'Orbit',
    info: 'Look/pan around a pivot. Pressing the movement keys switches to fly/walk.',
    shortcut: 'nav.mode.orbit',
  },
  {
    value: 'fly',
    label: 'Fly',
    info: 'Free flight — move along the direction you are looking.',
    shortcut: 'nav.mode.fly',
  },
  {
    value: 'walk',
    label: 'Walk',
    info: 'Move at a constant height, like walking the model on foot.',
    shortcut: 'nav.mode.walk',
  },
];

/** Settings → Navigation tab: mode, speeds and sensitivities. */
export function NavigationTab() {
  const v = useViewer();
  const nav = navState.use();
  const speedRows = buildSpeedRows(nav);

  return (
    <SettingsSection
      id="navigation"
      title="Navigation"
      info={
        <>
          How the camera moves: orbit around a pivot, fly freely along the view direction, or walk at a constant height
          (TAB toggles). Speeds are units per second with a separate Shift speed; the sensitivities scale the mouse and
          the arrow keys. Mouse sets where the wheel and orbit drags aim and how fast the wheel may move.
        </>
      }
    >
      <div className="text-slate-400 text-xs">Mode (TAB toggles)</div>
      <RadioGroup options={NAV_MODES} value={nav.mode} onChange={navActions.setMode} />
      <Checkbox
        label="Walk when movement keys are used"
        checked={nav.keysDefaultWalk}
        shortcut="nav.keysDefaultWalk"
        onChange={(x) => navActions.update({ keysDefaultWalk: x })}
      />
      {speedRows.map((r) => (
        <NumberInput
          key={r.shortcutBase}
          label={r.label}
          labelPosition="split"
          value={r.value}
          min={r.min}
          max={r.max}
          step={r.step}
          unit={r.unit}
          decShortcut={`${r.shortcutBase}.dec`}
          incShortcut={`${r.shortcutBase}.inc`}
          onChange={r.onChange}
        />
      ))}
      <Checkbox
        label="Invert mouse up/down"
        checked={nav.mouseInvertY}
        onChange={(x) => navActions.update({ mouseInvertY: x })}
        info={<>Dragging the mouse down looks up (left-button look/orbit). Touch is not affected.</>}
      />
      <Checkbox
        label="Frame dense bounds on load"
        checked={v.fitDense}
        shortcut="nav.fitDense"
        onChange={(x) => viewerActions.update({ fitDense: x })}
        info={
          <>
            Fits "where 80% of the model is" (baked in at cook, v8 files) instead of the full bounding box — outliers
            far from the plant stop zooming the first view out.
          </>
        }
      />
      <MouseNavSettings />
      <SpaceMouseSettings />
    </SettingsSection>
  );
}
