import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The gnome troops (479, 480) and the gnome trainer of the agility course (162). Each answers with one of its lines at
 * random: the troops from the OSRS wiki's Transcript:Gnome troop (rev 14328528), which Lost City 377's gnome_troop.rs2
 * (289's) matches; the trainer from Transcript:Gnome trainer (rev 14826833), which Lost City 377's gnome_trainer.rs2
 * (377 work) matches. The moods are the scripts'.
 */
const TROOP: DialogueTree[] = [
    [player => [Mood.neutral, `Hello.`], troop => [Mood.angry, `Death to Khazard, and all who serve him.`]],
    [player => [Mood.neutral, `Hi.`], troop => [Mood.angry, `Draw your sword warrior, and fight along side us.`]],
    [player => [Mood.neutral, `Hello.`], troop => [Mood.angry, `I can't talk now, can't you see we're trying to win a battle here.`]],
];

const TRAINER: DialogueTree[] = [
    [
        player => [Mood.neutral, `Hello how are you?`],
        trainer => [
            Mood.angry,
            `I'm amazed by how much humans chat. The sign over there says training area, not pointless conversation area.`,
        ],
    ],
    [
        player => [Mood.confused, `Hello, what is this place?`],
        trainer => [Mood.happy, `This, my friend, is where we train. Here we improve our agility. It's an essential skill.`],
        player => [Mood.neutral, `It looks easy enough.`],
        trainer => [
            Mood.neutral,
            `If you complete the course in order from the slippery log to the end, your agility will increase much faster than by repeating just one obstacle.`,
        ],
    ],
    [player => [Mood.happy, `This is fun!`], trainer => [Mood.angry, `This is training soldier. If you want fun go make some cocktails.`]],
    [
        player => [Mood.happy, `Hello there.`],
        trainer => [Mood.neutral, `This isn't a grannies' tea party, let's see some sweat human. Go! Go! Go!`],
    ],
];

const oneOf =
    (lines: DialogueTree[], key: string): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        await dialogue([player, { npc, key }], lines[randomBetween(0, lines.length - 1)]);
    };

export default {
    pluginId: 'rs:gnome_soldiers',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:gnome_troop', 'rs:gnome_troop:480'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: oneOf(TROOP, 'troop'),
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:gnome_trainer',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: oneOf(TRAINER, 'trainer'),
        },
    ],
};
