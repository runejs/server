import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { MAYOR } from './mayor';
import { ROBE_BOTTOMS, ROBE_TOP, SHOES, SOLE, TORN_BOTTOMS, TORN_TOP } from './stages';

/** What is to be had in Nardah: the torn robes in the shrine's cupboard, mended with a needle, and the mayor's shoes (OSRS 1788, t4829 to t4846 and t5381). */
export const CUPBOARD = 'rs:object/10384';
export const OPEN_CUPBOARD = 'rs:object/10385';
/** The other one beside it, with nothing in it (OSRS 333, t1396 to t1404). */
export const EMPTY_CUPBOARD = 'rs:object/10382';
export const OPEN_EMPTY_CUPBOARD = 'rs:object/10383';
/** What each looks like open, and shut. */
const TURNS_TO: Record<number, number> = { 10384: 10385, 10385: 10384, 10382: 10383, 10383: 10382 };
const OPENS = 536;
const SHUTS = 535;
const Sound = { OPENS: 'rs:sound/cupboard_open', SHUTS: 'rs:sound/cupboard_close', MENDS: 'rs:sound/stiching' };
/** UNVERIFIED (SE-E): how long it stands open, on no recording to its end: as long as others do. */
const STANDS_OPEN = 300;

export const opensCupboard: objectInteractionActionHandler = async ({ player, object }) => {
    player.playAnimation(OPENS);
    player.playSound(Sound.OPENS);
    await player.delayManager.scriptDelay(0);
    void player.instance.replaceGameObject(TURNS_TO[object.objectId], object, STANDS_OPEN);
};

export const shutsCupboard: objectInteractionActionHandler = async ({ player, object }) => {
    player.playAnimation(SHUTS);
    player.playSound(Sound.SHUTS);
    await player.delayManager.scriptDelay(0);
    void player.instance.replaceGameObject(TURNS_TO[object.objectId], object);
};

const hasAnywhere = (player: Player, ...keys: string[]): boolean =>
    keys.some(key => player.inventory.has(key) || player.bank.has(key) || player.isItemEquipped(key));

const findsNothing = (player: Player): void => {
    player.sendMessage('You search the cupboard but find nothing.');
};
export const searchesEmptyCupboard: objectInteractionActionHandler = ({ player }) => findsNothing(player);

/** One of the two at each search, the top first. */
export const searchesCupboard: objectInteractionActionHandler = async ({ player }) => {
    if (!hasAnywhere(player, TORN_TOP, ROBE_TOP)) {
        giveOrDrop(player, { itemId: gameId(TORN_TOP), amount: 1 });
        await dialogue([player], [item => [TORN_TOP, 'You find a torn robe top.']]);
        return;
    }
    if (!hasAnywhere(player, TORN_BOTTOMS, ROBE_BOTTOMS)) {
        giveOrDrop(player, { itemId: gameId(TORN_BOTTOMS), amount: 1 });
        await dialogue([player], [item => [TORN_BOTTOMS, 'You find some torn robe bottoms.']]);
        return;
    }
    findsNothing(player);
};

/** elid_robetop_crafting and elid_robebottoms_crafting. No thread until 2 April 2012. */
const MENDED: Record<string, { whole: string; animation: number }> = {
    [TORN_TOP]: { whole: ROBE_TOP, animation: 2913 },
    [TORN_BOTTOMS]: { whole: ROBE_BOTTOMS, animation: 2914 },
};

const mends =
    (torn: string): itemOnItemActionHandler =>
    async ({ player }) => {
        const { whole, animation } = MENDED[torn];
        if (player.removeFirstItem(torn) === -1) {
            return;
        }
        player.giveItem(whole);
        player.playAnimation(animation);
        player.playSound(Sound.MENDS);
        await dialogue([player], [item => [whole, 'You mend the robes.']]);
    };
export const mendsTop = mends(TORN_TOP);
export const mendsBottoms = mends(TORN_BOTTOMS);

const SEES_AS_FAR = 7;

/** A pair has two soles. */
export const cutsShoes: itemOnItemActionHandler = async ({ player }) => {
    const mayor = activeWorld
        .findNpcsByKey(MAYOR, player.instance.instanceId)
        .find(
            ({ exists, position }) =>
                exists && position.level === player.position.level && position.distanceBetween(player.position) <= SEES_AS_FAR,
        );
    if (mayor) {
        // UNVERIFIED (SE-E): from how far he sees it
        await dialogue([player, { npc: mayor, key: 'mayor' }], [mayor => [Mood.angry, 'Hey, leave my shoes alone!']]);
        return;
    }
    if (player.removeFirstItem(SHOES) === -1) {
        return;
    }
    giveOrDrop(player, { itemId: gameId(SOLE), amount: 1 });
    giveOrDrop(player, { itemId: gameId(SOLE), amount: 1 });
    await dialogue([player], [item => [SOLE, 'You remove the soles from the shoes.']]);
};
