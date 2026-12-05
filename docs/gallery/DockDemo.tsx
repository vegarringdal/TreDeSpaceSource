import {
  type DockEvent,
  DockView,
  definePanel,
  type PanelDefinition,
  split,
  tabs,
  useDockManager,
} from '@treDeSpaceUI/dockable';
import { useEffect, useState } from 'react';
import { Section } from './Section';

const dockPanels: PanelDefinition[] = [
  definePanel({
    id: 'hierarchy',
    title: 'Hierarchy',
    tooltip: 'A tab tooltip — set `tooltip` (and `shortcut` for a hotkey footer) on the panel definition',
    minWidth: 140,
    component: () => <div className="p-2 text-slate-400">Drag my tab — dock, split, float.</div>,
  }),
  definePanel({
    id: 'inspector',
    title: 'Inspector',
    minWidth: 110,
    component: () => (
      <div className="p-2 text-slate-400">
        I'm size-locked (padlock above): 140 px is my floor, and divider drags push me as a block.
      </div>
    ),
  }),
  definePanel({
    id: 'properties',
    title: 'Properties',
    minWidth: 150,
    bulkActions: false,
    component: () => (
      <div className="p-2 text-slate-400">
        Panels keep React state across re-docking. I have bulkActions: false — Collapse column, Close all and Expand all
        leave me alone.
      </div>
    ),
  }),
  definePanel({
    id: 'log',
    title: 'Log',
    minWidth: 110,
    component: () => (
      <div className="p-2 text-slate-400">Resizing cascades: when I hit my minimum, my neighbour yields.</div>
    ),
  }),
  definePanel({
    id: 'notes',
    title: 'Notes',
    minWidth: 110,
    component: () => (
      <div className="p-2 text-slate-400">Right-click a tab or strip: close or collapse the group or the column.</div>
    ),
  }),
];

/** One line per dock event, as the demo's log shows it. */
function describeEvent(e: DockEvent): string {
  if (e.type === 'collapse') {
    return `collapse ${e.nodeId} → ${e.collapsed ? 'collapsed' : 'expanded'}`;
  }
  if (e.type === 'close') {
    return `close ${e.panelId}${e.real ? '' : ' (layout swap)'}`;
  }
  return `${e.type} ${e.panelId}`;
}

/** Gallery section for the dockable panel shell. */
export function DockDemo() {
  const manager = useDockManager(() => ({
    panels: dockPanels,
    layout: split(
      'row',
      [
        tabs(['hierarchy']),
        tabs(['inspector'], { sizeLocked: true, lockedSize: { width: 140, height: 0 } }),
        tabs(['properties']),
        split('column', [tabs(['log']), tabs(['notes'])]),
      ],
      [28, 20, 30, 22],
    ),
  }));
  const [lastEvent, setLastEvent] = useState('— drag, collapse or right-click a tab —');
  useEffect(() => manager.onAny((e) => setLastEvent(describeEvent(e))), [manager]);
  return (
    <Section
      title="Dockable"
      note="The other half of @treDeSpaceUI: the dockable panel shell the whole app runs in. Define panels, build a layout from split()/tabs(), and mount a DockView — then drag tabs to re-dock, split, or float them. Divider drags CASCADE: when the shrinking panel reaches its minimum size, the next one yields, until the side is exhausted. The tab-strip padlock size-locks a group: its current size becomes its minimum — it can grow, but never shrinks below it, so drags cascade straight past. Right-click a tab or strip for its menu: close the tab, the others, the group or the whole column it is stacked in; float it; collapse the group, the others in the column, the column or the whole dock; expand all. Hover a row for what it does — menuRows adds a host hotkey to its tooltip. A panel with bulkActions: false (Properties here) is left out of those group and column actions and of closeAll / collapseAll / expandAll. A middle click closes a tab. manager.on(type, fn) / onAny(fn) / useDockEvent report open, close (real or a layout swap), activate, collapse, float and dock from every route. Layouts serialize to plain JSON via saveLayout()/loadLayout()."
      props={[
        'DockManagerOptions',
        'PanelDefinition',
        'PanelContext',
        'DockState',
        'SplitNode',
        'TabsNode',
        'LayoutNode',
      ]}
      code={`const panels = [
  // bulkActions: false = collapseAll / closeAll / the menu's column rows leave it alone
  definePanel({ id: 'view', title: 'View', closable: false, bulkActions: false, component: ViewPanel }),
  definePanel({ id: 'tree', title: 'Hierarchy', minWidth: 140, component: TreePanel }),
  definePanel({ id: 'props', title: 'Properties', minWidth: 150, component: PropsPanel }),
];

function Workspace() {
  // build the layout in the factory: the manager adopts the tree and mutates it
  const manager = useDockManager(() => ({
    panels,
    // the menu's Collapse all / Expand all rows show your hotkeys in their tooltips
    menuRows: { collapseAll: { shortcut: 'view.collapsePanels' }, expandAll: { shortcut: 'view.expandPanels' } },
    // sizeLocked = padlock ON; lockedSize = its floor (what clicking the padlock captures)
    layout: split('row', [tabs(['tree']), tabs(['props'], { sizeLocked: true, lockedSize: { width: 240, height: 0 } })], [60, 40]),
  }));
  // typed events: every route reports (tab ×, menu, drags, loadLayout)
  useDockEvent(manager, 'collapse', (e) => console.log(e.nodeId, e.collapsed));
  return <DockView manager={manager} />; // container needs a real height
}

// group actions (the context menu uses the same API)
manager.closeAll(manager.columnOf(groupId) ?? groupId); // a column, or one group
manager.collapseAll(); // every group but the 'view' one
manager.expandAll();`}
    >
      <div className="h-72 overflow-hidden rounded border border-slate-800">
        <DockView manager={manager} />
      </div>
      <p className="mt-1 text-slate-500 text-xs">Last dock event: {lastEvent}</p>
    </Section>
  );
}
