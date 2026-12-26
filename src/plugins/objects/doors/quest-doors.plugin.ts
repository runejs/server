import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { CacheRef } from '@engine/config/cache-refs';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import { Position } from '@engine/world/position';
import { achiettiesTalk } from '@plugins/npcs/talk/members-folk.plugin';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { type DoubleDoorLeaves, onDoorAxis, walkThroughDoor, walkThroughDoubleDoor } from './walk-through-door';

/**
 * Doors a quest opens, as they are to whoever has not begun it: shut, with the game's own words for it, and open to one who is inside. The
 * words are Lost City 377's, unless it says otherwise beside them. A quest that is built lets its own player through with a hook on the
 * door's tile (`at`), or takes its door out of here.
 */
interface QuestDoor {
    objects: number[];
    /** What is clicked, when that is not Open. */
    option?: string;
    /** What happens to one who may not pass: a line, or a talk. */
    refuses: string | ((action: ObjectInteractionAction) => unknown);
    /**
     * From where it opens all the same: the `door`'s own tile, or `beyond` it. The open leaf and the sound. A door without it opens to nobody.
     */
    opens?: { from: 'door' | 'beyond'; leaf: number | DoubleDoorLeaves; sound?: CacheRef };
}

const LOCKED = 'rs:sound/locked';
const GRATE = 'rs:sound/grate_open';
/** A piece of wall that turns. */
const WALL_TURNS = 'rs:sound/coffin_open';
const KNOCK = 'rs:sound/knock_knock';
const NICE_DOOR = 'rs:sound/nicedoor_open';

const says =
    (tree: DialogueTree) =>
    ({ player }: ObjectInteractionAction) =>
        dialogue([player], tree);

/** Somebody by the door speaks up; without them there, `otherwise` is all there is. */
const answers = async (player: Player, keys: string[], within: number, tree: DialogueTree, otherwise?: string): Promise<void> => {
    const npc = keys.map(key => npcNear(player, key, within)).find(Boolean);
    if (npc) {
        await dialogue([player, { npc, key: 'npc' }], tree);
    } else if (otherwise) {
        player.sendMessage(otherwise);
    }
};

/** p_delay(3), between the two lines of the mourners' gate. */
const MOURNERS_GATE_TICKS = 4;
const STUMBLE_BACK = 846;
const [TERROR_FROM, TERROR_TO] = [30, 56];
const NORTH = 0;

/** The gate to Lucien's guardian: whoever comes without his pendant is thrown back a step. */
const terror = ({ player }: ObjectInteractionAction): void => {
    const { x, y, level } = player.position;
    player.sendMessage('As you reach to open the door a great terror overcomes you!');
    player.playAnimation({ id: STUMBLE_BACK, delay: TERROR_FROM });
    player.exactMove(new Position(x, y - 1, level), TERROR_TO, NORTH, false, TERROR_FROM);
};

