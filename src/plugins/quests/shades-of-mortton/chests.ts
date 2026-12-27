import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { dropMaker } from '@plugins/combat/core/drop-makers';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { showStage } from '@plugins/objects/staged-object';
import * as chests from '../../../../data/config/shade-chests.json';

/**
 * The chests of the shades' catacombs, each for a key of its own, which is used up: mortton_catacombs.rs2, and one opened in OSRS 1858, t15273
 * to 15298.
 */
export const METALS = ['bronze', 'steel', 'black', 'silver'] as const;
export type Metal = (typeof METALS)[number];
/** The five trims of a key, the first of which finds the poorest things. */
export const TRIMS = ['red', 'brown', 'crimson', 'black', 'purple'] as const;
export type Trim = (typeof TRIMS)[number];

export const keyOf = (metal: Metal, trim: Trim): string => `rs:${metal}_key_${trim}`;
export const KEYS = METALS.flatMap(metal => TRIMS.map(trim => keyOf(metal, trim)));

const FIRST_CHEST = 4111;
const OPEN_CHEST = 4131;
/** t15278 to 15282: as many as Lost City has. */
const OPEN_FOR = 4;

export const CHESTS = METALS.flatMap((metal, kind) =>
    TRIMS.map((trim, nth) => ({ objectId: FIRST_CHEST + kind * TRIMS.length + nth, metal, trim })),
);
const chestAt = (objectId: number) => CHESTS.find(chest => chest.objectId === objectId)!;

/** The paste at the bottom, and what a chest is worth in all: of what the find falls short, a third comes in coins. */
const WORTH: Record<Metal, { paste: [number, number]; value: [number, number] }> = {
    bronze: { paste: [5, 10], value: [400, 600] },
    steel: { paste: [15, 30], value: [900, 1100] },
    black: { paste: [25, 40], value: [1500, 2000] },
    silver: { paste: [25, 40], value: [3600, 7000] },
};

interface Find {
    item: string;
    amount?: number[];
    of10?: number;
}
interface Row extends Partial<Find> {
    below: number;
    items?: Find[];
    clue?: string;
    above?: number;
    orBelow?: number;
}

const pick = ({ items, ...row }: Row): Find => {
    if (!items) {
        return row as Find;
    }
    return randomBetween(1, 10) <= items[0].of10! ? items[0] : items[1];
};

/**
 * What a chest holds: the lower the roll the better, and a better trim takes off more of it.
 *
 * UNVERIFIED (CQ-111 h): every chance, and the bounds in {@link WORTH}: Lost City's, who put them together from later tables and one leaked list.
 * What there is in each kind is Jagex's (article 2379, 17 July 2006), and that coins may lack films of 2007 (QMrg9I5lVsc). Films of many chests
 * would settle it.
 */
export const findsIn = (player: Player, metal: Metal, trim: Trim): Item => {
    const { rolls, loot } = chests[metal] as { rolls: number; loot: Row[] };
    const better = TRIMS.indexOf(trim) + 1;
    let roll = randomBetween(1, rolls) - better;
    let won: Item | null = null;
    for (const row of loot) {
        if (roll >= row.below || (row.above !== undefined && roll <= row.above)) {
            continue;
        }
        if (row.clue) {
            won = dropMaker(`rs:clue_scroll_${row.clue}`)?.(player) ?? null;
            if (!won) {
                roll = randomBetween(1, row.orBelow!) - better;
            }
            continue;
        }
        const { item, amount = [1, 1] } = pick(row);
        won = { itemId: gameId(item), amount: randomBetween(amount[0], amount[1]) };
    }
    return won!;
};

const opens = async (player: Player, { object }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    const { metal, trim } = chestAt(object.objectId);
    if (player.removeFirstItem(keyOf(metal, trim)) === -1) {
        return;
    }
    void showStage(player.instance, object, OPEN_CHEST, OPEN_FOR);
    player.playSound('rs:sound/chest_open');
    const find = findsIn(player, metal, trim);
    const { paste, value } = WORTH[metal];
    const worth = (findItem(find.itemId)?.value ?? 0) * find.amount;
    const coins = Math.floor((randomBetween(value[0], value[1]) - worth) / 3);
    const doses = randomBetween(paste[0], paste[1]);
    giveOrDrop(player, find);
    if (coins > 0) {
        giveOrDrop(player, { itemId: gameId('rs:coins'), amount: coins });
    }
    giveOrDrop(player, { itemId: gameId('rs:swamp_paste'), amount: doses });
    await dialogue(
        [player],
        [
            coins > 0
                ? items => [
                      find.itemId,
                      'rs:coins',
                      `You find some treasure and ${coins} gold coins. The key strangely dissolves into the chest lock.`,
                  ]
                : item => [find.itemId, `You find some treasure. The key strangely dissolves into the chest lock.`],
            // Its two spaces are on the film of July 2006 (-DIv3WwUHW0, 2:08), by Lost City
            item => ['rs:swamp_paste', `You find ${doses} doses of swamp paste  at the bottom of the chest.`],
        ],
    );
};

const isLocked = (player: Player, objectId: number): void => {
    const { metal, trim } = chestAt(objectId);
    player.sendMessage(`You need a ${metal} key with a ${trim} trim to open this chest.`);
    player.playSound('rs:sound/locked');
};

export const opensChest = async (action: ObjectInteractionAction): Promise<void> => {
    const { player, object } = action;
    const { metal, trim } = chestAt(object.objectId);
    if (!player.inventory.has(keyOf(metal, trim))) {
        player.sendMessage("You don't have the correct key.");
        isLocked(player, object.objectId);
        return;
    }
    await opens(player, action);
};

/** Any of the keys on any of the chests. */
export const triesKey = async (action: ItemOnObjectAction): Promise<void> => {
    const { player, object, item } = action;
    const { metal, trim } = chestAt(object.objectId);
    if (gameId(keyOf(metal, trim)) !== item.itemId) {
        isLocked(player, object.objectId);
        return;
    }
    await opens(player, action);
};
