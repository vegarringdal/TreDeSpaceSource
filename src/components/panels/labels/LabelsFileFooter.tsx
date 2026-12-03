import { IconDownload, IconTrash, IconUpload } from '@tabler/icons-react';
import { Button, readFileText, useFilePicker } from '@treDeSpaceUI/widgets';
import { useEffect } from 'react';
import { saveFilesActions } from '../../../state/saveFiles/saveFiles.actions';
import { labelsActions as act } from '../../../state/viewer/labels.actions';
import { labelsState } from '../../../state/viewer/labels.state';
import { dialogs } from '../../dialogs/dialogs.actions';
import { PanelFileFooter } from '../../shared/save-file/PanelFileFooter';
import { registerLabelsLoad } from './labelsPanel';

/** The Labels footer: the file name, then JSON save / load (it owns the file
 *  picker and the labels.load hotkey hook-up) and Delete all. */
export function LabelsFileFooter() {
  const hasLabels = labelsState.useSelect((s) => s.items.length > 0);
  const picker = useFilePicker('application/json,.json', handleFile);

  function handleFile(file: File): void {
    readFileText(file, (text) => {
      try {
        const n = act.importJson(text);
        saveFilesActions.markLoaded('labels', file.name);
        dialogs.success(`Loaded ${n} label(s).`);
      } catch (e) {
        dialogs.warn(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    });
  }

  // let the labels.load hotkey pop the file picker even from outside the panel
  useEffect(() => {
    registerLabelsLoad(picker.open);
    return () => registerLabelsLoad(null);
  }, [picker.open]);

  return (
    <PanelFileFooter kind="labels">
      <Button
        icon={<IconDownload size={14} />}
        disabled={!hasLabels}
        tooltip="Save all labels to a JSON file named as in Filename, with the date and time added"
        shortcut="labels.save"
        onClick={act.downloadJson}
      >
        Save…
      </Button>
      <Button
        icon={<IconUpload size={14} />}
        tooltip="Load labels from a JSON file (replaces the current labels)"
        shortcut="labels.load"
        onClick={picker.open}
      >
        Load…
      </Button>
      <Button
        icon={<IconTrash size={14} />}
        disabled={!hasLabels}
        tooltip="Delete every label"
        shortcut="labels.clear"
        onClick={act.clearAll}
      >
        Delete all
      </Button>
      {picker.element}
    </PanelFileFooter>
  );
}
