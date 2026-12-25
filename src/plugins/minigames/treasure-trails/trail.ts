import { gameId, widgets } from '@engine/config/config-handler';
import { random } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { ItemContainer } from '@engine/world/items/item-container';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { type Found, type LevelName, type Reward, type Rewards, drawScroll, levels } from './scrolls';

/**
 * How a trail goes on and ends, as Lost City 377's trail_clue_helper.rs2 and trail_clue_easy.rs2 have it: every scroll solved is a step, from
 * two short of the level's most the trail ends one time in two, and at the most always. So a trail of level 1 has two to
 * four, as the RuneScape wiki's guide of 31 October 2006 says.
 */

/** Interface 364, the open casket, and its nine places. */
export const REWARD_SCREEN = { widgetId: 364, containerId: 1 };
const REWARD_PLACES = 9;
const JINGLE = 'rs:treasure_hunt_win';
/** ~objbox(…, 250, 0, 0), and a casket half the box's 32 lower. */
const SCROLL_BOX = { scale: 250 };
const CASKET_BOX = { scale: 250, y: 16 };

/** What is saved of a trail: the scroll or casket it goes on with, and the steps behind it. */
interface Trail {
    item: number;
    steps: number;
}
const TRAIL = 'treasureTrail';
/** Rewards on the screen and not in the pack yet: saved, so that nobody who logs out in front of them loses them. */
const REWARDS = 'treasureTrailRewards';

/** The steps behind a scroll. One the player's trail did not lead to begins a new trail. */
const stepsBehind = (player: Player, itemId: number): number => {
    const trail: Trail | undefined = player.savedMetadata[TRAIL];
    return trail?.item === itemId ? trail.steps : 0;
};

export const endsAfter = (steps: number, most: number, roll: () => number): boolean => steps >= most || (steps + 2 >= most && roll() < 0.5);

export const showItem = (player: Player, itemId: number, text: string): Promise<unknown> =>
    dialogue([player], [item => [itemId, text, SCROLL_BOX]]);

const between = (least: number, most: number, roll: () => number): number => least + Math.floor(roll() * (most - least + 1));

const stackOf = ({ item, least = 1, most = least }: Reward, roll: () => number): Item => ({
    itemId: gameId(item),
    amount: between(least, most, roll),
});

/** What is in the last casket. */
export const drawRewards = ({ least, most, rareOneIn, ordinary, rare }: Rewards, roll: () => number): Item[] => {
    const pick = <T>(from: T[]): T => from[Math.floor(roll() * from.length)];
    return Array.from({ length: between(least, most, roll) }, () =>
        roll() < 1 / rareOneIn ? stackOf({ item: pick(rare) }, roll) : stackOf(pick(pick(ordinary)), roll),
    );
};

/** Two stacks of a kind are one on the screen, as they will be in the pack. */
const laidOut = (rewards: Item[]): ItemContainer => {
    const container = new ItemContainer(REWARD_PLACES);
    rewards.forEach(reward => container.add({ ...reward }, false));
    return container;
};

/** Puts what is still on the reward screen into the pack: once it is closed, or at the next login. */
export const takeRewards = (player: Player): void => {
    const rewards: Item[] = player.savedMetadata[REWARDS] ?? [];
    delete player.savedMetadata[REWARDS];
    rewards.forEach(reward => giveOrDrop(player, reward));
};

const finish = (player: Player, level: LevelName): void => {
    takeRewards(player);
    delete player.savedMetadata[TRAIL];
    const rewards = laidOut(drawRewards(levels[level].rewards, random));
    player.savedMetadata[REWARDS] = rewards.items.filter(item => item !== null);
    // On film: video yH6YaavzuMc, 26 November 2006, at 4:01; Lost City 377 the same
    player.sendMessage(`Well done you've completed the Treasure Trail!`);
    player.music.jingle(JINGLE);
    player.interfaceState.openWidget(REWARD_SCREEN.widgetId, { slot: 'screen', multi: false });
    player.outgoingPackets.sendUpdateAllWidgetItems(REWARD_SCREEN, rewards);
};

/** Solves the scroll, or opens its casket: `itemId` goes, and the next scroll comes, with a box that says so, or the rewards. */
export const solve = async (player: Player, { level }: Found, itemId: number, text: string): Promise<void> => {
    const slot = player.inventory.findIndex(itemId);
    if (slot === -1) {
        return;
    }
    const steps = stepsBehind(player, itemId) + 1;
    player.removeItem(slot);
    if (endsAfter(steps, levels[level].mostSteps, random)) {
        finish(player, level);
        return;
    }
    const next = drawScroll(player, level, random).scroll;
    player.savedMetadata[TRAIL] = { item: next, steps } satisfies Trail;
    giveOrDrop(player, { itemId: next, amount: 1 });
    await showItem(player, next, text);
};

/** Digs a scroll's casket up in its place. It is not solved until that is opened. */
export const digUp = async (player: Player, scroll: number, casket: number): Promise<void> => {
    const slot = player.inventory.findIndex(scroll);
    const steps = stepsBehind(player, scroll);
    player.inventory.set(slot, { itemId: casket, amount: 1 });
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, { itemId: casket, amount: 1 });
    player.savedMetadata[TRAIL] = { item: casket, steps } satisfies Trail;
    await dialogue([player], [item => [casket, `You've found a casket!`, CASKET_BOX]]);
};
