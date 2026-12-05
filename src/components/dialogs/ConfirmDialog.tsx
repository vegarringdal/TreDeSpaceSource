import { ConfirmDialogCore } from '@treDeSpaceUI/widgets';
import { dialogs } from './dialogs.actions';
import { dialogsState } from './dialogs.state';

const handleAlt = (): void => dialogs.answerConfirm('alt');

/** The app's confirm / three-way question (`dialogs.confirm` / `dialogs.ask`). */
export function ConfirmDialog() {
  const { confirm } = dialogsState.use();
  if (!confirm) {
    return null;
  }
  const { altLabel, ...rest } = confirm;
  return (
    <ConfirmDialogCore
      {...rest}
      altLabel={altLabel ?? undefined}
      onAlt={altLabel ? handleAlt : undefined}
      onResult={dialogs.resolveConfirm}
    />
  );
}
