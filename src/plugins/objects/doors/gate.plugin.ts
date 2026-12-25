import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { soundIds } from '@engine/world/config/sound-ids';
import { WNES, directionData } from '@engine/world/direction';
import type { WorldInstance } from '@engine/world/instances';
import type { Chunk } from '@engine/world/map/chunk';
import type { ModifiedLandscapeObject } from '@engine/world/map/landscape-object';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import { DOOR_RESET_TICKS } from './door.plugin';

export const gates = [
    {
        main: 1551,
        mainOpen: 1552,
        hinge: 'LEFT',
        secondary: 1553,
        secondaryOpen: 1556,
    },
    {
        main: 12986,
        mainOpen: 12988,
        hinge: 'LEFT',
        secondary: 12987,
        secondaryOpen: 12989,
    },
    {
        // The members' gate east of Varrock (Lost City 377's memberfencegate_l and _r): a fence gate like the first
        main: 1598,
        mainOpen: 1552,
        hinge: 'LEFT',
        secondary: 1599,
        secondaryOpen: 1556,
    },
    {
        // The farms' gates (Lost City 377, categories gate_main_closed and gate_outer_closed)
        main: 7049,
        mainOpen: 7051,
        hinge: 'LEFT',
        secondary: 7050,
        secondaryOpen: 7052,
    },
    {
        // The Duel Arena's gate (Lost City 377's loc_3197 and loc_3198, misc_locs.rs2): open to all on a members' world
        main: 3197,
        mainOpen: 4139,
        hinge: 'LEFT',
        secondary: 3198,
        secondaryOpen: 4140,
    },
    {
        // Tenzing's, west of Burthorpe (Lost City 377's death_fencegate_l and _r), as OSRS records it (cap3252 t5732)
        main: 3725,
        mainOpen: 3727,
        hinge: 'LEFT',
        secondary: 3726,
        secondaryOpen: 3728,
    },
];

/** Each gate's latest opening, by its main leaf's tile, so that only the latest opening's timer shuts it. */
const openings = new Map<string, number>();
let lastOpening = 0;

const gateKey = (instance: WorldInstance, main: LandscapeObject): string => `${instance.instanceId}:${main.x},${main.y},${main.level}`;

/**
 * Shuts an opened gate, both leaves, once it has stood open for {@link DOOR_RESET_TICKS}, unless it was shut (or opened
 * again) meanwhile: Lost City 377's open_gate adds the open leaves, and deletes the shut ones, for 500 ticks.
 */
const shutLater = async (instance: WorldInstance, metadata: GateMetadata): Promise<void> => {
    const key = gateKey(instance, metadata.originalMain);
    const opening = ++lastOpening;
    openings.set(key, opening);
    await schedule(DOOR_RESET_TICKS);
    if (openings.get(key) !== opening) {
        return;
    }
    openings.delete(key);
    instance.toggleGameObjects(metadata.originalMain, metadata.main, true);
    instance.toggleGameObjects(metadata.originalSecond, metadata.second, true);
};

interface GateMetadata {
    main: LandscapeObject;
    second: LandscapeObject;
    originalMain: LandscapeObject;
    originalSecond: LandscapeObject;
}

