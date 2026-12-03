import { IconBookmark, IconCameraPlus } from '@tabler/icons-react';
import { Button } from '@treDeSpaceUI/widgets';
import { viewpointsActions as act } from '../../../state/viewer/viewpoints.actions';
import type { ViewpointsState } from '../../../state/viewer/viewpoints.state';

type ViewpointsToolbarProps = Readonly<{
  /** the host page's bookmark button, when it asked for one */
  bookmarkButton: ViewpointsState['bookmarkButton'];
}>;

/** The Viewpoint Editor's top row — add, and bookmark (host pages only). It
 *  stays above the list while that scrolls; save / load sit in the footer. */
export function ViewpointsToolbar({ bookmarkButton }: ViewpointsToolbarProps) {
  return (
    <div className="flex shrink-0 flex-wrap gap-1.5">
      <Button
        icon={<IconCameraPlus size={14} />}
        tooltip="Snapshot the current camera and clipping into a new EMPTY viewpoint and activate it — labels, measurements, rules and selection start blank (use the Copy buttons to bring content in)"
        shortcut="viewpoints.add"
        onClick={() => void act.addViewpoint()}
      >
        Add viewpoint
      </Button>
      {bookmarkButton && (
        <Button
          icon={<IconBookmark size={14} />}
          tooltip={bookmarkButton.tooltip || 'Send the current viewpoints to the hosting page as a bookmark'}
          shortcut="viewpoints.bookmark"
          onClick={() => act.bookmarkClicked()}
        >
          {bookmarkButton.label}
        </Button>
      )}
    </div>
  );
}
