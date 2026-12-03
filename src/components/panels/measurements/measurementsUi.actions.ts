import { measurementsState } from '../../../state/viewer/measurements.state';
import { measurementsUiState } from './measurementsUi.state';

/** The Measurements list's own actions: fold rows open or shut. */
export const measurementsUiActions = {
  setOpen(id: number, open: boolean): void {
    measurementsUiState.set((s) => ({ closed: { ...s.closed, [id]: !open } }));
  },

  /** Open or close every row (Expand all / Collapse all). */
  setAllOpen(open: boolean): void {
    const closed: Record<number, boolean> = {};
    for (const m of measurementsState.get().items) {
      closed[m.id] = !open;
    }
    measurementsUiState.set({ closed });
  },
};
