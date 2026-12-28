import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { soundIds } from '@engine/world/config/sound-ids';
import { WNES, directionData } from '@engine/world/direction';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';

interface DoorConfig {
    closed: number;
    open: number;
    hinge: 'LEFT' | 'RIGHT';
    /** What it sounds like, when that is not a door's knock. */
    sounds?: { open: number; close: number };
}

/**
 * The wrought-iron gates grate as they swing (Lost City 377's doubledoors.loc: open_sound grate_open, close_sound
 * grate_close; the 435 cache's numbers, as the OSRS gamevals name them).
 */
const GRATE = { open: 69, close: 68 };

/** iron_door_open and iron_door_close, as OSRS records the trolls' cells (739 t3599, t3601). */
const IRON_DOOR = { open: 71, close: 70 };

/**
 * The members' gates open with iron_door_open and shut with grate_close, as OSRS records the one south of Taverley
 * (469 t1485, t1489; 1551 t97). Lost City has them grate both ways.
 */
const MEMBERS_GATE = { open: 71, close: 68 };

/** bigdoor_open, as OSRS records the Slayer Tower's doors (cap1044 t114), and its pair. */
// UNVERIFIED (CW-19): shutting the tower's is not recorded; Draynor Manor's front doors, which open alike, shut so (OSRS, 100 t15440). A
// recording of the tower's would settle it
const BIG_DOOR = { open: 46, close: 45 };

/** creakydoor_open, as OSRS records Port Phasmatys' kind of door, and creakydoor_close (376 t5199, 378 t1879). */
const CREAKY_DOOR = { open: 56, close: 49 };

/** nicedoor_open. */
const HOUSE_DUNGEON = { open: 81, close: 81 };

/**
 * nicedoor_open and nicedoor_close, as OSRS records the Goblin Village's double doors, both ways (3243 t3608, t3610), and the "nicely
 * fitted" doors (poshdoor) opened wherever they still stand (1441, 1694, 3247, 3252). Varrock's palace had them too in 2006; it has been
 * given doors of its own since, with a sound of their own. Fenkenstrain's castle has it too, both ways (369 t1603, t1659).
 */
const NICE_DOOR = { open: 81, close: 80 };

/**
 * How long a door the player swung stays that way before it swings back by itself: the duration 2004Scape's door
 * scripts give `loc_del` and `loc_add`, five minutes.
 */
export const DOOR_RESET_TICKS = standsFor(500);

