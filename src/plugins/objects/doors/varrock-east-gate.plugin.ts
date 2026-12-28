import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import type { WorldInstance } from '@engine/world/instances';
import { schedule } from '@engine/world/task';
import type { LandscapeObject } from '@runejs/filestore';
import { onObstacle, walkOver } from '../../skills/agility/obstacles';
import { DOOR_SWING_TICKS, INVISIBLE_WALL } from './walk-through-door';

/**
 * Varrock's east gate, walked through rather than opened for good, as OSRS records it: going out a step through it the tick
 * after the player gets there (cap1757 t19256, cap1636 t3775), and coming in from beside it a step in front of it first
 * (cap1757 t19293, cap1723 t11180). The leaves stand open for two ticks (cap3225 t20221), where Lost City 377 has them too
 * (east_gate.rs2). The guard who searches a player here is Biohazard's (quests/biohazard/samples.ts).
 */
const LEFT = 2050;
const RIGHT = 2051;
const LEFT_OPEN = 2052;
const RIGHT_OPEN = 2053;
/** The gate stands on the west side of these tiles. */
const GATE = { x: 3264, left: 3405, right: 3406 };

const swing = async (instance: WorldInstance, { type, orientation }: LandscapeObject): Promise<void> => {
    const leaf = (objectId: number, x: number, y: number, turned: number): LandscapeObject => ({
        objectId,
        x,
        y,
        level: 0,
        type,
        orientation: turned,
    });
    const shut = [leaf(LEFT, GATE.x, GATE.left, orientation), leaf(RIGHT, GATE.x, GATE.right, orientation)];
    const open = [
        ...shut.map(({ x, y }) => leaf(INVISIBLE_WALL, x, y, orientation)),
        leaf(LEFT_OPEN, GATE.x - 1, GATE.left, 3),
        leaf(RIGHT_OPEN, GATE.x - 2, GATE.left, 3),
    ];
    shut.forEach(object => instance.hideGameObject(object));
    open.forEach(object => instance.spawnGameObject(object));
    await schedule(DOOR_SWING_TICKS);
    // The walls first: on the gate's own tiles, removing them after would remove the gate too
    open.forEach(object => instance.despawnGameObject(object));
    shut.forEach(object => instance.showGameObject(object));
};

/** The instances whose gate stands open, so that a second player does not open it again. */
const standingOpen = new Set<string>();

/** From Varrock's side into the walled quarter. */
export const isEnteringEastGate = ({ position }: Player): boolean => position.x < GATE.x;

export const throughEastGate = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        const { instance } = player;
        player.playSound(soundIds.openGate);
        if (!standingOpen.has(instance.instanceId)) {
            standingOpen.add(instance.instanceId);
            void swing(instance, object).then(() => standingOpen.delete(instance.instanceId));
        }
        if (isEnteringEastGate(player)) {
            await walkOver(player, 1, 0);
            return;
        }
        const along = object.y - player.position.y;
        if (along !== 0) {
            await walkOver(player, 0, along);
        }
        await walkOver(player, -1, 0);
    });

export default {
    pluginId: 'rs:varrock_east_gate',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: [`rs:object/${LEFT}`, `rs:object/${RIGHT}`],
            options: 'open',
            walkTo: true,
            handler: throughEastGate,
        },
    ],
};
