import type { Player } from '@engine/world/actor/player/player';
import { soundIds } from '@engine/world/config/sound-ids';
import { Position } from '@engine/world/position';
import { INVISIBLE_WALL } from '@plugins/objects/doors/walk-through-door';
import type { LandscapeObject } from '@runejs/filestore';

/** A double gate the player goes through as it swings: its leaves as they stand shut, and as they stand open. */
export interface Gate {
    shut: { objectId: number; x: number; y: number }[];
    open: { objectId: number; x: number; y: number; orientation: number }[];
}

/** How long a gate stands open (Lost City 377's tut_doors_and_gates.rs2). */
const GATE_TICKS = 3;

/** Opens a gate's leaves, on the east edge of their tiles, for a moment and puts the player on its other side, in row `y`. */
export const passThroughGate = (player: Player, leaf: LandscapeObject, gate: Gate, y: number): void => {
    player.teleport(new Position(player.position.x <= leaf.x ? leaf.x + 1 : leaf.x, y, leaf.level));
    const { level, type, orientation } = leaf;
    for (const shut of gate.shut) {
        void player.instance.replaceGameObject(INVISIBLE_WALL, { ...shut, level, type, orientation }, GATE_TICKS);
    }
    for (const open of gate.open) {
        void player.instance.spawnTemporaryGameObject({ ...open, level, type }, new Position(open.x, open.y, level), GATE_TICKS);
    }
    player.playSound(soundIds.openDoor);
};
