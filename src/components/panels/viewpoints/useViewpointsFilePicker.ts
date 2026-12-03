import { readFileText, useFilePicker } from '@treDeSpaceUI/widgets';
import type { ReactNode } from 'react';
import { saveFilesActions } from '../../../state/saveFiles/saveFiles.actions';
import { viewpointsActions } from '../../../state/viewer/viewpoints.actions';

/** The viewpoints file picker (editor footer and viewer footer): replaces the
 *  set from the chosen file and records it as the "Loaded: …" file. */
export function useViewpointsFilePicker(): { open: () => void; element: ReactNode } {
  const picker = useFilePicker('.json', (file) =>
    readFileText(file, (text) => {
      if (viewpointsActions.loadFromText(text)) {
        saveFilesActions.markLoaded('viewpoints', file.name);
      }
    }),
  );

  return { open: picker.open, element: picker.element };
}
