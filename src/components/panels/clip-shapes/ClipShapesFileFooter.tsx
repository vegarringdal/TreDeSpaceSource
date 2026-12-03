import { IconTrash } from '@tabler/icons-react';
import { Button, readFileText, useFilePicker } from '@treDeSpaceUI/widgets';
import { useEffect } from 'react';
import { saveFilesActions } from '../../../state/saveFiles/saveFiles.actions';
import { clipShapesActions as act } from '../../../state/viewer/clipShapes.actions';
import { clipShapesState } from '../../../state/viewer/clipShapes.state';
import { dialogs } from '../../dialogs/dialogs.actions';
import { PanelFileFooter } from '../../shared/save-file/PanelFileFooter';
import { registerClipShapesLoad } from './clipShapesPanel';

/** The Clip Shapes footer: the file name, then JSON save / load of the shape
 *  set (it owns the file picker and the clip.shape.load hotkey hook-up) and
 *  Delete all. */
export function ClipShapesFileFooter() {
  const hasShapes = clipShapesState.useSelect((s) => s.shapes.length > 0);
  const picker = useFilePicker('application/json,.json', handleFile);

  function handleFile(file: File): void {
    readFileText(file, (text) => {
      try {
        const n = act.importJson(text);
        saveFilesActions.markLoaded('clipShapes', file.name);
        dialogs.success(`Loaded ${n} clip shape(s).`);
      } catch (e) {
        dialogs.warn(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    });
  }

  // let the clip.shape.load hotkey pop the file picker
  useEffect(() => {
    registerClipShapesLoad(picker.open);
    return () => registerClipShapesLoad(null);
  }, [picker.open]);

  return (
    <PanelFileFooter kind="clipShapes">
      <Button
        onClick={() => act.downloadJson()}
        tooltip="Save all shapes to a JSON file named as in Filename, with the date and time added"
        shortcut="clip.shape.save"
      >
        Save…
      </Button>
      <Button onClick={picker.open} tooltip="Load shapes from a JSON file" shortcut="clip.shape.load">
        Load…
      </Button>
      <Button
        icon={<IconTrash size={14} />}
        disabled={!hasShapes}
        onClick={() => act.clear()}
        tooltip="Delete every shape"
        shortcut="clip.shape.clear"
      >
        Delete all
      </Button>
      {picker.element}
    </PanelFileFooter>
  );
}
