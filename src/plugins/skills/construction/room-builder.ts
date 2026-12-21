import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue, execute, goto } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Coords } from '@engine/world/position';
import { MAP_SIZE, roomBuilderButtonMap } from '@plugins/skills/construction/con-constants';
import { Room, openHouse } from '@plugins/skills/construction/house';
import { getCurrentRoom } from '@plugins/skills/construction/util';
import { logger } from '@runejs/common';

const newRoomOriention = (player: Player): number => {
    const currentRoom = getCurrentRoom(player);

    if (!currentRoom) {
        return 0;
    }

    const playerLocalX = player.position.localX;
    const playerLocalY = player.position.localY;

    let deltaX = 0;
    let deltaY = 0;

    let orientation = 0;

    if (playerLocalX === 7) {
        // build east
        deltaX = 1;
        orientation = 1;
    } else if (playerLocalX === 0) {
        // build west
        deltaX = -1;
        orientation = 3;
    } else if (playerLocalY === 7) {
        // build north
        deltaY = 1;
        orientation = 0;
    } else if (playerLocalY === 0) {
        // build south
        deltaY = -1;
        orientation = 2;
    }

    return orientation;
};

export const canBuildNewRoom = (player: Player): Coords | null => {
    const currentRoom = getCurrentRoom(player);

    if (!currentRoom) {
        return null;
    }

    const playerLocalX = player.position.localX;
    const playerLocalY = player.position.localY;

    let buildX = currentRoom.x;
    let buildY = currentRoom.y;

    if (playerLocalX === 7) {
        // build east
        if (currentRoom.x < MAP_SIZE - 3) {
            buildX = currentRoom.x + 1;
        }
    } else if (playerLocalX === 0) {
        // build west
        if (currentRoom.x > 2) {
            buildX = currentRoom.x - 1;
        }
    } else if (playerLocalY === 7) {
        // build north
        if (currentRoom.y < MAP_SIZE - 3) {
            buildY = currentRoom.y + 1;
        }
    } else if (playerLocalY === 0) {
        // build south
        if (currentRoom.y > 2) {
            buildY = currentRoom.y - 1;
        }
    }

    // The 2006 refusal here is not known (review construction N-C11): none is invented
    if (buildX === currentRoom.x && buildY === currentRoom.y) {
        return null;
    }

    const playerCustomMap = player.metadata.customMap;
    if (!playerCustomMap) {
        logger.error(`Player ${player.username} does not have a custom map.`);
        return null;
    }
    const rooms = playerCustomMap.chunks as Room[][][];
    const existingRoom = rooms[player.position.level][buildX][buildY];

    // 2006 asked whether to remove the room there (review construction CN-27); until that is built, nothing happens
    if (existingRoom && existingRoom.type !== 'empty_grass' && existingRoom.type !== 'empty') {
        return null;
    }

    return {
        x: buildX,
        y: buildY,
        level: player.position.level,
    };
};

export const roomBuilderWidgetHandler: buttonActionHandler = async ({ player, buttonId }) => {
    const newRoomCoords = canBuildNewRoom(player);
    if (!newRoomCoords) {
        return;
    }

    const chosenRoomType = roomBuilderButtonMap[buttonId];
    if (!chosenRoomType) {
        return;
    }

    const playerCustomMap = player.metadata.customMap;
    if (!playerCustomMap) {
        logger.error(`Player ${player.username} does not have a custom map.`);
        return;
    }

    const createdRoom = new Room(chosenRoomType, newRoomOriention(player));
    const previous = playerCustomMap.chunks[newRoomCoords.level][newRoomCoords.x][newRoomCoords.y];
    playerCustomMap.chunks[newRoomCoords.level][newRoomCoords.x][newRoomCoords.y] = createdRoom;

    player.interfaceState.closeAllSlots();

    openHouse(player);

    await dialogue(
        [player],
        [
            // The 2006 choices (review construction CN-26): turn the room either way, build it, or leave it unbuilt
            (options, tag_Home) => [
                'Rotate clockwise',
                [
                    execute(() => {
                        createdRoom.orientation = createdRoom.orientation < 3 ? createdRoom.orientation + 1 : 0;
                        openHouse(player);
                    }),
                    goto('tag_Home'),
                ],
                'Rotate anticlockwise',
                [
                    execute(() => {
                        createdRoom.orientation = createdRoom.orientation > 0 ? createdRoom.orientation - 1 : 3;
                        openHouse(player);
                    }),
                    goto('tag_Home'),
                ],
                'Build',
                [execute(() => {})],
                'Cancel',
                [
                    execute(() => {
                        playerCustomMap.chunks[newRoomCoords.level][newRoomCoords.x][newRoomCoords.y] = previous;
                        openHouse(player);
                    }),
                ],
            ],
        ],
    );
};

export const doorHotspotHandler: objectInteractionActionHandler = ({ player }) => {
    if (!canBuildNewRoom(player)) {
        return;
    }

    player.interfaceState.openWidget(402, { slot: 'screen' });
};
