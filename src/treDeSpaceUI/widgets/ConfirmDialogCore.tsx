import { IconHelpCircle } from '@tabler/icons-react';
import { Button } from './Button';
import { DialogFrame } from './DialogFrame';

export interface ConfirmDialogCoreProps {
  /** Title-bar text. */
  title: string;
  /** The question (newlines kept). */
  message: string;
  /** OK button text. */
  okLabel: string;
  /** Cancel button text. */
  cancelLabel: string;
  /** Called with true for OK, false for Cancel, Escape, the backdrop or the ✕. */
  onResult: (ok: boolean) => void;
  /** A third answer between Cancel and OK (e.g. Replace beside Append) —
   *  shown only together with `onAlt`. */
  altLabel?: string;
  /** Called when the `altLabel` button is pressed (not `onResult`). */
  onAlt?: () => void;
  /** Stacking layer (default 2000). */
  z?: number;
}

/** Pure OK/Cancel dialog — props only, no store coupling. With `altLabel` +
 *  `onAlt` it asks a three-way question: Cancel, the alternative, OK. */
export function ConfirmDialogCore({
  title,
  message,
  okLabel,
  cancelLabel,
  onResult,
  altLabel,
  onAlt,
  z = 2000,
}: ConfirmDialogCoreProps) {
  return (
    <DialogFrame
      role="alertdialog"
      z={z}
      icon={<IconHelpCircle size={16} className="shrink-0 text-blue-400" />}
      title={title}
      onClose={() => onResult(false)}
      footer={
        <>
          <Button variant="ghost" className="px-4" onClick={() => onResult(false)}>
            {cancelLabel}
          </Button>
          {altLabel && onAlt && (
            <Button className="px-4" onClick={onAlt}>
              {altLabel}
            </Button>
          )}
          <Button variant="primary" className="px-4" onClick={() => onResult(true)}>
            {okLabel}
          </Button>
        </>
      }
    >
      <span className="whitespace-pre-line">{message}</span>
    </DialogFrame>
  );
}
