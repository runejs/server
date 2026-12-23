import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { goToTutorialStep, nearestNpc, whenTabOpened } from './instructions';
import { Step, tutorialStep } from './progress';
import { type Participants, blue, hearAgain } from './recap';

/**
 * Vannaka, the Combat Instructor, by the rat pit: his lines and boxes in turn are word for word from a video of April 2007
 * (research/TUTORIAL-2006.md); the faces and workings are Lost City 377's combat_instructor.rs2.
 */
// UNVERIFIED (MT-11): what he says out of turn and goes over again, and his boxes of one item, are on no video. They are
// Lost City's, from before the tutorial was rewritten in October 2006. A video of them would settle it.
export const DAGGER = 'rs:bronze_dagger';
export const SWORD = 'rs:bronze_sword';
export const SHIELD = 'rs:wooden_shield';
export const BOW = 'rs:shortbow';
export const ARROWS = 'rs:bronze_arrow';
/** The arrows as his box pictures them, in a bundle. */
const ARROWS_PICTURE = 'rs:bronze_arrow:stack_5';
const ARROWS_GIVEN = 50;

const has = (player: Player, item: string): boolean => player.inventory.has(item) || player.equipment.has(item);

/** Two items he gives together, or the one of them that is missing. */
const givePair = (
    player: Player,
    first: { item: string; amount?: number; picture?: string; words: string },
    second: { item: string; words: string },
): DialogueTree => {
    const needsFirst = !has(player, first.item);
    const needsSecond = !has(player, second.item);
    if (needsFirst) {
        player.giveItem({ itemId: gameId(first.item), amount: first.amount ?? 1 });
    }
    if (needsSecond) {
        player.giveItem(second.item);
    }
    const picture = first.picture ?? first.item;
    if (needsFirst && needsSecond) {
        return [items => [picture, second.item, `The Combat Guide gives you ${first.words} and ${second.words}!`]];
    }
    if (needsFirst) {
        return [item => [picture, `The Combat Guide gives you ${first.words}!`]];
    }
    return needsSecond ? [item => [second.item, `The Combat Guide gives you ${second.words}!`]] : [];
};

/** Gives the player what this step of his lessons needs and they do not have, and says so. */
const replaceItems = (player: Player): DialogueTree => {
    const step = tutorialStep(player)!;
    const boxes: DialogueTree = [];
    if ((step < Step.daggerHeld || step > Step.rangeRats) && !has(player, DAGGER)) {
        player.giveItem(DAGGER);
        boxes.push(item => [DAGGER, `The Combat Guide gives you a ${blue('bronze dagger')}!`]);
    }
    if (step > Step.daggerHeld && step !== Step.firstKill && step !== Step.rangeRats) {
        boxes.push(
            ...givePair(player, { item: SWORD, words: `a ${blue('bronze sword')}` }, { item: SHIELD, words: `a ${blue('wooden shield')}` }),
        );
    }
    if (step > Step.firstKill) {
        boxes.push(
            ...givePair(
                player,
                { item: ARROWS, amount: ARROWS_GIVEN, picture: ARROWS_PICTURE, words: `some ${blue('bronze arrows')}` },
                { item: BOW, words: `a ${blue('shortbow')}` },
            ),
        );
    }
    return boxes;
};

const RECAP: Record<string, DialogueTree> = {
    'Tell me about combat stats.': [
        player => [Mood.quiz, `Tell me about combat stats again.`],
        vannaka => [Mood.neutral, `Certainly. You have three main combat stats: Strength, Defence and Attack.`],
        vannaka => [
            Mood.neutral,
            `Strength determines the maximum hit you will be able to deal with your blows, Defence determines the amount of damage you will be able to defend and Attack determines the accuracy of your blows.`,
        ],
        vannaka => [
            Mood.neutral,
            `Other stats are used in combat such as Prayer, Hitpoints, Magic and Ranged. All of these stats can go towards determining your Combat level, which is shown at the bottom of your skills interface.`,
        ],
        vannaka => [
            Mood.neutral,
            `You will find out on the mainland that certain items can also affect your stats. There are potions that can be drunk that can alter your stats temporarily, such as raising Strength.`,
        ],
        vannaka => [Mood.neutral, `You will also raise your Defence and Attack values by using different weapons and armours.`],
        vannaka => [
            Mood.neutral,
            `Before going into combat with an opponent it is wise to put the mouse over them and see what combat level they are.`,
        ],
        vannaka => [
            Mood.neutral,
            `Green coloured writing usually means it will be an easy fight for you, red means you will probably lose, yellow means they are around your level and orange means they are slightly stronger.`,
        ],
        vannaka => [
            Mood.neutral,
            `Sometimes things will go your way, sometimes they won't. There is no such thing as a guaranteed win, but if the odds are on your side, you stand the best chance of walking away victorious.`,
        ],
        vannaka => [Mood.quiz, `Now, was there something else you wanted to hear about again?`],
    ],
    'Tell me about melee combat again.': [
        player => [Mood.quiz, `Tell me about melee combat again.`],
        vannaka => [
            Mood.neutral,
            `Ah, my specialty. Close combat fighting, which is also known as melee fighting, covers all combat done at close range to your opponent.`,
        ],
        vannaka => [Mood.neutral, `Melee fighting depends entirely upon your three basic combat stats: Attack, Defence and Strength.`],
        vannaka => [
            Mood.neutral,
            `Also, of course, it depends on the quality of your armour and weaponry. A high-levelled fighter with good armour and weapons will be deadly up close.`,
        ],
        vannaka => [
            Mood.neutral,
            `If this is the path you wish to take, remember your success depends on getting as close to your enemy as quickly as possible.`,
        ],
        vannaka => [Mood.neutral, `Personally, I consider the fine art of melee combat to be the only combat method worth using.`],
        vannaka => [Mood.neutral, `Now, did you want to hear anything else?`],
    ],
    'Tell me about ranged combat again.': [
        player => [Mood.quiz, `Tell me about ranged combat again.`],
        vannaka => [Mood.neutral, `Thinking of being a ranger, eh? Well, okay. I don't enjoy it myself, but I can see the appeal.`],
        vannaka => [
            Mood.neutral,
            `Ranging employs a lot of different weapons as a skill, not just the shortbow you have there. Spears, throwing knives, and crossbows are all used best at a distance from your enemy.`,
        ],
        vannaka => [
            Mood.neutral,
            `Now, those rats were easy pickings, but on the mainland you will be very lucky if you can find a spot where you can shoot at your enemies without them being able to retaliate.`,
        ],
        vannaka => [
            Mood.neutral,
            `At close range, rangers often do badly in combat. Your best tactic as a ranger is to hit and run, keeping your foe at a distance.`,
        ],
        vannaka => [
            Mood.neutral,
            `Your effectiveness as a ranger is almost entirely dependent on your Ranged stat. As with all skills, the more you train it, the more powerful it will become.`,
        ],
        vannaka => [Mood.quiz, `Anything else you wanted to know?`],
    ],
};

