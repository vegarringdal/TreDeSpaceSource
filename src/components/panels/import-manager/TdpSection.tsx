import { NO_TDP_FILES } from '../model-assets/scanDirectory';
import { CookedImportSection } from './CookedImportSection';
import type { StagedImport } from './useStagedImport';

/** Import Manager → cooked .tdp models (imported verbatim, no cooking).
 *  Laser scans (.tdpp) have their own section, with their own store. */
export function TdpSection({ si }: { si: StagedImport }) {
  return (
    <CookedImportSection
      si={si}
      kind="tdp"
      title="Import TDP"
      what=".tdp files"
      emptyText={NO_TDP_FILES}
      importTooltip="Import the selected .tdp files into the chosen store"
      info={
        <>
          Cooked TreDeSpace <code>.tdp</code> models — imported verbatim, no cooking needed (fastest import). Pick
          individual files, one folder, or a whole folder tree (such as a Model Assets export); then tick the files you
          want and Import. Laser scans (<code>.tdpp</code>) are imported under Import TDPP.
        </>
      }
    />
  );
}
