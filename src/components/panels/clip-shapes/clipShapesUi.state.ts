import { createStore } from '@treDeSpaceUI/lib/createStore';

/** Panel-only state of the Clip Shapes list, not saved. */
export type ClipShapesUiState = Readonly<{
  /** Rows folded shut (shape id → true); absent = open, as rows start. */
  closed: Readonly<Record<number, boolean>>;
}>;

export const clipShapesUiState = createStore<ClipShapesUiState>({ closed: {} });