whenTabOpened(Step.openWorn, player => goToTutorialStep(player, Step.wornOpened));
whenTabOpened(Step.openCombat, player => goToTutorialStep(player, Step.combatOpened));

/** Vannaka calling out to a player who goes where they should not yet. */
export const vannakaCalls = async (player: Player, line: string): Promise<void> => {
    const npc = nearestNpc(player, 'rs:combat_instructor');
    if (npc) {
        await dialogue([player, { npc, key: 'vannaka' }], [vannaka => [Mood.neutral, line]]);
    }
};

/** What he says at a step, and the step it leads to if it does; the items he gives come after it. */
const lessonAt = (step: number, name: string): { talk: DialogueTree; next?: number } | null => {
    switch (step) {
        case Step.findCombatInstructor:
            return {
                talk: [
                    player => [Mood.happy, `Hi! My name's ${name}.`],
                    vannaka => [Mood.angry, `Do I look like I care? To me you're just another newcomer who thinks they're ready to fight.`],
                    vannaka => [Mood.neutral, `I am Vannaka, the greatest swordsman alive.`],
                    vannaka => [Mood.neutral, `Let's get started by teaching you to wield a weapon.`],
                ],
                next: Step.openWorn,
            };
        case Step.openWorn:
        case Step.wornOpened:
        case Step.statsOpened:
            return { talk: [vannaka => [Mood.neutral, `Let's get started by teaching you to wield a weapon.`]] };
        case Step.daggerHeld:
            return {
                talk: [
                    vannaka => [Mood.neutral, `Very good, but that little butter knife isn't going to protect you much. Here, take these.`],
                ],
                next: Step.changeWeapons,
            };
        case Step.changeWeapons:
            return { talk: [vannaka => [Mood.neutral, `Let's get you equipped.`]] };
        case Step.openCombat:
            return { talk: [vannaka => [Mood.neutral, `You should check out the combat interface.`]] };
        case Step.combatOpened:
        case Step.inRatPit:
        case Step.fightRat:
            return { talk: [vannaka => [Mood.neutral, `Time for some actual combat!\nHead into the pen and kill one of those rats.`]] };
        case Step.firstKill:
            return {
                talk: [
                    player => [Mood.neutral, `I did it! I killed a giant rat!`],
                    vannaka => [
                        Mood.neutral,
                        `I saw, ${name}. You seem better at this than I thought. Now that you have grasped basic swordplay, let's move on.`,
                    ],
                    vannaka => [
                        Mood.neutral,
                        `Let's try some ranged attacking, with this you can kill foes from a distance. Also, foes unable to reach you are as good as dead. You'll be able to attack the rats without entering the pit.`,
                    ],
                ],
                next: Step.rangeRats,
            };
        case Step.rangeRats:
            return {
                talk: [vannaka => [Mood.neutral, `Use your bow and arrows to kill one of those rats from outside the pen.`]],
            };
        default:
            return null;
    }
};

export const talkToCombatInstructor: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants: Participants = [player, { npc, key: 'vannaka' }];
    const step = tutorialStep(player)!;
    if (step < Step.findCombatInstructor) {
        return;
    }
    const lesson = lessonAt(step, player.username);
    if (lesson) {
        if (!(await dialogue(participants, lesson.talk))) {
            return;
        }
        if (lesson.next !== undefined) {
            goToTutorialStep(player, lesson.next);
        }
        // Nothing is given with his first words, nor with a look at the combat tab
        if (step !== Step.findCombatInstructor && step !== Step.openCombat) {
            await dialogue(participants, replaceItems(player));
        }
        return;
    }
    if (!(await dialogue(participants, [...replaceItems(player), vannaka => [Mood.neutral, `What now?`]]))) {
        return;
    }
    const enough: [string, DialogueTree] = [
        `Nope, I'm ready to move on!`,
        [player => [Mood.neutral, `Nope, I'm ready to move on!`], vannaka => [Mood.neutral, `Ok then, ${player.username}.`]],
    ];
    while (await hearAgain(participants, RECAP, enough)) {
        // Until they are ready to move on
    }
};
