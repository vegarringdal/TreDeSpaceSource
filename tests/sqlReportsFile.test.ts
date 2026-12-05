// SQL Reports Save… / Load…: the file format, the checks asked about before a
// load, and the append / replace merge.
import { describe, expect, it } from 'vitest';
import {
  loadMismatches,
  mergeReports,
  parseReportsFile,
  serializeReports,
} from '../src/state/sqlReports/reportsFile';
import { emptyReport } from '../src/state/sqlReports/sqlReports.state';

const report = (id: string, store: string, db = '') => ({ ...emptyReport(id, store, db), name: `R ${id}` });
let seq = 0;
const nextId = () => `new${++seq}`;

describe('reports file', () => {
  it('round-trips a store and its reports', () => {
    const text = serializeReports('plant', [report('a', 'plant', 'sql_assets/plant/x.db')]);
    const parsed = parseReportsFile(text);
    expect(parsed.data?.store).toBe('plant');
    expect(parsed.data?.reports.map((r) => [r.id, r.db])).toEqual([['a', 'sql_assets/plant/x.db']]);
  });

  it("reads a store's own SQL_Reports.json array, which names no store", () => {
    const parsed = parseReportsFile(JSON.stringify([{ id: 'a', name: 'A', sql: 'select 1' }]), nextId);
    expect(parsed.data?.store).toBeNull();
    expect(parsed.data?.reports[0]).toMatchObject({ id: 'a', db: '', types: ['TABLE'], filters: [] });
  });

  it('drops entries that are not reports, and fails on a file with none', () => {
    const parsed = parseReportsFile(JSON.stringify({ reports: [{ name: 'A', sql: 'x' }, { name: 'no sql' }, 5] }), nextId);
    expect(parsed.data?.reports).toHaveLength(1);
    expect(parseReportsFile('{"reports": []}').error?.msg).toMatch(/no SQL reports/);
    expect(parseReportsFile('not json').error?.msg).toMatch(/not valid JSON/);
  });
});

describe('loadMismatches', () => {
  const file = (store: string | null, db = '') => ({ store, reports: [report('a', store ?? '', db)] });

  it('fits a file from the same store whose main databases the store has', () => {
    expect(loadMismatches(file('plant', 'sql_assets/plant/x.db'), 'plant', new Set(['sql_assets/plant/x.db']))).toEqual(
      [],
    );
    expect(loadMismatches(file(null), 'plant', new Set())).toEqual([]);
  });

  it('names another store and main databases the store lacks', () => {
    const lines = loadMismatches(file('other', 'sql_assets/other/y.db'), 'plant', new Set());
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('"other"');
    expect(lines[1]).toContain('sql_assets/other/y.db');
  });
});

describe('mergeReports', () => {
  const existing = [report('a', 'plant'), report('b', 'plant')];

  it('replaces the store reports, stamping the store', () => {
    const out = mergeReports(existing, [report('a', 'other')], 'replace', 'plant', nextId);
    expect(out.map((r) => [r.id, r.store])).toEqual([['a', 'plant']]);
  });

  it('appends after them, giving a taken id a new one so both are kept', () => {
    const out = mergeReports(existing, [report('a', 'other'), report('c', 'other')], 'append', 'plant', nextId);
    expect(out.map((r) => r.id)).toEqual(['a', 'b', expect.stringMatching(/^new/), 'c']);
    expect(out.every((r) => r.store === 'plant')).toBe(true);
  });
});
