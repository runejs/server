import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { byItself } from '../by-itself';

/**
 * The fisherman at the end of Rellekka's pier (1302), who casts out over the water whoever is there: every 30 ticks, 37 times of 37 in OSRS
 * (1434, 948), and turned to the north as he does (Lost City 289, viking_fisherman.rs2). He is not heard with it, as in Lost City; Old
 * School hangs the sound of a cast on the movement for everybody.
 */
const CASTS_EVERY = [30, 30] as const;
/** human_fishing_casting */
const CASTS = 622;

const castsOut = (npc: Npc): void => {
    const { x, y, level } = npc.position;
    npc.face(new Position(x, y + 1, level));
    npc.playAnimation(CASTS);
};

export default {
    pluginId: 'rs:rellekka_fisherman',
    hooks: [{ type: 'npc_init', npcs: 'rs:fisherman:1302', handler: byItself(CASTS_EVERY, castsOut) }],
} satisfies ContentPlugin;
