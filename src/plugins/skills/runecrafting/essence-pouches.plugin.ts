import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';

/**
 * Essence pouches (13 June 2005, members): Fill, Empty and Check, their options in the 435 cache. Small holds 3,
 * medium 6 (Runecraft 25), large 9 (50), giant 12 (75) (OSRS wiki: Essence pouch). A pouch holds one kind of essence
 * at a time. Medium, large and giant pouches wear as they are filled, by 0 to 3 for each essence, and hold less as
 * they wear, taking on their degraded look, until they crumble: the thresholds are OSRS's own (its client scripts
 * 3670, 3671 and 3695, as Lost City 377's rcu_essence_pouches cites). By them a giant one first wears at its twelfth
 * filling, give or take one or two, and the RuneScape wiki of 26 October 2006 has "after filling it twelve times" of
 * a player's largest; of the others there is no number from then. The lines are OSRS's as its recordings have them (566, 1837,
 * 1840, 1850), but for the ones marked. What a pouch holds and its wear are kept with the player.
 */

interface Pouch {
    size: 'small' | 'medium' | 'large' | 'giant';
    whole: string;
    degraded?: string;
    level: number;
    /** What it holds at this wear: [wear from which, capacity], highest first, ending with its full capacity. */
    capacity: [number, number][];
}

const POUCHES: Pouch[] = [
    { size: 'small', whole: 'rs:small_pouch', level: 1, capacity: [[0, 3]] },
    {
        size: 'medium',
        whole: 'rs:medium_pouch',
        degraded: 'rs:medium_pouch:5511',
        level: 25,
        capacity: [
            [800, 0],
            [400, 3],
            [0, 6],
        ],
    },
    {
        size: 'large',
        whole: 'rs:large_pouch',
        degraded: 'rs:large_pouch:5513',
        level: 50,
        capacity: [
            [1000, 0],
            [800, 3],
            [600, 5],
            [400, 7],
            [0, 9],
        ],
    },
    {
        size: 'giant',
        whole: 'rs:giant_pouch',
        degraded: 'rs:giant_pouch:5515',
        level: 75,
        capacity: [
            [1200, 0],
            [1000, 3],
            [800, 5],
            [600, 6],
            [400, 7],
            [300, 8],
            [200, 9],
            [0, 12],
        ],
    },
];

type Essence = 'normal' | 'pure';
interface Held {
    count: number;
    essence: Essence | null;
    wear: number;
}

const KEY = 'essencePouches';
const ESSENCE_ITEM: Record<Essence, string> = { normal: 'rs:rune_essence', pure: 'rs:pure_essence' };
const NUMBERS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

const pouchOf = (itemId: number): Pouch | undefined =>
    POUCHES.find(pouch => gameId(pouch.whole) === itemId || (pouch.degraded !== undefined && gameId(pouch.degraded) === itemId));

const heldIn = (player: Player, pouch: Pouch): Held => {
    const all = (player.savedMetadata[KEY] ??= {}) as Record<string, Held>;
    return (all[pouch.size] ??= { count: 0, essence: null, wear: 0 });
};

const capacityAt = (pouch: Pouch, wear: number): number => pouch.capacity.find(([from]) => wear >= from)![1];

const refresh = (player: Player): void => player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);

const fill = ({ player, itemId, itemSlot }: ItemInteractionAction): void => {
    const pouch = pouchOf(itemId)!;
    const held = heldIn(player, pouch);
    // Pure essence first, as Lost City 377 takes it; the kind is the one actually carried
    const pure = player.inventory.findAll(gameId(ESSENCE_ITEM.pure)).length;
    const normal = player.inventory.findAll(gameId(ESSENCE_ITEM.normal)).length;
    const essence: Essence | null = pure > 0 ? 'pure' : normal > 0 ? 'normal' : null;
    if (!essence) {
        player.sendMessage('You do not have any essence to fill your pouch with.');
        return;
    }
    if (player.skills.get(Skill.RUNECRAFTING).level < pouch.level) {
        // What the player is told is not known (operator-rulings.md, RC-11): nothing is said
        return;
    }
    if (held.essence !== null && held.count > 0 && held.essence !== essence) {
        // UNVERIFIED (RC-6): recorded for pure essence (OSRS 1840); "normal" is Lost City 377's. A recording would settle it
        player.sendMessage(`The pouch contains ${held.essence} essence, so you can fill it only with more ${held.essence} essence.`);
        return;
    }
    const before = capacityAt(pouch, held.wear);
    let toFill = Math.min(essence === 'pure' ? pure : normal, Math.max(0, before - held.count));
    if (toFill === 0) {
        player.sendMessage('You cannot add any more essence to the pouch.');
        return;
    }
    if (pouch.degraded !== undefined) {
        for (let i = 0; i < toFill; i++) {
            held.wear += randomBetween(0, 3);
        }
    }
    const after = capacityAt(pouch, held.wear);
    if (after === 0) {
        player.inventory.remove(itemSlot);
        Object.assign(held, { count: 0, essence: null, wear: 0 });
        refresh(player);
        // UNVERIFIED (RC-8): Lost City 377's and 2009scape's, unsourced. A recording or a 2005-07 video would settle it
        player.sendMessage('Your pouch has decayed beyond any further use.');
        return;
    }
    if (after < before) {
        toFill = Math.min(toFill, Math.max(0, after - held.count));
        if (itemId === gameId(pouch.whole)) {
            player.inventory.set(itemSlot, { itemId: gameId(pouch.degraded!), amount: 1 });
        }
        player.sendMessage('Your pouch has decayed through use.');
    }
    for (let i = 0; i < toFill; i++) {
        player.inventory.removeFirst(gameId(ESSENCE_ITEM[essence]));
    }
    held.count += toFill;
    held.essence = essence;
    refresh(player);
    if (held.count >= after) {
        // UNVERIFIED (RC-2): Lost City 377's; 2009scape names a video (youtube wbYtRwODKTo) that nobody here has watched
        player.sendMessage('Your pouch is full.');
    }
};

