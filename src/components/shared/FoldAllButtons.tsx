import { IconFoldDown, IconFoldUp } from '@tabler/icons-react';
import { Button } from '@treDeSpaceUI/widgets';

type FoldAllButtonsProps = Readonly<{
  /** What one row is, for the tooltips: "measurement", "shape" … */
  rowNoun: string;
  disabled: boolean;
  /** Open (true) or close (false) every row. */
  onSetAllOpen: (open: boolean) => void;
}>;

const ICON = 14;

/** Collapse all / Expand all for a list of foldable rows — small icon
 *  buttons for a Collapsible header's `actions`. */
export function FoldAllButtons({ rowNoun, disabled, onSetAllOpen }: FoldAllButtonsProps) {
  return (
    <>
      <Button
        size="sm"
        iconOnly
        icon={<IconFoldUp size={ICON} />}
        disabled={disabled}
        onClick={() => onSetAllOpen(false)}
        tooltip={`Collapse all: close every ${rowNoun}'s row`}
      />
      <Button
        size="sm"
        iconOnly
        icon={<IconFoldDown size={ICON} />}
        disabled={disabled}
        onClick={() => onSetAllOpen(true)}
        tooltip={`Expand all: open every ${rowNoun}'s row`}
      />
    </>
  );
}
