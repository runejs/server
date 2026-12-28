import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { waitsThere } from '@plugins/quests/waits-there';
import { takeExactly } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { handsBirdOver, isCaughtAtSpit } from './rantz';
import { type HuntState, type Ogre, Stage, goesFrom, isDone, stageOf, stateOf } from './stages';
import { COOKED, RANTZ, RAW, SEASONED } from './words';

/** The ogres' spit: raw_chompy.rs2. What is on it each sees for themselves, by the 435's varbit; in Lost City's older cache it is the same for all. */
export const SPIT = 6895;
const VARP = 665;
const On = { nothing: 0, raw: 1, cooked: 2, burnt: 3 } as const;
const Shows = { [On.raw]: 3372, [On.cooked]: 3373, [On.burnt]: 3374 };
const TURNS_ROUND = 1017;
const Seq = { TURNS_SPIT: 883, TAKES_OFF: 832 };
const LEVEL = 30;
const HE_SMELLS_IT = 10;

const NAMED: Record<string, string> = {
    potato: 'potato',
    onion: 'onion',
    equa_leaves: 'equa leaves',
    cabbage: 'cabbage',
    tomato: 'tomato',
    doogle_leaves: 'doogle leaves',
};
type Wishes = Required<NonNullable<HuntState['wishes']>>;
const box = (player: Player, line: string): Promise<boolean> => dialogue([player], [text => line]);

/** All three wishes and what they need in the pack, or what is still wanting is said. */
const seasoningOf = async (player: Player): Promise<Wishes | null> => {
    const { wishes = {} } = stateOf(player);
    if (!wishes.bugs) {
        await box(player, 'You need to find what Bugs wants on the chompy bird before you can cook it.');
        return null;
    }
    if (!wishes.fycie) {
        await box(player, 'You need to find what Fycie wants with her chompy bird before you can cook it.');
        return null;
    }
    const all = wishes as Wishes;
    if (Object.values(all).some(wish => !player.inventory.has(`rs:${wish}`))) {
        const wanted = (whose: Ogre): string => NAMED[all[whose]];
        if (await box(player, `You don't have all the ingredients yet to cook the chompy bird for the ogre family.`)) {
            await box(
                player,
                `Remember what the Ogre family wanted? Rantz wanted ${wanted('rantz')}. Fycie wanted ${wanted('fycie')}. Bugs wanted ${wanted('bugs')}.`,
            );
        }
        return null;
    }
    return all;
};

const shows = (player: Player, spit: LandscapeObject, on: (typeof On)[keyof typeof On]): void => {
    const { outgoingPackets } = player;
    outgoingPackets.updateClientConfig(VARP, on);
    if (on !== On.nothing) {
        outgoingPackets.animateLocationObject({ ...spit, objectId: Shows[on] }, new Position(spit.x, spit.y, spit.level), TURNS_ROUND);
    }
};

interface Dish {
    onSuccess: string;
    gives: string;
    xp: number;
}
/** On the spit, round, and off again, done or burnt. Whoever has put it on has what comes of it, though they leave the world meanwhile. */
const cooks = async (player: Player, spit: LandscapeObject, { onSuccess, gives, xp }: Dish, comesTrue: () => void): Promise<boolean> => {
    player.sendMessage('You carefully place the chompy bird on the spit-roast.');
    takeExactly(player, [RAW, 1]);
    const isDoneWell = statRandom(player.skills.getLevel('cooking'), 200, 255);
    const comesOff = evenIfTheyLeave(player, () => {
        giveOrDrop(player, { itemId: gameId(isDoneWell ? gives : 'rs:ruined_chompy'), amount: 1 });
        if (isDoneWell) {
            player.skills.addExp('cooking', xp);
        }
    });
    try {
        shows(player, spit, On.raw);
        player.playAnimation(Seq.TURNS_SPIT);
        player.playSound('rs:sound/spit_roast');
        if (!(await waitsThere(player, 2))) {
            return false;
        }
        player.sendMessage(isDoneWell ? onSuccess : 'You accidentally burn the chompy.');
        shows(player, spit, isDoneWell ? On.cooked : On.burnt);
        player.playAnimation(Seq.TURNS_SPIT);
        if (!(await waitsThere(player, 2))) {
            return false;
        }
        player.playAnimation(Seq.TAKES_OFF);
        if (isDoneWell) {
            player.sendMessage('Eventually the chompy is cooked.');
        }
        return isDoneWell;
    } finally {
        if (isDoneWell) {
            comesTrue();
        }
        comesOff();
        shows(player, spit, On.nothing);
    }
};

const cooksForOgres = async (player: Player, spit: LandscapeObject): Promise<void> => {
    const wishes = await seasoningOf(player);
    if (!wishes || !player.inventory.has(RAW)) {
        return;
    }
    const seasoning = Object.values(wishes);
    // Burnt or not, what goes on it is gone
    takeExactly(player, ...seasoning.map((wish): [string, number] => [`rs:${wish}`, 1]));
    const dish = { onSuccess: 'You add the other ingredients and cook the food.', gives: SEASONED, xp: 14.2 };
    const isDoneWell = await cooks(player, spit, dish, () => goesFrom(player, Stage.isToCook, Stage.hasCooked));
    if (isDoneWell && (await waitsThere(player, 1))) {
        const { rantz, bugs, fycie } = wishes;
        await dialogue(
            [player],
            [
                item => [
                    SEASONED,
                    `You use the ${NAMED[rantz]}, ${NAMED[bugs]} and the ${NAMED[fycie]}\nwith the chompy bird to make a seasoned chompy.`,
                ],
            ],
        );
    }
};

export const birdOnSpit = async ({ player, item, object }: ItemOnObjectAction): Promise<void> => {
    if (player.skills.getLevel('cooking') < LEVEL) {
        player.sendMessage('You need a cooking level of 30 to use the spit roast.');
        return;
    }
    if (item.itemId !== gameId(RAW)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    if (isDone(player)) {
        const dish = { onSuccess: 'You start to cook the chompy... it takes some time.', gives: COOKED, xp: 14 };
        await cooks(player, object, dish, () => undefined);
        return;
    }
    const stage = stageOf(player);
    const rantz = npcNear(player, RANTZ, HE_SMELLS_IT);
    if (stage < Stage.isToCook) {
        if (rantz) {
            await isCaughtAtSpit(player, rantz);
        } else {
            player.sendMessage(`Perhaps you'd better get permission before you use this?`);
        }
        return;
    }
    if (stage === Stage.isToCook || !player.inventory.has(SEASONED)) {
        await cooksForOgres(player, object);
    } else if (rantz) {
        await handsBirdOver(player, rantz);
    }
};

const SEASONINGS = ['rs:cabbage', 'rs:tomato', 'rs:potato', 'rs:equa_leaves', 'rs:doogle_leaves'] as const;
/** Rubbed on the raw bird, in the hand. */
export const SEASONED_RAW = SEASONINGS.map(seasoning => ({ item1: seasoning, item2: 'rs:raw_chompy' as const }));
export const seasonsRaw = async ({ player }: ItemOnItemAction): Promise<void> => {
    await box(
        player,
        `You can only add ingredients when you're cooking a chompy bird. Ensure you have the seasonings you want to use in your inventory when cooking the chompy bird and you will use them automatically when cooking.`,
    );
};
