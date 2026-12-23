import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The keeper of the Ardougne Zoo (28). His talk is the OSRS wiki's Transcript:Zoo keeper (rev 14328781), which Lost
 * City 377's zoo_keeper.rs2 (377 work, by its own comment taken from OSRS) matches line for line but for "Where on
 * RuneScape did you get that scary looking Cyclops?!", where the transcript has "on Gielinor". The moods are the
 * script's. Not here: his treasure trail challenge.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'keeper' }],
        [
            player => [Mood.happy, `Hi!`],
            keeper => [Mood.happy, `Welcome to the Ardougne Zoo! How can I help you?`],
            options => [
                `Do you have any quests for me?`,
                [
                    player => [Mood.neutral, `Do you have any quests for me?`],
                    keeper => [
                        Mood.neutral,
                        `Not at the moment. The explorers that come back from far away lands tell such amazing tales. Make sure you keep eyes and ears open as you may find new places to explore!`,
                    ],
                    player => [Mood.happy, `Ooh, I will!`],
                ],
                `Where did you get the animals from?`,
                [
                    player => [Mood.neutral, `Where did you get the animals from?`],
                    keeper => [
                        Mood.neutral,
                        `We get them from all over the place! The most exotic creatures have been brought back by explorers and sold to us.`,
                    ],
                    // UNVERIFIED (NS-38): "RuneScape" is Lost City 377's word, OSRS has "Gielinor"; ruled as for Party Pete, whose
                    // older sources have it. A screenshot or video of 2004-07 would settle it.
                    player => [Mood.confused, `Where on RuneScape did you get that scary looking Cyclops?!`],
                    keeper => [Mood.laugh, `Yes he is scary looking!`],
                    keeper => [
                        Mood.sad,
                        `He's from a very far away land, we couldn't find out more as the explorer who brought him back died shortly afterwards!`,
                    ],
                ],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:zoo_keeper',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:zoo_keeper', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
