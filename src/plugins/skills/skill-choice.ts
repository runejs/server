import { widgets } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';

/**
 * The game's "Choose the stat you wish to be advanced!" screen (interface 134), the one an experience lamp opens: a
 * button per skill and Confirm. The client highlights the chosen skill from a varp, which holds the skill's place in
 * the list from 1 (0 is none), so the server keeps that varp in step as the player picks.
 *
 * Generic: whatever opens it says what a confirmed choice does. Closing the screen any other way gives nothing.
 */
export interface SkillChoiceScreen {
    widgetId: number;
    selectionVarp: number;
    confirm: number;
    skills: { skill: SkillName; button: number }[];
}

export const skillChoiceScreen = (): SkillChoiceScreen => widgets.skillChoice as SkillChoiceScreen;

interface PendingChoice {
    chosen: SkillName | null;
    onChoose: (skill: SkillName) => void;
    refuse?: (skill: SkillName) => string | null;
}

export interface SkillChoiceOptions {
    /**
     * Why a skill may not be picked (a quest not done, a level too low), or null when it may. A refused pick says why
     * and leaves nothing picked, as the game's lamp script does.
     */
    refuse?: (skill: SkillName) => string | null;
}

const pending = new WeakMap<Player, PendingChoice>();

/**
 * Opens the skill choice for a player. `onChoose` runs once, with the skill picked, when they confirm; the screen is
 * closed by then. A choice already open is replaced.
 */
export const openSkillChoice = (player: Player, onChoose: (skill: SkillName) => void, options: SkillChoiceOptions = {}): void => {
    const screen = skillChoiceScreen();
    const choice: PendingChoice = { chosen: null, onChoose, refuse: options.refuse };
    pending.set(player, choice);
    player.outgoingPackets.updateClientConfig(screen.selectionVarp, 0);
    player.interfaceState.openWidget(screen.widgetId, { slot: 'screen' });
    // Closed without a confirm (the close button, walking away): the choice is dropped
    void player.interfaceState.widgetClosed('screen').then(() => {
        if (pending.get(player) === choice) {
            pending.delete(player);
        }
    });
};

/**
 * A button on the skill choice screen: a skill picks it, Confirm hands it to whoever opened the screen.
 */
export const pressSkillChoiceButton = (player: Player, buttonId: number): void => {
    const choice = pending.get(player);
    if (!choice) {
        return;
    }
    const screen = skillChoiceScreen();
    const place = screen.skills.findIndex(entry => entry.button === buttonId);
    if (place !== -1) {
        const skill = screen.skills[place].skill;
        const refused = choice.refuse?.(skill) ?? null;
        if (refused) {
            player.sendMessage(refused);
            choice.chosen = null;
            player.outgoingPackets.updateClientConfig(screen.selectionVarp, 0);
            return;
        }
        choice.chosen = skill;
        player.outgoingPackets.updateClientConfig(screen.selectionVarp, place + 1);
        return;
    }
    if (buttonId !== screen.confirm) {
        return;
    }
    if (!choice.chosen) {
        player.sendMessage('You need to choose which skill you wish to be advanced.');
        return;
    }
    pending.delete(player);
    // As the game's if_close: the client's screen goes too, which closing the server's slot alone does not do
    player.interfaceState.closeAllSlots();
    choice.onChoose(choice.chosen);
};
