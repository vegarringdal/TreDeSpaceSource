import { saveFilesState } from '../../../state/saveFiles/saveFiles.state';

type LoadedFileLineProps = Readonly<{
  /** The kind (or a kind's sub-slot) whose last loaded file to show. */
  slot: string;
  className?: string;
}>;

/** "Loaded: <file name>" — which file the content came from. Renders
 *  nothing until a file has been loaded this session. */
export function LoadedFileLine({ slot, className = '' }: LoadedFileLineProps) {
  const loaded = saveFilesState.useSelect((s) => s.loaded[slot]);
  if (!loaded) {
    return null;
  }

  return (
    <div className={`truncate text-[11px] text-slate-400 ${className}`} title={loaded}>
      Loaded: <span className="text-slate-200">{loaded}</span>
    </div>
  );
}
