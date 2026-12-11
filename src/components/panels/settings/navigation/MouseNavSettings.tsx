import { Checkbox, NumberInput } from '@treDeSpaceUI/widgets';
import { navActions, navState } from '../../../../state/viewer/nav.state';
import { buildWheelRows } from './navigationSpeedRows';

/** Indents an option that belongs to the checkbox above it. */
const SUB_OPTION_CLASS = 'ml-5';

/** Settings → Navigation → Mouse: where the wheel and orbit drags aim, the
 *  pivot marker, and the wheel's min step / max speeds. */
export function MouseNavSettings() {
  const nav = navState.use();
  const wheelRows = buildWheelRows(nav);

  return (
    <>
      <div className="mt-2 text-slate-400 text-xs">Mouse</div>
      <Checkbox
        label="Dolly to cursor"
        checked={nav.dollyToCursor}
        shortcut="nav.dollyToCursor"
        onChange={(x) => navActions.update({ dollyToCursor: x })}
        info={
          <>
            Zooming in, the wheel moves toward the surface under the cursor, which stays under the cursor, instead of
            toward the centre pivot. Over empty space it moves along the cursor's line of sight. Zooming out moves
            straight back and leaves the pivot where it is. The surface you zoomed to becomes the point the next orbit
            drag turns around.
          </>
        }
      />
      <Checkbox
        className={SUB_OPTION_CLASS}
        label="Only while Shift is held"
        checked={nav.dollyNeedsShift}
        disabled={!nav.dollyToCursor}
        shortcut="nav.dollyNeedsShift"
        onChange={(x) => navActions.update({ dollyNeedsShift: x })}
        info={<>Shift + wheel zooms toward the cursor; the wheel alone zooms toward the centre pivot.</>}
      />
      <Checkbox
        label="Orbit around cursor"
        checked={nav.orbitAroundCursor}
        shortcut="nav.orbitAroundCursor"
        onChange={(x) => navActions.update({ orbitAroundCursor: x })}
        info={
          <>
            An orbit drag (left button, or Shift + middle button) turns around the surface under the cursor where the
            drag starts. Over empty space it keeps the current pivot. In fly / walk, the left button still looks around.
          </>
        }
      />
      <Checkbox
        className={SUB_OPTION_CLASS}
        label="Only while Shift is held"
        checked={nav.orbitNeedsShift}
        disabled={!nav.orbitAroundCursor}
        shortcut="nav.orbitNeedsShift"
        onChange={(x) => navActions.update({ orbitNeedsShift: x })}
        info={<>Shift + left-drag orbits around the cursor; a plain left-drag orbits the centre pivot.</>}
      />
      <Checkbox
        label="Show pivot marker"
        checked={nav.pivotMarker}
        shortcut="nav.pivotMarker"
        onChange={(x) => navActions.update({ pivotMarker: x })}
        info={<>A dot at the point the view turns or zooms around, shown while it moves and then faded out.</>}
      />
      {wheelRows.map((r) => (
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
    </>
  );
}
