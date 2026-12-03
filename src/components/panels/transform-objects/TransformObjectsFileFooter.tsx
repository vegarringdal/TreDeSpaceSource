import { IconTrash } from '@tabler/icons-react';
import { Button } from '@treDeSpaceUI/widgets';
import type { ReactNode } from 'react';
import { transformActions as act } from '../../../state/transform/transform.actions';
import { transformState } from '../../../state/transform/transform.state';
import { useTransformResting } from '../../../state/transform/useTransformResting';
import { PanelFileFooter } from '../../shared/save-file/PanelFileFooter';

const ICON = 14;

type TransformObjectsFileFooterProps = Readonly<{
  openPicker: () => void;
  pickerElement: ReactNode;
}>;

/** The Transform Objects footer: the file name, then save the object list
 *  (items by name, pose, what each rides on), load one back — also after the
 *  model was imported again — or delete every object. */
export function TransformObjectsFileFooter({ openPicker, pickerElement }: TransformObjectsFileFooterProps) {
  const count = transformState.useSelect((s) => s.objects.length);
  const isResting = useTransformResting();

  return (
    <PanelFileFooter kind="transformObjects">
      <Button
        disabled={count === 0}
        onClick={() => act.downloadJson()}
        tooltip="Save all transform objects to a JSON file named as in Filename, with the date and time added"
        shortcut="transform.save"
      >
        Save…
      </Button>
      <Button
        disabled={isResting}
        onClick={openPicker}
        tooltip="Load transform objects from a JSON file"
        shortcut="transform.load"
      >
        Load…
      </Button>
      <Button
        icon={<IconTrash size={ICON} />}
        disabled={count === 0 || isResting}
        onClick={() => act.clear()}
        tooltip="Delete every transform object — the items go back where the model has them"
        shortcut="transform.clearAll"
      >
        Delete all
      </Button>
      {pickerElement}
    </PanelFileFooter>
  );
}
