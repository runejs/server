import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { INVISIBLE_WALL } from '@plugins/objects/doors/walk-through-door';
import { onObstacle, tick, walkOverTo } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The three doors at the end of the first cave under Waterbirth Island, each with a pressure pad on either side of it: "you will need
 * two people to stand on a 'pad' each on the floor, and the door will open" (Jagex's article 2595), for anybody and for a while. From
 * within anyone gets out alone. The ticks, the tiles and the sound are recorded in OSRS (captures 86, 91, 1768, 1863).
 *
 * OSRS lets a pet rock lie on a pad for the companion. Jagex's article and the RuneScape wiki of 2007 know of no such thing, so neither does this.
 */
const DOORS = ['rs:object/8958', 'rs:object/8959', 'rs:object/8960'];
const OPEN_DOOR = 8963;
const OPENS = 1066;
/** Three tiles of wall, the door's own from its southernmost northwards, and the pads before the outer two. */
const DOOR_TILES = 3;
const STAYS_OPEN = 49;
const LETS_ONE_OUT = 4;

/** The doors that stand open, so that a second click in the same tick opens nothing. */
const open = new Set<string>();

const swing = async (instance: WorldInstance, door: LandscapeObject, ticks: number): Promise<void> => {
    const which = `${instance.instanceId} ${door.objectId}`;
    if (open.has(which)) {
        return;
    }
    open.add(which);
    try {
        activeWorld.playLocationSound(new Position(door.x, door.y, door.level), instance.instanceId, OPENS);
        await instance.replaceGameObject(OPEN_DOOR, door, ticks);
    } finally {
        open.delete(which);
    }
};

const isStoodOn = (instance: WorldInstance, tile: Position): boolean =>
    activeWorld.findNearbyPlayers(tile, 3, instance.instanceId).some(({ position }) => position.equals(tile));

/** Out, alone: to the middle of the door and through it, with a wall across it that nobody gets in by meanwhile. */
const letOut = (player: Player, door: LandscapeObject): Promise<void> =>
    onObstacle(player, async () => {
        const { instance } = player;
        const middle = door.y + 1;
        await walkOverTo(player, new Position(door.x + 1, middle, door.level));
        await tick();
        const walls = Array.from({ length: DOOR_TILES }, (_, along) => ({
            objectId: INVISIBLE_WALL,
            x: door.x,
            y: door.y + along,
            level: door.level,
            type: 0,
            orientation: 0,
        }));
        player.jumpTo(new Position(door.x - 1, middle, door.level));
        walls.forEach(wall => instance.spawnGameObject(wall));
        void swing(instance, door, LETS_ONE_OUT).finally(() => walls.forEach(wall => instance.despawnGameObject(wall)));
    });

const openDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (player.position.x >= object.x) {
        await letOut(player, object);
        return;
    }
    const { instance } = player;
    const pads = [object.y, object.y + DOOR_TILES - 1].map(y => new Position(object.x - 1, y, object.level));
    if (!pads.every(pad => isStoodOn(instance, pad))) {
        player.sendMessage('You cannot see a way to open this door...');
        return;
    }
    await tick();
    await swing(instance, object, STAYS_OPEN);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:waterbirth_doors',
    hooks: [{ type: 'object_interaction', objectIds: DOORS, options: 'open', walkTo: true, handler: openDoor }],
};

export default plugin;
