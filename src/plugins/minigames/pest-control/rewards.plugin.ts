import type { widgetInteractionActionHandler } from '@engine/action/pipe/widget-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import { setVarbit } from '@engine/util/varbits';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import * as data from '../../../../data/config/pest-control-rewards.json';
import { pointsOf, setPoints } from './points';

/**
 * What the Void Knights give for commendation points, on the 435 cache's own screen (267): a point or a hundred for a skill, their armour and
 * mace, and three packs.
 */
const REWARDS = 267;
const POINTS_VARBIT = 2086;
const Child = { CONFIRM: 122, CONFIRM_TEXT: 123, CHOSEN: 125 };
/** For the skill of each row: its square, its name, and its two prices. */
const FIRST = { square: 103, name: 110, one: 139, hundred: 155 };
const HUNDRED = 100;

/** "The Void Knights will only offer training in skills that you have at level 25 or above" (Jagex's guide). */
const LEAST_LEVEL = 25;
/** "Those who trade in 100 points at a time will notice the knights grant an extra 10%". */
const HUNDRED_BONUS = 1.1;

interface Good {
    name: string;
    points: number;
    children: number[];
    item?: string;
    skill?: string;
    always?: { item: string; from: number; to: number }[];
    rolls?: number;
    one_of?: { item: string; amount: number; weight: number }[];
}

const SKILLS = data.skills as SkillName[];
const GOODS: Good[] = data.goods;

type Choice = { skill: SkillName; points: number } | { good: Good; points: number };
const chosen = new WeakMap<Player, Choice>();

const choiceAt = (childId: number): Choice | undefined => {
    const good = GOODS.find(({ children }) => children.includes(childId));
    if (good) {
        return { good, points: good.points };
    }
    for (const [row, skill] of SKILLS.entries()) {
        if ([FIRST.square, FIRST.name, FIRST.one].some(first => childId === first + row)) {
            return { skill, points: 1 };
        }
        if (childId === FIRST.hundred + row) {
            return { skill, points: HUNDRED };
        }
    }
    return undefined;
};

const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * "The amount of experience you get is your level in that skill squared and then divided by 6. If you chose Prayer, it is divided by 12"
 * (Jagex's guide): 770 at Strength 68, and 147 at Prayer 42, on film (5t7xTV5EbCk, 2 July 2006, 9:23; gE-CB-8XOw8, 1 December 2006, 0:42).
 */
export const experienceFor = (skill: SkillName, level: number, points: number): number =>
    Math.floor(Math.floor((level * level) / (skill === 'prayer' ? 12 : 6)) * points * (points === HUNDRED ? HUNDRED_BONUS : 1));

export const openRewards = (player: Player): void => {
    chosen.delete(player);
    setVarbit(player, POINTS_VARBIT, pointsOf(player));
    player.modifyWidget(REWARDS, { childId: Child.CHOSEN, text: '' });
    player.interfaceState.openWidget(REWARDS, { slot: 'screen' });
};

const choose = (player: Player, choice: Choice): void => {
    chosen.set(player, choice);
    player.modifyWidget(REWARDS, { childId: Child.CHOSEN, text: 'good' in choice ? choice.good.name : capital(choice.skill) });
};

const contentsOf = ({ item, always = [], rolls = 0, one_of = [] }: Good): { itemId: number; amount: number }[] => {
    const total = one_of.reduce((sum, { weight }) => sum + weight, 0);
    const roll = () => {
        let left = random() * total;
        return one_of.find(({ weight }) => (left -= weight) < 0) ?? one_of[0];
    };
    return [
        ...(item ? [{ itemId: gameId(item), amount: 1 }] : []),
        ...always.map(each => ({ itemId: gameId(each.item), amount: randomBetween(each.from, each.to) })),
        ...Array.from({ length: rolls }, roll).map(each => ({ itemId: gameId(each.item), amount: each.amount })),
    ];
};

/** What the armour and the mace want of who buys them: what they want of who wears them. */
const WANTED: [SkillName, number][] = [
    ...(['attack', 'strength', 'defence', 'hitpoints', 'ranged', 'magic'] as const).map((skill): [SkillName, number] => [skill, 42]),
    ['prayer', 22],
];

/**
 * Why a choice is refused.
 *
 * UNVERIFIED (PC-19): the words, which are ours; the levels are Jagex's guide's, but for the packs'. A film of 2006 of one refused would settle them.
 */
const refusal = (player: Player, choice: Choice): string | undefined => {
    const level = (skill: SkillName): number => player.skills.getLevel(skill, true);
    if (pointsOf(player) < choice.points) {
        return "You don't have enough points.";
    }
    if ('skill' in choice) {
        return level(choice.skill) < LEAST_LEVEL ? `You need a level of ${LEAST_LEVEL} in ${capital(choice.skill)} for that.` : undefined;
    }
    const packed = choice.good.skill as SkillName | undefined;
    if (packed) {
        return level(packed) < LEAST_LEVEL ? `You need a level of ${LEAST_LEVEL} in ${capital(packed)} for that.` : undefined;
    }
    const short = WANTED.find(([skill, least]) => level(skill) < least);
    return short && `You need a level of ${short[1]} in ${capital(short[0])} for that.`;
};

const confirm = async (player: Player): Promise<void> => {
    const choice = chosen.get(player);
    if (!choice) {
        return;
    }
    const refused = refusal(player, choice);
    if (refused) {
        player.sendMessage(refused);
        return;
    }
    chosen.delete(player);
    setPoints(player, pointsOf(player) - choice.points);
    setVarbit(player, POINTS_VARBIT, pointsOf(player));
    player.interfaceState.closeAllSlots();
    const remaining = `Remaining Void Knight Commendation Points: ${pointsOf(player)}`;
    if ('skill' in choice) {
        const experience = experienceFor(choice.skill, player.skills.getLevel(choice.skill, true), choice.points);
        player.skills.addExp(choice.skill, experience);
        await dialogue([player], [text => `The Void Knight has granted you ${experience} ${capital(choice.skill)} xp. ${remaining}`]);
        return;
    }
    contentsOf(choice.good).forEach(item => giveOrDrop(player, item));
    await dialogue([player], [text => remaining]);
};

const click: widgetInteractionActionHandler = ({ player, childId }) => {
    if (childId === Child.CONFIRM || childId === Child.CONFIRM_TEXT) {
        void confirm(player);
        return;
    }
    const choice = choiceAt(childId);
    if (choice) {
        choose(player, choice);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:pest_control_rewards',
    hooks: [{ type: 'widget_interaction', widgetIds: REWARDS, handler: click }],
};

export default plugin;
