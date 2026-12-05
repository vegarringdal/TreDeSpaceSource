// SQL Reports Save… / Load… for the selected store (the panel's file footer
// and the sql.reports.save / .load hotkeys). The format and the checks are
// pure, in reportsFile.ts.
import { dialogs } from '../../components/dialogs/dialogs.actions';
import { consoleActions } from '../../components/panels/console/console.actions';
import { saveFilesActions } from '../saveFiles/saveFiles.actions';
import { sqlAssetsState } from '../sqlAssets/sqlAssets.state';
import { loadMismatches, type MergeMode, parseReportsFile, serializeReports } from './reportsFile';
import { sqlReportsActions } from './sqlReports.actions';
import { sqlReportsState } from './sqlReports.state';

const LOAD_TITLE = 'Load SQL reports';

/** The selected store's reports, or none without a store. */
function storeReports() {
  const { store, reports } = sqlReportsState.get();
  return store ? reports.filter((r) => r.store === store) : [];
}

/** Ask before a load that does not fit the store; true = go on. */
function confirmMismatch(lines: readonly string[], count: number, store: string): Promise<boolean> {
  if (lines.length === 0) {
    return Promise.resolve(true);
  }
  return dialogs.confirm(`${lines.join('\n')}\n\nLoad the ${count} report(s) into "${store}" anyway?`, {
    title: LOAD_TITLE,
    okLabel: 'Continue',
  });
}

/** Append or replace when the store already has reports; null = cancelled. */
async function askMergeMode(existing: number, count: number, store: string): Promise<MergeMode | null> {
  if (existing === 0) {
    return 'replace';
  }
  const answer = await dialogs.ask(
    `"${store}" already has ${existing} report(s). Append the file's ${count} report(s) to them, or replace them?`,
    { title: LOAD_TITLE, okLabel: 'Append', altLabel: 'Replace' },
  );
  if (answer === 'cancel') {
    return null;
  }
  return answer === 'ok' ? 'append' : 'replace';
}

export const sqlReportsFileActions = {
  /** Save the selected store's reports to a JSON file named as in Filename. */
  async save(): Promise<void> {
    const { store } = sqlReportsState.get();
    const reports = storeReports();
    if (!store || reports.length === 0) {
      return;
    }
    const result = await saveFilesActions.saveText('sqlReports', serializeReports(store, reports));
    if (result.data?.saved) {
      consoleActions.log('info', `Reports: saved ${reports.length} report(s) of "${store}" to ${result.data.fileName}`);
    }
  },

  /**
   * Load a reports file into the selected store. Asks first when it does not
   * fit (saved from another store, or main databases the store lacks:
   * Continue / Cancel), then — when the store already has reports — whether
   * to append to them or replace them.
   */
  async load(text: string, fileName: string): Promise<void> {
    const { store } = sqlReportsState.get();
    if (!store) {
      dialogs.warn('Pick a store first — the reports are loaded into the selected store.', LOAD_TITLE);
      return;
    }
    const parsed = parseReportsFile(text);
    if (parsed.error || !parsed.data) {
      dialogs.warn(`Load failed: ${parsed.error?.msg ?? 'unknown error'}`, LOAD_TITLE);
      return;
    }

    const file = parsed.data;
    const storeDbs = new Set(
      sqlAssetsState
        .get()
        .dbs.filter((d) => d.store === store)
        .map((d) => d.path),
    );
    const count = file.reports.length;
    if (!(await confirmMismatch(loadMismatches(file, store, storeDbs), count, store))) {
      return;
    }
    const mode = await askMergeMode(storeReports().length, count, store);
    if (!mode) {
      return;
    }
    await sqlReportsActions.loadInto(store, file.reports, mode);
    saveFilesActions.markLoaded('sqlReports', fileName);
    dialogs.success(`${mode === 'append' ? 'Appended' : 'Loaded'} ${count} report(s) into "${store}".`);
  },
};
