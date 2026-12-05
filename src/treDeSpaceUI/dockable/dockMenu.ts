// The tab-strip context menu (right-click a tab, a strip or a collapsed rail):
// close, float and collapse actions for the panel, its group and the column
// the group is stacked in. Built only from the manager's public API, so the
// menu can never do what a host calling that API could not.
import { html, nothing, type TemplateResult } from 'lit-html';
import { repeat } from 'lit-html/directives/repeat.js';
import { styleMap } from 'lit-html/directives/style-map.js';
import type { DockManager } from './DockManager';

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

/** One menu row, or a divider between groups of rows. */
export type DockMenuEntry = Readonly<{ label: string; isDisabled: boolean; run: () => void }> | 'separator';

// -----------------------------------------------------------------------------
// helpers
// -----------------------------------------------------------------------------

const countClosable = (m: DockManager, nodeId: string, except?: string): number =>
  m.panelsIn(nodeId).filter((id) => id !== except && m.canBulkClose(id)).length;

const countCollapsible = (m: DockManager, nodeId: string, collapsed: boolean, except?: string): number =>
  m.groupsIn(nodeId).filter((id) => id !== except && m.canBulkCollapse(id) && m.isCollapsed(id) === collapsed).length;

/** Joins the row groups with dividers, skipping empty groups. */
function withSeparators(groups: readonly (readonly DockMenuEntry[])[]): DockMenuEntry[] {
  return groups.filter((g) => g.length > 0).flatMap((g, i) => (i === 0 ? [...g] : ['separator' as const, ...g]));
}

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

/** The rows for a right-click on `target` — rows that cannot apply are left
 *  out, rows with nothing to do right now are disabled. */
export function dockMenuEntries(m: DockManager, target: DockMenuTarget): DockMenuEntry[] {
  const { nodeId, panelId } = target;
  const groupSize = m.panelsIn(nodeId).length;
  const column = m.columnOf(nodeId);
  const close: DockMenuEntry[] = [];
  if (panelId && m.canClose(panelId)) {
    close.push({ label: 'Close', isDisabled: false, run: () => m.closePanel(panelId) });
  }
  if (panelId && groupSize > 1) {
    close.push({
      label: 'Close others',
      isDisabled: countClosable(m, nodeId, panelId) === 0,
      run: () => m.closeAll(nodeId, { except: panelId }),
    });
  }
  if (!panelId || groupSize > 1) {
    close.push({ label: 'Close group', isDisabled: countClosable(m, nodeId) === 0, run: () => m.closeAll(nodeId) });
  }
  if (column) {
    close.push({
      label: 'Close all in column',
      isDisabled: countClosable(m, column) === 0,
      run: () => m.closeAll(column),
    });
  }

  const float: DockMenuEntry[] =
    panelId && m.canFloat(panelId) && !m.isFloating(panelId)
      ? [{ label: 'Float', isDisabled: false, run: () => m.floatPanel(panelId) }]
      : [];

  const collapse: DockMenuEntry[] = [];
  if (m.canCollapse(nodeId)) {
    const isCollapsed = m.isCollapsed(nodeId);
    collapse.push({
      label: isCollapsed ? 'Expand' : 'Collapse',
      isDisabled: false,
      run: () => m.toggleCollapse(nodeId),
    });
  }
  if (column) {
    collapse.push(
      {
        label: 'Collapse others in column',
        isDisabled: countCollapsible(m, column, false, nodeId) === 0,
        run: () => m.collapseAll({ within: column, except: [nodeId] }),
      },
      {
        label: 'Collapse column',
        isDisabled: countCollapsible(m, column, false) === 0,
        run: () => m.collapseAll({ within: column }),
      },
    );
  }
  collapse.push({
    label: 'Expand all',
    isDisabled: m.groupsIn().every((id) => !m.canBulkCollapse(id) || !m.isCollapsed(id)),
    run: () => m.expandAll(),
  });

  return withSeparators([close, float, collapse]);
}

/** The menu at the click point. `onPick` closes the menu before the row runs. */
export function dockMenuTpl(
  target: DockMenuTarget,
  entries: readonly DockMenuEntry[],
  onPick: (run: () => void) => void,
): TemplateResult {
  return html`
    <div class="dock-menu" role="menu" style=${styleMap({ left: `${target.x}px`, top: `${target.y}px` })}>
      ${repeat(
        entries,
        (e, i) => (e === 'separator' ? `sep${i}` : e.label),
        (e) =>
          e === 'separator'
            ? html`<div class="dock-menu-sep" role="separator"></div>`
            : html`<button
                class="dock-menu-item"
                role="menuitem"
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
