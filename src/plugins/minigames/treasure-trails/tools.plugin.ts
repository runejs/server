import { PASS } from '@engine/action/hook/action-hook';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { scrollOf } from './scrolls';

/**
 * Where the three things come from that coordinates are read with: the professor of the Observatory sends to Murphy for a sextant
 * and to Brother Kojo for a watch, and then has a chart, to whoever carries a scroll with coordinates (Lost City 377's
 * observatory_professor.rs2, murphy.rs2 and brother_kojo.rs2, and Jagex's manual, article 1989, 5 November 2006).
 *
 * UNVERIFIED (RT-1): "learn how to be a navigator" to Brother Kojo, where the script has "learn to be": both games' transcripts, so of
 * August 2007 or before.
 */
export const SEXTANT = 'rs:sextant';
export const WATCH = 'rs:watch';
export const CHART = 'rs:chart';
const PROFESSOR = 'rs:observatory_professor';
const MURPHY = 'rs:murphy';
const KOJO = 'rs:brother_kojo';

const PROGRESS = 'treasureTrailChart';
enum Told {
    nothing = 0,
    byProfessor = 1,
    hasSextant = 2,
    hasWatch = 3,
    hasChart = 4,
}

const told = (player: Player): Told => player.savedMetadata[PROGRESS] ?? Told.nothing;
const tell = (player: Player, now: Told): void => void (player.savedMetadata[PROGRESS] = now);

/** Whether a scroll in the pack has coordinates on it. */
const carriesCoordinates = (player: Player): boolean =>
    player.inventory.items.some(
        item => item && scrollOf(item.itemId)?.scroll.scroll === item.itemId && scrollOf(item.itemId)?.scroll.sextant,
    );

const owns = (player: Player, key: string): boolean => player.inventory.has(key) || player.bank.has(key);

export const hasTools = (player: Player): boolean => [SEXTANT, WATCH, CHART].every(key => player.inventory.has(key));

/** Hands it over, with its box; `low` is half the box's height, where Lost City draws it so. */
const handOver = (player: Player, key: string, text: string, low = false, now?: Told): DialogueTree => [
    execute(() => {
        giveOrDrop(player, { itemId: gameId(key), amount: 1 });
        if (now !== undefined) {
            tell(player, now);
        }
    }),
    item => [gameId(key), text, low ? { scale: 250, y: 16 } : { scale: 250 }],
];

const HOW: DialogueTree = [
    professor => [
        Mood.neutral,
        `Lots of clues have <col=800000>degrees</col> and <col=800000>minutes</col> written on them. These are coordinates of the place where the treasure is buried.`,
    ],
    professor => [
        Mood.neutral,
        `You have to walk to the correct spot, so that your coordinates are exactly the same as the values written on the clue scroll.`,
    ],
    professor => [
        Mood.neutral,
        `To do this, you must use a <col=800000>sextant</col>, a <col=800000>watch</col> and a <col=800000>chart</col> to find the coordinates of where you are.`,
    ],
];

const KNOW_THE_WAY = `Once you know the coordinates of your position, you know which way you have to walk to get to the treasure's coordinates!`;
const MURPHYS = `I think Murphy, the owner of the Fishing Trawler moored at Port Khazard, might be able to spare you a sextant. After that, the nearest clock tower is south of Ardougne - you could probably get a watch there.`;

const trailTalk = (player: Player): DialogueTree => {
    const remind: DialogueTree = [
        player => [Mood.neutral, `Can you remind me how to navigate?`],
        professor => [Mood.happy, `Certainly, it's not difficult.`],
        ...HOW,
        professor => [Mood.happy, KNOW_THE_WAY],
    ];
    switch (told(player)) {
        case Told.nothing:
            return [
                player => [Mood.quiz, `Can you teach me to solve treasure trail clues?`],
                professor => [
                    Mood.happy,
                    `Ah, I get asked about Treasure Trails all the time! Listen carefully and I shall tell you what I know.`,
                ],
                ...HOW,
                professor => [Mood.happy, KNOW_THE_WAY],
                player => [Mood.neutral, `Riiight. So, where do I get these items from?`],
                professor => [Mood.happy, MURPHYS],
                professor => [
                    Mood.happy,
                    `I've got plenty of charts myself; just come back here when you've got the sextant and watch, and I'll give you one and teach you how to use them.`,
                ],
                execute(() => tell(player, Told.byProfessor)),
                player => [Mood.confused, `Thanks, I'll see you later.`],
            ];
        case Told.byProfessor:
            return [
                professor => [Mood.happy, `Hello. Having any luck getting the sextant and watch?`],
                player => [Mood.sad, `No, I don't have either yet.`],
                professor => [Mood.neutral, MURPHYS],
                player => [Mood.happy, `Thanks, I'll get right onto it.`],
            ];
        case Told.hasSextant:
            return [
                professor => [Mood.happy, `Hello. Having any luck getting the sextant and watch?`],
                // UNVERIFIED (MF-103): this line and the next are Lost City's guess, it says so itself: no game has them any more
                player => [Mood.happy, `I've got the sextant!`],
                professor => [Mood.neutral, `The nearest clock tower is south of Ardougne - you could probably get a watch there.`],
                player => [Mood.happy, `Thanks, I'll get right onto it.`],
            ];
        case Told.hasWatch:
            return [
                player => [Mood.happy, `I've got the sextant and watch!`],
                professor => [Mood.happy, `Well done!`],
                professor => [
                    Mood.neutral,
                    `You use the sextant to measure the angle that the sun is currently at. You need the watch so that you know what the time is back here at the Observatory.`,
                ],
                professor => [
                    Mood.neutral,
                    `You then need this chart to work out your position. Your position is recorded in terms of latitude and longitude. Latitude is your position above the equator and longitude is your position relative to here.`,
                ],
                ...handOver(player, CHART, 'The professor has given you a navigation chart.', true, Told.hasChart),
                professor => [
                    Mood.neutral,
                    `So, if you have your sextant, watch and chart with you, then you can work out exactly where you are!`,
                ],
            ];
        default:
            return [
                professor => [Mood.happy, `Welcome back! How can I help you today?`],
                ...(owns(player, CHART)
                    ? remind
                    : ([
                          options => [
                              `I've lost my navigation chart.`,
                              [
                                  player => [Mood.sad, `I've lost my navigation chart.`],
                                  professor => [Mood.neutral, `That's not a problem, I've got lots of copies.`],
                                  ...handOver(player, CHART, 'The professor has given you a navigation chart.', true),
                              ],
                              `Can you remind me how to navigate?`,
                              remind,
                          ],
                      ] as DialogueTree)),
            ];
    }
};

