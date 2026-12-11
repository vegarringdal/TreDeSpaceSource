// Pivot marker: while the view orbits or the wheel dollies, a small dot marks
// the point it turns or zooms around (the pivot, the surface an orbit drag
// grabbed, or the dolly-to-cursor anchor), then fades out. The camera records
// that point with a timestamp (CameraController.pivotHint); this projects it
// each frame. Hidden while the pivot sits at the eye (fly / walk look-around).
import { projectToScreen } from '../../../lib/math/project';
import type { Renderer } from '../../../lib/render/renderer';
import { navState } from '../../../state/viewer/nav.state';

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

const SIZE_PX = 10;
/** The dot stays this long after the last orbit / dolly move, then fades. */
const HOLD_MS = 500;
const FADE_MS = 300;
const FADE_IN_MS = 80;

const MARKER_CSS =
  `position:absolute;left:0;top:0;width:${SIZE_PX}px;height:${SIZE_PX}px;border-radius:50%;` +
  'pointer-events:none;z-index:6;opacity:0;background:rgba(241,245,249,0.85);' +
  'box-shadow:0 0 0 1.5px rgba(15,23,42,0.85),0 0 4px rgba(0,0,0,0.6);' +
  `transition:opacity ${FADE_MS}ms ease-out;will-change:transform;`;

// -----------------------------------------------------------------------------
// Exports
// -----------------------------------------------------------------------------

export type PivotMarker = Readonly<{
  /** Per frame, after the camera moved: place and show / fade the dot. */
  update: (now: number) => void;
  dispose: () => void;
}>;

/** Mounts the pivot marker into the viewport host (hidden until the view orbits or dollies). */
export function attachPivotMarker(host: HTMLElement, renderer: Renderer): PivotMarker {
  const el = document.createElement('div');
  el.style.cssText = MARKER_CSS;
  host.appendChild(el);
  let isShown = false;

  const show = (shouldShow: boolean) => {
    if (shouldShow === isShown) {
      return;
    }
    isShown = shouldShow;
    el.style.transitionDuration = `${shouldShow ? FADE_IN_MS : FADE_MS}ms`;
    el.style.opacity = shouldShow ? '1' : '0';
  };

  const update = (now: number) => {
    const hint = renderer.camera.pivotHint;
    const isRecent = hint !== null && now - hint.t < HOLD_MS;
    if (!navState.get().pivotMarker || !hint || (!isRecent && !isShown)) {
      show(false);
      return;
    }

    const r = host.getBoundingClientRect();
    const at = projectToScreen(renderer.viewProjMatrix, r.width, r.height, hint.point);
    if (!at) {
      show(false);
      return;
    }

    el.style.transform = `translate(${at[0] - SIZE_PX / 2}px,${at[1] - SIZE_PX / 2}px)`;
    show(isRecent);
  };

  return { update, dispose: () => el.remove() };
}
