import { RotationInput } from '@treDeSpaceUI/widgets';
import type { AnimObject } from '../../../lib/animation/types';
import { objectsActions } from '../../../state/animation/objects.actions';

const NO_TURN = [0, 0, 0, 1] as const;

/** The object's own axes (degrees from the model's): for a part that is not
 *  lined up with the model, so its keys' Rotate is about its own axes and
 *  the gizmo follows them in Local. Nothing moves when they change. Also set
 *  by the Transform ribbon's pivot rings / Align while authoring. */
export function ObjectAxesField({ object, labelWidth }: { object: AnimObject; labelWidth: number }) {
  return (
    <RotationInput
      label="Axes"
      labelWidth={labelWidth}
      value={object.axes ?? [...NO_TURN]}
      onChange={(axes) => objectsActions.setAxes(object.id, axes)}
    />
  );
}