// @TODO clean up this disgusting code
const action: objectInteractionActionHandler = details => {
    const { player, cacheOriginal } = details;
    let { object: gate, position } = details;

    if ((gate as ModifiedLandscapeObject).metadata) {
        const metadata = (gate as ModifiedLandscapeObject).metadata;

        if (!metadata) {
            logger.error(`Could not find metadata for gate with id ${gate.objectId}`);
            player.sendMessage('Oops, something went wrong. Please report this to a developer.');
            return;
        }

        openings.delete(gateKey(player.instance, metadata.originalMain));
        player.instance.toggleGameObjects(metadata.originalMain, metadata.main, true);
        player.instance.toggleGameObjects(metadata.originalSecond, metadata.second, true);
        // UNVERIFIED (MT-64), heard in no recording and on no film: gate_close by Jagex's name for the sound alone.
        player.playSound(soundIds.closeGate);
    } else {
        let details = gates.find(g => g.main === gate.objectId);
        let clickedSecondary = false;
        let secondGate;
        let hinge;
        let direction = WNES[gate.orientation];
        let hingeChunk: Chunk;
        let gateSecondPosition: Position | null = null;

        if (!details) {
            details = gates.find(g => g.secondary === gate.objectId);

            if (!details) {
                logger.error(`Could not find gate details for gate with id ${gate.objectId} on second pass.`);
                player.sendMessage('Oops, something went wrong. Please report this to a developer.');
                return;
            }

            secondGate = gate;
            gateSecondPosition = position;
            clickedSecondary = true;

            hinge = details.hinge;
            let deltaX = 0;
            let deltaY = 0;

            if (hinge === 'LEFT') {
                switch (direction) {
                    case 'WEST':
                        deltaY--;
                        break;
                    case 'EAST':
                        deltaY++;
                        break;
                    case 'NORTH':
                        deltaX--;
                        break;
                    case 'SOUTH':
                        deltaX++;
                        break;
                }
            } else if (hinge === 'RIGHT') {
                switch (direction) {
                    case 'WEST':
                        deltaY++;
                        break;
                    case 'EAST':
                        deltaY--;
                        break;
                    case 'NORTH':
                        deltaX++;
                        break;
                    case 'SOUTH':
                        deltaX--;
                        break;
                }
            }

            const pos = new Position(gate.x + deltaX, gate.y + deltaY, gate.level);
            hingeChunk = activeWorld.chunkManager.getChunkForWorldPosition(pos);

            const mainGate = hingeChunk.getFilestoreLandscapeObject(details.main, pos);

            if (mainGate) {
                gate = mainGate;
                direction = WNES[gate.orientation];
                position = pos;
            } else {
                logger.error('Could not find main gate for secondary gate at ' + gate.x + ',' + gate.y + ',' + gate.level);
                player.sendMessage('Oops, something went wrong. Please report this to a developer.');
            }
        } else {
            hinge = details.hinge;
        }

        let deltaX = 0;
        let deltaY = 0;
        let newX = 0;
        let newY = 0;

        if (hinge === 'LEFT') {
            switch (direction) {
                case 'WEST':
                    deltaY++;
                    newX--;
                    break;
                case 'EAST':
                    deltaY--;
                    newX++;
                    break;
                case 'NORTH':
                    deltaX++;
                    newY++;
                    break;
                case 'SOUTH':
                    deltaX--;
                    newY--;
                    break;
            }
        } else if (hinge === 'RIGHT') {
            switch (direction) {
                case 'WEST':
                    deltaY--;
                    newX++;
                    break;
                case 'EAST':
                    deltaY++;
                    newX--;
                    break;
                case 'NORTH':
                    deltaX--;
                    newY--;
                    break;
                case 'SOUTH':
                    deltaX++;
                    newY++;
                    break;
            }
        }

        const leftHingeDirections: { [key: string]: string } = {
            NORTH: 'WEST',
            SOUTH: 'EAST',
            WEST: 'SOUTH',
            EAST: 'NORTH',
        };
        const rightHingeDirections: { [key: string]: string } = {
            NORTH: 'EAST',
            SOUTH: 'WEST',
            WEST: 'NORTH',
            EAST: 'SOUTH',
        };

        if (deltaX === 0 && deltaY === 0) {
            logger.error('Improperly handled gate at ' + gate.x + ',' + gate.y + ',' + gate.level);
            return;
        }

        const newDirection = hinge === 'LEFT' ? leftHingeDirections[direction] : rightHingeDirections[direction];

        if (!clickedSecondary) {
            gateSecondPosition = new Position(gate.x + deltaX, gate.y + deltaY, gate.level);
        }

        if (!gateSecondPosition) {
            logger.error('Improperly handled gate at ' + gate.x + ',' + gate.y + ',' + gate.level);
            player.sendMessage('Oops, something went wrong. Please report this to a developer.');
            return;
        }

        const gateSecondChunk = activeWorld.chunkManager.getChunkForWorldPosition(gateSecondPosition);

        if (!clickedSecondary) {
            secondGate = gateSecondChunk.getFilestoreLandscapeObject(details.secondary, gateSecondPosition);
        }

        const newPosition = position.step(1, direction);
        const newSecondPosition = new Position(newPosition.x + newX, newPosition.y + newY, gate.level);

        const newHinge = {
            objectId: details.mainOpen,
            x: newPosition.x,
            y: newPosition.y,
            level: newPosition.level,
            type: gate.type,
            orientation: directionData[newDirection].rotation,
        } as ModifiedLandscapeObject;
        const newSecond = {
            objectId: details.secondaryOpen,
            x: newSecondPosition.x,
            y: newSecondPosition.y,
            level: newSecondPosition.level,
            type: gate.type,
            orientation: directionData[newDirection].rotation,
        } as ModifiedLandscapeObject;

        const metadata = {
            second: JSON.parse(JSON.stringify(newSecond)),
            originalSecond: secondGate,
            main: JSON.parse(JSON.stringify(newHinge)),
            originalMain: gate,
        };

        newHinge.metadata = metadata;
        newSecond.metadata = metadata;

        player.instance.toggleGameObjects(newHinge, gate, !cacheOriginal);
        player.instance.toggleGameObjects(newSecond, secondGate, !cacheOriginal);
        player.playSound(soundIds.openGate);
        void shutLater(player.instance, metadata as GateMetadata);
    }
};

export default {
    pluginId: 'rs:gates',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [
                'rs:object/1551',
                'rs:object/1552',
                'rs:object/1553',
                'rs:object/1556',
                'rs:object/12986',
                'rs:object/12987',
                'rs:object/12988',
                'rs:object/12989',
                'rs:object/1598',
                'rs:object/1599',
                'rs:object/7049',
                'rs:object/7050',
                'rs:object/7051',
                'rs:object/7052',
                'rs:object/3197',
                'rs:object/3198',
                'rs:object/4139',
                'rs:object/4140',
                'rs:object/3725',
                'rs:object/3726',
                'rs:object/3727',
                'rs:object/3728',
            ],
            options: ['open', 'close'],
            walkTo: true,
            handler: action,
        },
    ],
};
