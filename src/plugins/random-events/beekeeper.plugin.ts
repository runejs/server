import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { STANDARD_LOOK, leaveByTeleport } from '@plugins/buttons/magic-teleports.plugin';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent } from './core/events';
import { oneOf } from './core/rewards';
import { type Stay, awaited, roomEvent, stayIn, things } from './core/rooms';
import { farPlace } from './core/thrown';

/**
 * The beekeeper, who has one who picks flax put a hive together from its four parts, which turn until one is picked up and are moved by
 * arrows onto the board in the middle, in the order of the example. Built right, there is some flax for it; built wrong, the bees are
 * out, and the player flees them to some far water (Jagex's article, 2 November 2006).
 *
 * The field, his words and the ticks are recorded in OSRS (1875), where the parts are dragged; the window, with its arrows, its switch
 * and its example, is the cache's. What the player cries among the bees is the OSRS wiki's.
 *
 * UNVERIFIED (MR-75): how far an arrow moves a part, here from one column or board to the next; how much flax; and where one flees to,
 * which is one of the places the genie throws people to. A film of July 2006 to June 2007 would settle all three.
 */
const KEY = 'beekeeper';
const KEEPER = 'rs:bee_keeper';
const BEES = 'rs:bees';
const FLAX: { item: string; amount: number } = { item: 'rs:flax', amount: 20 };

const WINDOW = 420;
const BUILD = 3;
const ARROWS: Record<number, [dx: number, dy: number]> = { 1: [0, -1], 2: [0, 1], 4: [-1, 0], 5: [1, 0] };
/** The four parts from the lid down to the legs: what is clicked and turns, and what moves with it. */
const PARTS = [
    { model: 10, layer: 14 },
    { model: 11, layer: 17 },
    { model: 12, layer: 15 },
    { model: 13, layer: 16 },
];
/** How far right and down of the corner they are kept in the cache the columns and the four boards lie. The middle one is the hive's. */
const COLUMNS = [30, 187, 343];
const ROWS = [4, 56, 104, 156];
const HIVE = 1;
const TURNS = 5;

interface Hive {
    /** The column and the row of each part. */
    places: { column: number; row: number }[];
    picked: number | undefined;
}
const hives = new WeakMap<Stay, Hive>();

const shuffled = (count: number): number[] =>
    Array.from({ length: count }, (_, each) => ({ each, order: random() }))
        .sort((a, b) => a.order - b.order)
        .map(({ each }) => each);

/** The parts scattered on both sides of the board. */
export const scattered = (): Hive => ({
    places: shuffled(PARTS.length).map(place => ({ column: place % 2 === 0 ? 0 : COLUMNS.length - 1, row: place })),
    picked: undefined,
});

/** Whether every part is on the board, the lid on top and the legs below. */
export const isBuilt = ({ places }: Hive): boolean => places.every(({ column, row }, part) => column === HIVE && row === part);

const shows = (player: Player, { places, picked }: Hive, part: number): void => {
    const { outgoingPackets: client } = player;
    const { model, layer } = PARTS[part];
    const { column, row } = places[part];
    client.moveWidgetChild(WINDOW, layer, COLUMNS[column], ROWS[row]);
    client.turnWidgetModel(WINDOW, model, 0, part === picked ? 0 : TURNS);
};

const opensHive = (player: Player, hive: Hive): void => {
    player.interfaceState.openWidget(WINDOW, { slot: 'screen' });
    PARTS.forEach((_, part) => shows(player, hive, part));
};

const talks = (stay: Stay, tree: DialogueTree): Promise<boolean> => dialogue([stay.player, { npc: stay.host, key: 'keeper' }], tree);

const TASK = "All the parts of the beehive are jumbled up. You've got to put them in the correct order for building a hive.";

const built = awaited<boolean>();

const CRIES = ['Ooch!', 'Eek!', 'Beees!', 'Ow!'];
const SWARMS = 3;
const FLEES_TICKS = 8;

/** The bees are out. They sting, but take nothing. */
const flees = async (stay: Stay): Promise<void> => {
    const { player } = stay;
    const hold = player.lock.hold('cutscene');
    try {
        const { x, y } = player.position;
        for (let swarm = 0; swarm < SWARMS; swarm++) {
            const bees = await stay.adds(BEES, new Position(x + swarm - 1, y, 0), 'SOUTH');
            bees.follow(player);
        }
        player.playSound('rs:sound/swarm_appear');
        player.forceChat('Aaaaargh - BEES!');
        for (let tick = 1; tick <= FLEES_TICKS; tick++) {
            await stay.ticks(1);
            if (tick % 2 === 0) {
                player.playSound('rs:sound/swarm_attack');
                player.forceChat(oneOf(CRIES));
            }
        }
    } finally {
        hold.release();
    }
};

