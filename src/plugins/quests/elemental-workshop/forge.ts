import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { EquipRule } from '@engine/world/actor/player/equip-rules';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { waitsThere } from '@plugins/quests/waits-there';
import {
    BATTERED_BOOK,
    BOWL,
    BOWL_OF_LAVA,
    COAL,
    HAMMER,
    METAL,
    ORE,
    QUEST_ID,
    SHIELD,
    SLASHED_BOOK,
    isDone,
    stateOf,
    update,
} from './stages';

/** Lava for the furnace in the south, the ore in it, and the workbench in the middle: elemental_fire.rs2 and quest_elemental_workshop.rs2. */
export const TROUGHS = [18519, 18520, 18521, 18522, 18523];
export const FURNACE = 3410;
export const WORKBENCH = 3402;

/** elem1_qip_fill_bowl; human_furnace and human_cooking. */
const [FILLS, SMELTS, WORKS] = [4862, 899, 896];
const SMITHING_NEEDED = 20;
const COAL_NEEDED = 4;
const TINDERBOX = 'rs:tinderbox';
/** The RuneScape wiki's Elemental bar (9 May 2008) and Elemental shield (28 October 2007). */
const Experience = { bar: 7.5, shield: 20 } as const;

const box = (player: Player, line: string): Promise<boolean> => dialogue([player], [text => line]);
const nothingInteresting = (player: Player): void => {
    player.sendMessage('Nothing interesting happens.');
};
const swapsBowl = (player: Player, from: string, to: string): void => {
    player.inventory.set(player.inventory.findIndex(from), { itemId: gameId(to), amount: 1 });
};

/** p_delay: 4862 lasts 222 client cycles. UNVERIFIED (MF-197): that the bowl is full as it ends. */
const TILL_IT_IS_FULL = 7;
export const usesOnTrough = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    if (item.itemId === gameId(BOWL)) {
        player.playAnimation(FILLS);
        player.playSound('rs:sound/lava_bowl_fill');
        if (!(await waitsThere(player, TILL_IT_IS_FULL)) || !player.inventory.has(BOWL)) {
            return;
        }
        swapsBowl(player, BOWL, BOWL_OF_LAVA);
        player.sendMessage('You fill the bowl with hot lava.');
    } else if (item.itemId === gameId(BOWL_OF_LAVA)) {
        player.sendMessage('The bowl is already full of lava.');
    } else {
        nothingInteresting(player);
    }
};

const TILL_IT_BURNS = 4;
const poursLava = async (player: Player): Promise<void> => {
    player.playSound('rs:sound/lava_bowl_pour');
    swapsBowl(player, BOWL_OF_LAVA, BOWL);
    player.sendMessage('You empty the lava into the furnace.');
    if (!(await waitsThere(player, TILL_IT_BURNS))) {
        return;
    }
    if (stateOf(player).furnaceLit) {
        player.sendMessage("The lava makes little difference to the furnace's searing heat.");
        return;
    }
    player.sendMessage('The furnace bursts to life.');
    update(player, { furnaceLit: true });
};

const whyNotSmelted = (player: Player): string | null => {
    if (player.skills.getLevel('smithing') < SMITHING_NEEDED) {
        // UNVERIFIED (MF-197): the line is 2009scape's. That it asks for the level: the RuneScape wiki's Elemental ore, 10 June 2007
        return 'You need a smithing level of 20 to smelt elemental ore.';
    }
    if (!stateOf(player).bellowsPump) {
        return 'The furnace needs to be hotter to be of any use.';
    }
    return player.inventory.amount(COAL) < COAL_NEEDED ? 'You need four heaps of coal to smelt elemental ore.' : null;
};

const TILL_IT_IS_DONE = 3;
/** What is put in is not lost to whoever leaves before it comes out. */
const makes = async (player: Player, gives: () => void): Promise<void> => {
    const comesOut = evenIfTheyLeave(player, gives);
    await waitsThere(player, TILL_IT_IS_DONE);
    comesOut();
};

