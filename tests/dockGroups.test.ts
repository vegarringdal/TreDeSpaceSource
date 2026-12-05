// Dockable: typed events, group / column actions and the strip context menu.
// The manager runs unmounted here (no DOM): every action is plain tree work.
import { describe, expect, it } from 'vitest';
import { DockManager } from '../src/treDeSpaceUI/dockable/DockManager';
import { dockMenuEntries } from '../src/treDeSpaceUI/dockable/dockMenu';
import { type DockEvent, diffDock, snapshotDock } from '../src/treDeSpaceUI/dockable/events';
import { collapsedStripAxis, measureMin, split, tabs } from '../src/treDeSpaceUI/dockable/layout';
import type { PanelDefinition } from '../src/treDeSpaceUI/dockable/types';

const panel = (id: string, extra: Partial<PanelDefinition> = {}): PanelDefinition => ({
  id,
  title: id.toUpperCase(),
  render: () => undefined,
  ...extra,
});

/** ribbon on top (locked furniture), then a row: a left column of three
 *  groups beside the main view. */
function makeDock(): DockManager {
  return new DockManager({
    panels: ['ribbon', 'a', 'b', 'c', 'd', 'main'].map((id) => panel(id, id === 'd' ? { closable: false } : {})),
    layout: split('column', [
      tabs(['ribbon'], { id: 'top', locked: true, collapsible: true }),
      split('row', [split('column', [tabs(['a', 'b'], { id: 'g1' }), tabs(['c'], { id: 'g2' }), tabs(['d'], { id: 'g3' })], undefined, { id: 'left' }), tabs(['main'], { id: 'center' })]),
    ]),
  });
}

const record = (m: DockManager): DockEvent[] => {
  const seen: DockEvent[] = [];
  m.onAny((e) => seen.push(e));
  return seen;
};

describe('dock events', () => {
  it('tells a real close from a layout swap', () => {
    const m = makeDock();
    const seen = record(m);
    m.closePanel('c');
    m.loadLayout(split('column', [tabs(['ribbon'], { id: 'top', locked: true }), tabs(['main'], { id: 'center' })]));
    expect(seen.filter((e) => e.type === 'close')).toEqual([
      { type: 'close', panelId: 'c', real: true },
      { type: 'close', panelId: 'a', real: false },
      { type: 'close', panelId: 'b', real: false },
      { type: 'close', panelId: 'd', real: false },
    ]);
  });

  it('reports collapse, activate and float with their ids', () => {
    const m = makeDock();
    const seen = record(m);
    m.toggleCollapse('g2');
    m.focusPanel('b');
    m.floatPanel('c');
    expect(seen).toContainEqual({ type: 'collapse', nodeId: 'g2', collapsed: true, panels: ['c'] });
    expect(seen).toContainEqual({ type: 'activate', panelId: 'b', nodeId: 'g1' });
    expect(seen.find((e) => e.type === 'float')).toMatchObject({ type: 'float', panelId: 'c' });
  });

  it('on() only passes its own type', () => {
    const m = makeDock();
    const opened: string[] = [];
    m.on('open', (e) => opened.push(e.panelId));
    m.closePanel('c');
    m.openPanel('c');
    expect(opened).toEqual(['c']);
  });

  it('diffs snapshots in a fixed order and reports a new panel as open only', () => {
    const before = snapshotDock(tabs(['a'], { id: 'g' }), []);
    const after = snapshotDock(tabs(['a', 'b'], { id: 'g', activePanel: 'b' }), []);
    expect(diffDock(before, after, new Set())).toEqual([{ type: 'open', panelId: 'b' }]);
  });
});

describe('group and column actions', () => {
  it('finds the column a group is stacked in', () => {
    const m = makeDock();
    expect(m.columnOf('g2')).toBe('left');
    expect(m.columnOf('center')).toBeNull();
  });

  it('closes a group but the given tab, or a whole column but unclosable panels', () => {
    const m = makeDock();
    m.closeAll('g1', { except: 'b' });
    expect(m.panelsIn('g1')).toEqual(['b']);
    m.closeAll('left');
    expect(m.isOpen('b') || m.isOpen('c')).toBe(false);
    expect(m.isOpen('d')).toBe(true);
  });

  it('collapses all but the kept group in one change, leaving furniture alone', () => {
    const m = makeDock();
    const v = m.version;
    m.collapseAll({ except: ['center'] });
    expect(m.version).toBe(v + 1);
    expect(['g1', 'g2', 'g3'].map((id) => m.isCollapsed(id))).toEqual([true, true, true]);
    expect(m.isCollapsed('center')).toBe(false);
    expect(m.isCollapsed('top')).toBe(false);
    m.expandAll();
    expect(m.groupsIn().some((id) => m.isCollapsed(id))).toBe(false);
  });
});

