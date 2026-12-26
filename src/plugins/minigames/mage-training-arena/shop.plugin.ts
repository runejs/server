import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, goto } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { SHOP, buyReward, isKnown, openRewards, tellPrice } from './shop';

/**
 * The Rewards Guardian, upstairs. He sends away who has not spoken to the one below (recorded, OSRS 1757); the rest is the OSRS wiki's
 * transcript (MTA-8).
 *
 * Not here: his book, the Arena book for 200 coins (MTA-17): none of what we have on disk has its text.
 */
const GUARDIAN = 'rs:rewards_guardian';

const NOT_YET: DialogueTree = [
    guardian => [Mood.neutral, `Have you spoken to my fellow guardian downstairs?`],
    player => [Mood.neutral, `Nope.`],
    guardian => [Mood.neutral, `Well, you need to talk to him first.`],
];

const trade: npcInteractionActionHandler = async ({ player, npc }) => {
    if (isKnown(player)) {
        openRewards(player);
    } else {
        await dialogue([player, { npc, key: 'guardian' }], NOT_YET);
    }
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const people = [player, { npc, key: 'guardian' }];
    if (!isKnown(player)) {
        await dialogue(people, NOT_YET);
        return;
    }
    let trades = false;
    const saidAll = await dialogue(people, [
        player => [Mood.neutral, `Hi.`],
        guardian => [Mood.neutral, `Greetings. What wisdom do you seek?`],
        (options, tag_menu) => [
            `Who are you?`,
            [
                player => [Mood.quiz, `Who are you?`],
                guardian => [
                    Mood.neutral,
                    `Me? I'm here to grant you rewards for any of the Pizazz Points you may have earned in this training arena. Like my fellow Guardians, I am part of the arena and live to ensure its safe running.`,
                ],
                player => [Mood.neutral, `I see.`],
                goto('tag_menu'),
            ],
            `Can I trade my Pizazz Points please?`,
            [
                player => [Mood.quiz, `Can I trade my Pizazz Points please?`],
                guardian => [Mood.neutral, `Why of course.`],
                execute(() => (trades = true)),
            ],
            `Thanks, bye!`,
            [player => [Mood.happy, `Thanks, bye!`], guardian => [Mood.neutral, `Use what you've learned, young one.`]],
        ],
    ]);
    if (saidAll && trades) {
        openRewards(player);
    }
};

export default {
    pluginId: 'rs:mage_training_arena_shop',
    hooks: [
        { type: 'npc_interaction', npcs: GUARDIAN, options: 'talk-to', walkTo: true, mayPass: true, priority: -20, handler: talk },
        { type: 'npc_interaction', npcs: GUARDIAN, options: 'trade-with', walkTo: true, handler: trade },
        {
            type: 'item_interaction',
            widgets: SHOP,
            options: 'value',
            handler: ({ player, itemId, itemSlot }) => tellPrice(player, itemSlot, itemId),
            cancelOtherActions: false,
        },
        {
            type: 'item_interaction',
            widgets: SHOP,
            options: 'buy',
            handler: ({ player, itemId, itemSlot }) => buyReward(player, itemSlot, itemId),
            cancelOtherActions: false,
        },
    ],
} satisfies ContentPlugin;
