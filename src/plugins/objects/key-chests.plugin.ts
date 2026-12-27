import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { showStage } from './staged-object';

/**
 * The two chests that a key found in the world opens, and uses up: Taverley's with the crystal key, joined of its two halves, and the
 * Lava Maze's with the chaos dwarves' muddy key. Lost City 377's crystal_key.rs2, crystal_chest.rs2 and lava_maze.rs2; the OSRS wiki has the
 * same words and the same odds for the crystal chest.
 */
const HALF = 'rs:half_of_a_key';
const OTHER_HALF = 'rs:half_of_a_key:987';
const HALVES = [HALF, OTHER_HALF] as const;
const CRYSTAL_KEY = 'rs:crystal_key';
/** Recorded as they are joined (OSRS 1149, t2631). */
const HALVES_JOIN = 'rs:sound/glass_break';
const OPENS = 536;
const OPEN_TICKS = standsFor(2);

export type Loot = readonly (readonly [key: string, amount: number])[];

const RUNES: Loot = [
    ...['air', 'water', 'earth', 'fire', 'body', 'mind'].map(rune => [`rs:${rune}_rune`, 50] as const),
    ...['chaos', 'death', 'cosmic', 'nature', 'law'].map(rune => [`rs:${rune}_rune`, 10] as const),
];

/** What comes with the crystal chest's dragonstone, of 128; the 17 that are left give nothing more. */
export const CRYSTAL_ROLLS = 128;
export const CRYSTAL_LOOT: readonly { of: number; loot: (player: Player) => Loot }[] = [
    {
        of: 34,
        loot: () => [
            ['rs:spinach_roll', 1],
            ['rs:coins', 2000],
        ],
    },
    { of: 12, loot: () => RUNES },
    {
        of: 12,
        loot: () => [
            ['rs:ruby', 2],
            ['rs:diamond', 2],
        ],
    },
    { of: 12, loot: () => [['rs:runite_bar', 3]] },
    {
        of: 10,
        loot: () => [
            ['rs:coins', 750],
            [HALVES[Math.floor(random() * HALVES.length)], 1],
        ],
    },
    { of: 10, loot: () => [['rs:iron_ore:noted', 150]] },
    { of: 10, loot: () => [['rs:coal:noted', 100]] },
    {
        of: 8,
        loot: () => [
            ['rs:raw_swordfish', 5],
            ['rs:coins', 1000],
        ],
    },
    { of: 2, loot: () => [['rs:adamant_sq_shield', 1]] },
    { of: 1, loot: player => [[player.appearance.gender === 0 ? 'rs:rune_platelegs' : 'rs:rune_plateskirt', 1]] },
];

export const crystalLoot = (player: Player): Loot => {
    let roll = Math.floor(random() * CRYSTAL_ROLLS);
    const won = CRYSTAL_LOOT.find(({ of }) => {
        roll -= of;
        return roll < 0;
    });
    return [['rs:uncut_dragonstone', 1], ...(won?.loot(player) ?? [])];
};

const MUDDY_LOOT: Loot = [
    ['rs:mithril_bar', 1],
    ['rs:law_rune', 2],
    ['rs:anchovy_pizza:0', 1],
    ['rs:mithril_dagger', 1],
    ['rs:coins', 50],
    ['rs:death_rune', 2],
    ['rs:chaos_rune', 2],
    ['rs:uncut_ruby', 1],
];

interface KeyChest {
    shut: `rs:object/${number}`;
    open: number;
    key: string;
    locked: string;
    /** What the key is heard to do. */
    sound: string;
    /** The script's own p_arrivedelay for who walked up. */
    arriveDelay: boolean;
    loot: (player: Player) => Loot;
}

const CHESTS: KeyChest[] = [
    {
        shut: 'rs:object/172',
        open: 173,
        key: CRYSTAL_KEY,
        locked: 'This chest is securely locked shut.',
        // The key in the lock and no lid: a film of 17 May 2006 (Um6gmCg91Do, 169.28 s and 184.48 s), and OSRS's kind of it 123 times of 123
        sound: 'rs:sound/locked',
        arriveDelay: true,
        loot: crystalLoot,
    },
    {
        shut: 'rs:object/170',
        open: 171,
        key: 'rs:muddy_key',
        locked: 'The chest is locked.',
        sound: 'rs:sound/chest_open',
        arriveDelay: false,
        loot: () => MUDDY_LOOT,
    },
];

const give = (player: Player, key: string, amount: number): void => {
    const itemId = gameId(key);
    if (findItem(itemId)?.stackable) {
        giveOrDrop(player, { itemId, amount });
        return;
    }
    // One by one: a pack that is nearly full takes what it has room for
    for (let given = 0; given < amount; given++) {
        giveOrDrop(player, { itemId, amount: 1 });
    }
};

const locked = ({ shut, locked }: KeyChest): PluginHook => ({
    type: 'object_interaction',
    objectIds: shut,
    options: 'open',
    walkTo: true,
    handler: ({ player }) => {
        player.playSound('rs:sound/locked');
        player.sendMessage(locked);
    },
});

const unlocked = ({ shut, open, key, sound, arriveDelay, loot }: KeyChest): PluginHook => ({
    type: 'item_on_object',
    objectIds: [shut],
    itemIds: key,
    walkTo: true,
    scriptArriveDelay: arriveDelay,
    handler: async ({ player, object }) => {
        player.sendMessage('You unlock the chest with your key.');
        player.playAnimation(OPENS);
        player.playSound(sound);
        try {
            await player.delayManager.scriptDelay(0);
        } catch {
            return;
        }
        if (player.removeFirstItem(key) === -1) {
            return;
        }
        void showStage(player.instance, object, open, OPEN_TICKS);
        player.sendMessage('You find some treasure in the chest!');
        for (const [item, amount] of loot(player)) {
            give(player, item, amount);
        }
    },
});

const joinHalves: itemOnItemActionHandler = ({ player }) => {
    if (HALVES.some(half => !player.inventory.has(half))) {
        return;
    }
    for (const half of HALVES) {
        player.removeFirstItem(half);
    }
    player.giveItem(CRYSTAL_KEY);
    player.sendMessage('You join the two halves of the key together.');
    player.playSound(HALVES_JOIN);
};

export default {
    pluginId: 'rs:key_chests',
    hooks: [
        { type: 'item_on_item', items: [{ item1: HALF, item2: OTHER_HALF }], handler: joinHalves },
        ...CHESTS.flatMap(chest => [locked(chest), unlocked(chest)]),
    ],
} satisfies ContentPlugin;
