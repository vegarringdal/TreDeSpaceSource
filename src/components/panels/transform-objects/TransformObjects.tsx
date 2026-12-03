import { PanelBody, useMinSize } from '@treDeSpaceUI/dockable';
import { InfoBox } from '@treDeSpaceUI/widgets';
import { TRANSFORM_RESTING_HINT, useTransformResting } from '../../../state/transform/useTransformResting';
import { TransformObjectsFileFooter } from './TransformObjectsFileFooter';
import { TransformObjectsListSection } from './TransformObjectsListSection';
import { TransformObjectsToolbar } from './TransformObjectsToolbar';
import { useTransformObjectsImport } from './useTransformObjectsImport';

const MIN_WIDTH = 340;
const MIN_HEIGHT = 200;

/** The Transform Objects panel (opened from the Transform ribbon's List):
 *  every object the ribbon can move, as a tree — what rides on what — with
 *  how far each stands from where the model has it, its numbers to type and
 *  its pivot. New Object and collapse / expand sit on top, the file name and
 *  save / load / delete all at the bottom; the list scrolls between them. */
export function TransformObjects() {
  useMinSize(MIN_WIDTH, MIN_HEIGHT);
  const { openPicker, pickerElement } = useTransformObjectsImport();
  const isResting = useTransformResting();

  return (
    <PanelBody className="panel-body flex h-full min-h-0 flex-col gap-2 p-2">
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        {isResting && <InfoBox>{TRANSFORM_RESTING_HINT}</InfoBox>}
        <TransformObjectsToolbar />
        <TransformObjectsListSection />
      </div>
      <TransformObjectsFileFooter openPicker={openPicker} pickerElement={pickerElement} />
    </PanelBody>
  );
}
