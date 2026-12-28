import type { ItemOnItemAction, ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { animationIds } from '@engine/world/config/animation-ids';
import * as data from '../../../../data/config/water-sources.json';

/**
 * Filling containers with water, as Lost City 377's water_sources.rs2 has it: one a use, at any sink, fountain, pump,
 * tap or barrel, or a bucket at a well (data/config/water-sources.json); or from another container's water. Anything but a
 * bucket at a well has no hook: "Nothing interesting happens.", as Lost City has it (WA-2). A film of 18 April 2007 has two
 * buckets used on a well one after the other, each with its line, and each full one in the first free slot (YouTube,
 * _YOX1OcqCvI at 4:39). OSRS fills every bucket held; that came later.
 *
 * Vials are the exception: one use fills every one held (Jagex's manual, articles 1939 and 2195 of 2 November 2006), as a film
 * of 2 May 2007 shows (apjdIkEAEqM at 1:08): fourteen in some seven seconds, one a tick, the arms bending all the while.
 *
 * UNVERIFIED (WA-6): that the line comes with the first vial alone, and the animation and sound with each, are OSRS's for
 * buckets at a fountain (r227/cap75 t21212, t21539); that doing anything else stops it is ours. A film of 2005-07 with the
 * chatbox in view would settle it.
 */
const FULL: Record<string, string> = {
    'rs:bucket': 'rs:bucket_of_water',
    'rs:jug': 'rs:jug_of_water',
    'rs:bowl': 'rs:bowl_of_water',
    'rs:vial': 'rs:vial:water',
    // UNVERIFIED (WA-5): that a fishbowl (October 2005) fills with the others' line, animation and sound, at anything but a
    // well. No source shows one filled; a guide to pet fish or a video of 2005-07 would settle it
    'rs:fishbowl': 'rs:fishbowl:6668',
    // A house's, which never leaves it, at its sink. UNVERIFIED (MF-123): with the others' line, animation and sound
    'rs:kettle': 'rs:full_kettle',
};
/** All that can be filled with water. */
export const VESSELS: string[] = Object.keys(FULL);
/** Those that pour into one another: a vial does not, and nothing says a fishbowl does. */
const POURS = ['rs:bucket', 'rs:jug', 'rs:bowl'];
const TAP_FILL = 'rs:sound/tap_fill';
const WELL_FILL = 'rs:sound/well_fill';

const TICKS_EACH_VIAL = 1;

const setSlot = (player: Player, slot: number, key: string): void => {
    const item = { itemId: gameId(key), amount: 1 };
    player.inventory.set(slot, item);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, item);
};

const nameOf = (itemId: number): string => (findItem(itemId)?.name ?? '').toLowerCase();

/** One filled: the empty one is gone, and the full one comes in the first free slot. */
const fillOne = (player: Player, empty: string, sound: string): boolean => {
    if (player.inventory.findIndex(gameId(empty)) === -1) {
        return false;
    }
    player.removeFirstItem(gameId(empty));
    player.giveItem(gameId(FULL[empty]));
    player.playAnimation(animationIds.fillContainerWithWater);
    player.playSound(sound);
    return true;
};

const fillWith =
    (sound: string) =>
    async ({ player, item, objectConfig }: ItemOnObjectAction): Promise<void> => {
        const empty = Object.keys(FULL).find(key => gameId(key) === item.itemId)!;
        if (!fillOne(player, empty, sound)) {
            return;
        }
        player.sendMessage(`You fill the ${nameOf(item.itemId)} from the ${(objectConfig.name ?? '').toLowerCase()}.`);
        while (empty === 'rs:vial' && player.inventory.has(empty)) {
            try {
                await player.tickQueue.requestTicks({ ticks: TICKS_EACH_VIAL, type: QueueType.WEAK });
            } catch {
                // The player went on to something else
                return;
            }
            fillOne(player, empty, sound);
        }
        await player.delayManager.scriptDelay(0);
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
        { type: 'item_on_object', objectIds: sources, itemIds: VESSELS, walkTo: true, handler: fillWith(TAP_FILL) },
        { type: 'item_on_object', objectIds: wells, itemIds: 'rs:bucket', walkTo: true, handler: fillWith(WELL_FILL) },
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
