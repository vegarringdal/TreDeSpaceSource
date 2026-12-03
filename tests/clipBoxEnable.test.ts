// Z (clipping Enable) places the default box only the first time; switching
// clipping off and on again keeps the box the user moved / sized.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const renderer = vi.hoisted(() => ({
  lastClickWorld: null as [number, number, number] | null,
  sceneBounds: { min: [0, 0, 0], max: [20, 20, 20] },
}));

vi.mock('../src/state/viewer/viewer.actions', () => ({ getRenderer: () => renderer }));
vi.mock('../src/state/viewer/db', () => ({ db: {} }));
vi.mock('../src/components/panels/console/console.actions', () => ({ consoleActions: { log: () => undefined } }));
vi.mock('../src/components/panels/ribbon-panels/panelToggle', () => ({ togglePanelById: () => undefined }));

const { ribbonClippingBoxActions: act } = await import(
  '../src/components/panels/ribbon-clipping-box/ribbonClippingBox.actions'
);
const { defaultClippingBox, ribbonClippingBoxState: box } = await import(
  '../src/components/panels/ribbon-clipping-box/ribbonClippingBox.state'
);

describe('clipping box Enable (Z)', () => {
  beforeEach(() => {
    box.set(defaultClippingBox());
    renderer.lastClickWorld = null;
  });

  it('places a 5 m cube around the last click the first time', () => {
    renderer.lastClickWorld = [3, 4, 5];
    act.toggleEnabled();
    expect(box.get()).toMatchObject({ enabled: true, center: [3, 4, 5], size: [5, 5, 5] });
  });

  it('fits the scene the first time when nothing was clicked', () => {
    act.toggleEnabled();
    expect(box.get()).toMatchObject({ enabled: true, center: [10, 10, 10], size: [21, 21, 21] });
  });

  it('keeps the adjusted box when switched off and on again, even after a new click', () => {
    renderer.lastClickWorld = [3, 4, 5];
    act.toggleEnabled();
    box.set({ center: [7, 7, 7], size: [2, 3, 4], rotation: [0, 0, 0.6, 0.8] });
    act.toggleEnabled();
    expect(box.get().enabled).toBe(false);
    renderer.lastClickWorld = [100, 100, 100];
    act.toggleEnabled();
    expect(box.get()).toMatchObject({
      enabled: true,
      center: [7, 7, 7],
      size: [2, 3, 4],
      rotation: [0, 0, 0.6, 0.8],
    });
  });
});
