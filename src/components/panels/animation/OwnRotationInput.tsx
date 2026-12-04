import { RotationInput } from '@treDeSpaceUI/widgets';
import type { Quat } from '../../../lib/animation/types';
import { rotationFromAxes, rotationInAxes } from '../../../lib/transform/axes';

const LABEL_W = 56;

/** A key's Rotate as the Key panel shows it: about the object's own axes
 *  when it has some (Object › Axes), else the model's. What is stored stays
 *  in model axes either way, so files and the AI brief do not change. */
export function OwnRotationInput({
  value,
  axes,
  onChange,
}: {
  value: Quat;
  /** the object's own axes; absent = the model's */
  axes: Quat | undefined;
  onChange: (rotate: Quat) => void;
}) {
  return (
    <>
      <RotationInput
        label="Rotate"
        labelWidth={LABEL_W}
        value={rotationInAxes(value, axes)}
        onChange={(own) => onChange(rotationFromAxes(own, axes))}
      />
      {axes && (
        <div className="text-[11px] text-slate-400" style={{ paddingLeft: LABEL_W + 4 }}>
          about its own axes (Object › Axes)
        </div>
      )}
    </>
  );
}
