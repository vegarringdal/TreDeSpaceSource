import { IconArrowDown, IconArrowUp, IconRowInsertTop, IconSelectAll } from '@tabler/icons-react';
import { Button } from '@treDeSpaceUI/widgets';
import { useContext } from 'react';
import { MultiColorCtx } from './multiColorContext';

type RuleHeaderActionsProps = Readonly<{
  idx: number;
  enabled: boolean;
  total: number;
}>;

/** The buttons in a rule's header: select by this rule alone, insert a rule
 *  before, move up / down, On / Off. */
export function RuleHeaderActions({ idx, enabled, total }: RuleHeaderActionsProps) {
  const { store, act } = useContext(MultiColorCtx);
  const { running } = store.use();

  return (
    <>
      <Button
        iconOnly
        size="sm"
        icon={<IconSelectAll size={13} />}
        disabled={running}
        tooltip="Select what ONLY this rule matches — even when it is Off. Nothing is coloured"
        onClick={() => void act.selectRule(idx)}
      />
      <Button
        iconOnly
        size="sm"
        icon={<IconRowInsertTop size={13} />}
        tooltip="Insert a new rule BEFORE this one"
        onClick={() => act.insertRuleBefore(idx)}
      />
      <Button
        iconOnly
        size="sm"
        icon={<IconArrowUp size={13} />}
        disabled={idx === 0}
        tooltip="Move this rule up (rules run top to bottom)"
        onClick={() => act.moveRule(idx, -1)}
      />
      <Button
        iconOnly
        size="sm"
        icon={<IconArrowDown size={13} />}
        disabled={idx === total - 1}
        tooltip="Move this rule down (rules run top to bottom)"
        onClick={() => act.moveRule(idx, 1)}
      />
      <Button
        size="sm"
        active={enabled}
        tooltip="Enable / disable this rule — disabled rules are skipped"
        onClick={() => act.toggleRule(idx)}
      >
        {enabled ? 'On' : 'Off'}
      </Button>
    </>
  );
}
