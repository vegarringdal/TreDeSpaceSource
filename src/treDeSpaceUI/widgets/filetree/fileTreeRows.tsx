import { IconFolder } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { TreeViewRow } from '../tree/TreeView';
import { filesUnder, type TreeRow } from './fileTreeModel';

/** The dim trailing note (file size, folder count). A selected row is the
 *  solid accent blue, where slate-500 sinks in — dimmed near-white there. */
function Note({ text, isSelected }: Readonly<{ text: ReactNode; isSelected: boolean }>) {
  return <span className={`text-[10px] ${isSelected ? 'text-slate-50/70' : 'text-slate-500'}`}>{text}</span>;
}

/** Map the file model's visible rows onto the generic tree's row shape. The
 *  tree owns indent, twisty and highlighting; this decides what a file row
 *  looks like (icon, note, folder count) and when a folder counts as selected
 *  — when every file under it is. */
export function toTreeRows(
  rows: readonly TreeRow[],
  selected: ReadonlySet<string>,
  collapsed: ReadonlySet<string>,
  expandAll: boolean,
  fileIcon: ReactNode,
): TreeViewRow[] {
  return rows.map((r) => {
    const n = r.node;
    if (n.kind === 'file') {
      const isSelected = selected.has(n.path);
      return {
        key: n.path || n.name,
        depth: r.depth,
        label: n.name,
        icon: <span className="flex shrink-0">{fileIcon}</span>,
        selected: isSelected,
        trailing: n.note != null ? <Note text={n.note} isSelected={isSelected} /> : undefined,
      };
    }
    const files = filesUnder(n);
    const isSelected = files.length > 0 && files.every((f) => selected.has(f.path));
    return {
      key: n.path || n.name,
      depth: r.depth,
      label: n.name,
      icon: n.icon ?? <IconFolder size={13} className="shrink-0 text-slate-400" />,
      expandable: true,
      expanded: expandAll || !collapsed.has(n.path),
      selected: isSelected,
      band: n.variant === 'section',
      trailing: <Note text={files.length} isSelected={isSelected} />,
    };
  });
}