// @TODO move to yaml config
/** Every door that swings, each hooked below or as a leaf of a double door (doors.test.ts holds the two to each other). */
export const doors: DoorConfig[] = [
    {
        closed: 1530,
        open: 1531,
        hinge: 'RIGHT',
    },
    {
        // Falador's houses, among others (Lost City 377's loc_11707, an ordinary door_closed opening as loc_11708)
        closed: 11707,
        open: 11708,
        hinge: 'RIGHT',
    },
    {
        closed: 1533,
        open: 1534,
        hinge: 'RIGHT',
        sounds: NICE_DOOR,
    },
    {
        closed: 1516,
        open: 1517,
        hinge: 'LEFT',
    },
    {
        closed: 1519,
        open: 1520,
        hinge: 'RIGHT',
    },
    {
        // Lumbridge and Varrock's castles, among others: a single door, which turns clockwise like every other
        // (2004Scape's poordooropen, category door_closed)
        closed: 1536,
        open: 1537,
        hinge: 'RIGHT',
    },
    {
        closed: 11993,
        open: 11994,
        hinge: 'RIGHT',
    },
    {
        // The Black Knights' Fortress and the Wilderness's fortresses: the 435 cache's 1530, coloured as their sturdy
        // doors (2004scape has 1530 in the Black Knights' Fortress)
        closed: 14749,
        open: 14750,
        hinge: 'RIGHT',
    },
    {
        // Camelot's upper floor, among others; a standard door, which the game turns clockwise to open
        closed: 1512,
        open: 1515,
        hinge: 'RIGHT',
    },
    {
        // Its other colour, which Varrock's palace has standing open (Lost City 377's loc_1513 and loc_1514)
        closed: 1513,
        open: 1514,
        hinge: 'RIGHT',
    },
    {
        // West Ardougne's houses and the Underground Pass (Lost City 377's loc_2997)
        closed: 2997,
        open: 2998,
        hinge: 'RIGHT',
    },
    {
        // The Fremennik houses' (viking_abode_door)
        // UNVERIFIED (CW-35): their swing and sound, the ordinary door's, as no recording or script of theirs is known. A
        // recording of one opening would settle it
        closed: 4247,
        open: 4248,
        hinge: 'RIGHT',
    },
    {
        // Miscellania's houses and castle; swing and sound as above (CW-35)
        closed: 4696,
        open: 4697,
        hinge: 'RIGHT',
    },
    {
        // The barred double doors by the Barbarian Outpost and under the Heroes' Guild, and West Ardougne's double doors (prisondoor):
        // iron_door_open, as OSRS records them under Taverley (3250 t1866). Lost City has them grate
        // UNVERIFIED (MT-72): shutting them is not recorded; iron_door_close is the pair, as at the trolls' cells. A recording of one
        // shut would settle it
        closed: 1544,
        open: 1545,
        hinge: 'LEFT',
        sounds: IRON_DOOR,
    },
    {
        closed: 1542,
        open: 1543,
        hinge: 'RIGHT',
        sounds: IRON_DOOR,
    },
    {
        closed: 2546,
        open: 2547,
        hinge: 'LEFT',
    },
    {
        closed: 2548,
        open: 2549,
        hinge: 'RIGHT',
    },
    {
        // Yanille's western houses', single and double
        // UNVERIFIED (CW-39): their swing and sound, the ordinary door's, as no recording or script of theirs is known. A
        // recording of one opening would settle it
        closed: 17089,
        open: 17090,
        hinge: 'RIGHT',
    },
    {
        closed: 17091,
        open: 17092,
        hinge: 'LEFT',
    },
    {
        closed: 17093,
        open: 17094,
        hinge: 'RIGHT',
    },
    {
        // The doors of Lumbridge Castle's dining room, from the kitchen and from the hall: Recipe for Disaster's look-alikes of
        // the ordinary doors that stood there before it (Lost City 289's map; hundred_lumbridge_door and its doubledoorl and r)
        // UNVERIFIED (CW-34): that they opened as those did for a player who had not begun that quest. What a click did then is
        // not known: a video of 2006 would settle it. Once the quest is built, they are its own
        closed: 12348,
        open: 1537,
        hinge: 'RIGHT',
    },
    {
        closed: 12349,
        open: 1517,
        hinge: 'LEFT',
    },
    {
        closed: 12350,
        open: 1520,
        hinge: 'RIGHT',
    },
    {
        // The Barbarian Village's huts, and its longhall by Jagex's names (fai_barbarian_large_doubledoor_l and r)
        closed: 11616,
        open: 11617,
        hinge: 'RIGHT',
    },
    {
        // Father Urhney's hut in Lumbridge Swamp, from The Restless Ghost's rework (farming_shed_poordoor): it has no open form of its own,
        // and OSRS's recordings have it open to the Barbarian Village's, with the ordinary door's sound (cap1694 t4836), and shut again
        // to itself (cap364 t2804)
        closed: 15056,
        open: 11617,
        hinge: 'RIGHT',
    },
    {
        closed: 11621,
        open: 11625,
        hinge: 'LEFT',
    },
    {
        closed: 11620,
        open: 11624,
        hinge: 'RIGHT',
    },
    {
        // Al Kharid's palace, among others (Lost City 377's loc_1508 and loc_1506)
        closed: 1508,
        open: 1511,
        hinge: 'LEFT',
    },
    {
        closed: 1506,
        open: 1507,
        hinge: 'RIGHT',
    },
    {
        // The Dark Knights' Fortress's (wild_doubledoor_l and r), and the Goblin Village's (goblin_outpost_poordoor and its double)
        closed: 14751,
        open: 14753,
        hinge: 'LEFT',
    },
    {
        closed: 14752,
        open: 14754,
        hinge: 'RIGHT',
    },
    {
        // The Exam Centre's by the Dig Site, open to anybody (OSRS cap1703 t877, cap3231 t4544)
        closed: 17316,
        open: 17317,
        hinge: 'RIGHT',
    },
    {
        closed: 12444,
        open: 12445,
        hinge: 'RIGHT',
    },
    {
        closed: 12446,
        open: 12447,
        hinge: 'LEFT',
        sounds: NICE_DOOR,
    },
    {
        closed: 12448,
        open: 12449,
        hinge: 'RIGHT',
        sounds: NICE_DOOR,
    },
    {
        closed: 13001,
        open: 13002,
        hinge: 'RIGHT',
    },
    {
        // Port Phasmatys' (ahoy_harbour_door), swung as OSRS 376 and 1846 have them. The one to Necrovarus' tomb is his quest's
        closed: 5244,
        open: 5245,
        hinge: 'RIGHT',
        sounds: CREAKY_DOOR,
    },
    {
        // Fenkenstrain's castle, five of its doors as recorded (OSRS cap369 t1597 to t1714). They open before his quest too: he can be
        // pickpocketed inside by who has not begun it (the wiki's Transcript:Creature of Fenkenstrain, rev 15407230)
        closed: 5183,
        open: 5187,
        hinge: 'LEFT',
        sounds: NICE_DOOR,
    },
    {
        closed: 5186,
        open: 5188,
        hinge: 'RIGHT',
        sounds: NICE_DOOR,
    },
    {
        // The outpost by West Ardougne, as recorded (OSRS cap1034 t2334, t2844). Making History begins with Jorral, who is inside
        closed: 10262,
        open: 10263,
        hinge: 'LEFT',
    },
    {
        closed: 10264,
        open: 10265,
        hinge: 'RIGHT',
    },
    {
        // The outpost's inner door
        // UNVERIFIED (CW-126): its swing and sound, the ordinary door's, as it is in no recording. A recording of it opened would settle it
        closed: 10260,
        open: 10261,
        hinge: 'RIGHT',
    },
    {
        // Draynor Manor's panelled doors (the 2006 rework's; 2004Scape has none). As an OSRS recording has five of
        // them open (rune-js-research, MOVEMENT.md): the open leaf one tile across the edge, turned clockwise
        closed: 11470,
        open: 11471,
        hinge: 'RIGHT',
    },
    {
        // The trolls' stronghold's, and its cells', which are of iron: both open and the cells' shut as recorded (OSRS cap739 t3599, t4949)
        closed: 3776,
        open: 3777,
        hinge: 'RIGHT',
    },
    {
        closed: 3763,
        open: 3764,
        hinge: 'RIGHT',
        sounds: IRON_DOOR,
    },
    {
        // The Rogues' Den, between the way in and the lobby; swings as recorded (OSRS cap3247)
        closed: 7259,
        open: 7260,
        hinge: 'RIGHT',
    },
    {
        // The wrought-iron double gates, Camelot's main gate among them: two leaves, each turning about its own
        // hinge like a double door's (2004Scape's loc_1557 and fencegate_l)
        closed: 1557,
        open: 1560,
        hinge: 'LEFT',
        sounds: GRATE,
    },
    {
        closed: 1558,
        open: 1561,
        hinge: 'RIGHT',
        sounds: GRATE,
    },
    {
        // The members' gates (Lost City 377's membergatel and membergater): the same gate, open to the same leaves
        closed: 1596,
        open: 1560,
        hinge: 'LEFT',
        sounds: MEMBERS_GATE,
    },
    {
        closed: 1597,
        open: 1561,
        hinge: 'RIGHT',
        sounds: MEMBERS_GATE,
    },
    {
        // The gates of the Black Guard's outpost: Jagex's names pair each with its open leaf (mcannon_dwarf_railing_gate_inact).
        // UNVERIFIED (CQ-122): their sound, the other iron gates'. A film or recording of one opened would settle it
        closed: 15605,
        open: 15606,
        hinge: 'LEFT',
        sounds: GRATE,
    },
    {
        closed: 15604,
        open: 15607,
        hinge: 'RIGHT',
        sounds: GRATE,
    },
    {
        // Falador's houses and the farms south of it, from the 2006 rework: Jagex's names pair them (24056 and 24055, 24057
        // and 24058 in OSRS), and recordings show both swing (cap4101 t9078 and t9136, cap359 t72)
        closed: 11713,
        open: 11712,
        hinge: 'RIGHT',
    },
    {
        closed: 11714,
        open: 11715,
        hinge: 'RIGHT',
    },
    {
        // farmdoor (Lost City 377, category door_closed)
        closed: 8695,
        open: 8696,
        hinge: 'RIGHT',
    },
    {
        // The White Knights' Castle's double doors, by Jagex's names (castledoubledoorl and r, double_door_l and r)
        closed: 11716,
        open: 11722,
        hinge: 'LEFT',
    },
    {
        closed: 11721,
        open: 11723,
        hinge: 'RIGHT',
    },
    {
        closed: 11717,
        open: 11718,
        hinge: 'LEFT',
    },
    {
        closed: 11719,
        open: 11720,
        hinge: 'RIGHT',
    },
    {
        // The Slayer Tower's great doors (slayer-tower-doors.plugin.ts)
        closed: 4487,
        open: 4491,
        hinge: 'LEFT',
        sounds: BIG_DOOR,
    },
    {
        closed: 4490,
        open: 4492,
        hinge: 'RIGHT',
        sounds: BIG_DOOR,
    },
    {
        // The Slayer Tower's, to the gargoyles on the top floor: its open leaf stands as recorded (OSRS cap1142 t16)
        // UNVERIFIED (MF-92): its sound, taken to be that of the tower's other doors. A recording of it opening would settle it.
        closed: 5126,
        open: 5128,
        hinge: 'RIGHT',
        sounds: BIG_DOOR,
    },
    {
        // The Void Knights' outpost's, four of which stand open on the map (pest_poordoor, pest_poordooropen): turned back so, each fills the gap
        // in its wall
        // UNVERIFIED (MF-185): their sound, the ordinary door's. A recording of one shutting would settle it.
        closed: 17114,
        open: 17115,
        hinge: 'RIGHT',
    },
    {
        // A player's house of basic wood's, which open on film (WeXMyY1Xn1s, 14 August 2006)
        // UNVERIFIED (MF-122): their sound, the ordinary door's: the film has none. A recording of one opening would settle it.
        closed: 13101,
        open: 13103,
        hinge: 'LEFT',
    },
    {
        closed: 13100,
        open: 13102,
        hinge: 'RIGHT',
    },
    // And those of the other five styles, a left leaf and a right one of each by Jagex's names, taken to open and sound the same (MF-122)
    {
        closed: 13096,
        open: 13097,
        hinge: 'LEFT',
    },
    {
        closed: 13094,
        open: 13095,
        hinge: 'RIGHT',
    },
    {
        closed: 13007,
        open: 13009,
        hinge: 'LEFT',
    },
    {
        closed: 13006,
        open: 13008,
        hinge: 'RIGHT',
    },
    {
        closed: 13107,
        open: 13108,
        hinge: 'LEFT',
    },
    {
        closed: 13109,
        open: 13110,
        hinge: 'RIGHT',
    },
    {
        closed: 13015,
        open: 13017,
        hinge: 'LEFT',
    },
    {
        closed: 13016,
        open: 13018,
        hinge: 'RIGHT',
    },
    {
        closed: 13118,
        open: 13120,
        hinge: 'LEFT',
    },
    {
        closed: 13119,
        open: 13121,
        hinge: 'RIGHT',
    },
    // The doors of a house's dungeon, of oak, of steel and of marble (dungeon-doors.plugin.ts), heard the same opening and shutting: OSRS, rsprox 2881 ticks 4220
    // and 4540
    ...[13344, 13346, 13348].flatMap((left): DoorConfig[] => [
        { closed: left, open: left + 6, hinge: 'LEFT', sounds: HOUSE_DUNGEON },
        { closed: left + 1, open: left + 7, hinge: 'RIGHT', sounds: HOUSE_DUNGEON },
    ]),
];

