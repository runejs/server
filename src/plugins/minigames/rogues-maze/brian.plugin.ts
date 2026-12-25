import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { JEWEL, LOBBY, MAZE, beginRun, endRun, isInMaze, putOut, runOf } from './maze-run';
import { watch } from './maze-traps';

/**
 * Brian O'Richard and the way into his maze. He wants 50 in Agility and Thieving, and lets nobody in with anything but the jewel he
 * gives them, which brings them out again whenever they like (Jagex's Knowledge Base, article 1985). The words are the OSRS wiki's
 * Transcript:Brian O'Richard; OSRS has him hand the jewel over at the doorway only since 24 August 2017 (its Mystic jewel). Here he
 * gives it as they talk, as on film (3gz1D3Zgywc, 1 September 2006, 0:08: "Certainly, here's another jewel, good luck!").
 *
 * UNVERIFIED (CW-88): his line as he gives the first one, which is today's without "When you enter the maze", and his faces. A film or
 * a recording of the first talk, before 2017, would settle them.
 */
const BRIAN = 'rs:brian_o_richard';
const DOORWAY = 'rs:object/7256';
const WAY_IN = new Position(3056, 4992, 1);
const LEVEL = 50;
const LET_IN = 'letIntoRoguesMaze';

const giveJewel = (player: Player): void => {
    if (!player.inventory.has(gameId(JEWEL))) {
        player.giveItem(JEWEL);
    }
};

const THIS_PLACE: DialogueTree = [
    player => [Mood.quiz, 'What is this place?'],
    brian => [
        Mood.neutral,
        "Ah welcome to my humble home, well actually it belongs to mummsie but she's getting on a bit so I look after the place for her.",
    ],
];

const challenge = (player: Player): DialogueTree => {
    const lacking = (['thieving', 'agility'] as const).find(skill => player.skills[skill].levelForExp < LEVEL);
    if (lacking) {
        const name = lacking === 'thieving' ? 'Thieving' : 'Agility';
        return [
            player => [Mood.quiz, "Yes actually, what've you got?"],
            brian => [
                Mood.neutral,
                `Shame, I don't think I have anything for you. Train up your ${name} skill to at least ${LEVEL} and I might be able to help you out.`,
            ],
        ];
    }
    const accept: DialogueTree = [
        player => [Mood.happy, 'Ok that sounds good!'],
        execute(() => {
            player.savedMetadata[LET_IN] = true;
            giveJewel(player);
        }),
        brian => [
            Mood.neutral,
            "Great! Here, take this jewel - it'll allow you to get out of the maze at any time. However that's all you're allowed to take in with you, no cheating!",
        ],
        brian => [Mood.neutral, "Oh one last thing, if you happen to see my harmonica I'd really like to have it back."],
    ];
    const pass: DialogueTree = [player => [Mood.neutral, "Actually I think I'll pass thanks."]];
    return [
        player => [Mood.quiz, "Yes actually, what've you got?"],
        brian => [
            Mood.neutral,
            "Aha, I have the perfect thing for you! See if you can get to the centre of my maze, the further you get the greater the rewards. There's even some special prizes if you make it right to the end.",
        ],
        options => ['Ok that sounds good!', accept, 'What is this place?', THIS_PLACE, "Actually I think I'll pass thanks.", pass],
    ];
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'brian' }];
    if (player.savedMetadata[LET_IN]) {
        const held = player.inventory.has(gameId(JEWEL));
        await dialogue(participants, [
            brian => [Mood.neutral, 'Hi again, what can I do for you?'],
            options => [
                'I want to try the maze again!',
                [
                    player => [Mood.happy, 'I want to try the maze again!'],
                    execute(() => giveJewel(player)),
                    brian => [
                        Mood.neutral,
                        held ? "Great, well you've already got a jewel so away you go!" : "Certainly, here's another jewel, good luck!",
                    ],
                ],
                'What is this place?',
                THIS_PLACE,
                'Nothing thanks.',
                [player => [Mood.neutral, 'Nothing thanks.']],
            ],
        ]);
        return;
    }
    const answers = (): DialogueTree => [
        options => [
            "Yes actually, what've you got?",
            challenge(player),
            'What is this place?',
            [...THIS_PLACE, brian => [Mood.neutral, 'So are you interested in a challenge?'], ...offer],
            'No thanks.',
            [player => [Mood.neutral, 'No thanks.']],
        ],
    ];
    const offer: DialogueTree = [
        options => ["Yes actually, what've you got?", challenge(player), 'No thanks.', [player => [Mood.neutral, 'No thanks.']]],
    ];
    await dialogue(participants, [brian => [Mood.neutral, 'Hi there, looking for a challenge are you?'], ...answers()]);
};

const carriesOnlyTheJewel = (player: Player): boolean =>
    player.equipment.items.every(item => !item) && player.inventory.items.every(item => !item || item.itemId === gameId(JEWEL));

const enter: objectInteractionActionHandler = async ({ player }) => {
    const stop = (line: string) => dialogue([player, { npc: BRIAN, key: 'brian' }], [brian => [Mood.neutral, line]]);
    if (!player.savedMetadata[LET_IN]) {
        await stop(
            "And where do you think you're going? A little too eager I think. Come and talk to me before you go wandering around in there.",
        );
        return;
    }
    if (!carriesOnlyTheJewel(player)) {
        await stop("Tut tut tut, now you know you're not allowed to take anything except that jewel in with you.");
        return;
    }
    giveJewel(player);
    beginRun(player);
    player.teleport(WAY_IN.copy());
    void watch(player);
};

const activate: itemInteractionActionHandler = async ({ player }) => {
    const participants = [player, { npc: BRIAN, key: 'brian' }];
    if (!isInMaze(player)) {
        await dialogue(participants, [brian => [Mood.neutral, "You don't really need my help do you? You're not even in the maze yet!"]]);
        return;
    }
    let leaves = false;
    await dialogue(participants, [
        brian => [Mood.neutral, "Want to come out then? Giving up are you? You know there's no time limit here."],
        options => [
            "Yes I'd like to leave!",
            [
                player => [Mood.neutral, "Yes I'd like to leave!"],
                brian => [Mood.neutral, 'Right you are then, out you come.'],
                execute(() => (leaves = true)),
            ],
            "No I'm fine thanks.",
            [player => [Mood.neutral, "No I'm fine thanks."]],
        ],
    ]);
    if (leaves) {
        await putOut(player);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:rogues_maze_brian',
    hooks: [
        { type: 'npc_interaction', npcs: BRIAN, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talk },
        { type: 'object_interaction', objectIds: DOORWAY, options: 'open', walkTo: true, handler: enter },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: JEWEL, options: 'activate', handler: activate },
        // "This is a 'Safe' minigame. If you die during this minigame, you will return to the start" (article 1985)
        {
            type: 'player_death_rules',
            handler: ({ player, rules }) => {
                if (isInMaze(player)) {
                    rules.dropItems = false;
                    rules.respawnAt = LOBBY.copy();
                }
            },
        },
        // By a spell, or in death: whatever way they went, the run is over and nothing of the maze goes with them
        {
            type: 'area_leave',
            areas: MAZE,
            handler: ({ player, to }) => {
                if (!MAZE.some(({ x, y, w, h }) => to.x >= x && to.x < x + w && to.y >= y && to.y < y + h)) {
                    endRun(player);
                }
            },
        },
        {
            type: 'player_init',
            handler: ({ player }) => {
                if (runOf(player) && !isInMaze(player)) {
                    endRun(player);
                }
                void watch(player);
            },
        },
    ],
};

export default plugin;