describe('panels left out of bulk actions', () => {
  /** `main` opts out; `b` opts out but shares g1 with `a`. */
  function makeOptOutDock(): DockManager {
    return new DockManager({
      panels: ['ribbon', 'a', 'b', 'c', 'd', 'main'].map((id) =>
        panel(id, id === 'main' || id === 'b' ? { bulkActions: false } : {}),
      ),
      layout: split('column', [
        tabs(['ribbon'], { id: 'top', locked: true, collapsible: true }),
        split('row', [split('column', [tabs(['a', 'b'], { id: 'g1' }), tabs(['c'], { id: 'g2' }), tabs(['d'], { id: 'g3' })], undefined, { id: 'left' }), tabs(['main'], { id: 'center' })]),
      ]),
    });
  }

  it('collapse all and expand all skip a group holding one, without naming it', () => {
    const m = makeOptOutDock();
    m.collapseAll();
    expect(['g1', 'g2', 'g3', 'center'].map((id) => m.isCollapsed(id))).toEqual([false, true, true, false]);
    m.toggleCollapse('center');
    m.expandAll();
    expect(m.isCollapsed('center')).toBe(true);
    expect(m.isCollapsed('g2')).toBe(false);
  });

  it('close all skips it, but its own close still works', () => {
    const m = makeOptOutDock();
    m.closeAll('left');
    expect(m.openPanels().filter((id) => ['a', 'b', 'c', 'd'].includes(id))).toEqual(['b']);
    m.closePanel('b');
    expect(m.isOpen('b')).toBe(false);
  });

  it('keeps its own menu rows, and counts it out of the group rows', () => {
    const m = makeOptOutDock();
    const rows = dockMenuEntries(m, { x: 0, y: 0, nodeId: 'center', panelId: 'main' }).filter((e) => e !== 'separator');
    expect(rows.map((e) => e.label)).toContain('Close');
    expect(rows.find((e) => e.label === 'Collapse')?.isDisabled).toBe(false);
    m.closePanel('a');
    const g1 = dockMenuEntries(m, { x: 0, y: 0, nodeId: 'g1', panelId: 'b' }).filter((e) => e !== 'separator');
    expect(g1.find((e) => e.label === 'Collapse others in column')?.isDisabled).toBe(false);
  });
});

describe('strip context menu', () => {
  const labels = (m: DockManager, nodeId: string, panelId: string | null) =>
    dockMenuEntries(m, { x: 0, y: 0, nodeId, panelId }).map((e) => (e === 'separator' ? '—' : e.label));

  it('offers tab, group and column rows for a tab stacked in a column', () => {
    expect(labels(makeDock(), 'g1', 'a')).toEqual([
      'Close',
      'Close others',
      'Close group',
      'Close all in column',
      '—',
      'Float',
      '—',
      'Collapse',
      'Collapse others in column',
      'Collapse column',
      'Collapse all',
      'Expand all',
    ]);
  });

  it('collapses the whole dock from any strip, leaving locked furniture', () => {
    const m = makeDock();
    const row = dockMenuEntries(m, { x: 0, y: 0, nodeId: 'center', panelId: 'main' }).find(
      (e) => e !== 'separator' && e.action === 'collapseAll',
    );
    if (row && row !== 'separator') {
      row.run();
    }
    expect(['g1', 'g2', 'g3', 'center', 'top'].map((id) => m.isCollapsed(id))).toEqual([true, true, true, true, false]);
  });

  it('explains every row, and lets the host add a hotkey or replace the text', () => {
    const m = new DockManager({
      panels: [panel('a'), panel('b')],
      layout: tabs(['a', 'b'], { id: 'g' }),
      menuRows: { collapseAll: { shortcut: 'view.collapse' }, expandAll: { tooltip: 'Open all', shortcut: 'view.expand' } },
    });
    const rows = dockMenuEntries(m, { x: 0, y: 0, nodeId: 'g', panelId: 'a' }).filter((e) => e !== 'separator');
    expect(rows.filter((e) => e.action !== 'collapseAll').every((e) => !!e.tooltip)).toBe(true);
    // a hotkey without text: the binding's description explains the row
    expect(rows.find((e) => e.action === 'collapseAll')).toMatchObject({ tooltip: undefined, shortcut: 'view.collapse' });
    expect(rows.find((e) => e.action === 'expandAll')).toMatchObject({ tooltip: 'Open all', shortcut: 'view.expand' });
  });

  it('leaves out close rows for an unclosable panel, and column rows outside a column', () => {
    const m = makeDock();
    expect(labels(m, 'g3', 'd')).not.toContain('Close');
    expect(labels(m, 'center', null)).not.toContain('Close all in column');
  });

  it('runs a row', () => {
    const m = makeDock();
    const row = dockMenuEntries(m, { x: 0, y: 0, nodeId: 'g1', panelId: 'a' }).find(
      (e) => e !== 'separator' && e.label === 'Collapse others in column',
    );
    if (row && row !== 'separator') {
      row.run();
    }
    expect(['g1', 'g2', 'g3'].map((id) => m.isCollapsed(id))).toEqual([false, true, true]);
  });
});

describe('fully collapsed split', () => {
  it('lines its strips up along the rail or header it becomes, not its own direction', () => {
    // a side-by-side pair collapsed into a rail beside the 3D view stacks top to bottom
    expect(collapsedStripAxis('row')).toBe('column');
    expect(collapsedStripAxis('column')).toBe('row');
  });

  it('is one strip wide, whatever its own direction', () => {
    const env = { headerHeight: 22, splitterSize: 6, panelMin: () => ({ width: 100, height: 60 }) };
    const pair = split('row', [tabs(['a'], { collapsed: true }), tabs(['b'], { collapsed: true })]);
    expect(measureMin(split('column', [pair, tabs(['c'], { collapsed: true })]), env).width).toBe(22);
    expect(measureMin(pair, env).width).toBe(22);
  });
});

describe('collapsed group size', () => {
  it('keeps every row of a wrapped strip when collapsed', () => {
    const env = { headerHeight: 22, splitterSize: 6, panelMin: () => ({ width: 100, height: 60 }), stripHeight: () => 46 };
    expect(measureMin(tabs(['a', 'b'], { collapsed: true }), env).height).toBe(46);
  });
});