/** Whether the map itself has the object on the tile. */
const onTheMap = (objectId: number, at: Position): boolean =>
    !!activeWorld.chunkManager.getChunkForWorldPosition(at).getFilestoreLandscapeObject(objectId, at);

/** Whether the map's own object is out of sight there, for something that stands in its place. */
const isHidden = (instance: WorldInstance, { objectId, type, orientation, x, y, level }: LandscapeObject): boolean =>
    instance
        .getTileModifications(new Position(x, y, level))
        .mods.hiddenObjects.some(hidden => hidden.objectId === objectId && hidden.type === type && hidden.orientation === orientation);

/**
 * The latest swing of each door that is not as the map has it, by the tile the map has it on, so that only the
 * latest swing's timer swings it back.
 */
const swings = new Map<string, number>();
let lastSwing = 0;

const swingKey = (instance: WorldInstance, door: LandscapeObject): string => `${instance.instanceId}:${door.x},${door.y},${door.level}`;

/**
 * Swings a door back the way the map has it once it has stood moved for {@link DOOR_RESET_TICKS}, unless it was
 * moved again meanwhile.
 */
const swingBackLater = async (instance: WorldInstance, original: LandscapeObject, moved: LandscapeObject): Promise<void> => {
    const key = swingKey(instance, original);
    const swing = ++lastSwing;
    swings.set(key, swing);
    await schedule(DOOR_RESET_TICKS);
    if (swings.get(key) !== swing) {
        return;
    }
    swings.delete(key);
    const { mods } = instance.getTileModifications(new Position(moved.x, moved.y, moved.level));
    const stillMoved = mods.spawnedObjects.some(
        object => object.objectId === moved.objectId && object.x === moved.x && object.y === moved.y && object.level === moved.level,
    );
    if (stillMoved) {
        instance.toggleGameObjects(original, moved, true);
    }
};

