import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from './plain-talk';

/**
 * Two mages with a place of their own; a third is Malignius Mortifer, by Port Sarim.
 * - Zandar Horfyre, at the top of the Dark Wizards' Tower: recorded as far as the choice (OSRS 469 t1720), faces too; the rest is the OSRS
 *   wiki's Transcript:Zandar Horfyre (rev 15023742), which the server of 2009 has word for word, and where he sends one.
 * - The wizard on the first floor of the Wizards' Tower, who makes split-bark armour: the wiki's Transcript:Wizard Jalarast (rev 14632672),
 *   the name he got later; the server of 2009 has the same. Its cloth comes from the tombs of Shades of Mort'ton, which is not built, so
 *   he has nothing to make it of yet, and says what it takes.
 *
 * UNVERIFIED (CW-122): that the armour's maker said this in 2006, and his face. A film of 2005 to 2007 would settle it.
 */
const LUMBRIDGE_SWAMP = new Position(3217, 3177, 0);

const zandar: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'zandar' }];
    let stays = false;
    await dialogue(participants, [
        player => [Mood.quiz, `Who are you?`],
        zandar => [
            Mood.angry,
            `My name is Zandar Horfyre, and you ${player.displayName} are trespassing in my tower, not to mention attacking my students! I thank you to leave immediately!`,
        ],
        options => [
            `Ok, I was going anyway.`,
            [
                player => [Mood.neutral, `Ok, I was going anyway.`],
                zandar => [Mood.angry, `Good! And don't forget to close the door behind you!`],
            ],
            `No, I think I'll stay for a bit.`,
            [
                player => [Mood.neutral, `No, I think I'll stay for a bit.`],
                zandar => [Mood.angry, `Actually, that wasn't an invitation. I've tried being polite, now we'll do it the hard way!`],
                execute(() => (stays = true)),
            ],
        ],
    ]);
    if (stays && landByTeleport(player, LUMBRIDGE_SWAMP.copy())) {
        await dialogue(
            [player],
            [player => [Mood.angry, `Zamorak curse that mage!`], player => [Mood.laugh, `Actually, I guess he already has!`]],
        );
    }
};

const LOOK_FOR_IT: DialogueTree = [player => [Mood.neutral, `Okay, guess I'll go looking then!`]];
const makeMeSome: DialogueTree = [
    player => [Mood.quiz, `Can you make me some?`],
    npc => [
        Mood.neutral,
        `I need bark from a hollow tree, and some fine cloth. Unfortunately both these items can only be found in Morytania, especially the cloth which is found in the tombs of shades.`,
    ],
    npc => [Mood.neutral, `Of course I'd happily sell you some at a discounted price if you bring me those items.`],
    options => [
        `Okay, guess I'll go looking then!`,
        LOOK_FOR_IT,
        `Okay, how much do I need?`,
        [
            player => [Mood.quiz, `Okay, how much do I need?`],
            npc => [
                Mood.neutral,
                `I need 1 piece of each for either gloves or boots, 2 pieces of each for a hat, 3 pieces of each for leggings, and 4 pieces of each for a top.`,
            ],
            npc => [
                Mood.neutral,
                `I'll charge you 1,000 coins for either gloves or boots, 6,000 coins for a hat, 32,000 coins for leggings, and 37,000 for a top.`,
            ],
            ...LOOK_FOR_IT,
        ],
    ],
];
const hardToGet: DialogueTree = [
    npc => [Mood.sad, `It's actually very easy for me to make, but I've been having trouble getting hold of the pieces.`],
    options => [`Well good luck with that.`, [player => [Mood.neutral, `Well good luck with that.`]], `Can you make me some?`, makeMeSome],
];
const armourMaker: DialogueTree = [
    npc => [Mood.quiz, `Hello there, can I help you?`],
    options => [
        `What do you do here?`,
        [
            player => [Mood.quiz, `What do you do here?`],
            npc => [Mood.neutral, `I've been studying the practice of making split-bark armour.`],
            options => [
                `Split-bark armour, what's that?`,
                [
                    player => [Mood.quiz, `Split-bark armour, what's that?`],
                    npc => [
                        Mood.neutral,
                        `Split-bark armour is special armour for mages. It's much more resistant to physical attacks than normal robes.`,
                    ],
                    ...hardToGet,
                ],
                `Can you make me some?`,
                makeMeSome,
            ],
        ],
        `What's that you're wearing?`,
        [
            player => [Mood.quiz, `What's that you're wearing?`],
            npc => [
                Mood.neutral,
                `This is split-bark armour, it's special armour for mages. It's much more resistant to physical attacks than normal robes.`,
            ],
            ...hardToGet,
        ],
        `No thanks.`,
        [player => [Mood.neutral, `No thanks.`]],
    ],
];

export default {
    pluginId: 'rs:mages_talk',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:zandar_horfyre',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: zandar,
        },
        plainTalk('rs:wizard:1263', armourMaker),
    ],
} as ContentPlugin;
