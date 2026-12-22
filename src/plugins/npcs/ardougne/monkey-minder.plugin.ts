import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Monkey Minders of Ardougne's zoo: the OSRS wiki's Transcript:Monkey minder (rev 15382624), to a player who is no monkey.
 * The first time they say why they are there; after that it is straight to the questions. What they say to a monkey, and in the
 * monkeys' cage, comes with Monkey Madness and its greegrees.
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const MET = 'metMonkeyMinder';

const talkToMinder: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants: Parameters<typeof dialogue>[0] = [player, { npc, key: 'minder' }];
    if (!player.savedMetadata[MET]) {
        const heard = await dialogue(participants, [
            player => [Mood.neutral, `Hello there.`],
            minder => [Mood.neutral, `Hello, sir.`],
            player => [Mood.neutral, `I haven't seen Monkey Minders here before...`],
            minder => [Mood.neutral, `Yes, you wouldn't have. We have newly been posted here.`],
            player => [Mood.neutral, `But why do we need Monkey Minders?`],
            minder => [Mood.neutral, `It's entirely necessary: just take a look at the monkeys. They've been multiplying out of control!`],
            minder => [
                Mood.neutral,
                `Every time we turn our backs another one of them tries to break free. It's almost as if they're plotting to escape!`,
            ],
        ]);
        if (!heard) {
            return;
        }
        player.savedMetadata[MET] = true;
    }
    await dialogue(participants, [
        options => [
            `Why have the monkeys been multiplying?`,
            [
                player => [Mood.neutral, `Why have the monkeys been multiplying?`],
                minder => [
                    Mood.neutral,
                    `We just don't know. Perhaps it's the weather. Perhaps it's something in the food. Perhaps it's just that time of year.`,
                ],
                minder => [Mood.neutral, `Your guess is as good as ours.`],
            ],
            `What are you going to do about the monkeys?`,
            [
                player => [Mood.neutral, `What are you going to do about the monkeys?`],
                minder => [
                    Mood.neutral,
                    `We're going to post enough men here to be able to contain the monkeys in case they manage to escape.`,
                ],
                player => [Mood.neutral, `Is that very likely?`],
                minder => [Mood.neutral, `Stranger things have happened in Ardougne.`],
            ],
        ],
    ]);
};

export default {
    pluginId: 'rs:monkey_minder',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:monkey_minder',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: talkToMinder,
        },
    ],
};
