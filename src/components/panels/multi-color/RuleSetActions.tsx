import { IconDownload, IconEraser, IconTrash, IconUpload } from '@tabler/icons-react';
import { Button, readFileText, useFilePicker } from '@treDeSpaceUI/widgets';
import { useContext } from 'react';
import { saveFilesActions } from '../../../state/saveFiles/saveFiles.actions';
import { viewerActions } from '../../../state/viewer/viewer.actions';
import { PanelFileFooter } from '../../shared/save-file/PanelFileFooter';
import { MultiColorCtx } from './multiColorContext';

const DEFAULT_LOADED_SLOT = 'setColor';

/** Set Color's footer: the file name, then Save / Load / Delete all, Reset
 *  all — at the bottom like the Settings panel's, out of the way of the
 *  rules. The buttons wrap onto a second line in a narrow panel. */
export function RuleSetActions() {
  const { store, act, loadedSlot = DEFAULT_LOADED_SLOT } = useContext(MultiColorCtx);
  const s = store.use();
  const picker = useFilePicker('.json', handleFile);

  function handleFile(file: File): void {
    readFileText(file, (text) => {
      if (act.loadFromText(text)) {
        saveFilesActions.markLoaded(loadedSlot, file.name);
      }
    });
  }

  return (
    <PanelFileFooter kind="setColor" loadedSlot={loadedSlot}>
      <Button
        icon={<IconDownload size={14} />}
        tooltip="Save the rule set (mode + rules) to a JSON file named as in Filename, with the date and time added"
        shortcut="multiColor.save"
        onClick={act.saveToFile}
      >
        Save
      </Button>
      <Button
        icon={<IconUpload size={14} />}
        tooltip="Load a rule set from a JSON file (replaces the current rules)"
        shortcut="multiColor.load"
        onClick={picker.open}
      >
        Load
      </Button>
      <Button
        icon={<IconTrash size={14} />}
        disabled={s.rules.length === 0}
        tooltip="Delete every rule (the run mode is kept)"
        shortcut="multiColor.clear"
        onClick={act.clearRules}
      >
        Delete all
      </Button>
      <Button
        icon={<IconEraser size={14} />}
        tooltip="Unhide all + reset every color and opacity override on the model (the rules are kept)"
        shortcut="selection.clearOverrides"
        onClick={() => void viewerActions.clearAllOverrides()}
      >
        Reset all
      </Button>
      {picker.element}
    </PanelFileFooter>
  );
}
