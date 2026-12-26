import { widgets } from '@engine/config/config-handler';
import { AXE_ITEM } from '../woodcutting.constants';

/**
 * Canoes on the River Lum, as released on 7 March 2006: fell a canoe station, shape a canoe suited to your level,
 * float it, and paddle to another station, or in a waka on into the Wilderness.
 *
 * Each station is one map object whose look depends on a varbit the server sets per player, so a station can be
 * a standing tree to one player and a shaped canoe to another. Ids and positions are read from the cache. What happens,
 * and when, is ten recorded trips': OSRS cap1723 (Lumbridge to Edgeville) and cap4005 (plans/server/review/woodcutting.md,
 * CN-1 to CN-9).
 */

const shapeWidget = widgets.canoe.shape;
const destinationWidget = widgets.canoe.destination;

type Tile = { x: number; y: number };

export interface CanoeStation {
    name: string;
    /** How the arrival line names it. */
    arrivalName: string;
    /** The map object at the station; its varbit chooses which stage the client draws. */
    objectId: number;
    varbit: number;
    at: Tile;
    /** Where a canoe arriving here leaves the player: OSRS's landings (the Shortest Path data; Edgeville's is recorded). */
    lands: Tile;
    /** Where the canoe is seen to sink, and how it lies, where a recording shows it. */
    sinks?: Tile & { orientation: number };
    /** Children of the destination widget that mean "travel here". */
    travelButtons: readonly number[];
    /** On the map: the station with its Travel option, and the "You are here" that stands in its place. */
    layer: number;
    youAreHere: number;
}

export interface CanoeType {
    name: string;
    level: number;
    experience: number;
    /** How many stations along the river it can reach; the waka's reach includes the Wilderness pond. */
    reach: number;
    /** Children of the shaping widget the client sends for this canoe: the button on its lit picture, then the "Ok" on its dim one. */
    shapeButtons: readonly number[];
    /**
     * The shaping widget draws each canoe twice: a dim layer shown by default and a lit, clickable layer hidden
     * by default. The server reveals the lit one for every canoe the player can make. The log has no dim layer.
     */
    litLayer: number;
    dimLayer: number | null;
    /** Varbit values that draw this canoe on the station: shaped, rolling into the water, and lying in it. */
    floatStage: number;
    rollStage: number;
    paddleStage: number;
}

/** Varbit values for the stages every canoe shares. */
export const STAGE = { STANDING: 0, FALLEN: 9, SHAPE: 10 } as const;

export const SHAPE_WIDGET: number = shapeWidget.widgetId;
export const DESTINATION_WIDGET: number = destinationWidget.widgetId;

/** Where the player stands to a station: to fell it, and to shape, push and board the canoe. The same for all four. */
export const FELL_FROM: Tile = { x: 2, y: 0 };
export const BOARD_FROM: Tile = { x: 2, y: 2 };

/**
 * In river order, south to north. A canoe's reach is counted in steps along this list.
 */
export const CANOE_STATIONS: readonly CanoeStation[] = [
    {
        name: 'Lumbridge',
        arrivalName: 'Lumbridge',
        objectId: 12163,
        varbit: 1839,
        at: { x: 3241, y: 3235 },
        lands: { x: 3240, y: 3242 },
        travelButtons: destinationWidget.travel.lumbridge,
        ...destinationWidget.stations.lumbridge,
    },
    {
        name: "the Champions' Guild",
        arrivalName: "the Champions' Guild",
        objectId: 12164,
        varbit: 1840,
        at: { x: 3200, y: 3341 },
        lands: { x: 3199, y: 3344 },
        travelButtons: destinationWidget.travel.championsGuild,
        ...destinationWidget.stations.championsGuild,
    },
    {
        name: 'Barbarian Village',
        arrivalName: 'the Barbarian Village',
        objectId: 12165,
        varbit: 1841,
        at: { x: 3110, y: 3409 },
        lands: { x: 3109, y: 3415 },
        // Read off a video of March 2007 (l3pv7PYFCrk): just off the bank, level with the player, lying east to west
        sinks: { x: 3106, y: 3415, orientation: 0 },
        travelButtons: destinationWidget.travel.barbarianVillage,
        ...destinationWidget.stations.barbarianVillage,
    },
    {
        name: 'Edgeville',
        arrivalName: 'Edgeville',
        objectId: 12166,
        varbit: 1842,
        at: { x: 3130, y: 3508 },
        lands: { x: 3128, y: 3503 },
        sinks: { x: 3127, y: 3504, orientation: 1 },
        travelButtons: destinationWidget.travel.edgeville,
        ...destinationWidget.stations.edgeville,
    },
];

