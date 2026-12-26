import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Party Pete of the Party Room (659), which stood in Seers' Village until 2007. His talk is the OSRS wiki's Transcript:Party Pete (first revision
 * 11237033), which Lost City 377's party_pete.rs2 (289's) matches line for line but for the player's "How do you have a
 * party in RuneScape?", the script's and 2009scape's (OSRS's "Gielinor" is a later rewrite; research NS-34). The
 * transcript's "Have you always been here in Falador?" is a later OSRS addition, absent from both. The moods and the
 * dance (partyroom_dance, 784, Pete's own after the chat closes) are the script's. Not here: his treasure trail line.
 */
const PARTYROOM_DANCE = 784;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let dance = false;
    await dialogue(
        [player, { npc, key: 'pete' }],
        [
            pete => [Mood.happy, `Hi! I'm Party Pete. Welcome to the Party Room!`],
            options => [
                `So what's this room for?`,
                [
                    player => [Mood.confused, `So what's this room for?`],
                    pete => [Mood.laugh, `This room is for partying the night away!`],
                    player => [Mood.laugh, `How do you have a party in RuneScape?`],
                    pete => [Mood.happy, `Get a few mates round, get the beers in and have fun!`],
                    pete => [Mood.neutral, `Some players organise parties so keep an eye open!`],
                    player => [Mood.happy, `Woop! Thanks Pete!`],
                ],
                `What's the big lever over there for?`,
                [
                    player => [Mood.confused, `What's the big lever over there for?`],
                    pete => [Mood.happy, `Simple. With the lever you can do some fun stuff.`],
                    player => [Mood.confused, `What kind of stuff?`],
                    pete => [
                        Mood.happy,
                        `A balloon drop costs 1000 gold. For this you get 200 balloons dropped across the whole of the party room. You can then have fun popping the balloons! If there are items in the Party Drop Chest they will be inside`,
                    ],
                    pete => [
                        Mood.happy,
                        `the balloons! For 500 gold you can summon the Party Room Knights who will dance for your delight.`,
                    ],
                    pete => [Mood.laugh, `Their singing isn't a delight though!`],
                ],
                `What's the gold chest for?`,
                [
                    player => [Mood.confused, `What's the gold chest for?`],
                    pete => [Mood.neutral, `Any items that are in the chest will be dropped inside the balloons when you pull the lever!`],
                    player => [Mood.happy, `Cool! Sounds like a fun way to do a drop party!`],
                    pete => [Mood.laugh, `Exactly!`],
                    pete => [
                        Mood.neutral,
                        `A word of warning though. Any items that you put into the chest can't be taken out again and it costs 1000 gold pieces for each balloon drop.`,
                    ],
                ],
                `I wanna party!`,
                [
                    player => [Mood.happy, `I wanna party!`],
                    pete => [Mood.happy, `I've won the Dance Trophy at the Kandarin Ball three years in a trot!`],
                    player => [Mood.laugh, `Show me your moves Pete!`],
                    execute(() => (dance = true)),
                ],
            ],
        ],
    );
    if (dance) {
        player.interfaceState.closeAllSlots();
        npc.playAnimation(PARTYROOM_DANCE);
    }
};

export default {
    pluginId: 'rs:party_pete',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:party_pete', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
