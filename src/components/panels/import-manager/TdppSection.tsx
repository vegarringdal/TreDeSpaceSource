import { NO_TDPP_FILES } from '../model-assets/scanDirectory';
import { CookedImportSection } from './CookedImportSection';
import type { StagedImport } from './useStagedImport';

/** Import Manager → cooked .tdpp laser scans, copied as they are (streamed —
 *  scans are GBs) into the store picked here. Leica LGSX / E57 are cooked
 *  under Import LGSX / E57. */
export function TdppSection({ si }: { si: StagedImport }) {
  return (
    <CookedImportSection
      si={si}
      kind="tdpp"
      title="Import TDPP"
      what=".tdpp laser scans"
      emptyText={NO_TDPP_FILES}
      importTooltip="Copy the selected .tdpp scans into the chosen store (streamed, so large scans are fine)"
      info={
        <>
          Cooked TreDeSpace <code>.tdpp</code> laser scans — copied into the store as they are, a piece at a time, so
          scans of several GB are fine. Pick individual files, one folder, or a whole folder tree (such as a Model
          Assets export); then tick the files you want, pick the <b>Store</b>, and Import. Leica <code>.lgsx</code> /{' '}
          <code>.e57</code> scans are cooked under Import LGSX / E57.
        </>
      }
    />
  );
}
