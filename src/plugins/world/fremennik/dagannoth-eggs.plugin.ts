import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { lieInWait } from '@plugins/combat/core/ambush';
import { isDying } from '@plugins/combat/core/combat-state';
import { looksAround } from '@plugins/combat/core/hunt';

/**
 * The eggs on the first floor of Waterbirth's dungeon (Jagex's manual, article 2595, has the spawn). Recorded in OSRS 27 times: an
 * egg turns to a player of any level two tiles off or nearer, begins to move with its sound, and four ticks later a dagannoth spawn
 * stands on its tile and the egg is empty. It does not stir for one behind the shut doors (17 ticks two tiles off, and it opened with
 * them), nor for one something else is fighting.
 *
 * What comes out hunts for itself, as any that sets upon people, and is not set on the one who woke the egg: whoever stands beside
 * it was struck in the tick after (4 of 4), and one who had run on, six to eleven tiles off by then, it neither faced nor went after
 * in the three to nine ticks it was still in view (16 of 16).
 *
 * It is whole again after five minutes (the OSRS wiki's Egg and Dagannoth spawn; still empty after 238 ticks, whole after 879).
 *
 * UNVERIFIED (CB-50): that a spawn nobody kills is gone when its egg is whole again. One was still about after 236 ticks. A
 * recording of one left alone would settle it.
 */
const WHOLE = 'rs:egg';
const HATCHING = 'rs:egg:2450';
const EMPTY = 'rs:egg:2451';
const SPAWN = 'rs:dagannoth_spawn';
const NOTICES_WITHIN = 2;
const HATCHES_AFTER = 4;
export const WHOLE_AFTER = 500;
const WANDERS = 5;
const CRACKS = { sound: 1063, plays: 15, radius: 5 };

const hatch = async (egg: Npc, player: Player): Promise<void> => {
    egg.changeType(HATCHING);
    egg.face(player);
    activeWorld.playLocationSound(egg.position, egg.instance.instanceId, CRACKS.sound, CRACKS.plays, CRACKS.radius, CRACKS.radius);
    await egg.tickQueue.requestTicks({ ticks: HATCHES_AFTER, type: QueueType.SOFT });
    egg.changeType(EMPTY);
    egg.clearFaceActor();
    const spawn = await activeWorld.spawnNpc(SPAWN, egg.position.copy(), 'SOUTH', WANDERS, egg.instance, { respawn: false });
    looksAround(spawn);
    await egg.tickQueue.requestTicks({ ticks: WHOLE_AFTER, type: QueueType.SOFT });
    if (spawn.exists && !isDying(spawn)) {
        spawn.despawn();
    }
    egg.changeType(WHOLE);
};

const laid: npcInitActionHandler = ({ npc }) => {
    void lieInWait(
        npc,
        NOTICES_WITHIN,
        () => npc.key === WHOLE,
        // The egg gone from the world, its ticks are too
        player => void hatch(npc, player).catch(() => undefined),
    );
};

export default {
    pluginId: 'rs:dagannoth_eggs',
    hooks: [{ type: 'npc_init', npcs: WHOLE, handler: laid }],
} satisfies ContentPlugin;
