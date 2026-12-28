import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { waitsThere } from '@plugins/quests/waits-there';
import { takeExactly, takeItems } from '@plugins/travel/fare';
import { FEATHERS_NEEDED } from './bedabin';
import { DART, DART_TIP, PLANS, Stage, carries, isDone, owns, reaches } from './stages';
import { comesTo, talks } from './talk';

/**
 * The first dart anybody makes, on the Bedabin's anvil: quest_desertrescue.rs2, with the remake's boxes. The odds are Jagex's own word (24 to 96 % and 24
 * to 99 %, Mod Ash, 2021), which are Lost City's numbers too; the ticks Old School's page of each.
 */
export const ANVIL = 2672;
const BAR = 'rs:bronze_bar';
const HAMMER = 'rs:hammer';
const FEATHER = 'rs:feather';
const SMITHING = { level: 20, low: 61, high: 245 };
const FLETCHING = { level: 10, low: 61, high: 254, xp: 10 };
const SWINGS = { animation: 898, sound: 'rs:sound/anvil_4', times: 2, ticks: 5 };
const BARS = ['bronze', 'iron', 'steel', 'mithril', 'adamantite', 'runite', 'silver', 'gold'].map(metal => gameId(`rs:${metal}_bar`));

const box = (player: Player, line: string): Promise<boolean> => dialogue([player], [text => line]);
const shows = (player: Player, key: string, line: string): Promise<boolean> => dialogue([player], [item => [key, line]]);

/** Whether something stands in the way, and is said. */
const isHindered = async (player: Player): Promise<boolean> => {
    if (owns(player, DART_TIP)) {
        await shows(player, DART_TIP, `You have already made the prototype dart tip. You don't need to make another one.`);
    } else if (owns(player, DART)) {
        await shows(player, DART, `You have already made the prototype dart. You don't need to make another one.`);
    } else if (!carries(player, BAR)) {
        await shows(player, BAR, `You need a bronze bar to make this weapon.`);
    } else if (!carries(player, HAMMER)) {
        await shows(player, HAMMER, `You need a hammer to work anything on the anvil.`);
    } else if (!carries(player, PLANS)) {
        await box(player, `This anvil is experimental... You need detailed plans of the item you want to make in order to use it.`);
    } else {
        return false;
    }
    return true;
};
/**
 * UNVERIFIED (MF-201 q): how often a failure costs the bar. The remake knows two failures, one of which leaves it, and nobody says how they share: half and
 * half here.
 */
const LOSES_BAR = 2;
const forges = async (player: Player): Promise<void> => {
    for (let swing = 0; swing < SWINGS.times; swing++) {
        player.playAnimation(SWINGS.animation);
        player.playSound(SWINGS.sound);
        if (!(await waitsThere(player, SWINGS.ticks - 1))) {
            return;
        }
    }
    if (!carries(player, BAR)) {
        return;
    }
    if (!statRandom(player.skills.getLevel('smithing'), SMITHING.low, SMITHING.high)) {
        if (randomBetween(1, LOSES_BAR) === 1) {
            takeExactly(player, [BAR, 1]);
            await shows(
                player,
                BAR,
                `You waste the bronze bar through an unlucky accident. But you think you know where you went wrong and perhaps next time you'll be successfull.`,
            );
        } else {
            await box(
                player,
                `Through an unlucky accident you were not able to make the dart tip, but you think you know where you went wrong and perhaps next time you'll succeed.`,
            );
        }
        return;
    }
    takeExactly(player, [BAR, 1]);
    player.giveItem(gameId(DART_TIP));
    reaches(player, Stage.madeTip);
    await dialogue(
        [player],
        [
            item => [
                DART_TIP,
                `You follow the plans carefully, and after some careful work, you finally manage to forge a sharp, pointed... dart tip.`,
            ],
            text => `You study the technical plans even more... You need to attach feathers to the tip to complete the weapon.`,
        ],
    );
};

export const triesAnvil = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('To forge items use the metal you wish to work with the anvil.');
};
export const usesOnAnvil = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    if (item.itemId !== gameId(BAR) && item.itemId !== gameId(PLANS)) {
        if (BARS.includes(item.itemId)) {
            await box(player, `You're not sure what experimental techniques to use with this metal.`);
        } else {
            player.sendMessage(NOTHING_INTERESTING);
        }
        return;
    }
    if (await isHindered(player)) {
        return;
    }
    await talks(
        [player],
        [
            item => [PLANS, `Do you want to follow the technical plans ?`],
            options => [
                `Yes. I'd like to try.`,
                player.skills.getLevel('smithing') < SMITHING.level
                    ? [text => `You need level 20 in smithing before you can attempt this.`]
                    : [text => `You begin experimenting in forging the weapon...`, comesTo(player, () => forges(player))],
                `No, not just yet.`,
                [text => `You decide not to follow the technical plans.`],
            ],
        ],
    );
};

export const TIP_ON_FEATHER = [{ item1: DART_TIP, item2: FEATHER }];
export const attachesFeathers = async ({ player }: ItemOnItemAction): Promise<void> => {
    if (player.inventory.amount(gameId(FEATHER)) < FEATHERS_NEEDED) {
        player.sendMessage('You need at least ten feathers to make this item.');
        return;
    }
    const tries: DialogueTree = [item => [FEATHER, `You try to attach feathers to the bronze dart tip.`]];
    if (player.skills.getLevel('fletching') < FLETCHING.level) {
        await dialogue([player], [...tries, text => `You need a fletching level of at least 10 to complete this.`]);
        return;
    }
    const has = (): boolean => player.inventory.amount(gameId(FEATHER)) >= FEATHERS_NEEDED && carries(player, DART_TIP);
    if (!statRandom(player.skills.getLevel('fletching'), FLETCHING.low, FLETCHING.high)) {
        await dialogue(
            [player],
            [
                ...tries,
                execute(() => has() && takeItems(player, gameId(FEATHER), FEATHERS_NEEDED)),
                text => `An unlucky accident causes you to waste the feathers. But you feel that you're close to making this item though.`,
            ],
        );
        return;
    }
    await dialogue(
        [player],
        [
            ...tries,
            text => `Following the plans is tricky, but you persevere.`,
            execute(() => {
                takeExactly(player, [FEATHER, FEATHERS_NEEDED], [DART_TIP, 1]);
                player.giveItem(gameId(DART));
                player.skills.addExp('fletching', FLETCHING.xp);
                reaches(player, Stage.madeDart);
            }),
            item => [DART, `You successfully attach the feathers to the dart tip.`],
        ],
    );
};

export const readsPlans = async ({ player }: ItemInteractionAction): Promise<void> => {
    await dialogue(
        [player],
        isDone(player)
            ? [text => `Some technical looking plans.`]
            : [
                  items => [
                      PLANS,
                      HAMMER,
                      `The plans look very technical! But you can see that this item will require a bronze bar and at least 10 feathers.`,
                  ],
              ],
    );
};
