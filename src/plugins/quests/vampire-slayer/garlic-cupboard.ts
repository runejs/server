import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { standsFor } from '@engine/world/script-length';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { showLocAs } from '@plugins/quests/personal-locs';
import type { LandscapeObject } from '@runejs/filestore';
import { GARLIC, carries } from './stages';

/**
 * The garlic cupboard upstairs in Morgan's house (2612 shut, 2613 open; the only one the free world has): 2004scape's
 * cupboards.rs2, open to anyone, quest or not. It opens for the player alone, and shuts by itself after 2004scape's
 * 300 ticks.
 */
export const SHUT_CUPBOARD = 2612;
export const OPEN_CUPBOARD = 2613;
const CUPBOARD = { objectId: SHUT_CUPBOARD, x: 3096, y: 3269, level: 1, type: 10, orientation: 0 } as LandscapeObject;
const OPEN_TICKS = standsFor(300);
const OPEN_ANIMATION = 536;
const CLOSE_ANIMATION = 535;
/** cupboard_open and cupboard_close by their 435 ids, which are OSRS's (2004scape numbers its sounds otherwise). */
const OPEN_SOUND = 'rs:sound/cupboard_open';
const CLOSE_SOUND = 'rs:sound/cupboard_close';

export const openCupboard: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You open the cupboard.');
    await afterTheGesture(player, { animation: OPEN_ANIMATION, sound: OPEN_SOUND }, () =>
        showLocAs(player, CUPBOARD, OPEN_CUPBOARD, OPEN_TICKS),
    );
};

export const closeCupboard: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You close the cupboard.');
    await afterTheGesture(player, { animation: CLOSE_ANIMATION, sound: CLOSE_SOUND }, () => showLocAs(player, CUPBOARD, SHUT_CUPBOARD));
};

export const searchCupboard: objectInteractionActionHandler = ({ player }) => {
    if (!player.inventory.hasSpace()) {
        dialogue([player], [text => `The cupboard contains garlic, but you don't have room to hold it at the moment.`]);
        return;
    }
    player.sendMessage(carries(player, GARLIC) ? 'You take a clove of garlic.' : 'The cupboard contains garlic. You take a clove.');
    player.giveItem(GARLIC);
};
