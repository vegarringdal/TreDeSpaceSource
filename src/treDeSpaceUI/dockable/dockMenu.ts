// The tab-strip context menu (right-click a tab, a strip or a collapsed rail):
// close, float and collapse actions for the panel, its group, the column the
// group is stacked in and the whole dock. Built only from the manager's public
// API, so the menu can never do what a host calling that API could not.
import { html, nothing, type TemplateResult } from 'lit-html';
import { repeat } from 'lit-html/directives/repeat.js';
import { styleMap } from 'lit-html/directives/style-map.js';
import type { DockManager } from './DockManager';
import type { DockMenuAction } from './types';

// -----------------------------------------------------------------------------
// types
// -----------------------------------------------------------------------------

/** What was right-clicked, and where. `panelId` is null for a strip's empty
 *  part (the group as a whole). */
export interface DockMenuTarget {
  x: number;
  y: number;
  nodeId: string;
  panelId: string | null;
}

/** One menu row, or a divider between groups of rows. `tooltip` says what the
 *  row does (undefined: the `shortcut` binding's description says it);
 *  `shortcut` is the hotkey id the host gave it (`menuRows`). */
export type DockMenuEntry =
  | Readonly<{
      action: DockMenuAction;
      label: string;
      tooltip?: string;
      shortcut?: string;
      isDisabled: boolean;
      run: () => void;
    }>
  | 'separator';

// -----------------------------------------------------------------------------
// constants
// -----------------------------------------------------------------------------

/** Each row's label and default tooltip (a host replaces either text via
 *  `menuRows`). The Collapse row reads Expand on a collapsed group. */
const ROWS: Readonly<Record<DockMenuAction, Readonly<{ label: string; tooltip: string }>>> = {
  close: { label: 'Close', tooltip: 'Close this panel' },
  closeOthers: { label: 'Close others', tooltip: 'Close the other panels in this group' },
  closeGroup: { label: 'Close group', tooltip: 'Close every panel in this group' },
  closeColumn: { label: 'Close all in column', tooltip: 'Close every panel in the column this group is stacked in' },
  float: { label: 'Float', tooltip: 'Move this panel into a floating window' },
  collapse: { label: 'Collapse', tooltip: 'Fold this group to its tab strip' },
  collapseOthers: {
    label: 'Collapse others in column',
    tooltip: 'Fold the other groups in this column to their tab strips',
  },
  collapseColumn: { label: 'Collapse column', tooltip: 'Fold every group in this column to its tab strip' },
  collapseAll: {
    label: 'Collapse all',
    tooltip: 'Fold every panel group in the dock to its tab strip. Locked strips and panels kept open stay as they are',
  },
  expandAll: { label: 'Expand all', tooltip: 'Open every folded panel group back up' },
};

const EXPAND_ROW = { label: 'Expand', tooltip: 'Open this group back up' } as const;

// -----------------------------------------------------------------------------
// helpers
// -----------------------------------------------------------------------------

const countClosable = (m: DockManager, nodeId: string, except?: string): number =>
  m.panelsIn(nodeId).filter((id) => id !== except && m.canBulkClose(id)).length;

const countCollapsible = (m: DockManager, nodeId: string, collapsed: boolean, except?: string): number =>
  m.groupsIn(nodeId).filter((id) => id !== except && m.canBulkCollapse(id) && m.isCollapsed(id) === collapsed).length;

/** A row: its label and tooltip from ROWS (or `text`), the host's overrides
 *  and hotkey id from `menuRows`. A host hotkey without a host tooltip drops
 *  the built-in text, so the binding's description explains the row (the
 *  same contract as a panel's or a Button's `shortcut`). */
function makeRow(
  m: DockManager,
  action: DockMenuAction,
  isDisabled: boolean,
  run: () => void,
  text: Readonly<{ label: string; tooltip: string }> = ROWS[action],
): DockMenuEntry {
  const host = m.menuRows[action];
  const tooltip = host?.tooltip ?? (host?.shortcut ? undefined : text.tooltip);
  return { action, label: text.label, tooltip, shortcut: host?.shortcut, isDisabled, run };
}