const QUEST_DOORS: QuestDoor[] = [
    // The Witch's House. The key lies under the potted plant beside the door, and comes with the quest
    { objects: [2861], refuses: 'The door is locked.', opens: { from: 'beyond', leaf: 1532 } },
    // Dwarf Cannon: Nulodion's
    { objects: [3], refuses: 'The door is locked.' },
    // Death Plateau: the castle's equipment room, Harold's bedroom in the inn, and Tenzing's hut
    { objects: [3743], refuses: 'The door is locked.' },
    {
        objects: [3747],
        refuses: says([player => [Mood.neutral, `I'd better not go into someone's bedroom without a reason!`]]),
        opens: { from: 'beyond', leaf: 1535, sound: NICE_DOOR },
    },
    {
        objects: [3745],
        refuses: async ({ player }) => {
            player.playSound(KNOCK);
            if (await dialogue([player], [text => `You knock on the door.`])) {
                await answers(player, ['rs:tenzing'], 5, [npc => [Mood.angry, `No milk today! Thank you!`]]);
            }
        },
        opens: { from: 'door', leaf: 1532 },
    },
    {
        objects: [3746],
        refuses: ({ player }) =>
            answers(player, ['rs:tenzing'], 5, [npc => [Mood.angry, `Where do you think you're going? This is private property!`]]),
        opens: { from: 'beyond', leaf: 1532 },
    },
    // Biohazard: Guidor's bedroom in Varrock, and the mourners' upstairs in West Ardougne
    {
        objects: [2032],
        refuses: says([player => [Mood.neutral, `That's someone's bedroom. I'm not going in there without a reason.`]]),
        opens: { from: 'beyond', leaf: 2033 },
    },
    {
        objects: [2058, 2060],
        refuses: async ({ player }) => {
            player.sendMessage('The gate is locked.');
            await player.delayManager.applyDelay(MOURNERS_GATE_TICKS);
            player.sendMessage('You need a key.');
        },
        opens: { from: 'beyond', leaf: { left: 2058, right: 2060, leftOpen: 2059, rightOpen: 2061 }, sound: GRATE },
    },
    // Plague City: the house in East Ardougne where Elena is afterwards
    { objects: [2054], refuses: 'The door is locked.' },
    // ...and her cell under West Ardougne. She is not in it before the quest is built, and calls to nobody
    { objects: [2526], refuses: says([text => `The door is locked.`]), opens: { from: 'beyond', leaf: 2527 } },
    // Clock Tower: the rats' cage
    { objects: [37], refuses: `The door doesn't seem to open from here...`, opens: { from: 'door', leaf: 1541, sound: GRATE } },
    // Elemental Workshop I
    {
        objects: [3390, 3391],
        refuses: ({ player }) => {
            player.playSound(LOCKED);
            player.sendMessage('You see a small hole in the wall but no way to open it.');
        },
        opens: { from: 'beyond', leaf: { left: 3391, right: 3390, leftOpen: 3393, rightOpen: 3392 }, sound: WALL_TURNS },
    },
    // Family Crest: the doors of the mine that its levers open
    { objects: [2427, 2429, 2430, 2431], refuses: 'This door is locked.' },
    // Heroes' Quest: the guild, the Black Arm's house in Brimhaven, Scarface Pete's mansion and the kitchen beside it
    {
        objects: [2624, 2625],
        refuses: ({ player }) => answers(player, ['rs:achietties'], 10, achiettiesTalk(player), 'The door is locked.'),
    },
    {
        objects: [2626],
        refuses: ({ player }) =>
            answers(player, ['rs:grubor'], 10, [
                npc => [Mood.quiz, `Yes? What do you want?`],
                options => [
                    `Would you like your hedges trimming?`,
                    [
                        player => [Mood.quiz, `Would you like your hedges trimming?`],
                        npc => [Mood.confused, `Eh? Don't be daft! We don't even HAVE any hedges!`],
                    ],
                    `I want to come in.`,
                    [player => [Mood.angry, `I want to come in.`], npc => [Mood.neutral, `No, go away.`]],
                    `Do you want to trade?`,
                    [player => [Mood.quiz, `Do you want to trade?`], npc => [Mood.neutral, `No, I'm busy.`]],
                ],
            ]),
    },
    {
        objects: [2627],
        refuses: ({ player }) => answers(player, ['rs:garv'], 7, [npc => [Mood.angry, `Oi! Where do you think you're going pal?`]]),
    },
    { objects: [2628], refuses: 'This door seems to be locked...' },
    // Temple of Ikov: the house by McGrubor's Wood, Lucien's in Varrock, and the two gates of the dungeon
    {
        objects: [99],
        refuses: ({ player }) => {
            player.sendMessage('The door is locked.');
            player.playSound(LOCKED);
        },
    },
    { objects: [102], refuses: `The door won't open. No one seems to be in.` },
    {
        objects: [94, 95],
        refuses: terror,
        opens: { from: 'door', leaf: { left: 94, right: 95, leftOpen: 1562, rightOpen: 1563 }, sound: GRATE },
    },
    {
        objects: [89, 90],
        refuses: says([text => `The door won't open!`]),
        opens: { from: 'beyond', leaf: { left: 89, right: 90, leftOpen: 1562, rightOpen: 1563 }, sound: GRATE },
    },
    // The Grand Tree: the trapdoor among its roots
    { objects: [2446], refuses: `The trapdoor won't open!` },
    // Tree Gnome Village: General Khazard's stronghold, whose wall the ballista has not struck
    { objects: [2184], refuses: 'The door is locked from the inside.', opens: { from: 'beyond', leaf: 1532 } },
    {
        objects: [2185],
        option: 'climb-over',
        refuses: ({ player, object }) =>
            player.sendMessage(
                player.position.y > object.y
                    ? `You can't get over the wall from this side.`
                    : 'The wall is damaged, but not enough to climb.',
            ),
    },
    // Tribal Totem: Lord Handelmort's mansion
    { objects: [2706], refuses: 'This door is securely locked.', opens: { from: 'beyond', leaf: 1532 } },
    // Waterfall Quest: Golrie, who has locked himself in
    {
        objects: [1991],
        refuses: ({ player }) =>
            answers(
                player,
                ['rs:golrie', 'rs:golrie:1682'],
                5,
                [npc => [Mood.neutral, `What are you doing down here? Leave before you get yourself into trouble.`]],
                'The gate is locked.',
            ),
        opens: { from: 'beyond', leaf: 1541 },
    },
    // Fishing Contest: Hemenster's gate, and Morris who keeps it (OSRS recordings 1441 t33538 and 1694 t1453: his first words, five ticks
    // after a click from some way off). His last line to one without a pass is OSRS's (Transcript:Morris, rev 15030314)
    {
        objects: [47, 48],
        refuses: ({ player }) =>
            dialogue(
                [player, { npc: 'rs:morris', key: 'npc' }],
                [
                    npc => [Mood.neutral, `Competition pass please.`],
                    options => [
                        `I don't have one of them.`,
                        [player => [Mood.sad, `I don't have one of them.`], npc => [Mood.neutral, `Oh well. I can't let you past then.`]],
                        `What do I need that for?`,
                        [
                            player => [Mood.confused, `What do I need that for?`],
                            npc => [
                                Mood.neutral,
                                `This is the entrance to the Hemenster fishing competition. It's a high class competition. Invitation only.`,
                            ],
                        ],
                    ],
                ],
            ),
    },
    // Sheep Herder: the enclosure by the plague city's wall
    { objects: [166, 167], refuses: says([text => `This is a restricted area.\nYou cannot enter without protective clothing.`]) },
    // The Tourist Trap: the mining camp
    { objects: [2673, 2674], refuses: 'This gate needs a key in order to be opened.' },
    // Creature of Fenkenstrain: the gardener's shed and the way up to the lightning conductor (the OSRS wiki's Transcript:Creature of
    // Fenkenstrain, rev 15407230)
    { objects: [5174], refuses: 'The door is locked.' },
    { objects: [5172], refuses: 'The door to the lightning conductor is locked.' },
    // In Aid of the Myreque: Burgh de Rott (its transcript, rev 15430810). What Florin shouts and throws from behind it comes with the quest
    { objects: [12816, 12817], refuses: says([text => `The gate has been locked. Clearly the townspeople don't want visitors.`]) },
];