/** The pond in level 35 Wilderness: one way, waka only, no station to come back from. */
export const WILDERNESS_POND = {
    lands: { x: 3141, y: 3796 },
    travelButtons: destinationWidget.travel.wilderness as readonly number[],
    layer: destinationWidget.wildernessLayer,
};

/** Index of the Wilderness pond when counting reach along the river. */
export const WILDERNESS_INDEX = CANOE_STATIONS.length;

const SINKS = 'Your canoe sinks into the water after the hard journey.';

/** What the player is told on landing: the recorded lines, and a video's of April 2007 for the Wilderness (7nkqivu7CmY). */
export const arrivalLines = (to: number): string[] =>
    to === WILDERNESS_INDEX
        ? ['You arrive in the wilderness. There are no trees suitable to make a canoe.', `${SINKS} Looks like you're walking back.`]
        : [`You arrive at ${CANOE_STATIONS[to].arrivalName}.`, SINKS];

const layersOf = (entry: { litLayer: number; dimLayer: number | null; buttons: number[] }) => ({
    shapeButtons: entry.buttons as readonly number[],
    litLayer: entry.litLayer,
    dimLayer: entry.dimLayer,
});

const shaping = shapeWidget.canoes;
/** The stages of the first canoe, a log; each better one is a stage further on. */
const stages = (type: number) => ({ floatStage: 1 + type, rollStage: 5 + type, paddleStage: 11 + type });

export const CANOE_TYPES: readonly CanoeType[] = [
    { name: 'log', level: 12, experience: 30, reach: 1, ...layersOf(shaping.log), ...stages(0) },
    { name: 'dugout', level: 27, experience: 60, reach: 2, ...layersOf(shaping.dugout), ...stages(1) },
    { name: 'stable dugout', level: 42, experience: 90, reach: 3, ...layersOf(shaping.stableDugout), ...stages(2) },
    { name: 'waka', level: 57, experience: 150, reach: WILDERNESS_INDEX, ...layersOf(shaping.waka), ...stages(3) },
];

/** human_canoeing_carve_*, and the odds out of 256 at levels 1 and 99 that a carving is done (Jagex's; OSRS wiki, Canoe). */
export const CARVING: Record<number, { animation: number; low: number; high: number }> = {
    [AXE_ITEM.bronze]: { animation: 3291, low: 32, high: 100 },
    [AXE_ITEM.iron]: { animation: 3290, low: 48, high: 150 },
    [AXE_ITEM.steel]: { animation: 3289, low: 64, high: 200 },
    [AXE_ITEM.black]: { animation: 3288, low: 72, high: 225 },
    [AXE_ITEM.mithril]: { animation: 3287, low: 80, high: 250 },
    [AXE_ITEM.adamant]: { animation: 3286, low: 96, high: 300 },
    [AXE_ITEM.rune]: { animation: 3285, low: 112, high: 350 },
    [AXE_ITEM.dragon]: { animation: 3292, low: 112, high: 350 },
};

/** canoeing_pushing_into_water, canoeing_rowing (which loops), canoeing_station_animations. */
export const Seq = { PUSH: 3301, PADDLE: 3302, STATION: 3304 };
/** canoe_paddle_loop, build_canoe, canoe_roll, canoe_sink. */
export const CanoeSound = { PADDLE: 2728, BUILD: 2729, ROLL: 2731, SINK: 2732 };
/**
 * UNVERIFIED (MT-81): how often the carving was heard, and when in its movement. build_canoe is a chop and, half a second on, the axe
 * pulled free; OSRS hangs that pair on the movement itself, whose recordings are therefore silent. Its chop falls here where OSRS's
 * does, once each time the movement begins. A film of 2005-07 with its sound would settle it.
 */
export const BUILD_SOUND_DELAY = 39;
export const PADDLE_SOUND_PLAYS = 16;
export const SINKING_CANOE = 12162;

