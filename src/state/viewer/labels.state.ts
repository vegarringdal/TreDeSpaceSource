import { createStore } from '@treDeSpaceUI/lib/createStore';
import { LABEL_FONT_PX } from './labelFont';
import type { SphereMarker } from './sphereMarker';

/** A world-anchored text label. `offset` is the world-space displacement (m)
 *  of the label box from its anchor — it stays put on the model whatever the
 *  view. Non-zero draws a leader line back to the anchor. */
export interface SceneLabel {
  id: number;
  /** shown text — with rich mode, supports multiline and **bold** spans */
  text: string;
  /** linked model fullname (tag import); null for hand-placed labels */
  fullname: string | null;
  anchor: [number, number, number];
  offset: [number, number, number];
  selected: boolean;
  /** per-label mute (Mute sel.) — hidden in the viewport, item kept */
  muted?: boolean;
  bg: string;
  /** opacity (0..1) of the background, border and leader line — the text stays opaque */
  opacity: number;
  textColor: string;
  /** text size in CSS px; absent = LABEL_FONT_PX (older files, animation labels) */
  fontSize?: number;
  /** leader line + border colour for THIS label; null/absent = the panel's */
  leaderColor?: string | null;
  /** 3D wireframe sphere at the anchor, depth tested — null/absent = none */
  sphere?: SphereMarker | null;
}

export const MAX_LABELS = 200;
export const LABEL_UNDO_MAX = 25;

export interface LabelsState {
  items: SceneLabel[];
  /** hide every label in the viewport (viewer/presentation mute) */
  muted: boolean;
  /** armed: the next viewport click places a new label */
  placing: boolean;
  /** armed: the next viewport click moves THIS label's anchor, then disarms */
  repositionId: number | null;
  /** labels can't be dragged in the viewport (clicks still select / move) */
  dragLocked: boolean;
  /** the label last clicked in the viewport — the list scrolls its row into
   *  view; `seq` makes a repeat click on the same label a new request */
  reveal: { id: number; seq: number } | null;
  /** enable multiline + **bold** editing (default simple single-line) */
  richText: boolean;
  /** tag import: when the subtree's box center lies in empty air (bent pipe
   *  runs), snap the anchor to the nearest child item instead */
  snapToItem: boolean;
  /** tag import: resolve tags only among models loaded from this store
   *  ('' = all stores) — guards against same-named models across stores */
  importStore: string;
  /** tag import: drop the leading '/' from the label TEXT (the linked
   *  fullname keeps it, so selection and colouring still match) */
  importStripSlash: boolean;
  /** style applied to newly created labels AND to the current selection */
  bg: string;
  opacity: number;
  textColor: string;
  /** text size (CSS px) for new labels / the selection */
  fontSize: number;
  /** sphere marker for new labels / the selection; null = none */
  sphere: SphereMarker | null;
  /** leader line + border colour for new labels / the selection */
  leaderColor: string;
  /** explode layout shape + how many times explode has been pressed */
  explodeShape: 'circle' | 'box';
  explodeStep: number;
  /** view (viewProj signature) the current explode was laid out for — pressing
   *  Explode again from the same view grows it; a changed view starts fresh. */
  explodeView: string | null;
  undoDepth: number;
  redoDepth: number;
  /** bumped on every mutation so the overlay rebuilds its DOM */
  version: number;
}

export const labelsState = createStore<LabelsState>({
  items: [],
  muted: false,
  placing: false,
  repositionId: null,
  dragLocked: false,
  reveal: null,
  richText: false,
  snapToItem: false,
  importStore: '',
  importStripSlash: false,
  bg: '#ffffff',
  opacity: 1,
  textColor: '#14161a',
  fontSize: LABEL_FONT_PX,
  sphere: null,
  leaderColor: '#000000',
  explodeShape: 'circle',
  explodeStep: 0,
  explodeView: null,
  undoDepth: 0,
  redoDepth: 0,
  version: 0,
});
