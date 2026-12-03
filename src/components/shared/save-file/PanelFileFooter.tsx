import type { ReactNode } from 'react';
import type { SaveFileKind } from '../../../state/saveFiles/saveFiles.state';
import { FileNameRow } from './FileNameRow';
import { LoadedFileLine } from './LoadedFileLine';

type PanelFileFooterProps = Readonly<{
  kind: SaveFileKind;
  /** Where this panel's "Loaded: …" comes from (default: the kind itself). */
  loadedSlot?: string;
  /** The footer's buttons (Save, Load, Delete all, …). */
  children: ReactNode;
}>;

/** A panel's file footer, pinned under the content: the last loaded file,
 *  the Filename field, and the buttons centred below — wrapping onto a
 *  second line in a narrow panel. */
export function PanelFileFooter({ kind, loadedSlot = kind, children }: PanelFileFooterProps) {
  return (
    <div data-file-footer className="flex shrink-0 flex-col gap-1.5 border-slate-800 border-t pt-1.5 pb-0.5">
      <LoadedFileLine slot={loadedSlot} />
      <FileNameRow kind={kind} />
      <div className="flex flex-wrap justify-center gap-2">{children}</div>
    </div>
  );
}