addRandomEvent(
    roomEvent({
        key: KEY,
        comesOf: ({ work }) => work === 'flax',
        taker: { npc: KEEPER, says: player => `I need your help, ${player.displayName}!` },
        lands: new Position(1925, 5043, 0),
        bounds: { x: 1920, y: 5036, w: 15, h: 16, level: 0 },
        cast: [{ npc: KEEPER, at: new Position(1924, 5043, 0), face: 'EAST' }],
        // OSRS, rsprox 1875 tick 12541
        backInSilence: true,
        // OSRS, rsprox 1875 ticks 12508 and 12510
        beginsAfter: 2,
        plays: async stay => {
            const { player } = stay;
            const hive = scattered();
            hives.set(stay, hive);
            void talks(stay, [
                keeper => [
                    Mood.sad,
                    `Ah, ${player.displayName}. I'm sorry to drag you away like this, but I need some help building a new hive for my bees.`,
                ],
                player => [Mood.quiz, 'What do you expect me to do?'],
                keeper => [Mood.neutral, TASK],
                player => [Mood.neutral, "Oh, very well. Let's take a look..."],
            ]).then(isHeard => isHeard && opensHive(player, hive));
            if (!(await built.next(stay))) {
                await flees(stay);
                stay.goesTo(farPlace());
                return () => undefined;
            }
            player.playSound('rs:sound/poh_build_wood');
            await stay.until(
                talks(stay, [
                    keeper => [Mood.happy, "That's perfect! I'll get some bees moved in immediately."],
                    keeper => [Mood.neutral, "Now, I'm sure I must have something to offer you for all your help..."],
                ]),
            );
            // His thanks are heard out, and a teleport of the player's own way sends them home (OSRS, rsprox 1875 ticks 12538 to 12541)
            await stay.until(leaveByTeleport(player, STANDARD_LOOK));
            return things({ itemId: gameId(FLAX.item), amount: FLAX.amount });
        },
    }),
);

const talksAgain: npcInteractionActionHandler = async ({ player }) => {
    const stay = stayIn(player, KEY);
    const hive = stay && hives.get(stay);
    if (!stay || !hive) {
        return;
    }
    let isReady = false;
    const goesOn = execute(() => (isReady = true));
    await talks(stay, [
        keeper => [Mood.quiz, 'Ready to try again?'],
        options => [
            "First remind me of what I'm doing.",
            [player => [Mood.quiz, "First remind me of what I'm doing."], keeper => [Mood.neutral, TASK], goesOn],
            'Yeah, let me get on with it.',
            [player => [Mood.neutral, 'Yeah, let me get on with it.'], goesOn],
        ],
    ]);
    if (isReady) {
        opensHive(player, hive);
    }
};

const usesWindow = ({ player, buttonId }: ButtonAction): void => {
    const stay = stayIn(player, KEY);
    const hive = stay && hives.get(stay);
    if (!hive || !player.interfaceState.widgetOpen('screen', WINDOW)) {
        return;
    }
    if (buttonId === BUILD) {
        player.interfaceState.closeAllSlots();
        built.does(player, KEY, isBuilt(hive));
        return;
    }
    const part = PARTS.findIndex(({ model }) => model === buttonId);
    if (part !== -1) {
        const last = hive.picked;
        hive.picked = part;
        // The last one picked up turns again
        [last, part].forEach(each => each !== undefined && shows(player, hive, each));
        return;
    }
    const arrow = ARROWS[buttonId];
    if (hive.picked === undefined || !arrow) {
        return;
    }
    const place = hive.places[hive.picked];
    place.column = Math.max(0, Math.min(COLUMNS.length - 1, place.column + arrow[0]));
    place.row = Math.max(0, Math.min(ROWS.length - 1, place.row + arrow[1]));
    shows(player, hive, hive.picked);
};

export default {
    pluginId: 'rs:random_event_beekeeper',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: KEEPER,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talksAgain,
        },
        {
            type: 'button',
            widgetId: WINDOW,
            buttonIds: [BUILD, ...Object.keys(ARROWS).map(Number), ...PARTS.map(({ model }) => model)],
            handler: usesWindow,
        },
    ],
} satisfies ContentPlugin;
