import type { Store } from '@treDeSpaceUI/lib/createStore';
import { createContext } from 'react';
import { type MultiColorActions, multiColorActions } from './multiColor.actions';
import { type MultiColorState, multiColorState } from './multiColor.state';

type MultiColorBinding = Readonly<{
  store: Store<MultiColorState>;
  act: MultiColorActions;
  /** Where the footer's "Loaded: …" is kept (default `setColor`), so the
   *  viewpoint's editor does not show the main panel's file. */
  loadedSlot?: string;
}>;

/** Which store/actions this editor instance is bound to — the global pair by
 *  default; the "(viewpoint)" panel provides the active viewpoint's own. */
export const MultiColorCtx = createContext<MultiColorBinding>({
  store: multiColorState,
  act: multiColorActions,
});
export const MultiColorProvider = MultiColorCtx.Provider;
