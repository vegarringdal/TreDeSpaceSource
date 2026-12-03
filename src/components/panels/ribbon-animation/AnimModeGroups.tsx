import { IconMovie, IconPresentation } from '@tabler/icons-react';
import { RibbonButton, RibbonSection } from '@treDeSpaceUI/widgets';
import { animationUiActions } from '../../../state/animation/animationUi.actions';
import { animationUiState } from '../../../state/animation/animationUi.state';
import { presentActions } from '../../../state/animation/present.actions';

/** Animation: Animate on / off (pressed again it closes the mode) and
 *  Present (the 3D view with the play bar — its Close comes back). The file
 *  buttons are in Load/Save. */
export function AnimModeGroups() {
  const mode = animationUiState.use().mode.kind;
  const authoring = mode === 'author';

  return (
    <RibbonSection title="Animation">
      <RibbonButton
        size="big"
        icon={<IconMovie />}
        label="Animate"
        selected={authoring}
        tooltip="Enter animation authoring; press again to leave — the scene is restored"
        shortcut="animation.toggleMode"
        onClick={() => void animationUiActions.toggleMode()}
      />
      <RibbonButton
        size="big"
        icon={<IconPresentation />}
        label="Present"
        tooltip="Present the animation: the 3D view alone with the play bar — Close on the play bar comes back to these panels"
        shortcut="animation.present"
        onClick={() => void presentActions.enter()}
      />
    </RibbonSection>
  );
}