const professor: npcInteractionActionHandler = ({ player, npc }) =>
    // UNVERIFIED (MF-102): that he comes straight to it. Lost City has it as one of the choices of his talk about his telescope, which
    // comes with the Observatory Quest
    carriesCoordinates(player) ? dialogue([player, { npc, key: 'professor' }], trailTalk(player)) : PASS;

const murphy: npcInteractionActionHandler = ({ player, npc }) => {
    if (!carriesCoordinates(player)) {
        return PASS;
    }
    if (told(player) === Told.byProfessor) {
        return dialogue(
            [player, { npc, key: 'murphy' }],
            [
                player => [Mood.happy, `Ahoy there!`],
                murphy => [Mood.happy, `Ahoy!`],
                player => [Mood.neutral, `I'm trying to learn how to be a navigator.`],
                murphy => [Mood.happy, `Well, you've come to the right place, m'hearty! What do you need to know?`],
                player => [Mood.neutral, `The professor said that I need to have a sextant. Do you know where I can get one?`],
                murphy => [Mood.neutral, `Hmm. I used to use a sextant when I was a young fella.`],
                player => [Mood.neutral, `Do you still have it?`],
                murphy => [Mood.neutral, `Aye.`],
                player => [Mood.neutral, `Could I have it?`],
                murphy => [Mood.neutral, `Aye.`],
                ...handOver(player, SEXTANT, 'Murphy has given you his old sextant.', false, Told.hasSextant),
                player => [Mood.confused, `Don't you still need it?`],
                murphy => [Mood.happy, `I can tell from the taste of the sea spray where I am, m'hearty!`],
                player => [Mood.happy, `Wow!`],
            ],
        );
    }
    if (told(player) >= Told.hasSextant && !owns(player, SEXTANT)) {
        return dialogue(
            [player, { npc, key: 'murphy' }],
            [
                player => [Mood.neutral, `I've lost that sextant you gave me.`],
                murphy => [Mood.happy, `You're in luck, matey! I found a sextant in my net the last time I went out!`],
                ...handOver(player, SEXTANT, 'Murphy has given you a sextant.'),
            ],
        );
    }
    return PASS;
};

const kojo: npcInteractionActionHandler = ({ player, npc }) => {
    if (!carriesCoordinates(player)) {
        return PASS;
    }
    if (told(player) === Told.hasSextant) {
        return dialogue(
            [player, { npc, key: 'kojo' }],
            [
                player => [Mood.happy, `Hello.`],
                kojo => [Mood.happy, `Hello, traveller, how can I help?`],
                player => [Mood.neutral, `I'm trying to learn how to be a navigator.`],
                kojo => [Mood.sad, `I don't know if I can help you there.`],
                player => [Mood.neutral, `The professor from the Observatory says that I need a watch.`],
                kojo => [
                    Mood.neutral,
                    `Ah, that I can help you with. I've been tinkering with this new idea of a watch and made a few. The problem is the villagers don't see the point as they have the Clock Tower!`,
                ],
                player => [Mood.neutral, `Can I have one?`],
                kojo => [Mood.happy, `You can have this one! It's the display model.`],
                ...handOver(player, WATCH, 'Brother Kojo has given you a watch.', true, Told.hasWatch),
            ],
        );
    }
    if (told(player) >= Told.hasWatch && !owns(player, WATCH)) {
        return dialogue(
            [player, { npc, key: 'kojo' }],
            [
                player => [Mood.neutral, `I've lost that watch you gave me.`],
                kojo => [Mood.happy, `No problem, I have loads of them!`],
                ...handOver(player, WATCH, 'Brother Kojo has given you a watch.'),
            ],
        );
    }
    return PASS;
};

const plugin: ContentPlugin = {
    pluginId: 'rs:treasure_trail_tools',
    hooks: [
        { type: 'npc_interaction', npcs: PROFESSOR, options: 'talk-to', walkTo: true, first: true, handler: professor },
        { type: 'npc_interaction', npcs: MURPHY, options: 'talk-to', walkTo: true, first: true, handler: murphy },
        { type: 'npc_interaction', npcs: KOJO, options: 'talk-to', walkTo: true, first: true, handler: kojo },
    ],
};

export default plugin;
