import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Gnome Air's pilots, who fly no humans until The Grand Tree is done; it is not built, and nor are the gliders. The words
 * are the OSRS wiki's Transcript:Captain Dalbur (rev 15096153), the same for Bleemadge, Errdo and Klemfoodle, with RuneScape
 * for Gielinor; the moods, and what the two who have crashed say, Lost City 377's gnome_glider.rs2.
 */
const PILOTS = ['rs:gnome_pilot', 'rs:captain_dalbur', 'rs:captain_bleemadge', 'rs:captain_errdo', 'rs:captain_klemfoodle'];

/** Where a glider lies in pieces: east of Varrock, and on Karamja. */
const WRECKS = [
    { x: 3320, y: 3430 },
    { x: 2918, y: 3057 },
];
const BY_THE_WRECK = 8;

const hasCrashed = ({ position }: Npc): boolean =>
    WRECKS.some(({ x, y }) => Math.abs(position.x - x) <= BY_THE_WRECK && Math.abs(position.y - y) <= BY_THE_WRECK);

const QUESTIONS: Record<string, DialogueTree> = {
    "What's Gnome Air?": [
        player => [Mood.quiz, `What's Gnome Air?`],
        pilot => [Mood.happy, `Gnome Air is the finest airline in RuneScape!`],
        pilot => [Mood.happy, `Well...it's the only real airline in RuneScape.`],
        pilot => [Mood.happy, `Ha!`],
        player => [Mood.quiz, `What do you mean by real airline?`],
        pilot => [Mood.happy, `Well there's a dodgy magic carpet operation in the desert, I doubt it will ever take off... Ha!`],
    ],
    'Where can you take me?': [
        player => [Mood.quiz, `Where can you take me?`],
        pilot => [Mood.sad, `Glough has ordered that I only take gnomes on Gnome Air.`],
    ],
    'How much for one-way to Varrock?': [
        player => [Mood.quiz, `How much for one-way to Varrock?`],
        pilot => [Mood.sad, `I can't take you anywhere.`],
        player => [Mood.sad, `How come?`],
        pilot => [Mood.sad, `I would, but Glough has told me not to take humans on Gnome Air.`],
    ],
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'pilot' }];
    if (hasCrashed(npc)) {
        await dialogue(participants, [player => [Mood.quiz, `What happened here?`], pilot => [Mood.shifty, `Call it 'creative landing'.`]]);
        return;
    }
    // Each answer is followed by the questions other than the one just asked
    let opening: DialogueTree = [pilot => [Mood.neutral, `Welcome to Gnome Air!`]];
    let asked: string | null = null;
    let leaves = false;
    while (!leaves) {
        const menu = Object.entries(QUESTIONS).filter(([question]) => question !== asked);
        const talked = await dialogue(participants, [
            ...opening,
            options => [
                ...menu.flatMap(([question]) => [question, [execute(() => (asked = question))]]),
                `I'll leave you to it.`,
                [player => [Mood.confused, `I'll leave you to it.`], execute(() => (leaves = true))],
            ],
        ]);
        if (!talked || !asked) {
            return;
        }
        opening = QUESTIONS[asked];
    }
};

export default {
    pluginId: 'rs:gnome_air',
    hooks: [{ type: 'npc_interaction', npcs: PILOTS, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
