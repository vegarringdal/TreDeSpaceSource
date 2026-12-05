// Typed dock events. The manager snapshots where every panel is after each
// change and reports the difference, so every route — the API, tab clicks,
// drags, loadLayout, solo — reports the same way, and nothing has to
// remember to emit. Pure: the manager owns the snapshots and the listeners.
import { walk } from './layout';
import type { FloatingWindow, LayoutNode } from './types';

// -----------------------------------------------------------------------------
// types
// -----------------------------------------------------------------------------

/** What each dock event carries, by type. */
export interface DockEventMap {
  /** A panel appeared in the dock or a window. */
  open: { panelId: string };
  /** A panel left the layout. `real` = a real close (the tab ×, `closePanel`,
   *  the menu…, where `onClose` runs); false = a layout swap or a silent close. */
  close: { panelId: string; real: boolean };
  /** A panel became the visible tab of its group. */
  activate: { panelId: string; nodeId: string };
  /** A group collapsed to its strip, or opened back up. */
  collapse: { nodeId: string; collapsed: boolean; panels: readonly string[] };
  /** A docked panel moved into a floating window. */
  float: { panelId: string; windowId: string };
  /** A floating panel went back into the dock. */
  dock: { panelId: string; nodeId: string };
}

export type DockEventType = keyof DockEventMap;

/** One dock event: `{ type, ...payload }`. */
export type DockEvent = { [K in DockEventType]: Readonly<{ type: K } & DockEventMap[K]> }[DockEventType];

/** The event of type `K`. */
export type DockEventOf<K extends DockEventType> = Extract<DockEvent, { type: K }>;

interface PanelSpot {
  nodeId: string;
  windowId: string | null;
  isActive: boolean;
}

/** Where every panel is, and which groups are collapsed. */
export interface DockSnapshot {
  panels: ReadonlyMap<string, PanelSpot>;
  groups: ReadonlyMap<string, { collapsed: boolean; panels: readonly string[] }>;
}

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

/** Narrow an event to one type (a guard, so listeners need no casts). */
export function isDockEvent<K extends DockEventType>(e: DockEvent, type: K): e is DockEventOf<K> {
  return e.type === type;
}

/** Where every panel is now. */
export function snapshotDock(root: LayoutNode, windows: readonly FloatingWindow[]): DockSnapshot {
  const panels = new Map<string, PanelSpot>();
  const groups = new Map<string, { collapsed: boolean; panels: readonly string[] }>();
  const add = (tree: LayoutNode, windowId: string | null) => {
    walk(tree, (n) => {
      if (n.type !== 'tabs') {
        return;
      }
      groups.set(n.id, { collapsed: !!n.collapsed, panels: [...n.panels] });
      const active = n.activePanel && n.panels.includes(n.activePanel) ? n.activePanel : n.panels[0];
      for (const id of n.panels) {
        panels.set(id, { nodeId: n.id, windowId, isActive: id === active });
      }
    });
  };
  add(root, null);
  for (const w of windows) {
    add(w.node, w.id);
  }
  return { panels, groups };
}

/**
 * The events that take `prev` to `next`, in a fixed order: close, open,
 * float, dock, collapse, activate. `realCloses` names the panels closed for
 * real since `prev` (the rest of the panels that left were swapped out).
 * A newly opened panel reports `open` only, not also `activate`.
 */
export function diffDock(prev: DockSnapshot, next: DockSnapshot, realCloses: ReadonlySet<string>): DockEvent[] {
  const out: DockEvent[] = [];
  for (const id of prev.panels.keys()) {
    if (!next.panels.has(id)) {
      out.push({ type: 'close', panelId: id, real: realCloses.has(id) });
    }
  }
  for (const id of next.panels.keys()) {
    if (!prev.panels.has(id)) {
      out.push({ type: 'open', panelId: id });
    }
  }
  for (const [id, spot] of next.panels) {
    const was = prev.panels.get(id);
    if (was && was.windowId === null && spot.windowId !== null) {
      out.push({ type: 'float', panelId: id, windowId: spot.windowId });
    }
  }
  for (const [id, spot] of next.panels) {
    const was = prev.panels.get(id);
    if (was && was.windowId !== null && spot.windowId === null) {
      out.push({ type: 'dock', panelId: id, nodeId: spot.nodeId });
    }
  }
  for (const [nodeId, group] of next.groups) {
    const was = prev.groups.get(nodeId);
    if (was && was.collapsed !== group.collapsed) {
      out.push({ type: 'collapse', nodeId, collapsed: group.collapsed, panels: group.panels });
    }
  }
  for (const [id, spot] of next.panels) {
    const was = prev.panels.get(id);
    if (was && spot.isActive && !was.isActive) {
      out.push({ type: 'activate', panelId: id, nodeId: spot.nodeId });
    }
  }
  return out;
}
