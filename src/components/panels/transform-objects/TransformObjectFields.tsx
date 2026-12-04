import { Select, type SelectOption, TextInput } from '@treDeSpaceUI/widgets';
import { useMemo } from 'react';
import { ridesOn } from '../../../lib/transform/pose';
import type { TransformObject } from '../../../lib/transform/types';
import { transformActions as act } from '../../../state/transform/transform.actions';
import { transformState } from '../../../state/transform/transform.state';
import { useTransformResting } from '../../../state/transform/useTransformResting';
import { TransformObjectItems } from './TransformObjectItems';
import { TransformPivotFields } from './TransformPivotFields';
import { TransformPoseFields } from './TransformPoseFields';

// -----------------------------------------------------------------------------
// constants
// -----------------------------------------------------------------------------

const LABEL_W = 56;

// -----------------------------------------------------------------------------
// component
// -----------------------------------------------------------------------------

/** One object's fields: name, its pose (TransformPoseFields), what the pose
 *  is about (pivot), what the object rides on and its items. Changing the pivot or the
 *  parent never moves it. While animating the fields are greyed out; the
 *  items line below them keeps its read-only buttons. */
export function TransformObjectFields({ object }: { object: TransformObject }) {
  const objects = transformState.useSelect((s) => s.objects);
  const isResting = useTransformResting();

  const parents = useMemo<SelectOption[]>(
    () =>
      objects
        .filter((o) => o.id !== object.id && !ridesOn(objects, o.id, object.id))
        .map((o) => ({ value: o.id, label: o.name })),
    [objects, object.id],
  );

  return (
    <div className="flex flex-col gap-1">
      {/* a disabled fieldset greys out every field inside while the objects rest (animation) */}
      <fieldset disabled={isResting} className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
        <TextInput
          label="Name"
          labelPosition="left"
          labelWidth={LABEL_W}
          value={object.name}
          onChange={(name) => act.rename(object.id, name)}
        />
        <TransformPoseFields object={object} />
        <TransformPivotFields object={object} />
        <Select
          label="Rides on"
          labelPosition="left"
          labelWidth={LABEL_W}
          placeholder="Nothing — it stands on its own"
          tooltip="The object this one rides on: moving that one carries this one along. Set by itself when an object is made inside another; clear it to detach. Changing it does not move the object."
          value={object.parent ?? null}
          options={parents}
          searchable
          onChange={(parent) => act.setParent(object.id, parent)}
        />
      </fieldset>
      <TransformObjectItems object={object} />
    </div>
  );
}
