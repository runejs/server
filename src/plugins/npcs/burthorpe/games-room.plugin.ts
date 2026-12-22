import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, goto } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Sam and Rachael, who serve in the Burthorpe Games Room and tell of its board games: Lost City 377's boardgames_barmaid.rs2
 * and boardgames_barmaid2.rs2, words and moods. The words are OSRS's (Transcript:Rachael, rev 15227335) but for the
 * exception it makes of PvP and Deadman worlds, which came later. Neither sells a drink by talk, though both have Trade,
 * which is the shops plugin's.
 */
const gamesRoom = (welcome: string): DialogueTree => [
    barmaid => [Mood.happy, welcome],
    (options, tag_questions) => [
        `How do I play board games?`,
        [
            player => [Mood.quiz, `How do I play board games?`],
            barmaid => [Mood.neutral, `You can challenge someone to a game anywhere in the Games Zone by using the right click option.`],
            barmaid => [Mood.neutral, `Choose the type of game and then choose the options you want such as time per move.`],
            barmaid => [
                Mood.neutral,
                `If your opponent accepts the challenge you will be taken to one of the tables around where you will play your game of choice.`,
            ],
            barmaid => [
                Mood.neutral,
                `Once you have finished your game you will come back here where you can challenge again! We also have tables in a few pubs around the world!`,
            ],
            goto('tag_questions'),
        ],
        `What games can I play?`,
        [
            player => [Mood.quiz, `What games can I play?`],
            barmaid => [Mood.neutral, `Currently we offer Draughts, Runelink, Runesquares, and Runeversi.`],
            options => [
                `Draughts?`,
                [
                    player => [Mood.confused, `Draughts?`],
                    barmaid => [
                        Mood.happy,
                        `Draughts uses standard rules, apart from: a draw is declared if no piece has been taken or promoted for forty moves.`,
                    ],
                    goto('tag_questions'),
                ],
                `Runelink?`,
                [
                    player => [Mood.confused, `Runelink?`],
                    barmaid => [Mood.happy, `Yup, you have to get four runes in a row.`],
                    goto('tag_questions'),
                ],
                `Runesquares?`,
                [
                    player => [Mood.confused, `Runesquares?`],
                    barmaid => [
                        Mood.happy,
                        `Yes, you take it in turns to add a line with the goal of making squares. Everytime you make a square you take another turn.`,
                    ],
                    goto('tag_questions'),
                ],
                `Runeversi?`,
                [
                    player => [Mood.confused, `Runeversi?`],
                    barmaid => [
                        Mood.happy,
                        `Yep, the aim is to have more of your runes on the board than your opponent. You can take your opponents pieces by trapping them between your own.`,
                    ],
                    goto('tag_questions'),
                ],
            ],
        ],
        `Can I buy a drink please?`,
        [player => [Mood.quiz, `Can I buy a drink please?`], barmaid => [Mood.neutral, `I'm afraid I don't sell drinks.`]],
        `Thanks!`,
        [player => [Mood.happy, `Thanks!`]],
    ],
];

const talk = (npcs: string, welcome: string, approachRange?: number): NpcInteractionActionHook & { type: 'npc_interaction' } => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    approachRange,
    priority: -20,
    mayPass: true,
    handler: async ({ player, npc }) => {
        await dialogue([player, { npc, key: 'barmaid' }], gamesRoom(welcome));
    },
});

/** Sam stands behind the bar, and is spoken to from three tiles away (Lost City's p_aprange(3)). */
const ACROSS_THE_BAR = 3;

export default {
    pluginId: 'rs:burthorpe_games_room',
    hooks: [talk('rs:sam', 'Welcome to the Burthorpe Games Rooms!', ACROSS_THE_BAR), talk('rs:rachael', 'Welcome to the Games Zone!')],
} satisfies ContentPlugin;
