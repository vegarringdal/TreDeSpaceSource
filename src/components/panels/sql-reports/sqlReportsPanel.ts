// Opener registry for the dockable SQL Reports panel.
import { makeCallbackSlot } from '../panelRegistry';

const opener = makeCallbackSlot();
export const registerSqlReportsOpener = opener.register;
export const openSqlReportsPanel = opener.call;

/** "Set editor" of the report being edited (hotkey; the editor owns the draft). */
const setEditor = makeCallbackSlot();
export const registerReportSetEditor = setEditor.register;
export const callReportSetEditor = setEditor.call;

/** Load… of the SQL Reports file footer (hotkey; the footer owns the picker). */
const load = makeCallbackSlot();
export const registerSqlReportsLoad = load.register;
export const callSqlReportsLoad = load.call;
