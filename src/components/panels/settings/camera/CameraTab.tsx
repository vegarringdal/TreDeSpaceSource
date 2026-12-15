import { CameraFovSection } from './CameraFovSection';
import { CameraPlacementSection } from './CameraPlacementSection';

/** Settings → Camera tab: the field of view and the eye-placement actions. */
export function CameraTab() {
  return (
    <div className="flex flex-col gap-1.5">
      <CameraFovSection />
      <CameraPlacementSection />
    </div>
  );
}
