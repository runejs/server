import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { widgets } from '@engine/config/config-handler';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { defaultPlayerTabWidgets } from '@engine/world/actor/player/player';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { serverConfig } from '@server/game/game-server';
import { startsOnTutorialIsland } from '@server/game/game-server-config';
import { goToTutorialStep, showTutorialStep, showTutorialTabs } from './instructions';
import { Step, inTutorial, saveTutorialStep, tutorialStep } from './progress';
import { talkToRunescapeGuide } from './runescape-guide';

/**
 * Tutorial Island, from Lost City 377's scripts/tutorial, RuneVillage's and RuneHQ's guides of 2005 and the RuneScape
 * Wiki's page of 18 Nov 2006 (plans: server/review/tutorial-island.md). A character made
 * while `newPlayerStart` is `tutorial` starts here with nothing (player.ts), and is in the tutorial until they leave.
 */
const GUIDE_DOOR = 'rs:object/3014';
/** The leaf the door swings open to (newbie_door1's next_loc_stage). */
const DOOR_LEAF = 1535;

const designCharacter = async (player: Player): Promise<void> => {
    player.interfaceState.openWidget(widgets.characterDesign, { slot: 'screen' });
    await player.interfaceState.widgetClosed('screen');
    goToTutorialStep(player, Step.designedCharacter);
};

const onLogin: playerInitActionHandler = ({ player }) => {
    if (player.newAccount && startsOnTutorialIsland(serverConfig)) {
        saveTutorialStep(player, Step.start);
    }
    if (!inTutorial(player)) {
        defaultPlayerTabWidgets().forEach((widgetId, tab) => {
            if (widgetId !== -1) {
                player.setSidebarWidget(tab, widgetId);
            }
        });
        return;
    }
    showTutorialTabs(player);
    showTutorialStep(player);
    if (tutorialStep(player) === Step.start) {
        void designCharacter(player);
    }
};

const acceptDesign: buttonActionHandler = ({ player }) => player.interfaceState.closeAllSlots();

/** A door that opens for anyone not in the tutorial, and for a player in it once they reach `from`. */
const guideDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const step = tutorialStep(player);
    if (step !== undefined && step < Step.interactWithScenery) {
        await dialogue(
            [player],
            [text => `You need to talk to the 'RuneScape Guide' before you are allowed to proceed through this door.`],
        );
        return;
    }
    await walkThroughDoor(player, object, DOOR_LEAF, onDoorAxis(player, object));
    if (step === Step.interactWithScenery) {
        goToTutorialStep(player, Step.movingAround);
    }
};

/** The Guide has nothing to say to a player who is not in the tutorial: he is on the island for those who are. */
const guideTalk: npcInteractionActionHandler = async details => {
    if (inTutorial(details.player)) {
        await talkToRunescapeGuide(details);
    }
};

export default {
    pluginId: 'rs:tutorial_island',
    hooks: [
        { type: 'player_init', handler: onLogin },
        { type: 'button', widgetId: widgets.characterDesign, handler: acceptDesign },
        { type: 'npc_interaction', npcs: 'rs:runescape_guide', options: 'talk-to', walkTo: true, handler: guideTalk },
        { type: 'object_interaction', objectIds: GUIDE_DOOR, options: 'open', walkTo: true, priority: 10, handler: guideDoor },
    ],
};
