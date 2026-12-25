import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { setPhase } from '@plugins/combat/core/boss';
import { inCombat, isDying } from '@plugins/combat/core/combat-state';

/**
 * The trolls who sleep on their watch, by the cache's own stance for them (1159, troll_sleep), and snore (Lost City 377,
 * troll_stronghold_camp_guard.rs2): Mushroom before the stronghold's front, and Twig and Berry by the cells. Those two wake when
 * they are fought and doze off again when they are left alone. The storeroom's guards are awake, and walk up and down.
 */
const MUSHROOM = 'rs:mushroom';
/** Each asleep, and awake. */
const PRISON_GUARDS: Record<string, string> = { 'rs:twig:1128': 'rs:twig:1126', 'rs:berry:1129': 'rs:berry' };

const SNORE = 'rs:sound/troll_snore';
const HEARD_WITHIN = 4;
const MUSHROOM_SNORES_EVERY = [8, 16] as const;
/** The prison's snore one tick in twelve. */
const SNORES_ONE_IN = 12;
const DOZES_OFF_AFTER = 11;

const snore = (npc: Npc): void => activeWorld.playLocationSound(npc.position, npc.instance.instanceId, SNORE, 1, HEARD_WITHIN);

const mushroomSleeps = async (npc: Npc): Promise<void> => {
    while (npc.exists) {
        await npc.tickQueue.requestTicks({ ticks: randomBetween(...MUSHROOM_SNORES_EVERY), pausable: true });
        snore(npc);
    }
};

const keepsWatch = async (npc: Npc, asleep: string, awake: string): Promise<void> => {
    while (npc.exists) {
        await npc.tickQueue.requestTicks({ ticks: 1, pausable: true });
        if (isDying(npc)) {
            continue;
        }
        const wanted = inCombat(npc, DOZES_OFF_AFTER) ? awake : asleep;
        if (npc.key !== wanted) {
            setPhase(npc, wanted);
        }
        if (wanted === asleep && randomBetween(1, SNORES_ONE_IN) === 1) {
            snore(npc);
        }
    }
};

const sleeps: npcInitActionHandler = ({ npc }) => {
    const { key } = npc;
    // Gone from the world: it sleeps no more
    (key === MUSHROOM ? mushroomSleeps(npc) : keepsWatch(npc, key, PRISON_GUARDS[key])).catch(() => undefined);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:sleeping_trolls',
    hooks: [{ type: 'npc_init', npcs: [MUSHROOM, ...Object.keys(PRISON_GUARDS)], handler: sleeps }],
};

export default plugin;
