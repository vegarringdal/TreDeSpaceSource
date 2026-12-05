import './dockable.css';

export { DockManager } from './DockManager';
export { type DockEvent, type DockEventMap, type DockEventOf, type DockEventType, isDockEvent } from './events';
export {
  allPanels,
  cloneLayout,
  findNode,
  findTabsWithPanel,
  isEmpty,
  measureMin,
  normalizeLayout,
  split,
  tabs,
} from './layout';
// The React bindings (DockView, definePanel, the hooks) are re-exported here;
// DockManager itself is framework-free.
export {
  DockView,
  definePanel,
  PanelBody,
  reactPanel,
  useDockEvent,
  useDockLayout,
  useDockManager,
  useIsFloating,
  useMinSize,
  usePanelContext,
  usePanelTitle,
} from './react';
export type {
  DockManagerOptions,
  DockMenuAction,
  DockMenuRow,
  DockState,
  DropZone,
  FloatingWindow,
  LayoutNode,
  PanelContext,
  PanelDefinition,
  PanelRenderer,
  Rect,
  Size,
  SplitNode,
  TabsNode,
} from './types';
