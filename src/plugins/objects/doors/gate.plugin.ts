import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { soundIds } from '@engine/world/config/sound-ids';
import { WNES, directionData } from '@engine/world/direction';
import type { Chunk } from '@engine/world/map/chunk';
import type { ModifiedLandscapeObject } from '@engine/world/map/landscape-object';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';

const gates = [
    {
        main: 1551,
        mainOpen: 1552,
        hinge: 'LEFT',
        secondary: 1553,
        secondaryOpen: 1556,
    },
    {
        // Camelot's courtyard gate, among others; paired like 1551/1553 (the secondary leaf is the rotated model)
        main: 1557,
        mainOpen: 1560,
        hinge: 'LEFT',
        secondary: 1558,
        secondaryOpen: 1561,
    },
    {
        main: 12986,
        mainOpen: 12988,
        hinge: 'LEFT',
        secondary: 12987,
        secondaryOpen: 12989,
    },
];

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

        player.instance.toggleGameObjects(metadata.originalMain, metadata.main, true);
        player.instance.toggleGameObjects(metadata.originalSecond, metadata.second, true);
        player.playSound(soundIds.closeGate, 7);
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
        player.playSound(soundIds.openGate, 7);
    }
};

export default {
    pluginId: 'rs:gates',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [1551, 1552, 1553, 1556, 1557, 1558, 1560, 1561, 12986, 12987, 12988, 12989],
            options: ['open', 'close'],
            walkTo: true,
            arriveDelay: false,
            handler: action,
        },
    ],
};