const leftHingeDir: { [key: string]: string } = {
    NORTH: 'WEST',
    SOUTH: 'EAST',
    WEST: 'SOUTH',
    EAST: 'NORTH',
};
const rightHingeDir: { [key: string]: string } = {
    NORTH: 'EAST',
    SOUTH: 'WEST',
    WEST: 'NORTH',
    EAST: 'SOUTH',
};

/**
 * Swings a door or one leaf of a double door, without a sound, and says what sound the swing makes; nothing for an
 * object that is no door.
 */
export const swingDoor = ({ player, object: door, position, cacheOriginal }: ObjectInteractionAction): number | null => {
    let opening = true;
    let doorConfig = doors.find(d => d.closed === door.objectId);
    let hingeConfig;
    let replacementDoorId: number;
    if (!doorConfig) {
        doorConfig = doors.find(d => d.open === door.objectId);
        if (!doorConfig) {
            return null;
        }

        opening = false;
        hingeConfig = doorConfig.hinge === 'LEFT' ? rightHingeDir : leftHingeDir;
        // Two gates open to the same leaves: it shuts as the one the map has there
        const shutAt = position.step(-1, hingeConfig[WNES[door.orientation]]);
        doorConfig = doors.find(d => d.open === door.objectId && onTheMap(d.closed, shutAt)) ?? doorConfig;
        replacementDoorId = doorConfig.closed;
    } else {
        hingeConfig = doorConfig.hinge === 'LEFT' ? leftHingeDir : rightHingeDir;
        replacementDoorId = doorConfig.open;
    }

    const startDir = WNES[door.orientation];
    const endDir = hingeConfig[startDir];
    const endPosition = position.step(opening ? 1 : -1, opening ? startDir : endDir);

    const replacementDoor: LandscapeObject = {
        objectId: replacementDoorId,
        x: endPosition.x,
        y: endPosition.y,
        level: position.level,
        type: door.type,
        orientation: directionData[endDir].rotation,
    };

    const instance = player.instance;
    if (cacheOriginal) {
        // Swung away from the way the map has it: it swings back by itself
        instance.toggleGameObjects(replacementDoor, door, false);
        swingBackLater(instance, door, replacementDoor);
    } else if (!isHidden(instance, replacementDoor)) {
        // Content put the door there, the map having none (a house's): it stays as it is left
        instance.despawnGameObject(door);
        instance.spawnGameObject(replacementDoor);
    } else {
        instance.toggleGameObjects(replacementDoor, door, true);
        // Swung back the way the map has it: any swing back still pending is moot
        swings.delete(swingKey(instance, replacementDoor));
    }

    const sounds = doorConfig.sounds ?? { open: soundIds.openDoor, close: soundIds.closeDoor };
    return opening ? sounds.open : sounds.close;
};

