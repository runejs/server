import { PASS } from '@engine/action/hook/action-hook';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';
import { Mood } from '@plugins/quests/mesanim';
import { goToTutorialStep, nearestNpc } from './instructions';
import { Step, tutorialStep } from './progress';
import type { Participants } from './recap';

/**
 * The island's bank and the Financial Advisor behind it: what the banker and he say in turn is word for word from a video
 * of April 2007 (research/TUTORIAL-2006.md); the faces and workings are Lost City 377's tut_banker.rs2 and
 * financial_advisor.rs2.
 */
export const BOOTH = 3045;
export const BANKER = 'rs:banker:953';

/**
 * What the bank holds as it is first opened, and nothing else: on videos of 24 September 2006 (Quwc_TfPW8Q, 8:01) and
 * 9 April 2007 (Ln_NMq4eQss, 3:37).
 */
const COINS_IN_BANK = 25;

const openBank = (player: Player): void => {
    if (tutorialStep(player) === Step.findBank) {
        player.bank.add({ itemId: gameId('rs:coins'), amount: COINS_IN_BANK });
        goToTutorialStep(player, Step.bankOpened);
    }
    openBankInterface({ player } as Parameters<typeof openBankInterface>[0]);
};

const askAtBank = async (player: Player, npc: Npc): Promise<void> => {
    let opens = false;
    await dialogue(
        [player, { npc, key: 'banker' }],
        [
            banker => [Mood.quiz, `Good day, would you like to access your bank account?`],
            options => [`Yes.`, [execute(() => (opens = true))], `No thanks.`, [player => [Mood.neutral, `No thanks.`]]],
        ],
    );
    if (opens) {
        openBank(player);
    }
};

export const talkToIslandBanker: npcInteractionActionHandler = async ({ player, npc }) => {
    if (tutorialStep(player) === undefined) {
        return PASS;
    }
    await askAtBank(player, npc);
};

/** The booth asks for its banker's sake, whoever uses it: no other hook knows it. */
export const useIslandBooth: objectInteractionActionHandler = async ({ player }) => {
    const banker = nearestNpc(player, BANKER);
    if (banker) {
        await askAtBank(player, banker);
    }
};

const MAKING_MONEY: DialogueTree = [
    advisor => [
        Mood.neutral,
        `Well, there are three basic ways of making money here: combat, quests and trading. I will talk you through each of them very quickly.`,
    ],
    advisor => [
        Mood.neutral,
        `Let's start with combat as it is probably still fresh in your mind. Many enemies, both human and monster, will drop items when they die.`,
    ],
    advisor => [
        Mood.neutral,
        `Now, the next way to earn money quickly is by quests. Many people on RuneScape have things they need doing, which they will reward you for.`,
    ],
    advisor => [
        Mood.neutral,
        `By getting a high level in skills such as Cooking, Mining, Smithing or Fishing, you can create or catch your own items and sell them for pure profit.`,
    ],
    advisor => [Mood.neutral, `Well, that about covers it. Come back if you'd like to go over this again.`],
];

export const talkToFinancialAdvisor: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants: Participants = [player, { npc, key: 'advisor' }];
    const step = tutorialStep(player)!;
    if (step < Step.findAdvisor) {
        return;
    }
    if (step === Step.findAdvisor) {
        const finished = await dialogue(participants, [
            player => [Mood.quiz, `Hello. Who are you?`],
            advisor => [Mood.neutral, `I'm the Financial Advisor. I'm here to tell people how to make money.`],
            player => [Mood.quiz, `Okay. How can I make money then?`],
            advisor => [Mood.neutral, `How you can make money? Quite.`],
            ...MAKING_MONEY,
        ]);
        if (finished) {
            goToTutorialStep(player, Step.adviceHeard);
        }
        return;
    }
    // UNVERIFIED (MT-12): nobody on film speaks to him again. The question, his "Okay" and his faces are Lost City's, from
    // before the tutorial was rewritten in October 2006; the rest is what he said the first time. A video would settle it.
    await dialogue(participants, [
        options =>
            titled(`Would you like to hear about making money again?`, [
                `Yes!`,
                [advisor => [Mood.neutral, `Okay, making money. Quite.`], ...MAKING_MONEY],
                `No thanks.`,
                [],
            ]),
    ]);
};
