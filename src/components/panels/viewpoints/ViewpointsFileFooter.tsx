import { IconDownload, IconTrash, IconUpload } from '@tabler/icons-react';
import { Button } from '@treDeSpaceUI/widgets';
import { viewpointsActions as act } from '../../../state/viewer/viewpoints.actions';
import { PanelFileFooter } from '../../shared/save-file/PanelFileFooter';
import { useViewpointsFilePicker } from './useViewpointsFilePicker';

type ViewpointsFileFooterProps = Readonly<{
  hasViewpoints: boolean;
}>;

/** The Viewpoint Editor's footer: the file name, then save / load every
 *  viewpoint and delete them all. */
export function ViewpointsFileFooter({ hasViewpoints }: ViewpointsFileFooterProps) {
  const picker = useViewpointsFilePicker();

  return (
    <PanelFileFooter kind="viewpoints">
      <Button
        icon={<IconDownload size={14} />}
        tooltip="Save every viewpoint to a JSON file named as in Filename, with the date and time added"
        shortcut="viewpoints.save"
        onClick={() => act.saveToFile()}
      >
        Save
      </Button>
      <Button
        icon={<IconUpload size={14} />}
        tooltip="Load viewpoints from a JSON file (replaces the current set)"
        shortcut="viewpoints.load"
        onClick={picker.open}
      >
        Load
      </Button>
      <Button
        icon={<IconTrash size={14} />}
        disabled={!hasViewpoints}
        tooltip="Delete every viewpoint — a live viewpoint's content goes back to the scene first"
        shortcut="viewpoints.deleteAll"
        onClick={() => void act.removeAll()}
      >
        Delete all
      </Button>
      {picker.element}
    </PanelFileFooter>
  );
}
