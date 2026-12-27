import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, hasMark, stageOf } from './stages';

/** Godric and Eadgar through the bars, from four tiles off (OSRS 740 t1789 and t1851, 741 t68); and Eadgar at home. troll_godric.rs2, troll_eadgar.rs2. */
export const THROUGH_THE_BARS = 4;

export const talkToGodric: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'godric', minds: 'any' }],
        stageOf(player) >= Stage.freedGodric
            ? [godric => [Mood.happy, `Don't worry about me, I'll be out again soon enough.`]]
            : [
                  player => [Mood.happy, `How are you doing in there?`],
                  godric => [Mood.happy, `I'm a little weakened by my stay, but nothing serious. How soon can you get me out of here?`],
                  player => [Mood.neutral, `I haven't found the key yet.`],
                  godric => [Mood.confused, `One of the guards is bound to have it. Find a way to get it off them!`],
              ],
    );
};

const inHisCell = (player: Player): DialogueTree =>
    hasMark(player, 'freedEadgar')
        ? [eadgar => [Mood.happy, `Don't worry about me, I'll be out in a jiffy. Talk to me at my home.`]]
        : [
              player => [Mood.happy, `How are you doing in there?`],
              eadgar => [Mood.scared, `I'm fine! Just dandy! A bit cold, I keep asking them to install a fireplace but they don't listen.`],
              player => [Mood.neutral, `I haven't found the key.`],
              eadgar => [Mood.scared, `It's on the guard's belt, silly. Free me and I can cook you something good!`],
          ];

/** Recorded word for word (OSRS 739 t50). */
const WELCOMES = [
    `Welcome to Mad Eadgar's! Happiness in a bowl!`,
    `Welcome to Mad Eadgar's! You'll never want to leave!`,
    `Welcome to Mad Eadgar's! We don't serve trolls!`,
    `Welcome to Mad Eadgar's! Serving all day, every day!`,
];
const NO_THANKS = `No thanks, Eadgar.`;

/**
 * At home, level 2 of his cave, where he is once somebody has freed him. What he has to offer, his mountain goat stew, comes with Eadgar's Ruse:
 * Jagex's own list of rewards (article 1760) has it there (CB-107, settled by the coordinator, 27 December 2026).
 */
const AT_HOME: DialogueTree = [
    player => [Mood.happy, `Hi!`],
    eadgar => [Mood.happy, WELCOMES[randomBetween(0, WELCOMES.length - 1)]],
    eadgar => [Mood.happy, `Would you care to sample our delicious home cooking?`],
    options => [
        `Why do you live so close to the trolls?`,
        [
            player => [Mood.confused, `Why do you live so close to the trolls? Isn't it dangerous?`],
            eadgar => [
                Mood.happy,
                `Well, I suppose I do keep getting captured by the trolls and thrown in prison...But they always release me in the end, I'm far too old and skinny for their tastes.`,
            ],
            eadgar => [Mood.happy, `In any case, this is my home, and I'm not leaving it. And this area has the tastiest goats!`],
        ],
        NO_THANKS,
        [player => [Mood.neutral, NO_THANKS], eadgar => [Mood.happy, `Your loss!`]],
    ],
];

/** His cell lies in the map square to the west of his cave. */
const CAVE_FROM_X = 2880;
export const talkToEadgar: npcInteractionActionHandler = async ({ player, npc }) => {
    const home = npc.position.x >= CAVE_FROM_X;
    await dialogue([player, { npc, key: 'eadgar', ...(home ? {} : { minds: 'any' }) }], home ? AT_HOME : inHisCell(player));
};
