import { IconDeviceFloppy, IconFilePlus, IconFolderOpen } from '@tabler/icons-react';
import { RibbonButton, RibbonSection, RibbonSlot } from '@treDeSpaceUI/widgets';
import { animationDocState } from '../../../state/animation/animationDoc.state';
import { animationFileActions } from '../../../state/animation/animationFile.actions';
import { FileNameRow } from '../../shared/save-file/FileNameRow';
import { LoadedFileLine } from '../../shared/save-file/LoadedFileLine';

const SAVE_TOOLTIP =
  'Download the animation (overlay styles included) as a .tdanim.json named as in Filename, with the date and time added';
/** The mini buttons fill their third of the slot (they size to the column by default). */
const ROW_BUTTON = '!h-full !justify-center';

/** Load/Save: the last opened file, the Filename field, and New, Open, Save
 *  under it — one ribbon column in three rows. */
export function AnimFileGroups() {
  const isDirty = animationDocState.useSelect((s) => s.dirty);

  return (
    <RibbonSection title="Load/Save">
      <RibbonSlot size="big" className="w-64">
        <div className="grid h-full grid-rows-3 gap-[2px]">
          <div className="flex min-w-0 items-center">
            <LoadedFileLine slot="animations" className="w-full" />
          </div>
          <div className="flex min-w-0 items-center">
            <FileNameRow kind="animations" className="w-full" />
          </div>
          <div className="grid grid-cols-3 gap-0.5">
            <RibbonButton
              size="mini"
              className={ROW_BUTTON}
              icon={<IconFilePlus />}
              label="New"
              tooltip="Start a new, empty animation"
              shortcut="animation.file.new"
              onClick={() => void animationFileActions.newAnimation()}
            />
            <RibbonButton
              size="mini"
              className={ROW_BUTTON}
              icon={<IconFolderOpen />}
              label="Open"
              tooltip="Open an animation file (*.tdanim.json)"
              shortcut="animation.file.open"
              onClick={() => void animationFileActions.open()}
            />
            <RibbonButton
              size="mini"
              className={ROW_BUTTON}
              icon={<IconDeviceFloppy />}
              label={isDirty ? 'Save*' : 'Save'}
              tooltip={isDirty ? `${SAVE_TOOLTIP} — the * means it has unsaved changes` : SAVE_TOOLTIP}
              shortcut="animation.file.save"
              onClick={animationFileActions.save}
            />
          </div>
        </div>
      </RibbonSlot>
    </RibbonSection>
  );
}