const empty = ({ player, itemId }: ItemInteractionAction): void => {
    const held = heldIn(player, pouchOf(itemId)!);
    if (held.count === 0 || held.essence === null) {
        player.sendMessage('There is no essence in this pouch.');
        return;
    }
    const space = player.inventory.getOpenSlotCount();
    if (space === 0) {
        player.sendMessage('You do not have any free space in your inventory.');
        return;
    }
    const out = Math.min(held.count, space);
    for (let i = 0; i < out; i++) {
        player.inventory.add({ itemId: gameId(ESSENCE_ITEM[held.essence]), amount: 1 });
    }
    held.count -= out;
    refresh(player);
    if (held.count === 0) {
        held.essence = null;
        // UNVERIFIED (RC-3): as RC-2, and the same video
        player.sendMessage('Your pouch has no essence left in it.');
    }
};

const check = ({ player, itemId }: ItemInteractionAction): void => {
    const held = heldIn(player, pouchOf(itemId)!);
    if (held.count === 0 || held.essence === null) {
        player.sendMessage('There is no essence in this pouch.');
        return;
    }
    // Lost City 377's line; for a single essence it falls through to "many", so it reads "one" here, as its others do
    const one = held.count === 1;
    player.sendMessage(
        `There ${one ? 'is' : 'are'} ${NUMBERS[held.count] ?? 'many'} ${held.essence} ${one ? 'essence' : 'essences'} in this pouch.`,
    );
};

/**
 * Whether any pouch the player has is worn far enough to hold less (Lost City 377's rcu_has_degraded_pouches: the wear
 * kept with the player is what counts, wherever the pouch is).
 */
export const hasDegradedPouches = (player: Player): boolean =>
    POUCHES.some(
        pouch =>
            pouch.degraded !== undefined && capacityAt(pouch, heldIn(player, pouch).wear) < pouch.capacity[pouch.capacity.length - 1][1],
    );

/**
 * The Dark mage's repair: every pouch's wear is undone, and a degraded pouch becomes whole again, in the inventory or
 * the bank (OSRS wiki: Dark Mage (Abyss), "he can repair them even while they are in the player's bank").
 */
export const repairPouches = (player: Player): void => {
    for (const pouch of POUCHES) {
        if (pouch.degraded === undefined) {
            continue;
        }
        heldIn(player, pouch).wear = 0;
        for (const container of [player.inventory, player.bank]) {
            container.items.forEach((item, slot) => {
                if (item?.itemId === gameId(pouch.degraded!)) {
                    container.set(slot, { itemId: gameId(pouch.whole), amount: 1 });
                }
            });
        }
    }
    refresh(player);
};

const owns = (player: Player, { whole, degraded }: Pouch): boolean =>
    [whole, degraded].some(key => key !== undefined && (player.inventory.has(key) || player.bank.has(key)));

/** A pouch comes empty and unworn, whatever became of the last one. */
const anew = (player: Player, pouch: Pouch): number => {
    Object.assign(heldIn(player, pouch), { count: 0, essence: null, wear: 0 });
    return gameId(pouch.whole);
};

const [SMALL, ...DROPPED] = POUCHES;

export const hasSmallPouch = (player: Player): boolean => owns(player, SMALL);

/**
 * The small pouch, for a player who has none: the Mage of Zamorak's, and after that the Dark mage's, who "will replace it" (RuneScape wiki, 30 November
 * 2006). Null for one who has theirs.
 */
export const anotherSmallPouch = (player: Player): number | null => (hasSmallPouch(player) ? null : anew(player, SMALL));

/**
 * The next pouch the Abyss's creatures may drop: "You can only get a pouch if you have all of the smaller pouches", so none for one who has lost the
 * small one (RuneScape wiki, 26 October 2006), and "Medium to Giant are dropped" (27 June 2007). A worn or banked one counts. Null when there is none.
 */
export const nextPouch = (player: Player): number | null => {
    const lacking = hasSmallPouch(player) && DROPPED.find(pouch => !owns(player, pouch));
    return lacking ? anew(player, lacking) : null;
};

const ALL_POUCHES = POUCHES.flatMap(pouch => [pouch.whole, ...(pouch.degraded ? [pouch.degraded] : [])]);

export default {
    pluginId: 'rs:essence_pouches',
    hooks: [
        { type: 'item_interaction', itemIds: ALL_POUCHES, options: 'fill', handler: fill },
        { type: 'item_interaction', itemIds: ALL_POUCHES, options: 'empty', handler: empty },
        { type: 'item_interaction', itemIds: ALL_POUCHES, options: 'check', handler: check },
    ],
};
