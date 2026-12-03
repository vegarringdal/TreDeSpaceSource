import { IconEye, IconEyeOff, IconTrash } from '@tabler/icons-react';
import { Button } from '@treDeSpaceUI/widgets';
import type { ReactNode } from 'react';
import { measurementsActions as act } from '../../../state/viewer/measurements.actions';
import { measurementsState } from '../../../state/viewer/measurements.state';
import { PanelFileFooter } from '../../shared/save-file/PanelFileFooter';

type MeasurementsFileFooterProps = Readonly<{
  openPicker: () => void;
  pickerElement: ReactNode;
}>;

/** The Measurements footer: the file name, then save every measurement to a
 *  JSON file, load a set back, mute them all in the viewport, or delete them
 *  all. */
export function MeasurementsFileFooter({ openPicker, pickerElement }: MeasurementsFileFooterProps) {
  const { items, muted } = measurementsState.use();

  return (
    <PanelFileFooter kind="measurements">
      <Button
        disabled={items.length === 0}
        onClick={() => act.downloadJson()}
        tooltip="Save all measurements to a JSON file named as in Filename, with the date and time added"
        shortcut="measure.save"
      >
        Save…
      </Button>
      <Button onClick={openPicker} tooltip="Load measurements from a JSON file" shortcut="measure.load">
        Load…
      </Button>
      <Button
        icon={muted ? <IconEye size={14} /> : <IconEyeOff size={14} />}
        active={muted}
        onClick={() => act.toggleMuted()}
        tooltip="Hide/show all measurements in the viewport"
        shortcut="measure.muteAll"
      >
        {muted ? 'Show all' : 'Mute all'}
      </Button>
      <Button
        icon={<IconTrash size={14} />}
        disabled={items.length === 0}
        onClick={() => act.clear()}
        tooltip="Delete every measurement"
        shortcut="measure.clearAll"
      >
        Delete all
      </Button>
      {pickerElement}
    </PanelFileFooter>
  );
}
