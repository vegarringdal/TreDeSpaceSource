import { IconFolderDown } from '@tabler/icons-react';
import { Button, TextInput } from '@treDeSpaceUI/widgets';
import { canPickSaveLocation } from '../../../lib/saveFilePicker';
import { saveFilesActions } from '../../../state/saveFiles/saveFiles.actions';
import { SAVE_FILE_DEFAULTS, type SaveFileKind, saveFilesState } from '../../../state/saveFiles/saveFiles.state';

type FileNameRowProps = Readonly<{
  kind: SaveFileKind;
  /** Label column width in px. */
  labelWidth?: number;
  className?: string;
}>;

const LABEL_WIDTH = 64;
const ICON = 14;
const FILE_NAME_TOOLTIP = 'The name of the saved file. The date and time are added: {FILENAME}_YYYY_MM_DD_HHMM';
const SAVE_AS_ON = 'Save as is on: Save opens a save dialog, so you choose the folder (and can change the name)';
const SAVE_AS_OFF =
  "Save as is off: Save downloads to the browser's download folder. Turn it on to choose the folder in a save dialog";
const SAVE_AS_UNSUPPORTED =
  "Save as is not available here (this browser, or the page the viewer is embedded in, has no save dialog) — Save downloads to the browser's download folder";

function describeSaveAs(canPick: boolean, isSaveAs: boolean): string {
  if (!canPick) {
    return SAVE_AS_UNSUPPORTED;
  }

  return isSaveAs ? SAVE_AS_ON : SAVE_AS_OFF;
}

/** "Filename:" + the base name the next save of `kind` writes (the save adds
 *  `_YYYY_MM_DD_HHMM` + the extension; ✕ puts the default name back), and the Save as
 *  toggle: on, Save asks where to save instead of downloading. */
export function FileNameRow({ kind, labelWidth = LABEL_WIDTH, className = '' }: FileNameRowProps) {
  const name = saveFilesState.useSelect((s) => s.names[kind]);
  const isSaveAs = saveFilesState.useSelect((s) => s.saveAs[kind]);
  const canPick = canPickSaveLocation();
  const fallback = SAVE_FILE_DEFAULTS[kind];

  return (
    <div className={`flex min-w-0 items-center gap-1 ${className}`}>
      <TextInput
        label="Filename:"
        labelPosition="left"
        labelWidth={labelWidth}
        className="min-w-0 flex-1"
        value={name}
        placeholder={fallback}
        tooltip={FILE_NAME_TOOLTIP}
        onChange={(v) => saveFilesActions.setName(kind, v)}
        onClear={() => saveFilesActions.setName(kind, fallback)}
      />
      <Button
        iconOnly
        icon={<IconFolderDown size={ICON} />}
        active={canPick && isSaveAs}
        disabled={!canPick}
        tooltip={describeSaveAs(canPick, isSaveAs)}
        onClick={() => saveFilesActions.toggleSaveAs(kind)}
      />
    </div>
  );
}
