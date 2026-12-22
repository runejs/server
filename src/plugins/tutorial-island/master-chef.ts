import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { goToTutorialStep, whenTabOpened } from './instructions';
import { Step, tutorialStep } from './progress';
import { NOTHING, type Participants, blue, hearAgain } from './recap';

/**
 * Lev, the Master Chef: his first talk and his first box are word for word from videos of October 2006 to April 2007
 * (research/TUTORIAL-2006.md); the faces are Lost City 377's master_chef.rs2's.
 */
export const WATER = 'rs:bucket_of_water';
export const FLOUR = 'rs:pot_of_flour:2516';

// UNVERIFIED (MT-8): the boxes of one item, and all he says out of turn or goes over again but "Hello again.", are on no
// video. They are Lost City's, from before the tutorial was rewritten in October 2006. A video of them would settle it.
const giveIngredients = (player: Player): DialogueTree => {
    const water = !player.inventory.has(WATER);
    const flour = !player.inventory.has(FLOUR);
    if (water) {
        player.giveItem(WATER);
    }
    if (flour) {
        player.giveItem(FLOUR);
    }
    if (water && flour) {
        return [items => [WATER, FLOUR, `The Cooking Guide gives you a ${blue('bucket of water')} and a ${blue('pot of flour')}!`]];
    }
    if (water) {
        return [item => [WATER, `The Cooking Guide gives you a ${blue('bucket of water')}.`]];
    }
    return flour ? [item => [FLOUR, `The Cooking Guide gives you a ${blue('pot of flour')}.`]] : [];
};

const DOUGH: DialogueTree = [
    player => [Mood.neutral, `Tell me about making dough again.`],
    chef => [
        Mood.neutral,
        `It's quite simple: just use a pot of flour on a bucket of water, or vice versa, and you'll make dough. You can also refill your bucket at the sink.`,
    ],
];
const RANGE: DialogueTree = [
    player => [Mood.neutral, `Tell me about range cooking again.`],
    chef => [
        Mood.neutral,
        `The range is the only place you can cook a lot of the more complex foods in RuneScape. To cook on a range, right click the item you would like to cook, select 'use' then left click the range.`,
    ],
];
const MUSIC: DialogueTree = [
    player => [Mood.neutral, `Tell me about music again.`],
    chef => [
        Mood.neutral,
        `Ah yes. The music was created by the great bard Ian. As you explore the world and complete quests you will unlock more of the tunes in your music player. Simply click on a tune in the music menu to listen to it.`,
    ],
];

whenTabOpened(Step.openMusic, player => goToTutorialStep(player, Step.musicOpened));

export const talkToMasterChef: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants: Participants = [player, { npc, key: 'chef' }];
    const step = tutorialStep(player)!;
    if (step < Step.talkToChef) {
        return;
    }
    if (step === Step.talkToChef) {
        const finished = await dialogue(participants, [
            chef => [
                Mood.neutral,
                `Ah! Welcome, newcomer. I am the Master Chef, Lev. It is here I will teach you how to cook food truly fit for a king.`,
            ],
            player => [Mood.neutral, `I already know how to cook. Brynna taught me just now.`],
            chef => [
                Mood.laugh,
                `Hahahahahaha! You call THAT cooking? Some shrimp on an open log fire? Oh, no, no, no. I am going to teach you the fine art of cooking bread.`,
            ],
            chef => [Mood.neutral, `And no fine meal is complete without good music, so we'll cover that while you're here too.`],
        ]);
        if (finished) {
            goToTutorialStep(player, Step.makeDough);
            await dialogue(participants, giveIngredients(player));
        }
    } else if (step < Step.openMusic) {
        const finished = await dialogue(participants, [chef => [Mood.neutral, `Time for you to learn the fine art of cooking bread.`]]);
        if (finished) {
            await dialogue(participants, giveIngredients(player));
        }
    } else {
        const finished = await dialogue(participants, [chef => [Mood.quiz, `Hello again.`], ...giveIngredients(player)]);
        if (finished) {
            const topics: Record<string, DialogueTree> = { 'Making dough.': DOUGH, 'Range cooking.': RANGE };
            if (step >= Step.musicOpened) {
                topics['Music.'] = MUSIC;
            }
            while (await hearAgain(participants, topics, NOTHING)) {
                // Until they have had enough
            }
        }
    }
};
