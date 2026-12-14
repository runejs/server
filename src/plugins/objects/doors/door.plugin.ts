import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { soundIds } from '@engine/world/config/sound-ids';
import { WNES, directionData } from '@engine/world/direction';
import type { LandscapeObject } from '@runejs/filestore';

interface DoorConfig {
    closed: number;
    open: number;
    hinge: 'LEFT' | 'RIGHT';
    /**
     * A gate creaks rather than a door's knock when it swings.
     */
    gate?: boolean;
}

// @TODO move to yaml config
const doors: DoorConfig[] = [
    {
        closed: 1530,
        open: 1531,
        hinge: 'RIGHT',
    },
    {
        closed: 11707,
        open: 11708,
        hinge: 'RIGHT',
    },
    {
        closed: 1533,
        open: 1534,
        hinge: 'RIGHT',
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
        closed: 1536,
        open: 1537,
        hinge: 'LEFT',
    },
    {
        closed: 11993,
        open: 11994,
        hinge: 'RIGHT',
    },
    {
        // Camelot's upper floor, among others; a standard door, which the game turns clockwise to open
        closed: 1512,
        open: 1515,
        hinge: 'RIGHT',
    },
    {
        closed: 13001,
        open: 13002,
        hinge: 'RIGHT',
    },
    {
        // The wrought-iron double gates, Camelot's main gate among them: two leaves, each turning about its own
        // hinge like a double door's (2004Scape's loc_1557 and fencegate_l)
        closed: 1557,
        open: 1560,
        hinge: 'LEFT',
        gate: true,
    },
    {
        closed: 1558,
        open: 1561,
        hinge: 'RIGHT',
        gate: true,
    },
];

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

export const action: objectInteractionActionHandler = ({ player, object: door, position, cacheOriginal }): void => {
    let opening = true;
    let doorConfig = doors.find(d => d.closed === door.objectId);
    let hingeConfig;
    let replacementDoorId: number;
    if (!doorConfig) {
        doorConfig = doors.find(d => d.open === door.objectId);
        if (!doorConfig) {
            return;
        }

        opening = false;
        hingeConfig = doorConfig.hinge === 'LEFT' ? rightHingeDir : leftHingeDir;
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

    player.instance.toggleGameObjects(replacementDoor, door, !cacheOriginal);

    if (doorConfig.gate) {
        player.playSound(opening ? soundIds.openGate : soundIds.closeGate, 7);
    } else {
        player.playSound(opening ? soundIds.openDoor : soundIds.closeDoor, 7);
    }
};

export default {
    pluginId: 'rs:standard_doors',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [
                1530, 4465, 4467, 3014, 3017, 3018, 3019, 1536, 1537, 1533, 1531, 1534, 12348, 11993, 11994, 13001, 13002, 1512, 1515,
            ],
            options: ['open', 'close'],
            walkTo: true,
            arriveDelay: false,
            handler: action,
        },
    ],
};
