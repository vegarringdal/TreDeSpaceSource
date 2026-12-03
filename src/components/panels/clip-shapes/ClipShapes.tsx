import { PanelBody, useMinSize } from '@treDeSpaceUI/dockable';
import { Collapsible, EmptyState } from '@treDeSpaceUI/widgets';
import { clipShapesState, MAX_CLIP_SHAPES } from '../../../state/viewer/clipShapes.state';
import { FoldAllButtons } from '../../shared/FoldAllButtons';
import { ClipShapesCommonSection } from './ClipShapesCommonSection';
import { ClipShapesFileFooter } from './ClipShapesFileFooter';
import { clipShapesUiActions as ui } from './clipShapesUi.actions';
import { ShapeRow } from './ShapeRow';

/** Height floor of the shape list: below it the panel scrolls instead of the list. */
const LIST_MIN_H = 'min-h-40';

/** Clip Shapes panel — the native shapes_panel: add (fits the selection when
 *  there is one), global toggles, gizmo mode, one editor block per shape, and
 *  the file footer (name, save / load, delete all). Common stays on top and
 *  the footer at the bottom; the shape list scrolls between them. The
 *  Clipping Box ribbon keeps the DEFAULT box. */
export function ClipShapes() {
  useMinSize(280, 240);
  const { shapes, gizmoId } = clipShapesState.use();

  return (
    <PanelBody className="panel-body flex h-full min-h-0 flex-col gap-2 p-2">
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        <ClipShapesCommonSection />
        <Collapsible
          title="Clip shapes"
          aside={shapes.length}
          fill
          fillMinClass={LIST_MIN_H}
          bodyClassName="p-0"
          actions={<FoldAllButtons rowNoun="shape" disabled={shapes.length === 0} onSetAllOpen={ui.setAllOpen} />}
          info={
            <>
              Extra clip volumes evaluated in the shader. Normal shapes <b>keep</b> what is inside (union); inverted
              shapes cut holes. Each row renames, enables, inverts, shows its outline, arms the gizmo, or deletes the
              shape.
            </>
          }
        >
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
            {shapes.length === 0 && (
              <EmptyState layout="center">
                No clip shapes yet — add one in Common ({shapes.length}/{MAX_CLIP_SHAPES}).
              </EmptyState>
            )}
            {shapes.map((s) => (
              <ShapeRow key={s.id} s={s} armed={s.id === gizmoId} />
            ))}
          </div>
        </Collapsible>
      </div>
      <ClipShapesFileFooter />
    </PanelBody>
  );
}
