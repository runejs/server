import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { takeExactly } from '@plugins/travel/fare';
import { LETTER, STAMPED_LETTER, Stage, carries, stageOf, stateOf, update } from './stages';

/** What the Curator of Varrock's museum has to do with the quest (curator.rs2): the letters he stamps, and the certificates he keeps. */
const [FIRST, SECOND, THIRD] = ['rs:level_1_certificate', 'rs:level_2_certificate', 'rs:level_3_certificate'];
/** What of the quest's he answers to when it is held out to him. */
export const ON_CURATOR = [LETTER, STAMPED_LETTER, FIRST, SECOND, THIRD];

const gives = (player: Player, key: string) => giveOrDrop(player, { itemId: gameId(key), amount: 1 });

const stamps = (player: Player): DialogueTree => {
    const swaps = execute(() => {
        takeExactly(player, [LETTER, 1]);
        gives(player, STAMPED_LETTER);
        update(player, { letterWasStamped: true });
    });
    return stateOf(player).letterWasStamped
        ? [
              player => [Mood.happy, `I have another letter here; could you stamp it for me again?`],
              curator => [Mood.confused, `You've already given me one of those! But... ok, give it here...`],
              swaps,
              player => [Mood.happy, `Thanks!`],
          ]
        : [
              player => [Mood.happy, `I have been given this letter by the examiner at the digsite; can you stamp it for me?`],
              curator => [Mood.confused, `What have we here? A letter of recommendation indeed!`],
              curator => [Mood.happy, `Normally, I wouldn't do this... but in this instance I don't see why not.`],
              swaps,
              curator => [
                  Mood.happy,
                  `There you go, good luck student... Be sure to come back and show me your certificates. I would like to see how you get on.`,
              ],
              player => [Mood.happy, `Ok, I will. Thanks; see you later.`],
          ];
};

const letters = (player: Player): DialogueTree => {
    if (carries(player, LETTER)) {
        return stamps(player);
    }
    if (stageOf(player) !== Stage.needsStamp || !stateOf(player).letterWasStamped) {
        return [];
    }
    return carries(player, STAMPED_LETTER)
        ? [
              curator => [
                  Mood.neutral,
                  `I see you still have that letter I stamped for you. Why don't you run it back to the Examiner at the Exam Centre?`,
              ],
          ]
        : [
              player => [Mood.sad, `I seem to have lost the letter of recommendation that you stamped for me.`],
              execute(() => gives(player, STAMPED_LETTER)),
              curator => [Mood.neutral, `Yes, I saw you drop it as you walked off last time. Here it is.`],
              player => [Mood.happy, `Thanks!`],
          ];
};

const takes = (player: Player, key: string) => execute(() => takeExactly(player, [key, 1]));
const certificate = (player: Player, key: string): DialogueTree => {
    if (key === FIRST) {
        return [
            takes(player, FIRST),
            player => [Mood.happy, `Look what I have been awarded.`],
            curator => [
                Mood.happy,
                `Well that's great, well done. I'll take that for safekeeping; come and tell me when you are the next level.`,
            ],
        ];
    }
    if (key === SECOND) {
        return [
            takes(player, SECOND),
            player => [Mood.happy, `Look, I am level 2 now...`],
            curator => [
                Mood.happy,
                `Excellent work! I'll take that for safe keeping, remember to come and see me when you have graduated.`,
            ],
        ];
    }
    return [
        player => [Mood.happy, `Look at this certificate, curator...`],
        curator => [
            Mood.happy,
            `Well, well - a level 3 graduate! I'll keep your certificate safe for you. I feel I must reward you for your work...`,
        ],
        curator => [Mood.neutral, `What would you prefer: something to eat or drink?`],
        options => [
            `Something to eat please.`,
            [
                player => [Mood.happy, `Something to eat please.`],
                takes(player, THIRD),
                execute(() => gives(player, 'rs:chocolate_cake:0')),
                curator => [Mood.happy, `Very good! Come and eat this cake I baked!`],
            ],
            `Something to drink please.`,
            [
                player => [Mood.happy, `Something to drink please.`],
                takes(player, THIRD),
                execute(() => gives(player, 'rs:fruit_blast')),
                curator => [Mood.happy, `Certainly, have this...`],
                player => [Mood.quiz, `A cocktail?`],
                curator => [Mood.happy, `It's a new recipe from the gnome kingdom. You'll like it I'm sure!`],
                player => [Mood.happy, `Cheers!`],
            ],
        ],
    ];
};

/** Before anything else he has to say: a letter, or the lowest certificate they have with them. */
export const curatorOnDigsite = (player: Player): DialogueTree => {
    const shown = [FIRST, SECOND, THIRD].find(key => carries(player, key));
    return [...letters(player), ...(shown ? certificate(player, shown) : [])];
};

/** The same, held out to him. */
export const usesOnCurator = async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
    const { key } = findItem(item.itemId)!;
    const notAgain: DialogueTree = [
        curator => [Mood.confused, `No I don't want it back thank you, you'll need to take that back to the examiner at the Digsite.`],
    ];
    await dialogue(
        [player, { npc, key: 'curator' }],
        key === STAMPED_LETTER ? notAgain : key === LETTER ? stamps(player) : certificate(player, key),
    );
};
