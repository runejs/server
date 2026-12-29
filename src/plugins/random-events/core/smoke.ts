import type { WorldInstance } from '@engine/world/instances';
import type { Position } from '@engine/world/position';

/** smokepuff, at the height Lost City plays it in the random events; some quests have another. */
const SMOKEPUFF = 86;
const HEIGHT = 124;

/** Its two sounds: of one who comes, and of one who goes. */
export const SMOKE_SOUND = { comes: 'rs:sound/smokepuff', goes: 'rs:sound/smokepuff2' } as const;

export const puffOfSmoke = (instance: WorldInstance, at: Position, height = HEIGHT): void =>
    instance.playGraphic(at.copy(), SMOKEPUFF, height);
