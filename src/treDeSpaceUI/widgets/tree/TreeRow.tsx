import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import type { CSSProperties, MouseEvent as ReactMouseEvent } from 'react';
import { cn } from '../../lib/cn';
import type { TreeRowExtras, TreeViewRow } from './treeViewTypes';

const BAND_CLS = 'border-slate-800 border-t bg-slate-900/70 text-slate-500';
/** Selected = the solid accent the partial-selection bar uses, so a selected
 *  row and a "something below is selected" parent read as one colour. Every
 *  icon in it (twisty, row icon, trailing badges) goes near-white: their own
 *  tints would vanish on the blue. blue-700 / slate-50 are the same in both
 *  themes. */
const SELECTED_CLS = 'bg-blue-700 text-slate-50 [&_svg]:text-slate-50!';
const TWISTY_SLOT = 'flex h-3.5 w-3.5 shrink-0 items-center justify-center';

type Props = Readonly<{
  row: TreeViewRow;
  style: CSSProperties;
  extras: TreeRowExtras | undefined;
  onToggle?: (row: TreeViewRow) => void;
  onRowClick?: (row: TreeViewRow, e: ReactMouseEvent) => void;
  onRowContextMenu?: (row: TreeViewRow, e: ReactMouseEvent) => void;
}>;

/** One tree line: partial bar, twisty, icon, label, trailing node. The twisty
 *  toggles expansion ONLY — it never touches the selection. The row is a
 *  focusable treeitem, not a <button>, so `trailing` may hold buttons; Enter
 *  and Space click it. */
export function TreeRow({ row, style, extras, onToggle, onRowClick, onRowContextMenu }: Props) {
  const content = (
    <>
      {row.partial && !row.selected && (
        // a 3px bar in an 8px hover target, so its explanation is reachable
        <span
          data-tooltip={row.partialTooltip}
          className="absolute top-0.5 bottom-0.5 left-0 w-2 bg-[linear-gradient(to_right,var(--color-blue-700)_3px,transparent_3px)]"
        />
      )}
      <span className={TWISTY_SLOT}>
        {row.expandable && (
          <span
            className="-m-1 cursor-pointer p-1 text-slate-400 hover:text-blue-300"
            onClick={(e) => {
              e.stopPropagation();
              onToggle?.(row);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.stopPropagation();
                onToggle?.(row);
              }
            }}
          >
            {row.expanded ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
          </span>
        )}
      </span>
      {row.icon}
      <span
        className={cn(
          'min-w-0 truncate',
          row.muted && (row.selected ? 'text-slate-50/50 italic' : 'text-slate-500 italic'),
          row.band && 'text-[10px] tracking-wider',
        )}
      >
        {row.label}
      </span>
      {row.trailing != null && <span className="ml-auto flex shrink-0 items-center pl-1">{row.trailing}</span>}
    </>
  );

  // selection wins over the band look — a fully selected section highlights
  // like any other row, and only its label keeps the band typography
  const cls = cn(
    'relative flex w-full min-w-0 select-none items-center gap-1.5 text-left text-xs',
    row.selected ? SELECTED_CLS : row.band ? BAND_CLS : 'text-slate-200',
    !row.disabled && !row.selected && 'hover:bg-slate-800',
    extras?.className,
  );

  if (row.disabled) {
    return (
      <div className={cls} style={style} data-tooltip={row.tooltip} {...extras?.data}>
        {content}
      </div>
    );
  }

  return (
    <div
      role="treeitem"
      tabIndex={0}
      aria-selected={!!row.selected}
      aria-expanded={row.expandable ? !!row.expanded : undefined}
      data-key={row.key}
      data-tooltip={row.tooltip}
      className={cn(cls, 'cursor-pointer focus-visible:outline-1 focus-visible:outline-blue-400')}
      style={style}
      draggable={extras?.draggable}
      onDragStart={extras?.onDragStart}
      onDragOver={extras?.onDragOver}
      onDrop={extras?.onDrop}
      onClick={(e) => onRowClick?.(row, e)}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
      onContextMenu={(e) => {
        if (onRowContextMenu) {
          e.preventDefault();
          onRowContextMenu(row, e);
        }
      }}
      {...extras?.data}
    >
      {content}
    </div>
  );
}
