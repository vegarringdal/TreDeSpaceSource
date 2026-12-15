import { useEffect, useState } from 'react';
import { getRenderer } from '../../../../state/viewer/viewer.actions';

/** The viewport canvas's width / height, or null while there is none. */
function readAspect(): number | null {
  const canvas = getRenderer()?.canvasEl;
  if (!canvas || canvas.clientWidth === 0 || canvas.clientHeight === 0) {
    return null;
  }

  return canvas.clientWidth / canvas.clientHeight;
}

/** The viewport's aspect ratio, kept current as the viewport panel resizes —
 *  the Camera tab's other-axis FOV readout depends on it. */
export function useViewportAspect(): number | null {
  const [aspect, setAspect] = useState<number | null>(readAspect);

  useEffect(() => {
    const canvas = getRenderer()?.canvasEl;
    if (!canvas) {
      return;
    }

    const observer = new ResizeObserver(() => setAspect(readAspect()));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  return aspect;
}
