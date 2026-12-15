import { PanelBody, useMinSize } from '@treDeSpaceUI/dockable';
import { Button, VerticalTabs } from '@treDeSpaceUI/widgets';
import { dialogs } from '../../dialogs/dialogs.actions';
import { PanelFileFooter } from '../../shared/save-file/PanelFileFooter';
import { AboutTab } from './about/AboutTab';
import { AoTab } from './ao/AoTab';
import { CameraTab } from './camera/CameraTab';
import { EdgesTab } from './edges/EdgesTab';
import { EditorTab } from './editor/EditorTab';
import { ExternalTab } from './external/ExternalTab';
import { GizmoTab } from './gizmo/GizmoTab';
import { GpuTab } from './gpu/GpuTab';
import { LayoutsTab } from './layouts/LayoutsTab';
import { LightingTab } from './lighting/LightingTab';
import { NavigationTab } from './navigation/NavigationTab';
import { RenderingTab } from './rendering/RenderingTab';
import { settingsActions } from './settings.actions';
import { settingsTabState } from './settings.state';
import { loadSettingsFile, saveSettingsFile } from './settingsFile';
import { ShortcutsSettings } from './shortcuts/ShortcutsSettings';
import { StatsTab } from './stats/StatsTab';
import { StorageTab } from './storage/StorageTab';

/** Settings panel shell: the vertical tab strip + the global reset. Each tab's
 *  content lives in its own component and reads its stores directly. */
export function Settings() {
  useMinSize(300, 200);

  return (
    <PanelBody className="panel-body flex h-full min-h-0 flex-col p-1 pr-2">
      <VerticalTabs
        className="min-h-0 flex-1"
        value={settingsTabState.use().tab}
        onChange={(id) => settingsTabState.set({ tab: id })}
        tabs={[
          { id: 'rendering', label: 'Rendering', content: <RenderingTab /> },
          { id: 'lighting', label: 'Lighting', content: <LightingTab /> },
          { id: 'gpu', label: 'GPU', content: <GpuTab /> },
          { id: 'navigation', label: 'Navigation', content: <NavigationTab /> },
          { id: 'camera', label: 'Camera', content: <CameraTab /> },
          { id: 'edges', label: 'Edges', content: <EdgesTab /> },
          { id: 'ao', label: 'Ambient Occlusion', content: <AoTab /> },
          { id: 'gizmo', label: 'Gizmo', content: <GizmoTab /> },
          { id: 'shortcuts', label: 'Shortcuts', content: <ShortcutsSettings /> },
          { id: 'stats', label: 'Stats', content: <StatsTab /> },
          { id: 'editor', label: 'Editor', content: <EditorTab /> },
          { id: 'external', label: 'External', content: <ExternalTab /> },
          { id: 'layouts', label: 'Layouts', content: <LayoutsTab /> },
          { id: 'storage', label: 'Storage', content: <StorageTab /> },
          { id: 'about', label: 'About', content: <AboutTab /> },
        ]}
      />
      <PanelFileFooter kind="settings">
        <Button
          tooltip="Save every setting Reset all covers, plus the colour swatches and custom Shortcuts, to a JSON file named as in Filename, with the date and time added"
          shortcut="settings.save"
          onClick={() => void saveSettingsFile()}
        >
          Save…
        </Button>
        <Button
          tooltip="Load a settings JSON file saved here — replaces that same scope; Layout slots and External apps are untouched"
          shortcut="settings.load"
          onClick={loadSettingsFile}
        >
          Load…
        </Button>
        <Button
          tooltip={
            'Reset Rendering, Lighting, GPU, Navigation, Camera, Edges, Ambient Occlusion, Gizmo, Stats, Editor, theme and custom Shortcuts to defaults.\n\nLayout slots and External apps are NOT touched — reset those from their own tabs.'
          }
          shortcut="settings.resetAll"
          onClick={() => {
            void dialogs
              .confirm(
                'Reset all settings to defaults? This covers Rendering, Lighting, GPU, Navigation, Camera, Edges, Ambient Occlusion, Gizmo, Stats, Editor, theme and your custom keyboard Shortcuts.\n\nLayout slots and External apps are left as-is.',
                { okLabel: 'Reset all' },
              )
              .then((ok) => ok && settingsActions.resetAll());
          }}
        >
          Reset all settings
        </Button>
      </PanelFileFooter>
    </PanelBody>
  );
}