const smelts = async (player: Player): Promise<void> => {
    const refusal = whyNotSmelted(player);
    if (refusal) {
        player.sendMessage(refusal);
        return;
    }
    player.removeFirstItem(ORE);
    for (let heaps = 0; heaps < COAL_NEEDED; heaps++) {
        player.removeFirstItem(COAL);
    }
    player.sendMessage('You place the elemental ore and four heaps of coal into the furnace.');
    // UNVERIFIED (MF-197): that it is silent, as in Lost City, where this movement is heard at every other furnace (2725). A film with its sound would settle it
    player.playAnimation(SMELTS);
    await makes(player, () => {
        player.skills.addExp('smithing', Experience.bar);
        giveOrDrop(player, { itemId: gameId(METAL), amount: 1 });
        player.sendMessage('You retrieve a bar of elemental metal.');
    });
};

export const usesOnFurnace = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    if (item.itemId === gameId(BOWL_OF_LAVA)) {
        await poursLava(player);
    } else if (item.itemId === gameId(TINDERBOX) && !stateOf(player).furnaceLit) {
        // UNVERIFIED (MF-197): Old School's alone
        player.sendMessage('The tinderbox cannot make a spark large enough to light this.');
    } else if (!stateOf(player).furnaceLit) {
        player.sendMessage('The furnace is cold and useless for anything.');
    } else if (item.itemId === gameId(ORE)) {
        await smelts(player);
    } else {
        // UNVERIFIED (MF-197): Lost City has the line after the metal comes out, and wonders what for
        player.sendMessage('The furnace is so hot it will destroy almost anything put in it.');
    }
};

// --- The shield ---

const METAL_BAR = /^rs:(bronze|iron|steel|mithril|adamantite|runite|silver|gold|blurite)_bar$/;

/** Either book will do, says the RuneScape wiki of 2007 on both and on the shield. */
const whyNotMade = (player: Player): string | null => {
    if (!player.inventory.has(HAMMER)) {
        return 'You need a hammer to work the metal with.';
    }
    if (player.skills.getLevel('smithing') < SMITHING_NEEDED) {
        return 'You need a Smithing level of at least 20 to work elemental bars.';
    }
    return [SLASHED_BOOK, BATTERED_BOOK].some(book => player.inventory.has(book))
        ? null
        : 'This workbench is too complicated. You need instructions to follow.';
};

const FLAT = { scale: 250 } as const;
export const usesOnWorkbench = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    if (item.itemId !== gameId(METAL)) {
        const key = findItem(item.itemId)?.key ?? '';
        if (METAL_BAR.test(key)) {
            const tree: DialogueTree = [item => [key, `The workbench is not made to work this type of metal.`, FLAT]];
            await dialogue([player], tree);
        } else {
            nothingInteresting(player);
        }
        return;
    }
    const refusal = whyNotMade(player);
    if (refusal) {
        await box(player, refusal);
        return;
    }
    player.removeFirstItem(METAL);
    player.sendMessage('Following the instructions in the book you make an elemental shield.');
    player.playAnimation(WORKS);
    await makes(player, () => {
        giveOrDrop(player, { itemId: gameId(SHIELD), amount: 1 });
        player.skills.addExp('smithing', Experience.shield);
        if (!isDone(player)) {
            player.setQuestProgress(QUEST_ID, 'complete');
        }
    });
};

/**
 * "To equip the shield the player must have completed the Elemental Workshop quest" (the RuneScape wiki, 28 October 2007); Lost City: "quest
 * requirement was added with rework". UNVERIFIED (MF-197): the words.
 */
const REFUSAL = ['You must have completed the Elemental Workshop I quest to wield this shield.'];
export const shieldRule: EquipRule = (player, { key }) => (key === SHIELD && !isDone(player) ? REFUSAL : undefined);
