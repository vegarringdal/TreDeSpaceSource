import { IconDownload, IconUpload } from '@tabler/icons-react';
import { Button, readFileText, useFilePicker } from '@treDeSpaceUI/widgets';
import { useEffect } from 'react';
import { sqlReportsFileActions as act } from '../../../state/sqlReports/sqlReportsFile.actions';
import { PanelFileFooter } from '../../shared/save-file/PanelFileFooter';
import { registerSqlReportsLoad } from './sqlReportsPanel';

const ICON_SIZE = 14;

/** The SQL Reports footer for the selected store: the file name, then Save…
 *  (its reports to JSON) and Load… (asks before a file from another store
 *  and whether to append or replace). It owns the file picker and the
 *  sql.reports.load hotkey hook-up. */
export function SqlReportsFileFooter({ store, count }: Readonly<{ store: string; count: number }>) {
  const picker = useFilePicker('application/json,.json', handleFile);

  function handleFile(file: File): void {
    readFileText(file, (text) => void act.load(text, file.name));
  }

  // let the sql.reports.load hotkey pop the file picker even from outside the panel
  useEffect(() => {
    registerSqlReportsLoad(picker.open);
    return () => registerSqlReportsLoad(null);
  }, [picker.open]);

  return (
    <PanelFileFooter kind="sqlReports">
      <Button
        icon={<IconDownload size={ICON_SIZE} />}
        disabled={count === 0}
        tooltip={`Save the ${count} report(s) of "${store}" to a JSON file named as in Filename, with the date and time added`}
        shortcut="sql.reports.save"
        onClick={() => void act.save()}
      >
        Save…
      </Button>
      <Button
        icon={<IconUpload size={ICON_SIZE} />}
        tooltip={`Load reports from a JSON file into "${store}" — asks whether to append or replace when it has reports, and before loading reports saved from another store`}
        shortcut="sql.reports.load"
        onClick={picker.open}
      >
        Load…
      </Button>
      {picker.element}
    </PanelFileFooter>
  );
}
