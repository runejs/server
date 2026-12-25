import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The pirates of Port Sarim and Brimhaven (182, 183), and the pirate guards of Brimhaven (799). Their talk is the OSRS wiki's Transcript:Pirate (rev 14304852):
 * the player says hello and the pirate answers with one of thirty sayings at random. Lost City 377's pirate.rs2 (289's)
 * has the same sayings, less the bare "Avast behind!" the transcript records, with a few slips the transcript spells
 * right ("storm a brewin", "taking a long walk", "Davey Jones"); the moods are pirate.rs2's.
 *
 * The guards' transcript (Transcript:Pirate Guard, rev 15284243) has the same thirty sayings. Lost City 377's
 * pirate_guard.rs2 (289's) has 18 of them, each with the angry face where the pirate's is neutral (its quiz lines and
 * the player's lines are the pirate's). The guard takes the thirty, angry for the twelve the script lacks too, by
 * analogy (research NS-33: no source settles the twelve or their moods; marked).
 */
type MoodId = (typeof Mood)[keyof typeof Mood];
type Line = ['pirate' | 'player', MoodId, string];

const tree = (lines: Line[], guard: boolean): DialogueTree =>
    lines.map(([who, mood, text]) => {
        if (who === 'player') {
            return player => [mood, text];
        }
        // UNVERIFIED (NS-33): Lost City 377 gives the guard 18 of the thirty sayings, angry; the other twelve are the OSRS
        // wiki's, copied from the pirates' list, and angry by analogy. A recording of a guard would settle it.
        const face = guard && mood === Mood.neutral ? Mood.angry : mood;
        return pirate => [face, text];
    });

const SAYINGS: Line[][] = [
    [['pirate', Mood.neutral, `Yo ho ho and bottle of alcopop!`]],
    [
        ['pirate', Mood.neutral, `Oooh arrh!`],
        ['pirate', Mood.quiz, `No wait. That's a farmer.`],
    ],
    [['pirate', Mood.neutral, `Good day to you my dear sir!`]],
    [['pirate', Mood.neutral, `Arrh be off with ye!`]],
    [['pirate', Mood.neutral, `3 days at port for resupply then out on the high sea!`]],
    [['pirate', Mood.neutral, `Arrh arrh!`]],
    [['pirate', Mood.neutral, `Arrh ye scurvy sea dog!`]],
    [['pirate', Mood.neutral, `A pox on ye!`]],
    [['pirate', Mood.neutral, `Arrh! I be in search of buried treasure!`]],
    [['pirate', Mood.neutral, `Ahoy there!`]],
    [['pirate', Mood.neutral, `Avast me hearties!`]],
    [['pirate', Mood.neutral, `Shiver me timbers!`]],
    [['pirate', Mood.neutral, `You'll be joining Davey Jones in his locker!`]],
    [['pirate', Mood.neutral, `Arrrh ye lily livered landlubber!`]],
    [['pirate', Mood.neutral, `Arrh!`]],
    [
        ['pirate', Mood.neutral, `Avast behind!`],
        ['player', Mood.angry, `I'm not that fat!`],
    ],
    [['pirate', Mood.neutral, `Batton down the hatches there's a storm a brewin!`]],
    [['pirate', Mood.neutral, `All hands on deck!`]],
    [['pirate', Mood.neutral, `Yo ho ho me hearties!`]],
    [['pirate', Mood.neutral, `Avast behind!`]],
    [['pirate', Mood.neutral, `Man overboard!`]],
    [['pirate', Mood.neutral, `Keel haul them I say!`]],
    [['pirate', Mood.neutral, `I think ye'll be taking a long walk off a short plank!`]],
    [['pirate', Mood.neutral, `Splice the mainbrace!`]],
    [['pirate', Mood.neutral, `I'm the scourge of the seven seas!`]],
    [['pirate', Mood.neutral, `Yo ho ho and a bottle of rum!`]],
    [
        ['pirate', Mood.neutral, `Pieces of eight! pieces of eight!`],
        ['pirate', Mood.quiz, `Oh wait that's the parrot's line.`],
    ],
    [['pirate', Mood.neutral, `Great blackbeard's beard!`]],
    [
        ['pirate', Mood.neutral, `I'm the scourge of the six seas!`],
        ['player', Mood.neutral, `Don't you mean seven seas?`],
        ['pirate', Mood.neutral, `I'm the scourge of the seven seas!`],
    ],
    [['pirate', Mood.neutral, `Arrh I'll keel haul ye!`]],
];

const talk =
    (guard: boolean): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        await dialogue(
            [player, { npc, key: 'pirate' }],
            [player => [Mood.neutral, `Hello!`], ...tree(SAYINGS[randomBetween(0, SAYINGS.length - 1)], guard)],
        );
    };

export default {
    pluginId: 'rs:pirate_talk',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:pirate', 'rs:pirate:183'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk(false),
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:pirate_guard',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk(true),
        },
    ],
};
