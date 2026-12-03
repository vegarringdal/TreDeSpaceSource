import { Collapsible, EmptyState } from '@treDeSpaceUI/widgets';
import { measurementsState } from '../../../state/viewer/measurements.state';
import { FoldAllButtons } from '../../shared/FoldAllButtons';
import { MeasurementRow } from './MeasurementRow';
import { measurementsUiActions as ui } from './measurementsUi.actions';

/** Height floor of the list: below it the panel scrolls instead of the list. */
const LIST_MIN_H = 'min-h-40';

/** The Measurements list: one editable row per placed measurement. Fills the
 *  rest of the panel and scrolls on its own, so Config above stays in view. */
export function MeasurementsListSection() {
  const { items, precision } = measurementsState.use();

  return (
    <Collapsible
      title="Measurements"
      aside={items.length}
      fill
      fillMinClass={LIST_MIN_H}
      bodyClassName="p-0"
      actions={<FoldAllButtons rowNoun="measurement" disabled={items.length === 0} onSetAllOpen={ui.setAllOpen} />}
      info={
        <>
          Pick a tool in the <b>Measurements</b> ribbon, then click surfaces to place points. Line/Diameter finish
          automatically; Path/Area finish on double-click or <b>Enter</b> (<b>Esc</b> cancels, <b>Backspace</b> undoes a
          point). Each row here renames, shows/hides, or deletes a measurement.
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2">
        {items.length === 0 && <EmptyState layout="center">No measurements yet.</EmptyState>}
        {items.map((m) => (
          <MeasurementRow key={m.id} m={m} precision={precision} />
        ))}
      </div>
    </Collapsible>
  );
}
