import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { statRandom } from '@engine/world/skill-util/stat-random';

/**
 * The aquarium in Harry's fishing shop, Catherby (24 October 2005): with a tiny net and a fishbowl of water and seaweed, a
 * pet fish. The catch, its animation, its sound and the line for want of a bowl are OSRS capture 3467's, at this same
 * object; level, experience and odds are the OSRS wiki's Fishbowl (pet).
 *
 * UNVERIFIED (OO-6): the line for want of a net and the one for the seaweed, which are 2009scape's; the refusal below level
 * 10, which is every other fishing spot's; and the fish's name in the catch, as the capture's is of a later event's fish. A
 * recording of a pet fish caught would settle them.
 */
const AQUARIUM = 'rs:object/10091';
const TINY_NET = 'rs:tiny_net';
const WATER_BOWL = 'rs:fishbowl:6668';
const WEED_BOWL = 'rs:fishbowl:6669';
const SEAWEED = 'rs:seaweed';
const LEVEL = 10;
const XP = 1;
/** human_pickupfloor */
const CATCH_ANIMATION = 827;
const CATCH_SOUND = 'rs:sound/net';

/** The rarest first, each a stat roll of its own; a bluefish for whoever gets neither. */
const SPINEFISH = { item: 'rs:fishbowl:6672', name: 'spinefish' };
const GREENFISH = { item: 'rs:fishbowl:6671', name: 'greenfish' };
const BLUEFISH = { item: 'rs:fishbowl:6670', name: 'bluefish' };
const SPINEFISH_LEVEL = 70;

const roll = (level: number): typeof BLUEFISH => {
    const spinefishToo = level >= SPINEFISH_LEVEL;
    if (spinefishToo && statRandom(level, 51, 51)) {
        return SPINEFISH;
    }
    const [low, high] = spinefishToo ? [128, 128] : [25, 112];
    return statRandom(level, low, high) ? GREENFISH : BLUEFISH;
};

const setSlot = (player: Player, slot: number, key: string): void => {
    const item = { itemId: gameId(key), amount: 1 };
    player.inventory.set(slot, item);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, item);
};

const fish = async (player: Player): Promise<void> => {
    const level = player.skills.getLevel('fishing');
    if (level < LEVEL) {
        player.sendMessage(`You need a Fishing level of ${LEVEL} to fish here.`);
        return;
    }
    if (!player.inventory.has(gameId(TINY_NET))) {
        player.sendMessage('You see some tiny fish swimming around... but how to catch them?');
        return;
    }
    const slot = player.inventory.findIndex(gameId(WEED_BOWL));
    if (slot === -1) {
        player.sendMessage("You can't fish here as you don't have a suitable bowl to put your fish in.");
        return;
    }
    const caught = roll(level);
    setSlot(player, slot, caught.item);
    player.playAnimation(CATCH_ANIMATION);
    player.playSound(CATCH_SOUND);
    player.skills.addExp('fishing', XP);
    await dialogue([player], [item => [gameId(caught.item), `You wave the net around and you catch a tiny ${caught.name}!`]]);
};

const placeSeaweed: itemOnItemActionHandler = ({ player, usedItem, usedSlot, usedWithSlot }) => {
    const weedUsed = usedItem.itemId === gameId(SEAWEED);
    setSlot(player, weedUsed ? usedWithSlot : usedSlot, WEED_BOWL);
    const weedSlot = weedUsed ? usedSlot : usedWithSlot;
    player.inventory.remove(weedSlot);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, weedSlot, null);
    player.sendMessage('You place the seaweed in the bowl.');
};

const plugin: ContentPlugin = {
    pluginId: 'rs:aquarium',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: AQUARIUM,
            options: 'fish-in',
            walkTo: true,
            scriptArriveDelay: true,
            handler: ({ player }) => void fish(player),
        },
        { type: 'item_on_object', objectIds: AQUARIUM, itemIds: TINY_NET, walkTo: true, handler: ({ player }) => void fish(player) },
        { type: 'item_on_item', items: [{ item1: SEAWEED, item2: WATER_BOWL }], handler: placeSeaweed },
    ],
};

export default plugin;