export const action: objectInteractionActionHandler = details => {
    const sound = swingDoor(details);
    if (sound !== null) {
        details.player.playSound(sound);
    }
};

export default {
    pluginId: 'rs:standard_doors',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [
                'rs:object/1530',
                'rs:object/11707',
                'rs:object/11708',
                'rs:object/1536',
                'rs:object/1537',
                'rs:object/1533',
                'rs:object/1531',
                'rs:object/1534',
                'rs:object/11993',
                'rs:object/11994',
                'rs:object/13001',
                'rs:object/13002',
                'rs:object/10260',
                'rs:object/10261',
                'rs:object/5126',
                'rs:object/5128',
                'rs:object/17114',
                'rs:object/17115',
                'rs:object/11470',
                'rs:object/11471',
                'rs:object/3776',
                'rs:object/3777',
                'rs:object/3763',
                'rs:object/3764',
                'rs:object/5244',
                'rs:object/5245',
                'rs:object/7259',
                'rs:object/7260',
                'rs:object/1512',
                'rs:object/1515',
                'rs:object/1513',
                'rs:object/1514',
                'rs:object/17316',
                'rs:object/17317',
                'rs:object/12444',
                'rs:object/12445',
                'rs:object/2997',
                'rs:object/2998',
                'rs:object/4247',
                'rs:object/4248',
                'rs:object/4696',
                'rs:object/4697',
                'rs:object/17089',
                'rs:object/17090',
                'rs:object/12348',
                'rs:object/11616',
                'rs:object/11617',
                'rs:object/15056',
                'rs:object/14749',
                'rs:object/14750',
                'rs:object/8695',
                'rs:object/8696',
                'rs:object/11712',
                'rs:object/11713',
                'rs:object/11714',
                'rs:object/11715',
            ],
            options: ['open', 'close'],
            walkTo: true,
            handler: action,
        },
    ],
};
