import { IconFolderPlus, IconUpload } from '@tabler/icons-react';
import { Button, Collapsible } from '@treDeSpaceUI/widgets';
import { NO_TDP_FILES } from '../model-assets/scanDirectory';
import { FolderField, ImportCancelRow, ImportOptionsRows, StagingSelectButtons, StagingTree } from './importWidgets';
import { pickTdpFiles, pickTdpFolder } from './staging';
import type { StagedImport } from './useStagedImport';

/** Import Manager → cooked .tdp models and .tdpp laser scans (imported
 *  verbatim, no cooking) — what Model Assets → Export writes. */
export function TdpSection({ si }: { si: StagedImport }) {
  return (
    <Collapsible
      title="Import TDP"
      defaultOpen={false}
      info={
        <>
          Cooked TreDeSpace files — <code>.tdp</code> models and <code>.tdpp</code> laser scans — imported verbatim, no
          cooking needed (fastest import). Pick individual files, one folder, or a whole folder tree (such as a Model
          Assets export); then tick the files you want and Import. Scans are copied as a stream, so large ones are fine.
        </>
      }
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-2">
          <Button
            icon={<IconUpload size={14} />}
            onClick={() => void pickTdpFiles().then(si.stage)}
            tooltip="Pick individual .tdp / .tdpp files to import"
            shortcut="assets.tdp.pickFiles"
          >
            Select files…
          </Button>
          <Button
            icon={<IconFolderPlus size={14} />}
            onClick={() => void pickTdpFolder(false).then(si.stage)}
            tooltip="Pick a folder — .tdp / .tdpp files at its top level only"
            shortcut="assets.tdp.pickFolder"
          >
            Select folder…
          </Button>
          <Button
            icon={<IconFolderPlus size={14} />}
            onClick={() => void pickTdpFolder(true).then(si.stage)}
            tooltip="Pick a folder and scan every subfolder for .tdp / .tdpp files — e.g. a Model Assets export"
            shortcut="assets.tdp.pickFolderSub"
          >
            Folder + subfolders…
          </Button>
        </div>
        {si.staged?.kind === 'tdp' && (
          <>
            {si.staged.tree && (
              <div className="flex flex-wrap gap-2">
                <StagingSelectButtons si={si} />
              </div>
            )}
            <StagingTree si={si} emptyText={NO_TDP_FILES} />
            {!si.staged.tree && (
              <div className="text-[11px] text-slate-500">{si.selectedFiles().length} file(s) staged</div>
            )}
            <ImportOptionsRows formats={['tdp', 'tdpp']} />
            <FolderField value={si.folder} onChange={si.setFolder} />
            <ImportCancelRow si={si} tooltip="Import the selected .tdp models and .tdpp scans into their stores" />
          </>
        )}
      </div>
    </Collapsible>
  );
}
