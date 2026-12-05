// SQL Reports Save… / Load…: the file format, its parser, the checks before a
// load and the append / replace merge. Pure — the dialogs and the store write
// live in sqlReportsFile.actions.ts.
import type { Result } from '../../lib/result';
import type { ReportDef, ReportFilter, ReportType } from './sqlReports.state';

// -----------------------------------------------------------------------------
// types
// -----------------------------------------------------------------------------

/** What a reports file holds: the store it was saved from (null for a bare
 *  SQL_Reports.json array, which does not name it) and its reports. */
export type ReportsFile = Readonly<{ store: string | null; reports: ReportDef[] }>;

export type MergeMode = 'append' | 'replace';

// -----------------------------------------------------------------------------
// constants
// -----------------------------------------------------------------------------

/** Tags a saved reports file. */
export const REPORTS_FILE_FORMAT = 'tredespace.sqlReports';
const REPORTS_FILE_VERSION = 1;
const REPORT_TYPES: readonly ReportType[] = ['TABLE', 'COLORING', 'DETAIL'];

// -----------------------------------------------------------------------------
// helpers
// -----------------------------------------------------------------------------

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const isReportType = (v: unknown): v is ReportType => REPORT_TYPES.some((t) => t === v);
const isFilter = (v: unknown): v is ReportFilter =>
  isRecord(v) && (v.kind === 'INPUT' || v.kind === 'DROPDOWN') && typeof v.key === 'string';

/** One report from the file, missing fields defaulted; null when it is not a
 *  report at all (no name or no SQL). */
function toReport(v: unknown, newId: () => string): ReportDef | null {
  if (!isRecord(v) || typeof v.name !== 'string' || typeof v.sql !== 'string') {
    return null;
  }
  const types = Array.isArray(v.types) ? v.types.filter(isReportType) : [];
  return {
    id: str(v.id) || newId(),
    store: str(v.store),
    db: str(v.db),
    name: v.name,
    description: str(v.description),
    types: types.length > 0 ? types : ['TABLE'],
    sql: v.sql,
    databases: strings(v.databases),
    filters: Array.isArray(v.filters) ? v.filters.filter(isFilter) : [],
  };
}

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

/** A store's reports as a file to save. */
export function serializeReports(store: string, reports: readonly ReportDef[]): string {
  return JSON.stringify({ format: REPORTS_FILE_FORMAT, version: REPORTS_FILE_VERSION, store, reports }, null, 2);
}

/**
 * Parse a reports file: a saved one (`{ format, store, reports }`) or a
 * store's own SQL_Reports.json (a bare array). Entries that are not reports
 * are dropped; a file with none is an error.
 */
export function parseReportsFile(text: string, newId: () => string = () => crypto.randomUUID()): Result<ReportsFile> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    return { error: { err, msg: 'The file is not valid JSON.' } };
  }
  const list = Array.isArray(json) ? json : isRecord(json) ? json.reports : undefined;
  if (!Array.isArray(list)) {
    return { error: { err: json, msg: 'The file holds no SQL reports.' } };
  }
  const reports = list.map((r) => toReport(r, newId)).filter((r): r is ReportDef => r !== null);
  if (reports.length === 0) {
    return { error: { err: json, msg: 'The file holds no SQL reports.' } };
  }
  const store = isRecord(json) && typeof json.store === 'string' ? json.store : null;
  return { data: { store, reports } };
}

/**
 * What does not fit when loading `file` into `store`: the store it was saved
 * from, when that is another one, and main databases the store does not have
 * (`storeDbs` = the store's database paths). Empty = it fits.
 */
export function loadMismatches(file: ReportsFile, store: string, storeDbs: ReadonlySet<string>): string[] {
  const out: string[] = [];
  if (file.store !== null && file.store !== store) {
    out.push(`The reports were saved from the store "${file.store}", not "${store}".`);
  }
  const missing = [...new Set(file.reports.map((r) => r.db).filter((db) => db !== '' && !storeDbs.has(db)))];
  if (missing.length > 0) {
    out.push(`Main database(s) not in "${store}": ${missing.join(', ')}.`);
  }
  return out;
}

/**
 * The store's reports after a load: the file's reports stamped with `store`,
 * either instead of the current ones (replace) or after them (append — a
 * report whose id is already taken gets a new id, so both are kept).
 */
export function mergeReports(
  existing: readonly ReportDef[],
  incoming: readonly ReportDef[],
  mode: MergeMode,
  store: string,
  newId: () => string = () => crypto.randomUUID(),
): ReportDef[] {
  const taken = new Set(mode === 'append' ? existing.map((r) => r.id) : []);
  const added = incoming.map((r) => {
    const id = taken.has(r.id) ? newId() : r.id;
    taken.add(id);
    return { ...r, id, store };
  });
  return mode === 'append' ? [...existing, ...added] : added;
}
