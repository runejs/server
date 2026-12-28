import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { WNES } from '@engine/world/direction';
import { Position } from '@engine/world/position';
import { swingDoor } from '@plugins/objects/doors/door.plugin';
import { logger } from '@runejs/common';

/**
 * Pairs of leaves, left then right, closed and open. The left leaf's partner is a tile along the wall from it, the
 * way the hinge side turns (2004Scape's open_double_doors_left and _right).
 */
const doubleDoors = [
    {
        closed: [1516, 1519],
        open: [1517, 1520],
    },
    {
        // The wrought-iron double gates, Camelot's main gate among them
        closed: [1557, 1558],
        open: [1560, 1561],
    },
    {
        // The members' gates, open to the same leaves (Lost City 377's membergatel and membergater)
        closed: [1596, 1597],
        open: [1560, 1561],
    },
    {
        // The White Knights' Castle's, below and on its second floor
        // UNVERIFIED (CW-24): their sound, the ordinary door's, as no recording or script of theirs is known. A recording of
        // one opening would settle it
        closed: [11716, 11721],
        open: [11722, 11723],
    },
    {
        closed: [11717, 11719],
        open: [11718, 11720],
    },
    {
        // The Slayer Tower's (slayer-tower-doors.plugin.ts)
        closed: [4487, 4490],
        open: [4491, 4492],
    },
    {
        // The Barbarian Village's longhall
        // UNVERIFIED (CW-27): their sound, the ordinary door's, as no recording or script of theirs is known. A recording of
        // one opening would settle it
        closed: [11621, 11620],
        open: [11625, 11624],
    },
    {
        closed: [1544, 1542],
        open: [1545, 1543],
    },
    {
        closed: [2546, 2548],
        open: [2547, 2549],
    },
    {
        // Yanille's (door.plugin.ts)
        closed: [17091, 17093],
        open: [17092, 17094],
    },
    {
        // Lumbridge Castle's dining room (door.plugin.ts)
        closed: [12349, 12350],
        open: [1517, 1520],
    },
    {
        closed: [1508, 1506],
        open: [1511, 1507],
    },
    {
        // The Dark Knights' Fortress's
        // UNVERIFIED (CW-28): their sound, the ordinary door's, as no recording or script of theirs is known. A recording of one
        // opening would settle it
        closed: [14751, 14752],
        open: [14753, 14754],
    },
    {
        // The Goblin Village's (door.plugin.ts)
        closed: [12446, 12448],
        open: [12447, 12449],
    },
    {
        // A player's house of basic wood's (door.plugin.ts), and of the other five styles
        closed: [13101, 13100],
        open: [13103, 13102],
    },
    {
        closed: [13096, 13094],
        open: [13097, 13095],
    },
    {
        closed: [13007, 13006],
        open: [13009, 13008],
    },
    {
        closed: [13107, 13109],
        open: [13108, 13110],
    },
    {
        closed: [13015, 13016],
        open: [13017, 13018],
    },
    {
        closed: [13118, 13119],
        open: [13120, 13121],
    },
    // And of its dungeon: oak, steel and marble (dungeon-doors.plugin.ts)
    ...[13344, 13346, 13348].map(left => ({ closed: [left, left + 1], open: [left + 6, left + 7] })),
    {
        // Fenkenstrain's castle (door.plugin.ts)
        closed: [5183, 5186],
        open: [5187, 5188],
    },
    {
        // The outpost west of Ardougne (door.plugin.ts)
        closed: [10262, 10264],
        open: [10263, 10265],
    },
    {
        // The Black Guard's outpost south of the Coal Trucks (door.plugin.ts)
        closed: [15605, 15604],
        open: [15606, 15607],
    },
];

const closingDelta = {
    WEST: { x: 1, y: 0 },
    EAST: { x: -1, y: 0 },
    NORTH: { x: 0, y: -1 },
    SOUTH: { x: 0, y: 1 },
};

const openingDelta = {
    LEFT: {
        WEST: { x: 0, y: 1 },
        EAST: { x: 0, y: -1 },
        NORTH: { x: 1, y: 0 },
        SOUTH: { x: -1, y: 0 },
    },
    RIGHT: {
        WEST: { x: 0, y: -1 },
        EAST: { x: 0, y: 1 },
        NORTH: { x: -1, y: 0 },
        SOUTH: { x: 1, y: 0 },
    },
};

