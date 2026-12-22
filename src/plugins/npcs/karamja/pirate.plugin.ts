import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The pirates of Port Sarim and Brimhaven (182, 183). Their talk is the OSRS wiki's Transcript:Pirate (rev 14304852):
 * the player says hello and the pirate answers with one of thirty sayings at random. Lost City 377's pirate.rs2 (289's)
 * has the same sayings, less the bare "Avast behind!" the transcript records, with a few slips the transcript spells
 * right ("storm a brewin", "taking a long walk", "Davey Jones"); the moods are pirate.rs2's.
 */
const SAYINGS: DialogueTree[] = [
    [pirate => [Mood.neutral, `Yo ho ho and bottle of alcopop!`]],
    [pirate => [Mood.neutral, `Oooh arrh!`], pirate => [Mood.quiz, `No wait. That's a farmer.`]],
    [pirate => [Mood.neutral, `Good day to you my dear sir!`]],
    [pirate => [Mood.neutral, `Arrh be off with ye!`]],
    [pirate => [Mood.neutral, `3 days at port for resupply then out on the high sea!`]],
    [pirate => [Mood.neutral, `Arrh arrh!`]],
    [pirate => [Mood.neutral, `Arrh ye scurvy sea dog!`]],
    [pirate => [Mood.neutral, `A pox on ye!`]],
    [pirate => [Mood.neutral, `Arrh! I be in search of buried treasure!`]],
    [pirate => [Mood.neutral, `Ahoy there!`]],
    [pirate => [Mood.neutral, `Avast me hearties!`]],
    [pirate => [Mood.neutral, `Shiver me timbers!`]],
    [pirate => [Mood.neutral, `You'll be joining Davey Jones in his locker!`]],
    [pirate => [Mood.neutral, `Arrrh ye lily livered landlubber!`]],
    [pirate => [Mood.neutral, `Arrh!`]],
    [pirate => [Mood.neutral, `Avast behind!`], player => [Mood.angry, `I'm not that fat!`]],
    [pirate => [Mood.neutral, `Batton down the hatches there's a storm a brewin!`]],
    [pirate => [Mood.neutral, `All hands on deck!`]],
    [pirate => [Mood.neutral, `Yo ho ho me hearties!`]],
    [pirate => [Mood.neutral, `Avast behind!`]],
    [pirate => [Mood.neutral, `Man overboard!`]],
    [pirate => [Mood.neutral, `Keel haul them I say!`]],
    [pirate => [Mood.neutral, `I think ye'll be taking a long walk off a short plank!`]],
    [pirate => [Mood.neutral, `Splice the mainbrace!`]],
    [pirate => [Mood.neutral, `I'm the scourge of the seven seas!`]],
    [pirate => [Mood.neutral, `Yo ho ho and a bottle of rum!`]],
    [pirate => [Mood.neutral, `Pieces of eight! pieces of eight!`], pirate => [Mood.quiz, `Oh wait that's the parrot's line.`]],
    [pirate => [Mood.neutral, `Great blackbeard's beard!`]],
    [
        pirate => [Mood.neutral, `I'm the scourge of the six seas!`],
        player => [Mood.neutral, `Don't you mean seven seas?`],
        pirate => [Mood.neutral, `I'm the scourge of the seven seas!`],
    ],
    [pirate => [Mood.neutral, `Arrh I'll keel haul ye!`]],
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'pirate' }],
        [player => [Mood.neutral, `Hello!`], ...SAYINGS[randomBetween(0, SAYINGS.length - 1)]],
    );
};

export default {
    pluginId: 'rs:pirate_talk',
    hooks: [{ type: 'npc_interaction', npcs: ['rs:pirate', 'rs:pirate:183'], options: 'talk-to', walkTo: true, handler: talk }],
};
