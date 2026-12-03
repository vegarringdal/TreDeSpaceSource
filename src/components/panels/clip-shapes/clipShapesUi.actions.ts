import { clipShapesState } from '../../../state/viewer/clipShapes.state';
import { clipShapesUiState } from './clipShapesUi.state';

/** The Clip Shapes list's own actions: fold rows open or shut. */
export const clipShapesUiActions = {
  setOpen(id: number, open: boolean): void {
    clipShapesUiState.set((s) => ({ closed: { ...s.closed, [id]: !open } }));
  },

  /** Open or close every row (Expand all / Collapse all). */
  setAllOpen(open: boolean): void {
    const closed: Record<number, boolean> = {};
    for (const shape of clipShapesState.get().shapes) {
      closed[shape.id] = !open;
    }
    clipShapesUiState.set({ closed });
  },
};