export const Ticks = {
    /** From reaching the station to the swing, and from the swing to the fall. */
    BEFORE_SWING: 3,
    FALL: 1,
    /** From starting to carve to the roll, and from a failed roll to starting again. */
    CARVE: 4,
    CARVE_AGAIN: 2,
    /** From the push until the canoe lies in the water. */
    ROLL: 2,
    /** From choosing where to go to being on the water, and from there to the landing: down the river, or through the cave. */
    SET_OFF: 2,
    RIDE: 26,
    CAVE_RIDE: 14,
    /** Before the landing the view starts to darken. */
    DARKEN: 3,
    SINK: 3,
} as const;

/** A piece of scenery on the ride: where and when it comes into view, and how many tiles it goes, one a tick. */
export interface Scenery {
    npc: number;
    from: Tile;
    enters: number;
    steps: number;
    leaves: number;
}

export interface Ride {
    /** Where the player sits, in the boat (map object 12167, drawn as their own canoe through varbit 1843). */
    seat: Tile;
    /** Ticks from the first sight of the water to the landing. */
    ticks: number;
    scenery: readonly Scenery[];
}

/** Seven pieces in every recorded ride down the river, the same to the tick: two kinds of trees and two of bullrushes, on the far bank. */
const course = (seat: Tile, ticks: number, npcs: { trees: [number, number]; rushes: readonly number[] }): Ride => {
    const at = (dx: number, dy: number): Tile => ({ x: seat.x + dx, y: seat.y + dy });
    const [first, second] = npcs.trees;
    const scenery: Scenery[] = [
        { npc: second, from: at(4, -12), enters: 1, steps: 20, leaves: ticks },
        { npc: first, from: at(5, 1), enters: 1, steps: 6, leaves: 8 },
        { npc: first, from: at(4, -15), enters: 8, steps: 17, leaves: ticks },
    ];
    npcs.rushes.forEach((npc, i) => {
        scenery.push(
            { npc, from: at(3 - i, 1), enters: 1, steps: 6, leaves: 8 },
            { npc, from: at(3 - i, -14 + 4 * i), enters: 11, steps: 14, leaves: ticks },
        );
    });
    return { seat, ticks, scenery };
};

export const RIDE_VARBIT = 1843;
export const RIVER = course({ x: 1817, y: 4515 }, Ticks.RIDE, { trees: [3332, 3333], rushes: [3335, 3336] });
// UNVERIFIED (MF-57): the course. No recording goes into the Wilderness: the cave, its boat and these three are in the cache, and
// they pass as the river's do. The time is a video's of April 2007 (7nkqivu7CmY), about 10 ticks before it darkens and 14 in
// all. A recording of the trip would settle it.
export const CAVE = course({ x: 1845, y: 4492 }, Ticks.CAVE_RIDE, { trees: [3337, 3338], rushes: [3339] });

/** The camera stands five tiles west of the boat, low over the water, and looks at it. */
export const CAMERA = { dx: -5, height: 255 };

/** The level needed to fell a canoe station at all. */
export const CANOE_LEVEL = CANOE_TYPES[0].level;

export const stationFor = (objectId: number): CanoeStation | undefined => CANOE_STATIONS.find(station => station.objectId === objectId);

export const stationIndex = (station: CanoeStation): number => CANOE_STATIONS.indexOf(station);

export const canoeTypeForShapeButton = (button: number): CanoeType | undefined =>
    CANOE_TYPES.find(type => type.shapeButtons.includes(button));

export const canoeTypeForStage = (stage: number): CanoeType | undefined =>
    CANOE_TYPES.find(type => [type.floatStage, type.rollStage, type.paddleStage].includes(stage));

/**
 * The destination a travel button means, as an index along the river: a station's index, or the Wilderness pond.
 */
export const destinationForTravelButton = (button: number): number | undefined => {
    const station = CANOE_STATIONS.findIndex(candidate => candidate.travelButtons.includes(button));
    if (station !== -1) {
        return station;
    }
    return WILDERNESS_POND.travelButtons.includes(button) ? WILDERNESS_INDEX : undefined;
};

/**
 * Whether a canoe can reach `to` from `from`: within its reach along the river, and only a waka may go on to the
 * Wilderness (RuneScape wiki, January 2008). Paddling to where you already are is not a journey.
 */
export const canReach = (type: CanoeType, from: number, to: number): boolean => {
    if (to === from) {
        return false;
    }
    if (to === WILDERNESS_INDEX) {
        return type.reach >= WILDERNESS_INDEX;
    }
    return Math.abs(to - from) <= type.reach;
};
