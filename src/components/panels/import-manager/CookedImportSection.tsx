import { IconFolderPlus, IconUpload } from '@tabler/icons-react';
import { Button, Collapsible } from '@treDeSpaceUI/widgets';
import type { ReactNode } from 'react';
import { FolderField, ImportCancelRow, ImportOptionsRows, StagingSelectButtons, StagingTree } from './importWidgets';
import { type CookedKind, pickCookedFiles, pickCookedFolder } from './staging';
import type { StagedImport } from './useStagedImport';

const ICON_SIZE = 14;

type CookedImportSectionProps = Readonly<{
  si: StagedImport;
  kind: CookedKind;
  title: string;
  info: ReactNode;
  /** The file extension as the tooltips name it, e.g. ".tdp files". */
  what: string;
  emptyText: string;
  importTooltip: string;
}>;

/** An Import Manager section for cooked files imported verbatim — Import TDP
 *  (models) and Import TDPP (laser scans): pick files, a folder or a folder
 *  tree, tick files, pick the store, Import. Hotkey ids are
 *  `assets.<kind>.pickFiles` / `.pickFolder` / `.pickFolderSub`. */
export function CookedImportSection({
  si,
  kind,
  title,
  info,
  what,
  emptyText,
  importTooltip,
}: CookedImportSectionProps) {
  return (
    <Collapsible title={title} defaultOpen={false} info={info}>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-2">
          <Button
            icon={<IconUpload size={ICON_SIZE} />}
            onClick={() => void pickCookedFiles(kind).then(si.stage)}
            tooltip={`Pick individual ${what} to import`}
            shortcut={`assets.${kind}.pickFiles`}
          >
            Select files…
          </Button>
          <Button
            icon={<IconFolderPlus size={ICON_SIZE} />}
            onClick={() => void pickCookedFolder(kind, false).then(si.stage)}
            tooltip={`Pick a folder — ${what} at its top level only`}
            shortcut={`assets.${kind}.pickFolder`}
          >
            Select folder…
          </Button>
          <Button
            icon={<IconFolderPlus size={ICON_SIZE} />}
            onClick={() => void pickCookedFolder(kind, true).then(si.stage)}
            tooltip={`Pick a folder and scan every subfolder for ${what} — e.g. a Model Assets export`}
            shortcut={`assets.${kind}.pickFolderSub`}
          >
            Folder + subfolders…
          </Button>
        </div>
        {si.staged?.kind === kind && (
          <>
            {si.staged.tree && (
              <div className="flex flex-wrap gap-2">
                <StagingSelectButtons si={si} />
              </div>
            )}
            <StagingTree si={si} emptyText={emptyText} />
            {!si.staged.tree && (
              <div className="text-[11px] text-slate-500">{si.selectedFiles().length} file(s) staged</div>
            )}
            <ImportOptionsRows formats={[kind]} />
            <FolderField value={si.folder} onChange={si.setFolder} />
            <ImportCancelRow si={si} tooltip={importTooltip} />
          </>
        )}
      </div>
    </Collapsible>
  );
}
