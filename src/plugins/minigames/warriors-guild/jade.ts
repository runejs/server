import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue, execute, goto } from '@engine/world/actor/dialogue';
import { openPinSettings } from '@plugins/objects/bank/bank-pin-screens';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Jade, the guild's banker: the OSRS wiki's transcript, without what a bank has learnt since 2006 (collecting items, buying space).
 *
 * UNVERIFIED (WG-54): that her words are of 2006, and the faces, which are ours. A film of 2006-07 of her spoken to would settle them.
 */
export const talkToJade: npcInteractionActionHandler = async ({ player, npc }) => {
    let choice: 'bank' | 'pin' | undefined;
    await dialogue(
        [player, { npc, key: 'jade', minds: 'any' }],
        [
            jade => [Mood.quiz, `Greetings warrior, how may I help you?`],
            (options, tag_start) => [
                `I'd like to access my bank account, please.`,
                [player => [Mood.quiz, `I'd like to access my bank account, please.`], execute(() => (choice = 'bank'))],
                `I'd like to check my PIN settings.`,
                [execute(() => (choice = 'pin'))],
                `How long have you worked here?`,
                [
                    player => [Mood.quiz, `How long have you worked here?`],
                    jade => [Mood.happy, `Oh ever since the Guild opened. I like it here.`],
                    player => [Mood.quiz, `Why's that?`],
                    jade => [
                        Mood.laugh,
                        `Well.. what with all these warriors around, there's not much chance of my bank being robbed is there!`,
                    ],
                    goto('tag_start'),
                ],
            ],
        ],
    );
    if (choice === 'bank') {
        openBankInterface({ player } as Parameters<typeof openBankInterface>[0]);
    } else if (choice === 'pin') {
        openPinSettings(player);
    }
};
