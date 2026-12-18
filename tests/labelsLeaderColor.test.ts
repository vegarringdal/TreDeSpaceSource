// Labels without their own leader colour (null — from labels.set/add without
// one, an old labels file or a viewpoint) must not follow later changes to
// the panel's leader colour, and a style change is an undo step that brings
// the panel style back with the labels.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/state/viewer/viewer.actions', () => ({ getRenderer: () => null }));
vi.mock('../src/state/viewer/db', () => ({ db: {} }));
vi.mock('../src/components/panels/console/console.actions', () => ({ consoleActions: { log: () => undefined } }));
vi.mock('../src/components/dialogs/dialogs.actions', () => ({ dialogs: { error: () => undefined } }));
vi.mock('../src/state/saveFiles/saveFiles.actions', () => ({ saveFilesActions: {} }));

const { labelsActions: act } = await import('../src/state/viewer/labels.actions');
const { labelsState } = await import('../src/state/viewer/labels.state');
type SceneLabel = import('../src/state/viewer/labels.state').SceneLabel;

const BLACK = '#000000';
const RED = '#ff0000';
const BLUE = '#0000ff';

/** A label as `labels.set` builds it when the payload has no leaderColor. */
function apiLabel(text: string): SceneLabel {
  return {
    id: 0,
    text,
    fullname: null,
    anchor: [0, 0, 0],
    offset: [0.4, 0.4, 0],
    selected: false,
    bg: '#ffffff',
    opacity: 1,
    textColor: '#14161a',
    leaderColor: null,
    sphere: null,
  };
}

/** The colour each label's leader line is drawn with (LabelOverlay's rule). */
function drawn(): string[] {
  const s = labelsState.get();

  return s.items.map((l) => l.leaderColor ?? s.leaderColor);
}

function selectFirst() {
  act.toggleSelect(labelsState.get().items[0].id);
}

describe('label leader colour', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    labelsState.set({ leaderColor: BLACK, items: [] });
    act.setAll([apiLabel('A'), apiLabel('B'), apiLabel('C')]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('recolours only the selected label, not the other API labels', () => {
    selectFirst();
    act.setLeaderColor(RED);
    expect(drawn()).toEqual([RED, BLACK, BLACK]);
  });

  it('with nothing selected, changes only the next labels', () => {
    act.setLeaderColor(RED);
    expect(drawn()).toEqual([BLACK, BLACK, BLACK]);
    expect(labelsState.get().leaderColor).toBe(RED);
  });

  it('undo brings back the panel colour together with the labels', () => {
    selectFirst();
    act.setLeaderColor(RED);
    act.undo();
    expect(labelsState.get().leaderColor).toBe(BLACK);
    expect(drawn()).toEqual([BLACK, BLACK, BLACK]);
    act.redo();
    expect(labelsState.get().leaderColor).toBe(RED);
    expect(drawn()).toEqual([RED, BLACK, BLACK]);
  });

  it('merges a picker drag into one undo step, but not separate edits', () => {
    const depth = labelsState.get().undoDepth;
    act.setLeaderColor('#100000');
    act.setLeaderColor('#200000');
    act.setLeaderColor(RED);
    expect(labelsState.get().undoDepth).toBe(depth + 1);
    vi.advanceTimersByTime(1000);
    act.setLeaderColor(BLUE);
    expect(labelsState.get().undoDepth).toBe(depth + 2);
    act.undo();
    expect(labelsState.get().leaderColor).toBe(RED);
    act.undo();
    expect(labelsState.get().leaderColor).toBe(BLACK);
  });

  it('an old labels file keeps its colour, and undo restores the old style', () => {
    const old = { items: [{ text: 'old', anchor: [1, 2, 3], offset: [10, 10] }], style: { leaderColor: BLUE } };
    act.importJson(JSON.stringify(old));
    expect(drawn()).toEqual([BLUE]);
    act.setLeaderColor(RED);
    expect(drawn()).toEqual([BLUE]);
    act.undo();
    act.undo();
    expect(labelsState.get().leaderColor).toBe(BLACK);
    expect(drawn()).toEqual([BLACK, BLACK, BLACK]);
  });
});
