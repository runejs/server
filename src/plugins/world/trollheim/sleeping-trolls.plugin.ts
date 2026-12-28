import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { setPhase } from '@plugins/combat/core/boss';
import { combatStateOf, inCombat, isDying } from '@plugins/combat/core/combat-state';
import { byItself } from '@plugins/npcs/by-itself';
import { showZeds, snoresInSleep } from '@plugins/npcs/snoring';

/**
 * The trolls who sleep on their watch, by the cache's own stance for them (1159, troll_sleep), and snore (Lost City 377,
 * troll_stronghold_camp_guard.rs2): Mushroom before the stronghold's front, and Twig and Berry by the cells. Those two wake when
 * they are fought and doze off again when they are left alone. The storeroom's guards are awake, and go their rounds (storeroom-guards.plugin.ts), but for the one
 * by the goutweed (Lost City 289, quest_eadgar.rs2; OSRS 739, a hundred snores 8 to 16 ticks apart). The sleep of all four is seen: with the
 * guard by the goutweed the Zs come with the snore, with Twig and Berry the tick before it (740 and 741). Mushroom's are recorded six times (739, 801,
 * 1461, 1463), never by one near enough to hear him: his come with the snore, too.
 */
const MUSHROOM = 'rs:mushroom';
/** Each asleep, and awake. */
const PRISON_GUARDS: Record<string, string> = { 'rs:twig:1128': 'rs:twig:1126', 'rs:berry:1129': 'rs:berry' };

const GOUTWEED_GUARD = 'rs:guard:1150';

const HEARD_WITHIN = 4;
const SNORES_EVERY = [8, 16] as const;
/** Twig's and Berry's: 195 in OSRS 740 and 741, each of theirs 8 to 16 ticks after the last, and to those near them alone, five tiles away too. */
const PRISON_HEARD_WITHIN = 5;
const DOZES_OFF_AFTER = 11;

const snoresInPrison = ({ position, instance }: Npc): void =>
    activeWorld
        .findNearbyPlayers(position, PRISON_HEARD_WITHIN * 2 + 1, instance.instanceId)
        .forEach(player => player.playSound('rs:sound/troll_snore'));

const keepsWatch = async (npc: Npc, asleep: string, awake: string): Promise<void> => {
    let snoresIn = randomBetween(...SNORES_EVERY);
    let drawsBreath = false;
    while (npc.exists) {
        await npc.tickQueue.requestTicks({ ticks: 1, pausable: true });
        if (isDying(npc)) {
            continue;
        }
        // Or after somebody already whose hand he felt in his pocket
        const wanted = inCombat(npc, DOZES_OFF_AFTER) || combatStateOf(npc).target ? awake : asleep;
        if (npc.key !== wanted) {
            setPhase(npc, wanted);
        }
        if (wanted !== asleep) {
            drawsBreath = false;
            continue;
        }
        if (drawsBreath) {
            snoresInPrison(npc);
        }
        drawsBreath = --snoresIn <= 0;
        if (drawsBreath) {
            snoresIn = randomBetween(...SNORES_EVERY);
            showZeds(npc);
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
        { type: 'npc_init', npcs: MUSHROOM, handler: byItself(SNORES_EVERY, npc => snoresInSleep(npc, HEARD_WITHIN)) },
        { type: 'npc_init', npcs: GOUTWEED_GUARD, handler: byItself(SNORES_EVERY, npc => snoresInSleep(npc)) },
    ],
};

export default plugin;
