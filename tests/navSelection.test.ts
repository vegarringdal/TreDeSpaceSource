import { afterEach, describe, expect, it } from 'vitest';
import { selectionApi } from '../src/lib/modeldb/apiSelection';
import { IS_SELECTED, models } from '../src/lib/modeldb/dbState';
import { navSelectionApi } from '../src/lib/modeldb/navSelection';
import { makeModel } from './helpers/testModel';

// root(0) ─ P(1) ─ A(2), B(3)
//         └ C(4)
// items: A → 0, B → 1, C → 2
const ROOT = 0;
const P = 1;
const A = 2;
const B = 3;
const C = 4;

function model() {
  return makeModel(
    [
      ['root', -1],
      ['P', 0],
      ['A', 1],
      ['B', 1],
      ['C', 0],
    ],
    [A, B, C],
  );
}

const entry = (e: number) => ({ kind: 'entry', model: 0, entry: e }) as const;
const selected = (): number[] => [...models[0].selected].sort();
const flagged = (): number[] => [0, 1, 2].filter((i) => (models[0].states[i * 2] & IS_SELECTED) !== 0);

/** A selected, then B ctrl+click-added and captured as the U/P node. */
function selectAThenCtrlB(): void {
  models.push(model());
  selectionApi.selectSubtree(0, A);
  selectionApi.modifySubtreeSelection(0, B, 'add');
  navSelectionApi.navCapture(entry(B));
}

afterEach(() => {
  navSelectionApi.navRelease();
  models.length = 0;
});

describe('additive U/P navigation', () => {
  it('walks the ctrl+clicked node up and back down, keeping the first pick', () => {
    selectAThenCtrlB();

    navSelectionApi.navSwap(entry(B), entry(P));
    expect(selected()).toEqual([0, 1]);
    navSelectionApi.navSwap(entry(P), entry(ROOT));
    expect(selected()).toEqual([0, 1, 2]);
    navSelectionApi.navSwap(entry(ROOT), entry(P));
    navSelectionApi.navSwap(entry(P), entry(B));
    // A is inside P, yet survives the walk back down
    expect(selected()).toEqual([0, 1]);
    expect(flagged()).toEqual([0, 1]);
  });

  it('swaps out only the navigating node', () => {
    models.push(model());
    selectionApi.selectSubtree(0, C);
    selectionApi.modifySubtreeSelection(0, A, 'add');
    navSelectionApi.navCapture(entry(A));

    navSelectionApi.navSwap(entry(A), entry(P));
    expect(selected()).toEqual([0, 1, 2]);
    navSelectionApi.navSwap(entry(P), entry(A));
    expect(selected()).toEqual([0, 2]);
    expect(flagged()).toEqual([0, 2]);
  });

  it('re-derives the base when the selection changed outside U/P', () => {
    selectAThenCtrlB();
    navSelectionApi.navSwap(entry(B), entry(P));
    // the user clears and picks C, then presses P again
    selectionApi.selectSubtree(0, C);
    navSelectionApi.navSwap(entry(P), entry(B));
    // stale base (A) is not resurrected: C stays, P → B
    expect(selected()).toEqual([1, 2]);
  });
});
