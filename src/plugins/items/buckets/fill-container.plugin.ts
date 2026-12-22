import type { ItemOnItemAction, ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { animationIds } from '@engine/world/config/animation-ids';
import * as data from '../../../../data/config/water-sources.json';

/**
 * Filling containers with water, as Lost City 377's water_sources.rs2 has it: one a use, at any sink, fountain, pump,
 * tap or barrel, or a bucket at a well (data/config/water-sources.json); or from another container's water.
 */
const FULL: Record<string, string> = {
    'rs:bucket': 'rs:bucket_of_water',
    'rs:jug': 'rs:jug_of_water',
    'rs:bowl': 'rs:bowl_of_water',
    'rs:vial': 'rs:vial:water',
};
/** Those that pour into one another: a vial does not. */
const POURS = ['rs:bucket', 'rs:jug', 'rs:bowl'];
const TAP_FILL = 'rs:sound/tap_fill';
const WELL_FILL = 'rs:sound/well_fill';

const setSlot = (player: Player, slot: number, key: string): void => {
    const item = { itemId: gameId(key), amount: 1 };
    player.inventory.set(slot, item);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, item);
};

const nameOf = (itemId: number): string => (findItem(itemId)?.name ?? '').toLowerCase();

const fillWith =
    (sound: string) =>
    async ({ player, item, objectConfig }: ItemOnObjectAction): Promise<void> => {
        const empty = Object.keys(FULL).find(key => gameId(key) === item.itemId)!;
        const slot = player.inventory.findIndex(item.itemId);
        if (slot === -1) {
            return;
        }
        setSlot(player, slot, FULL[empty]);
        player.playAnimation(animationIds.fillContainerWithWater);
        player.playSound(sound);
        player.sendMessage(`You fill the ${nameOf(item.itemId)} from the ${(objectConfig.name ?? '').toLowerCase()}.`);
        await player.delayManager.scriptDelay(0);
    };

// UNVERIFIED (WA-2): the words for a jug, bowl or vial at a well are this server's from before the review. Lost City says
// "Nothing interesting happens."; a recording or 2005-07 video of one used there would settle it.
const tooDeep = ({ player, item }: ItemOnObjectAction): void => {
    player.sendMessage(`If I drop my ${nameOf(item.itemId)} down there, I don't think I'm likely to get it back.`);
};

/** One container's water into another kind's, without a word (`water_fill`). */
const pour =
    (from: string, into: string) =>
    ({ player, usedItem, usedSlot, usedWithSlot }: ItemOnItemAction): void => {
        const usedIsFull = usedItem.itemId === gameId(FULL[from]);
        setSlot(player, usedIsFull ? usedSlot : usedWithSlot, from);
        setSlot(player, usedIsFull ? usedWithSlot : usedSlot, FULL[into]);
    };

const sources = Object.keys(data.sources);
const wells = Object.keys(data.wells);

export default {
    pluginId: 'rs:fill_container',
    hooks: [
        { type: 'item_on_object', objectIds: sources, itemIds: Object.keys(FULL), walkTo: true, handler: fillWith(TAP_FILL) },
        { type: 'item_on_object', objectIds: wells, itemIds: 'rs:bucket', walkTo: true, handler: fillWith(WELL_FILL) },
        {
            type: 'item_on_object',
            objectIds: wells,
            itemIds: Object.keys(FULL).filter(key => key !== 'rs:bucket'),
            walkTo: true,
            handler: tooDeep,
        },
        ...POURS.flatMap(from =>
            POURS.filter(into => into !== from).map(
                into =>
                    ({
                        type: 'item_on_item',
                        items: [{ item1: FULL[from], item2: into }],
                        handler: pour(from, into),
                    }) as ItemOnItemActionHook,
            ),
        ),
    ],
} as ContentPlugin;
