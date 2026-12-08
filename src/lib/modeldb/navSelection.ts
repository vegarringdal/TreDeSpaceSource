// Additive U/P navigation: after a ctrl+click adds a node, U/P swap ONLY that
// node for its parent / child and keep the rest of the multi-selection. The
// "base" is the selection without the navigating node, captured at the
// ctrl+click; every step rebuilds the selection as base ∪ the new level, so
// walking up through a parent and back down never drops another pick that
// sits inside it.
import { IS_SELECTED, models, type StateUpdate } from './dbState';
import { itemsUnder, packStates, transferUpdates } from './hierarchyIndex';

// -----------------------------------------------------------------------------
// types
// -----------------------------------------------------------------------------

/** One tree level U/P can stand on: an entry, or an import folder row. */
export type NavTarget =
  | Readonly<{ kind: 'entry'; model: number; entry: number }>
  | Readonly<{ kind: 'folder'; group: string; store?: string }>;

// -----------------------------------------------------------------------------
// state
// -----------------------------------------------------------------------------

/** model index → selected items without the navigating node; null when off. */
let base: Map<number, Uint32Array> | null = null;
/** model index → the `selected` array the last capture / step left behind.
 *  Every selection change assigns a new array, so a different reference
 *  means the selection changed outside U/P and the base is stale. */
let seen = new Map<number, Uint32Array>();

// -----------------------------------------------------------------------------
// helpers
// -----------------------------------------------------------------------------

function inFolder(group: string, store: string | undefined, mGroup: string, mStore: string | undefined): boolean {
  if (store != null && mStore !== store) {
    return false;
  }

  return mGroup === group || mGroup.startsWith(`${group}/`);
}

/** The items a target covers in one model (empty when it covers none). */
function itemsOf(t: NavTarget, modelIdx: number): Uint32Array {
  const m = models[modelIdx];
  if (t.kind === 'entry') {
    return t.model === modelIdx ? itemsUnder(m, t.entry) : new Uint32Array(0);
  }
  if (!inFolder(t.group, t.store, m.group, m.store)) {
    return new Uint32Array(0);
  }
  const all = new Uint32Array(m.itemCount);
  for (let i = 0; i < all.length; i++) {
    all[i] = i;
  }

  return all;
}

function remember(): void {
  seen = new Map();
  models.forEach((m, idx) => {
    if (!m.removed) {
      seen.set(idx, m.selected);
    }
  });
}

function isBaseFresh(): boolean {
  if (!base) {
    return false;
  }

  return models.every((m, idx) => m.removed || seen.get(idx) === m.selected);
}

/** Base = the current selection minus what `node` covers. */
function capture(node: NavTarget): void {
  const next = new Map<number, Uint32Array>();
  models.forEach((m, idx) => {
    if (m.removed || m.selected.length === 0) {
      return;
    }
    const drop = new Set(itemsOf(node, idx));
    next.set(idx, drop.size ? m.selected.filter((it) => !drop.has(it)) : m.selected.slice());
  });
  base = next;
  remember();
}

// -----------------------------------------------------------------------------
// api
// -----------------------------------------------------------------------------

export const navSelectionApi = {
  /** Ctrl+click just added `node`: start additive U/P from it. */
  navCapture(node: NavTarget): void {
    capture(node);
  },

  /** Back to plain U/P (a plain click / pick, or the node was deselected). */
  navRelease(): void {
    base = null;
    seen = new Map();
  },

  /** One additive U/P step: the selection becomes base ∪ `next`. `current` is
   *  the level U/P stood on — the base is re-derived from it when the
   *  selection changed by other means since the last step. */
  navSwap(current: NavTarget, next: NavTarget): StateUpdate[] {
    if (!isBaseFresh()) {
      capture(current);
    }
    const updates: StateUpdate[] = [];
    models.forEach((m, idx) => {
      if (m.removed) {
        return;
      }
      const kept = base?.get(idx);
      const add = itemsOf(next, idx);
      if (m.selected.length === 0 && !kept?.length && add.length === 0) {
        return;
      }
      for (const it of m.selected) {
        m.states[it * 2] &= ~IS_SELECTED;
      }
      const sel = new Set(kept);
      for (const it of add) {
        sel.add(it);
      }
      for (const it of sel) {
        m.states[it * 2] |= IS_SELECTED;
      }
      m.selected = Uint32Array.from(sel);
      updates.push(packStates(m, idx));
    });
    remember();

    return transferUpdates(updates);
  },
};
