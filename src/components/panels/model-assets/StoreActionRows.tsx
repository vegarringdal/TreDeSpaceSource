import { IconDownload, IconFileExport, IconTrash } from '@tabler/icons-react';
import { Button } from '@treDeSpaceUI/widgets';
import { assetsActions as act } from '../../../state/assets/assets.actions';
import { dialogs } from '../../dialogs/dialogs.actions';

type StoreActionRowsProps = Readonly<{
  visibleIds: string[];
}>;

/** The destructive and load/export button rows, acting on the selected
 *  assets SHOWN in the list across every store (the search filter applies —
 *  "shown" is about the list, not the 3D view). To clear a
 *  whole store, click its section band (selects everything under it), then
 *  Delete. */
export function StoreActionRows({ visibleIds }: StoreActionRowsProps) {
  const handleDelete = () => {
    void dialogs
      .confirm(`Delete ${visibleIds.length} asset(s) from their store(s)?`, { okLabel: 'Delete' })
      .then((ok) => {
        if (ok) {
          void act.removeSelected(visibleIds);
        }
      });
  };

  return (
    <div className="flex shrink-0 items-center gap-2">
      <Button
        icon={<IconTrash size={14} />}
        wrap
        grow
        disabled={visibleIds.length === 0}
        onClick={handleDelete}
        tooltip="Delete the selected assets shown in the list from their stores (the search filter applies)"
      >
        Delete
      </Button>
      <Button
        icon={<IconDownload size={14} />}
        wrap
        grow
        disabled={visibleIds.length === 0}
        onClick={() => void act.loadSelected(visibleIds)}
        tooltip="Load the selected assets shown in the list into the viewer (the search filter applies)"
      >
        Load
      </Button>
      <Button
        icon={<IconDownload size={14} className="rotate-180" />}
        wrap
        grow
        disabled={visibleIds.length === 0}
        onClick={() => void act.unloadSelected(visibleIds)}
        tooltip="Unload the selected assets shown in the list from the viewer (files stay in the store)"
      >
        Unload
      </Button>
      <Button
        icon={<IconFileExport size={14} />}
        wrap
        grow
        disabled={visibleIds.length === 0}
        onClick={() => void act.exportSelected(visibleIds)}
        tooltip="A pure export of the files: copies the selected files shown in the list — models as .tdp, laser scans as .tdpp — as stored, into a folder you pick. The folders include the store — <store>/<library folders>/<name>.tdp. Files are streamed, so large scans are fine. Nothing needs to be loaded, and 3D colours or hidden items do not matter (the search filter applies)"
      >
        Export
      </Button>
    </div>
  );
}
