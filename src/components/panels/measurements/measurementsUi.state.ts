import { createStore } from '@treDeSpaceUI/lib/createStore';

/** Panel-only state of the Measurements list, not saved. */
export type MeasurementsUiState = Readonly<{
  /** Rows folded shut (measurement id → true); absent = open, as rows start. */
  closed: Readonly<Record<number, boolean>>;
}>;

export const measurementsUiState = createStore<MeasurementsUiState>({ closed: {} });