const tryDoor = async (action: ObjectInteractionAction, { refuses, opens }: QuestDoor): Promise<void> => {
    const { player, object } = action;
    const onItsTile = onDoorAxis(player, object);
    if (opens && (opens.from === 'door') === onItsTile) {
        const { leaf, sound = soundIds.openDoor } = opens;
        await (typeof leaf === 'number'
            ? walkThroughDoor(player, object, leaf, onItsTile, { sound })
            : walkThroughDoubleDoor(player, object, leaf, onItsTile, sound));
    } else if (typeof refuses === 'string') {
        player.sendMessage(refuses);
    } else {
        await refuses(action);
    }
};

const hookOf = (door: QuestDoor): PluginHook => ({
    type: 'object_interaction',
    objectIds: door.objects,
    options: door.option ?? 'open',
    walkTo: true,
    handler: (action: ObjectInteractionAction) => tryDoor(action, door),
});

/** Walls that turn for anybody: one under the zoo of Ardougne and one in the dungeon of Ikov, and the odd looking one under Edgeville. */
const TURNING_WALL = { closed: 1586, open: 1588 };
const ODD_WALL: DoubleDoorLeaves = { left: 3211, right: 3209, leftOpen: 3212, rightOpen: 3210 };

export default {
    pluginId: 'rs:quest_doors',
    hooks: [
        ...QUEST_DOORS.map(hookOf),
        {
            type: 'object_interaction',
            objectIds: [TURNING_WALL.closed],
            options: 'push',
            walkTo: true,
            handler: ({ player, object }: ObjectInteractionAction) =>
                walkThroughDoor(player, object, TURNING_WALL.open, onDoorAxis(player, object), { sound: WALL_TURNS }),
        },
        {
            type: 'object_interaction',
            objectIds: [ODD_WALL.left, ODD_WALL.right],
            options: 'push',
            walkTo: true,
            handler: ({ player, object }: ObjectInteractionAction) =>
                walkThroughDoubleDoor(player, object, ODD_WALL, onDoorAxis(player, object), WALL_TURNS),
        },
    ],
} satisfies ContentPlugin;
