import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Stankers by his coal trucks, who gives away the poison chalice: Lost City 377's stankers.rs2, whose words are the OSRS wiki's
 * Transcript:Stankers (rev 14306762) too.
 */
const talkToStankers: npcInteractionActionHandler = async ({ player, npc }) => {
    let accepts = false;
    const take: DialogueTree = [
        player => [Mood.happy, `Yes please.`],
        execute(() => {
            accepts = true;
        }),
    ];
    const decline: DialogueTree = [player => [Mood.neutral, `No thank you.`]];
    await dialogue(
        [player, { npc, key: 'stankers' }],
        [
            stankers => [Mood.happy, `Hello bold adventurer.`],
            options => [
                `Are these your trucks?`,
                [
                    player => [Mood.neutral, `Are these your trucks?`],
                    stankers => [
                        Mood.happy,
                        `Yes, I use them to transport coal over the river. I will let other people use them too, I'm a nice person like that...`,
                    ],
                    stankers => [Mood.happy, `Just put coal in a truck and I'll move it down to my depot over the river.`],
                ],
                `Hello Mr. Stankers.`,
                [
                    player => [Mood.happy, `Hello Mr. Stankers.`],
                    stankers => [Mood.neutral, `Would you like a poison chalice?`],
                    options => [
                        `Yes please.`,
                        take,
                        `What's a poison chalice?`,
                        [
                            player => [Mood.confused, `What's a poison chalice?`],
                            stankers => [
                                Mood.neutral,
                                `It's an exciting drink I've invented. I don't know what it tastes like, I haven't tried it myself.`,
                            ],
                            options => [`Yes please.`, take, `No thank you.`, decline],
                        ],
                        `No thank you.`,
                        decline,
                    ],
                ],
            ],
        ],
    );
    if (accepts) {
        giveOrDrop(player, { itemId: gameId('rs:poison_chalice'), amount: 1 });
        player.sendMessage('Stankers hands you a glass of strangely coloured liquid...');
    }
};

export default {
    pluginId: 'rs:stankers',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:stankers',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: talkToStankers,
        },
    ],
};
