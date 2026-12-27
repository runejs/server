import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { setPhase } from '@plugins/combat/core/boss';
import { inCombat, isDying } from '@plugins/combat/core/combat-state';
import { byItself } from '@plugins/npcs/by-itself';
import { snore, snoresInSleep } from '@plugins/npcs/snoring';

/**
 * The trolls who sleep on their watch, by the cache's own stance for them (1159, troll_sleep), and snore (Lost City 377,
 * troll_stronghold_camp_guard.rs2): Mushroom before the stronghold's front, and Twig and Berry by the cells. Those two wake when
 * they are fought and doze off again when they are left alone. The storeroom's guards are awake, and walk up and down, but for the one
 * by the goutweed, whose sleep is seen as well (Lost City 289, quest_eadgar.rs2; OSRS 739, a hundred snores 8 to 16 ticks apart).
 */
const MUSHROOM = 'rs:mushroom';
/** Each asleep, and awake. */
const PRISON_GUARDS: Record<string, string> = { 'rs:twig:1128': 'rs:twig:1126', 'rs:berry:1129': 'rs:berry' };

const GOUTWEED_GUARD = 'rs:guard:1150';

const HEARD_WITHIN = 4;
const SNORES_EVERY = [8, 16] as const;
/** The prison's snore one tick in twelve. */
const SNORES_ONE_IN = 12;
const DOZES_OFF_AFTER = 11;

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
            snore(npc, HEARD_WITHIN);
        }
    }
};

const sleeps: npcInitActionHandler = ({ npc }) => {
    // Gone from the world: it sleeps no more
    keepsWatch(npc, npc.key, PRISON_GUARDS[npc.key]).catch(() => undefined);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:sleeping_trolls',
    hooks: [
        { type: 'npc_init', npcs: Object.keys(PRISON_GUARDS), handler: sleeps },
        { type: 'npc_init', npcs: MUSHROOM, handler: byItself(SNORES_EVERY, npc => snore(npc, HEARD_WITHIN)) },
        { type: 'npc_init', npcs: GOUTWEED_GUARD, handler: byItself(SNORES_EVERY, snoresInSleep) },
    ],
};

export default plugin;
