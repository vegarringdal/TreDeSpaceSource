import { Toaster } from '@treDeSpaceUI/widgets';
import { VideoExportDialog } from '../panels/animation/VideoExportDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { ErrorDialog } from './ErrorDialog';
import { LoadingDialog } from './LoadingDialog';
import { PromptDialog } from './PromptDialog';

export { type AskAnswer, type AskOptions, type ConfirmOptions, dialogs } from './dialogs.actions';
export { type DialogsState, dialogsState } from './dialogs.state';
export { ConfirmDialog, ErrorDialog, LoadingDialog, PromptDialog };

/** Mount once, anywhere (App): every dialog layer plus the toast stack. */
export function DialogHost() {
  return (
    <>
      <ConfirmDialog />
      <PromptDialog />
      <ErrorDialog />
      <LoadingDialog />
      <VideoExportDialog />
      <Toaster />
    </>
  );
}
