import { RotationInput, Select, type SelectOption, Vec3Input } from '@treDeSpaceUI/widgets';
import type { PivotAnchor } from '../../../lib/animation/types';
import type { TransformObject, V3 } from '../../../lib/transform/types';
import { transformActions as act } from '../../../state/transform/transform.actions';
import { FieldCaption } from './FieldCaption';

// -----------------------------------------------------------------------------
// constants
// -----------------------------------------------------------------------------

const LABEL_W = 56;
const OFFSET_STEP_M = 0.05;
const OFFSET_PRECISION = 3;
const AXES_STEP_DEG = 5;
const ZERO: V3 = [0, 0, 0];

type PivotSide = PivotAnchor | 'point';

/** The sides follow the view cube. */
const PIVOT_SIDES: readonly SelectOption<PivotSide>[] = [
  { value: 'center', label: 'Centre' },
  { value: 'bottom', label: 'Bottom', hint: '−Z' },
  { value: 'top', label: 'Top', hint: '+Z' },
  { value: 'front', label: 'Front', hint: '−Y' },
  { value: 'back', label: 'Back', hint: '+Y' },
  { value: 'left', label: 'Left', hint: '−X' },
  { value: 'right', label: 'Right', hint: '+X' },
];

const POINT_OPTION: SelectOption<PivotSide> = { value: 'point', label: 'Point', hint: 'from a file' };

// -----------------------------------------------------------------------------
// component
// -----------------------------------------------------------------------------

/** What an object's numbers are about: the side of its box the pivot sits
 *  on, the offset from it, and the object's own axes (pivot axes). Changing
 *  any of them does not move the object. */
export function TransformPivotFields({ object }: { object: TransformObject }) {
  const isPoint = Array.isArray(object.pivot.at);
  const side: PivotSide = Array.isArray(object.pivot.at) ? 'point' : object.pivot.at;

  const handleSide = (at: PivotSide | null) => {
    if (at && at !== 'point') {
      // a new side drops the offset from the old one; the axes stay
      act.setPivot(object.id, { at, ...(object.pivot.axes ? { axes: object.pivot.axes } : {}) });
    }
  };

  const handleOffset = (offset: V3) => {
    const { offset: _old, ...rest } = object.pivot;
    act.setPivot(object.id, offset.some((v) => v !== 0) ? { ...rest, offset } : rest);
  };

  return (
    <>
      <Select
        label="Pivot"
        labelPosition="left"
        labelWidth={LABEL_W}
        tooltip="What Move, Rotate and Scale are about: a side of the object's box where the model has it. The gizmo sits here; Set Pivot on the ribbon drags it (that writes the offset and axes below). Changing it does not move the object."
        value={side}
        options={isPoint ? [...PIVOT_SIDES, POINT_OPTION] : PIVOT_SIDES}
        clearable={false}
        onChange={handleSide}
      />
      <FieldCaption>Pivot offset X / Y / Z (m)</FieldCaption>
      <Vec3Input
        step={OFFSET_STEP_M}
        precision={OFFSET_PRECISION}
        tooltips={[
          'Pivot offset X (m) from the side above, along the model axes',
          'Pivot offset Y (m) from the side above, along the model axes',
          'Pivot offset Z (m) from the side above, along the model axes',
        ]}
        value={object.pivot.offset ?? ZERO}
        onChange={handleOffset}
      />
      <FieldCaption>Pivot axes X / Y / Z (°, the object's own axes)</FieldCaption>
      <RotationInput
        step={AXES_STEP_DEG}
        value={object.pivot.axes ?? [0, 0, 0, 1]}
        onChange={(axes) => act.setPivotAxes(object.id, axes)}
      />
    </>
  );
}