/** Swings both leaves of a double door, with one sound. */
export const swingDoubleDoor: objectInteractionActionHandler = details => {
    const { player, object: door, position, cacheOriginal } = details;
    let doorConfig = doubleDoors.find(d => d.closed.indexOf(door.objectId) !== -1);
    let doorIds: number[];
    let opening = true;
    if (!doorConfig) {
        doorConfig = doubleDoors.find(d => d.open.indexOf(door.objectId) !== -1);
        if (!doorConfig) {
            return;
        }

        opening = false;
        doorIds = doorConfig.open;
    } else {
        doorIds = doorConfig.closed;
    }

    const leftDoorId = doorIds[0];
    const rightDoorId = doorIds[1];
    const hinge = leftDoorId === door.objectId ? 'LEFT' : 'RIGHT';
    const direction = WNES[door.orientation];
    let deltaX = 0;
    let deltaY = 0;
    const otherDoorId = hinge === 'LEFT' ? rightDoorId : leftDoorId;

    if (!opening) {
        deltaX += closingDelta[direction].x;
        deltaY += closingDelta[direction].y;
    } else {
        deltaX += openingDelta[hinge][direction].x;
        deltaY += openingDelta[hinge][direction].y;
    }

    if (!otherDoorId || (deltaX === 0 && deltaY === 0)) {
        logger.error('Improperly handled double door at ' + door.x + ',' + door.y + ',' + door.level);
        return;
    }

    const otherDoorPosition = new Position(door.x + deltaX, door.y + deltaY, door.level);

    const { object: otherDoor, cacheOriginal: otherCacheOriginal } = activeWorld.findObjectAtLocation(
        player,
        otherDoorId,
        otherDoorPosition,
    );

    // TODO (Jameskmonger) fix the 'as any' here, I used it to satisfy TypeScript strict checks
    const sound = swingDoor({
        player,
        object: door,
        objectConfig: null as any,
        position,
        cacheOriginal,
        option: opening ? 'open' : 'close',
    });
    // The game swings the partner leaf only when it is where it should be: the clicked one swings regardless
    if (otherDoor) {
        swingDoor({
            player,
            object: otherDoor,
            objectConfig: null as any,
            position: otherDoorPosition,
            cacheOriginal: otherCacheOriginal,
            option: opening ? 'open' : 'close',
        });
    }
    // One sound for the pair, as Lost City 377's open_double_doors plays it
    if (sound !== null) {
        player.playSound(sound);
    }
};

export default {
    pluginId: 'rs:double_doors',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [
                'rs:object/1519',
                'rs:object/1516',
                'rs:object/1517',
                'rs:object/1520',
                'rs:object/1557',
                'rs:object/1558',
                'rs:object/1560',
                'rs:object/1561',
                'rs:object/1596',
                'rs:object/1597',
                'rs:object/11716',
                'rs:object/11717',
                'rs:object/11718',
                'rs:object/11719',
                'rs:object/11720',
                'rs:object/11721',
                'rs:object/11722',
                'rs:object/11723',
                'rs:object/1506',
                'rs:object/1507',
                'rs:object/1508',
                'rs:object/1511',
                'rs:object/5183',
                'rs:object/5186',
                'rs:object/5187',
                'rs:object/5188',
                'rs:object/10262',
                'rs:object/10263',
                'rs:object/10264',
                'rs:object/10265',
                'rs:object/12446',
                'rs:object/12447',
                'rs:object/12448',
                'rs:object/12449',
                'rs:object/14751',
                'rs:object/14752',
                'rs:object/14753',
                'rs:object/14754',
                'rs:object/1542',
                'rs:object/1543',
                'rs:object/1544',
                'rs:object/1545',
                'rs:object/2546',
                'rs:object/2547',
                'rs:object/2548',
                'rs:object/2549',
                'rs:object/17091',
                'rs:object/17092',
                'rs:object/17093',
                'rs:object/17094',
                'rs:object/12349',
                'rs:object/12350',
                'rs:object/11620',
                'rs:object/11621',
                'rs:object/11624',
                'rs:object/11625',
                'rs:object/4487',
                'rs:object/4490',
                'rs:object/4491',
                'rs:object/4492',
                'rs:object/13100',
                'rs:object/13101',
                'rs:object/13102',
                'rs:object/13103',
                'rs:object/13094',
                'rs:object/13095',
                'rs:object/13096',
                'rs:object/13097',
                'rs:object/13006',
                'rs:object/13007',
                'rs:object/13008',
                'rs:object/13009',
                'rs:object/13107',
                'rs:object/13108',
                'rs:object/13109',
                'rs:object/13110',
                'rs:object/13015',
                'rs:object/13016',
                'rs:object/13017',
                'rs:object/13018',
                'rs:object/13118',
                'rs:object/13119',
                'rs:object/13120',
                'rs:object/13121',
                'rs:object/15604',
                'rs:object/15605',
                'rs:object/15606',
                'rs:object/15607',
            ],
            options: ['open', 'close'],
            walkTo: true,
            handler: swingDoubleDoor,
        },
    ],
};
