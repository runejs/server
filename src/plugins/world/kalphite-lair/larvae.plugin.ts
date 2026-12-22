import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { isDying } from '@plugins/combat/core/combat-state';
import { isRetreating, retreat } from '@plugins/combat/core/retreat';

/**
 * The Kalphite larvae of the Queen's chamber, as LC 377 has them (kalphite.npc, kalphite.hunt, kalphite_larva.rs2):
 * tiny, with nothing to click, each looks every tick for a player within five tiles it can see, of any level, and runs
 * from them (playerescape) until it is clear; then it looks again.
 *
 * UNVERIFIED (CB-10): that they run, and from five tiles, is Lost City 377's. A video of the chamber would settle it.
 */
const LARVA = 'rs:kalphite_larva';
const SIGHT = 5;

const watch = async (npc: Npc): Promise<void> => {
    while (npc.exists) {
        try {
            await npc.tickQueue.requestTicks({ ticks: 1, pausable: true });
        } catch {
            return;
        }
        if (isRetreating(npc) || isDying(npc)) {
            continue;
        }
        const seen = activeWorld
            .findNearbyPlayers(npc.position, SIGHT * 2 + 1, npc.instance.instanceId)
            .filter(
                player =>
                    player.position.level === npc.position.level &&
                    !isDying(player) &&
                    Math.max(Math.abs(player.position.x - npc.position.x), Math.abs(player.position.y - npc.position.y)) <= SIGHT &&
                    hasLineOfSight(npc.position, player.position, npc.size, 1, npc.instance),
            );
        if (seen.length > 0) {
            void retreat(npc, seen[Math.floor(random() * seen.length)]);
        }
    }
};

const hatched: npcInitActionHandler = ({ npc }) => {
    void watch(npc);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:kalphite_larvae',
    hooks: [{ type: 'npc_init', npcs: LARVA, handler: hatched }],
};

export default plugin;
