import { widgets } from '@engine/config/config-handler';

/**
 * Canoes on the River Lum, as released in March 2006: fell a canoe station, shape a canoe suited to your level,
 * float it, and paddle to another station, or in a waka on into the Wilderness.
 *
 * Each station is one map object whose look depends on a varbit the server sets per player, so a station can be
 * a standing tree to one player and a shaped canoe to another. Ids and positions are read from the cache; the
 * interfaces and their children are named in `data/config/widgets.json` under `canoe`, found by opening them in
 * the client and reading which children are clickable.
 */

const shapeWidget = widgets.canoe.shape;
const destinationWidget = widgets.canoe.destination;

export interface CanoeStation {
    name: string;
    /** The map object at the station; its varbit chooses which stage the client draws. */
    objectId: number;
    varbit: number;
    at: { x: number; y: number };
    /** Where a canoe arriving here is left, on the bank beside the station. */
    arrive: { x: number; y: number };
    /** Children of the destination widget that mean "travel here". */
    travelButtons: readonly number[];
}

export interface CanoeType {
    name: string;
    level: number;
    experience: number;
    /** How many stations along the river it can reach; the waka's reach includes the Wilderness pond. */
    reach: number;
    /** Children of the shaping widget that mean "make this": the lit layer first, then its inner button. */
    shapeButtons: readonly number[];
    /**
     * The shaping widget draws each canoe twice: a dim layer shown by default and a lit, clickable layer hidden
     * by default. The server reveals the lit one for every canoe the player can make. The log has no dim layer.
     */
    litLayer: number;
    dimLayer: number | null;
    /** Varbit values that draw this canoe on the station, shaped and afloat. */
    floatStage: number;
    paddleStage: number;
}

/** Varbit values for the stages every canoe shares. */
export const STAGE = { STANDING: 0, FALLEN: 9, SHAPE: 10 } as const;

export const SHAPE_WIDGET: number = shapeWidget.widgetId;
export const DESTINATION_WIDGET: number = destinationWidget.widgetId;

/**
 * In river order, south to north. A canoe's reach is counted in steps along this list.
 */
export const CANOE_STATIONS: readonly CanoeStation[] = [
    {
        name: 'Lumbridge',
        objectId: 12163,
        varbit: 1839,
        at: { x: 3241, y: 3235 },
        arrive: { x: 3243, y: 3237 },
        travelButtons: destinationWidget.travel.lumbridge,
    },
    {
        name: "the Champions' Guild",
        objectId: 12164,
        varbit: 1840,
        at: { x: 3200, y: 3341 },
        arrive: { x: 3202, y: 3343 },
        travelButtons: destinationWidget.travel.championsGuild,
    },
    {
        name: 'Barbarian Village',
        objectId: 12165,
        varbit: 1841,
        at: { x: 3110, y: 3409 },
        arrive: { x: 3112, y: 3411 },
        travelButtons: destinationWidget.travel.barbarianVillage,
    },
    {
        name: 'Edgeville',
        objectId: 12166,
        varbit: 1842,
        at: { x: 3130, y: 3508 },
        arrive: { x: 3132, y: 3510 },
        travelButtons: destinationWidget.travel.edgeville,
    },
];

/**
 * The pond in the Wilderness: one way, waka only, no station to come back from. The landing is beside the pond
 * in level-35 Wilderness, placed from the 2006 map rather than read from the cache.
 */
export const WILDERNESS_POND = {
    name: 'the Wilderness',
    arrive: { x: 3141, y: 3796 },
    travelButtons: destinationWidget.travel.wilderness as readonly number[],
};

/** Index of the Wilderness pond when counting reach along the river. */
export const WILDERNESS_INDEX = CANOE_STATIONS.length;

const layersOf = (entry: { litLayer: number; dimLayer: number | null; buttons: number[] }) => ({
    shapeButtons: entry.buttons as readonly number[],
    litLayer: entry.litLayer,
    dimLayer: entry.dimLayer,
});

const shaping = shapeWidget.canoes;

export const CANOE_TYPES: readonly CanoeType[] = [
    { name: 'log', level: 12, experience: 30, reach: 1, ...layersOf(shaping.log), floatStage: 1, paddleStage: 5 },
    { name: 'dugout', level: 27, experience: 60, reach: 2, ...layersOf(shaping.dugout), floatStage: 2, paddleStage: 6 },
    { name: 'stable dugout', level: 42, experience: 90, reach: 3, ...layersOf(shaping.stableDugout), floatStage: 3, paddleStage: 7 },
    { name: 'waka', level: 57, experience: 150, reach: WILDERNESS_INDEX, ...layersOf(shaping.waka), floatStage: 4, paddleStage: 8 },
];

/** The player's animations: pushing the canoe into the water, and sitting in it paddling. */
export const PUSH_ANIMATION = 3301;
export const PUSH_TICKS = 2;
export const PADDLE_ANIMATION = 3302;
/** The paddling loop is 3.4 ticks long; re-sending it every three keeps it going without a visible restart. */
export const PADDLE_LOOP_TICKS = 3;
export const PADDLE_TICKS = 12;

/**
 * The ride. The player sits in a boat on one of two hidden channels and the scenery drifts past them: banks
 * with bullrushes for a trip between stations, a cave for the one into the Wilderness. The boat is map object
 * 12167, drawn as the player's own canoe through varbit 1843. Scenery NPCs have no walk animation and the
 * channel banks are not walkable, so they glide by being placed a tile further along each tick.
 */
export const RIDE = {
    river: { boat: { x: 1817, y: 4514 }, scenery: [3335, 3336] as readonly number[] },
    cave: { boat: { x: 1845, y: 4491 }, scenery: [3337, 3338, 3339] as readonly number[] },
    canoeVarbit: 1843,
    /** How far ahead of the boat the scenery starts, and how far behind it is let go. */
    sceneryAhead: 7,
    sceneryBehind: -5,
    /** Banks either side of the channel, relative to the boat. */
    bankOffsets: [-3, 3] as readonly number[],
} as const;

/** The level needed to fell a canoe station at all. */
export const CANOE_LEVEL = CANOE_TYPES[0].level;

export const stationFor = (objectId: number): CanoeStation | undefined => CANOE_STATIONS.find(station => station.objectId === objectId);

export const stationIndex = (station: CanoeStation): number => CANOE_STATIONS.indexOf(station);

export const canoeTypeForShapeButton = (button: number): CanoeType | undefined =>
    CANOE_TYPES.find(type => type.shapeButtons.includes(button));

export const canoeTypeForStage = (stage: number): CanoeType | undefined =>
    CANOE_TYPES.find(type => type.floatStage === stage || type.paddleStage === stage);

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
 * Wilderness. Paddling to where you already are is not a journey.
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
