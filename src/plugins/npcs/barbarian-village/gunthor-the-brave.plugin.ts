import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Gunthor the brave, Barbarian Village. His talk is the OSRS wiki's Transcript:Gunthor the brave (rev 14305728), one of
 * six at random, each ending in an attack on the player, which Lost City 377's gunthor_the_brave.rs2 (289's) matches;
 * the moods are its. The transcript has "Ah, you've come for fight!", the script "for a fight!": the transcript's.
 */
const SAYINGS: DialogueTree[] = [
    [gunthor => [Mood.happy, `Ah, you've come for fight!`]],
    [gunthor => [Mood.quiz, `What do you want?`], player => [Mood.quiz, `What are you offering?`], gunthor => [Mood.angry, `A fight!`]],
    [gunthor => [Mood.happy, `You look funny!`]],
    [gunthor => [Mood.quiz, `Wanna fight?`]],
    [gunthor => [Mood.angry, `Grrr!`]],
    [gunthor => [Mood.angry, `Go away!`]],
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'gunthor' }], SAYINGS[randomBetween(0, SAYINGS.length - 1)]);
    turnOn(npc, player);
};

export default {
    pluginId: 'rs:gunthor_the_brave',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:gunthor_the_brave',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
