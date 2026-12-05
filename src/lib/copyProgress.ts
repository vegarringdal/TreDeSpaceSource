// Progress text and throttling for streamed file copies (Model Assets →
// Export, SQL Assets → Export / Import): one loading dialog, updated as bytes
// land, showing the file and the whole batch.

import { formatBytes } from './opfs/storageSpace';

/** A copy's progress is shown again after every 1 % of the file. */
export const COPY_PROGRESS_STEP = 0.01;

/** The progress text of a multi-file copy: the file, how far into it, and how
 *  far into the whole batch — "File 2 of 3 — Deck A.tdpp\n42 % — 1.2 GB of
 *  2.9 GB\nAll files: 61 %". The last line only when there are several. */
export function copyProgressLabel(
  index: number,
  count: number,
  fileName: string,
  written: number,
  size: number,
  allWritten: number,
  allSize: number,
): string {
  const pct = (part: number, whole: number) => `${whole > 0 ? Math.min(100, Math.floor((part / whole) * 100)) : 100} %`;
  const lines = [
    `File ${index + 1} of ${count} — ${fileName}`,
    `${pct(written, size)} — ${formatBytes(written)} of ${formatBytes(size)}`,
  ];
  if (count > 1) {
    lines.push(`All files: ${pct(allWritten, allSize)}`);
  }
  return lines.join('\n');
}

/** An `onBytes` callback that calls `show(written)` only after another
 *  COPY_PROGRESS_STEP of `size` has been written — a GB file reports every
 *  chunk, and re-rendering the dialog that often would slow the copy. */
export function throttledProgress(size: number, show: (written: number) => void): (written: number) => void {
  let shown = 0;
  return (written: number) => {
    const done = size > 0 ? written / size : 1;
    if (done - shown >= COPY_PROGRESS_STEP) {
      shown = done;
      show(written);
    }
  };
}
