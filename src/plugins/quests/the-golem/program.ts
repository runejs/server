import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { FEATHER, INK, MUSHROOM, PAPYRUS, PEN, PROGRAM, Stage, stageOf } from './stages';

/**
 * The words for the golem's skull, written with a phoenix's feather in the ink of black mushrooms: quest_golem.rs2. What each step does
 * with the pack is as recorded, slot by slot; the words of the film of 2007 go before the recordings', which say "dye" for its "ink".
 */
/** human_pickuptable. */
const PICKS = 832;
const PICK_SOUND = 'rs:sound/pick';
export const PESTLE = 'rs:pestle_and_mortar';
const VIAL = 'rs:vial';

const replace = (player: Player, slot: number, itemKey: string): void => {
    const item = { itemId: gameId(itemKey), amount: 1 };
    player.inventory.set(slot, item);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, item);
};

/** The slot of the one of the two that is this item, whichever was used on the other. */
const slotOf = ({ usedItem, usedSlot, usedWithSlot }: ItemOnItemAction, itemKey: string): number =>
    usedItem.itemId === gameId(itemKey) ? usedSlot : usedWithSlot;

export const pickMushroom: objectInteractionActionHandler = async ({ player }) => {
    player.playAnimation(PICKS);
    player.playSound(PICK_SOUND);
    giveOrDrop(player, { itemId: gameId(MUSHROOM), amount: 1 });
    await dialogue([player], [item => [MUSHROOM, `You pick a mushroom.`]]);
};

export const eatMushroom: itemInteractionActionHandler = ({ player, itemSlot }) => {
    player.inventory.remove(itemSlot);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, itemSlot, null);
    player.sendMessage('Eugh! It tastes horrible, and stains your fingers black.');
};

export const crushMushroom = async (action: ItemOnItemAction): Promise<void> => {
    const { player } = action;
    if (!player.inventory.has(VIAL)) {
        // UNVERIFIED (CQ-103): "dye", as Lost City 377 and Old School's transcript have it. The mushroom is left, as in Lost City
        await dialogue([player], [text => `You crush the mushroom, but you have no vial to put the dye in and it goes everywhere!`]);
        return;
    }
    player.removeFirstItem(VIAL);
    replace(player, slotOf(action, MUSHROOM), INK);
    // TvalMDEfVFE (22 December 2007), 1:49, and Old School's transcript; "and create some black dye." in the recordings
    await dialogue([player], [item => [INK, `You crush the mushroom and pour the juice into a vial.`]]);
};

/** The feather becomes the pen; the ink stays. */
export const dipFeather = async (action: ItemOnItemAction): Promise<void> => {
    replace(action.player, slotOf(action, FEATHER), PEN);
    // TvalMDEfVFE, 4:23; "into the dye" in the recordings
    await dialogue([action.player], [item => [PEN, `You dip the phoenix feather into the ink.`]]);
};

export const dryFeather = ({ player }: ItemOnItemAction): void => {
    player.sendMessage('You will need some kind of ink to write with.');
};

export const writeProgram = async ({ player }: ItemOnItemAction): Promise<void> => {
    if (stageOf(player) !== Stage.toldGolem) {
        player.sendMessage("You don't know what to write.");
        return;
    }
    player.removeFirstItem(PAPYRUS);
    giveOrDrop(player, { itemId: gameId(PROGRAM), amount: 1 });
    await dialogue([player], [item => [PROGRAM, `You write on the papyrus:\nYOUR TASK IS DONE`]]);
};

export const emptyInk: itemInteractionActionHandler = ({ player, itemSlot }) => {
    // UNVERIFIED (CQ-103): "dye" is Lost City 377's, for what our cache calls ink. A film would settle it.
    player.sendMessage('You empty the dye out onto the ground.');
    replace(player, itemSlot, VIAL);
};
