// Opener registry: Home → "Solo" toggles all unlocked panels except the main
// one closed / restored (DockManager.toggleSolo).
import { makeCallbackSlot } from '../panelRegistry';

const slot = makeCallbackSlot();
export const registerSoloToggle = slot.register;
export const toggleSoloPanels = slot.call;

// Collapse every panel group except the 3D view's / open every group again
// (DockManager.collapseAll / expandAll) — hotkeys view.collapsePanels and
// view.expandPanels.
const collapse = makeCallbackSlot();
export const registerCollapsePanels = collapse.register;
export const collapsePanels = collapse.call;
const expand = makeCallbackSlot();
export const registerExpandPanels = expand.register;
export const expandPanels = expand.call;

// Kiosk: viewport-only (solo + collapsed ribbon) — for iframe hosting and a
// distraction-free view in the normal app (hotkey view.kiosk).
const kiosk = makeCallbackSlot();
export const registerKioskToggle = kiosk.register;
export const toggleKiosk = kiosk.call;