/** Joins the row groups with dividers, skipping empty groups. */
function withSeparators(groups: readonly (readonly DockMenuEntry[])[]): DockMenuEntry[] {
  return groups.filter((g) => g.length > 0).flatMap((g, i) => (i === 0 ? [...g] : ['separator' as const, ...g]));
}

function closeRows(m: DockManager, nodeId: string, panelId: string | null, column: string | null): DockMenuEntry[] {
  const groupSize = m.panelsIn(nodeId).length;
  const rows: DockMenuEntry[] = [];
  if (panelId && m.canClose(panelId)) {
    rows.push(makeRow(m, 'close', false, () => m.closePanel(panelId)));
  }
  if (panelId && groupSize > 1) {
    rows.push(
      makeRow(m, 'closeOthers', countClosable(m, nodeId, panelId) === 0, () => m.closeAll(nodeId, { except: panelId })),
    );
  }
  if (!panelId || groupSize > 1) {
    rows.push(makeRow(m, 'closeGroup', countClosable(m, nodeId) === 0, () => m.closeAll(nodeId)));
  }
  if (column) {
    rows.push(makeRow(m, 'closeColumn', countClosable(m, column) === 0, () => m.closeAll(column)));
  }
  return rows;
}

function collapseRows(m: DockManager, nodeId: string, column: string | null): DockMenuEntry[] {
  const rows: DockMenuEntry[] = [];
  if (m.canCollapse(nodeId)) {
    const text = m.isCollapsed(nodeId) ? EXPAND_ROW : ROWS.collapse;
    rows.push(makeRow(m, 'collapse', false, () => m.toggleCollapse(nodeId), text));
  }
  if (column) {
    rows.push(
      makeRow(m, 'collapseOthers', countCollapsible(m, column, false, nodeId) === 0, () =>
        m.collapseAll({ within: column, except: [nodeId] }),
      ),
      makeRow(m, 'collapseColumn', countCollapsible(m, column, false) === 0, () => m.collapseAll({ within: column })),
    );
  }
  rows.push(
    makeRow(m, 'collapseAll', countCollapsible(m, m.root.id, false) === 0, () => m.collapseAll()),
    makeRow(
      m,
      'expandAll',
      m.groupsIn().every((id) => !m.canBulkCollapse(id) || !m.isCollapsed(id)),
      () => m.expandAll(),
    ),
  );
  return rows;
}

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

/** The rows for a right-click on `target` — rows that cannot apply are left
 *  out, rows with nothing to do right now are disabled. */
export function dockMenuEntries(m: DockManager, target: DockMenuTarget): DockMenuEntry[] {
  const { nodeId, panelId } = target;
  const column = m.columnOf(nodeId);
  const float: DockMenuEntry[] =
    panelId && m.canFloat(panelId) && !m.isFloating(panelId)
      ? [makeRow(m, 'float', false, () => m.floatPanel(panelId))]
      : [];
  return withSeparators([closeRows(m, nodeId, panelId, column), float, collapseRows(m, nodeId, column)]);
}

/** The menu at the click point. `onPick` closes the menu before the row runs.
 *  Rows carry `data-tooltip` / `data-shortcut`, so `installTooltips()` shows
 *  what each does and its live hotkey. */
export function dockMenuTpl(
  target: DockMenuTarget,
  entries: readonly DockMenuEntry[],
  onPick: (run: () => void) => void,
): TemplateResult {
  return html`
    <div class="dock-menu" role="menu" style=${styleMap({ left: `${target.x}px`, top: `${target.y}px` })}>
      ${repeat(
        entries,
        (e, i) => (e === 'separator' ? `sep${i}` : e.action),
        (e) =>
          e === 'separator'
            ? html`<div class="dock-menu-sep" role="separator"></div>`
            : html`<button
                class="dock-menu-item"
                role="menuitem"
                data-tooltip=${e.tooltip ?? nothing}
                data-shortcut=${e.shortcut ?? nothing}
                ?disabled=${e.isDisabled}
                @click=${() => onPick(e.run)}
              >
                ${e.label}
              </button>`,
      )}
      ${entries.length === 0 ? html`<div class="dock-menu-empty">Nothing to do here</div>` : nothing}
    </div>
  `;
}
