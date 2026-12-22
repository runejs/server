import { PASS } from '@engine/action/hook/action-hook';
import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { widgetScripts } from '@engine/world/config/widget';
import { emotes, handler as playEmote } from '@plugins/buttons/player-emotes.plugin';
import { mixDough } from '@plugins/skills/cooking/dough';
import { goToTutorialStep, lightSegments, whenTabOpened } from './instructions';
import { FLOUR, WATER } from './master-chef';
import { Step, inTutorial, tutorialStep } from './progress';
import { COOK_ON_RANGE, FRY, cooksByChance, say, wait } from './survival-tasks';

/**
 * Lev's tasks (Lost City 377's tut_cooking.rs2), and what the player is taught on the way to the Quest Guide: the emotes
 * and running, as on the videos of October 2006 and April 2007 (research/TUTORIAL-2006.md).
 *
 * UNVERIFIED (MF-71): what the range says when it is clicked is on no video. It is Lost City's, from before the tutorial was
 * rewritten in October 2006. A video would settle it.
 */
export const DOUGH = 'rs:bread_dough';
export const RUN_BUTTON = 0;
export const EMOTE_BUTTONS = Object.keys(emotes).map(Number);

/** Lev's flour and water make bread dough, with no choice and nothing said. */
export const makeDough: itemOnItemActionHandler = ({ player }) => {
    if (inTutorial(player) && mixDough(player, FLOUR, WATER, DOUGH) && tutorialStep(player) === Step.makeDough) {
        goToTutorialStep(player, Step.cookDough);
    }
};

/** Dough on Lev's range: the first loaf never burns, and then it is as it falls. */
const bake = async (player: Player): Promise<typeof PASS | undefined> => {
    if (!inTutorial(player)) {
        return PASS;
    }
    const lesson = tutorialStep(player) === Step.cookDough;
    if (lesson) {
        // Lit as the dough goes on, a moment before the next box, as on film
        lightSegments(player, 4);
    }
    player.playAnimation(COOK_ON_RANGE);
    player.playSound(FRY);
    await wait(player, 2);
    if (player.inventory.removeFirst(DOUGH) === -1) {
        return;
    }
    const cooks = lesson || cooksByChance(player);
    player.giveItem(cooks ? 'rs:bread' : 'rs:burnt_bread');
    if (cooks) {
        player.skills.addExp('cooking', 40);
    }
    if (lesson) {
        goToTutorialStep(player, Step.openMusic);
    } else {
        player.sendMessage(cooks ? `You remove the bread from the oven.` : `You accidentally burn the bread.`);
    }
};

export const bakeBread: itemOnObjectActionHandler = ({ player }) => bake(player);

/** The range itself, clicked. */
export const useRange: objectInteractionActionHandler = async ({ player }) => {
    if (!inTutorial(player)) {
        return PASS;
    }
    await say(
        player,
        `To cook something you need to use the item you would like to cook on the cooking range. Do this by clicking the item in your inventory and then clicking on the range.`,
    );
};

whenTabOpened(Step.openEmotes, player => goToTutorialStep(player, Step.tryEmote));

/** Any emote at all moves the player on; the locked ones only say that they are. */
export const tryEmote: buttonActionHandler = details => {
    playEmote(details);
    const { unlockable, name } = emotes[details.buttonId];
    if (tutorialStep(details.player) === Step.tryEmote && !unlockable && name !== 'SKILLCAPE') {
        goToTutorialStep(details.player, Step.openRunControls);
    }
};

// Run is turned off here for a player who had it on, so that there is a button to press (Lost City's enable_run)
whenTabOpened(Step.openRunControls, player => {
    player.settings.runEnabled = false;
    player.outgoingPackets.updateClientConfig(widgetScripts.runMode, 0);
    goToTutorialStep(player, Step.turnOnRun);
});

export const pressRun: buttonActionHandler = ({ player, buttonId }) => {
    player.settingChanged(buttonId);
    if (tutorialStep(player) === Step.turnOnRun && player.settings.runEnabled) {
        goToTutorialStep(player, Step.runToGuide);
    }
};
