import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { isDone } from '@plugins/quests/the-grand-tree/stages';
import { takeItems } from '@plugins/travel/fare';
import { GLIDER_MAP, PLACE_BUTTONS, opensGliderMap, picksPlace } from './gliders';

/**
 * Gnome Air's pilots, who fly no humans until The Grand Tree is done. The words are the OSRS wiki's Transcript:Captain Dalbur (rev 15096153),
 * the same for Bleemadge, Errdo and Klemfoodle, with RuneScape for Gielinor; the moods, and what the two who have crashed say, Lost City 377's
 * gnome_glider.rs2. What Errdo says to whoever is in the middle of the quest is with it (the-grand-tree/flight.ts).
 *
 * Dalbur's of Ali Morrisane is on a film of 26 February 2007 (k-o1UEWclyc, 209 s). UNVERIFIED (CQ-119): that Klemfoodle takes one's rum, which
 * is in OSRS's transcript alone.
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

const DALBUR = 'rs:captain_dalbur';
const KLEMFOODLE = 'rs:captain_klemfoodle';
const RUM = 'rs:karamjan_rum';

const OF_CRASH: DialogueTree = [player => [Mood.quiz, `What happened here?`], pilot => [Mood.shifty, `Call it 'creative landing'.`]];
const OF_CRASH_TO_A_FRIEND: DialogueTree = [
    pilot => [Mood.neutral, `Ah, how embarrassing.`],
    player => [Mood.quiz, `What happened?`],
    pilot => [Mood.neutral, `A bit of a technical hitch with the landing gear. I won't be able to fly you anywhere, sorry.`],
];

const ALI = 'What do you think of Ali Morrisane?';
const OF_ALI: DialogueTree = [
    player => [Mood.quiz, `What do you think of Ali Morrisane?`],
    pilot => [Mood.neutral, `Oh, he's always up to something. Like that magic carpet business.`],
    player => [Mood.quiz, `What magic carpet business?`],
    pilot => [Mood.neutral, `He said he was planning to set up a magic carpet network, like our gliders.`],
    pilot => [Mood.angry, `If he ever gets it set up, us gnomes won't be happy with him. Especially not King Narnode!`],
];
const TAKES_RUM: DialogueTree = [
    pilot => [Mood.quiz, `Is that some rum I see in your backpack?`],
    player => [Mood.quiz, `Yes, why do you ask?`],
    pilot => [Mood.shifty, `No reason, I just...`],
    pilot => [Mood.shock, `Oh my! What is that thing over there?`],
    player => [Mood.confused, `Where?`],
];

/** To whoever may fly: his glider, and why it is the best there is. */
const talksToFriend = async (player: Player, npc: Npc): Promise<void> => {
    const participants = [player, { npc, key: 'pilot' }];
    const GLIDER = 'Can you take me on the glider?';
    const TRANSPORT = 'Why are gliders better than other transport?';
    let flies = false;
    const askedToFly: DialogueTree = [
        player => [Mood.quiz, `Can you take me on the glider?`],
        pilot => [Mood.happy, `Of course!`],
        execute(() => (flies = true)),
    ];
    const NOTHING = `Sorry, I don't want anything now.`;
    const refused: DialogueTree = [player => [Mood.confused, `Sorry, I don't want anything now.`]];
    const askedWhy: DialogueTree = [
        player => [Mood.neutral, `Why are gliders better than other transport?`],
        pilot => [Mood.happy, `Oh we have a whole network! It's wonderful for getting to hard to reach places.`],
        pilot => [Mood.happy, `There are so many places where your teleports cannot reach!`],
        player => [Mood.happy, `How did you all manage to build such an established network?`],
        pilot => [Mood.neutral, `I think you'll find that is a gnome trade secret!`],
        options => [GLIDER, askedToFly, NOTHING, refused],
    ];
    const isOver = await dialogue(participants, [
        options => [GLIDER, askedToFly, ...(npc.key === DALBUR ? [ALI, OF_ALI] : []), TRANSPORT, askedWhy, NOTHING, refused],
    ]);
    if (!isOver || !flies) {
        return;
    }
    if (npc.key === KLEMFOODLE && player.inventory.has(RUM)) {
        if (!(await dialogue(participants, TAKES_RUM))) {
            return;
        }
        takeItems(player, gameId(RUM), player.inventory.size);
        if (!(await dialogue(participants, [pilot => [Mood.neutral, `Hmm, my mistake, it must have been an optical illusion.`]]))) {
            return;
        }
    }
    opensGliderMap(player);
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'pilot' }];
    if (hasCrashed(npc)) {
        await dialogue(participants, isDone(player) ? OF_CRASH_TO_A_FRIEND : OF_CRASH);
        return;
    }
    if (isDone(player)) {
        await talksToFriend(player, npc);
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
    hooks: [
        { type: 'npc_interaction', npcs: PILOTS, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
        { type: 'button', widgetId: GLIDER_MAP, buttonIds: PLACE_BUTTONS, handler: picksPlace },
    ],
};
