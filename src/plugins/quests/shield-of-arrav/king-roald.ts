import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { roaldOnDrezel } from '@plugins/quests/priest-in-peril/king-roald';
import { takeExactly } from '@plugins/travel/fare';
import { BLACK_ARM_HALF, CERTIFICATE, COINS, PHOENIX_HALF, carried, completeQuest, isBlackArm, isComplete, isPhoenix } from './stages';

const HEAP_OF_COINS = 'rs:coins:stack_250';

/**
 * King Roald in Varrock's palace: 377's king_roald.rs2. He pays half the old bounty for the shield, 600 coins, to each
 * gang member who shows the curator's certificate, once. To anybody else who has not finished Priest in Peril he speaks of that.
 */

/** Half the 1200-coin bounty: the king's own words. */
export const REWARD_COINS = 600;

/** Whether the certificate can be claimed on: by a gang member who has not claimed yet. */
export type Claim = 'notYours' | 'claimed' | 'paid';

export const claimFor = (gangMember: boolean, complete: boolean): Claim => {
    if (!gangMember) {
        return 'notYours';
    }
    return complete ? 'claimed' : 'paid';
};

const tree = (player: Player): DialogueTree => {
    const greeting: DialogueTree = [player => [Mood.happy, `Greetings, your majesty.`]];
    if (carried(player, CERTIFICATE) > 0) {
        const claim: DialogueTree = [
            ...greeting,
            player => [Mood.happy, `Your majesty. I have come to claim the reward for the return of the Shield Of Arrav.`],
        ];
        // A Phoenix or a Black Arm, finished or not: complete players are still in their gang
        const outcome = claimFor(isPhoenix(player) || isBlackArm(player), isComplete(player));
        if (outcome === 'notYours') {
            return [
                ...claim,
                king => [
                    Mood.confused,
                    `The name on this certificate isn't yours! I can't give you the reward unless you do the quest yourself!`,
                ],
            ];
        }
        if (outcome === 'claimed') {
            return [
                ...claim,
                king => [Mood.confused, `You have already claimed the reward. You can't claim it twice!`],
                text => `Why don't you give this certificate to the person who helped you get the shield?`,
            ];
        }
        return [
            ...claim,
            item => [CERTIFICATE, `You show the certificate to the king.`],
            king => [Mood.happy, `My goodness! This claim is for the reward offered by my father many years ago!`],
            king => [Mood.happy, `I never thought I'd see anyone claim this reward!`],
            king => [
                Mood.happy,
                `I see you are claiming half the reward, so I will give you half of the bounty. That comes to exactly 600 gold coins!`,
            ],
            // Shown as a heap (Lost City 377's coins_250), not the single coin
            item => [HEAP_OF_COINS, `You hand over a certificate. The king gives you 600 gold coins.`],
            execute(() => {
                takeExactly(player, [CERTIFICATE, 1]);
                completeQuest(player);
            }),
        ];
    }
    if (carried(player, PHOENIX_HALF) > 0 && carried(player, BLACK_ARM_HALF) > 0) {
        return [
            ...greeting,
            player => [Mood.happy, `Your majesty, I have recovered the Shield Of Arrav; I would like to claim the reward.`],
            king => [Mood.neutral, `The Shield of Arrav, eh? Yes, I do recall my father, King Roald, put a reward out for that.`],
            king => [Mood.neutral, `Very well.`],
            king => [
                Mood.neutral,
                `If you get the authenticity of the shield verified by the curator at the museum and then return here with authentication, I will grant you your reward.`,
            ],
        ];
    }
    return [...greeting, ...(roaldOnDrezel(player) ?? nothingOfImportance)];
};

const nothingOfImportance: DialogueTree = [
    king => [Mood.neutral, `Do you have anything of importance to say?`],
    player => [Mood.neutral, `...Not really.`],
    king => [Mood.neutral, `You will have to excuse me, then. I am very busy as I have a kingdom to run!`],
];

const talk = (player: Player, npc: Npc): Promise<boolean> => dialogue([player, { npc, key: 'king' }], tree(player));

export const talkToKingRoald: npcInteractionActionHandler = async ({ player, npc }) => {
    await talk(player, npc);
};

export const certificateOnKingRoald: itemOnNpcActionHandler = async ({ player, npc }) => {
    await talk(player, npc);
};

/** The reward on completion (377's queue), the certificate handed over: 600 coins. */
export const payReward = (player: Player): void => {
    giveOrDrop(player, { itemId: gameId(COINS), amount: REWARD_COINS });
};
