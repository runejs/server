import type { Player } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import { Position } from '@engine/world/position';
import { DOOR_SWING_TICKS, INVISIBLE_WALL, stepThrough } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';

/** A double gate the player goes through as it swings: its leaves as they stand shut, and as they stand open. */
export interface Gate {
    shut: { objectId: number; x: number; y: number }[];
    open: { objectId: number; x: number; y: number; orientation: number }[];
    /** Which edge of their tiles the leaves stand on. */
    edge: 'east' | 'west';
}

/** Opens a gate's leaves for a moment and puts the player on its other side, in row `y`. */
export const passThroughGate = (player: Player, leaf: LandscapeObject, gate: Gate, y: number): void => {
    const west = gate.edge === 'east' ? leaf.x : leaf.x - 1;
    stepThrough(player, new Position(player.position.x <= west ? west + 1 : west, y, leaf.level));
    const { level, type, orientation } = leaf;
    for (const shut of gate.shut) {
        void player.instance.replaceGameObject(INVISIBLE_WALL, { ...shut, level, type, orientation }, DOOR_SWING_TICKS);
    }
    for (const open of gate.open) {
        void player.instance.spawnTemporaryGameObject({ ...open, level, type }, new Position(open.x, open.y, level), DOOR_SWING_TICKS);
    }
    player.playSound(soundIds.openDoor);
};
