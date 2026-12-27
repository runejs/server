import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { combatStateOf, hitpointsOf, isDying, setHitpoints } from '@plugins/combat/core/combat-state';
import { setHuntRule, startHunting } from '@plugins/combat/core/hunt';
import { npcDetailsOf } from '@plugins/combat/core/npc-details';

/**
 * The spinolyps of the Dagannoth Kings' water dive and come up again: "Watch out for suspicious water: it may conceal a spinolyp" (Jagex's
 * manual, 2595, 2 November 2006). The 435 has three pairs of the two, and our spawns stand some up and some under, each on the tile OSRS
 * has it on. Each has a clock of its own from when it came into the world: of two pairs it changes every 35 and every 45 ticks (344 changes
 * recorded in 86 and 1863), of the third it is what it was spawned as for 50 ticks and the other for ten. Heard ten tiles about as it does.
 *
 * UNVERIFIED (CB-100): the clocks for 2006, and that of the third pair it is the form it was spawned in that lasts, five of the six that can be
 * read. A film of the kings' lair would settle both.
 */
const PAIRS = [
    { under: 'rs:suspicious_water', up: 'rs:spinolyp', lasts: 35, theOther: 35 },
    { under: 'rs:suspicious_water:2893', up: 'rs:spinolyp:2894', lasts: 45, theOther: 45 },
    { under: 'rs:suspicious_water:2895', up: 'rs:spinolyp:2896', lasts: 50, theOther: 10 },
];
const UNDER = PAIRS.map(({ under }) => under);
const UP = PAIRS.map(({ up }) => up);
const SPLASH = { sound: 'rs:sound/dagganoth_splash', heardWithin: 10 };

/** Nothing under water sets upon anybody. */
setHuntRule('spinolyps', npc => !UNDER.includes(npc.key));

const becomes = (npc: Npc, key: string, hitpoints: number | null): void => {
    const { sound, heardWithin } = SPLASH;
    activeWorld.playLocationSound(npc.position, npc.instance.instanceId, sound, 1, heardWithin, heardWithin);
    // Whoever fights it has nothing left to fight (interaction.ts), nor has it
    npc.interaction.cancel();
    const state = combatStateOf(npc);
    state.target = null;
    npc.changeType(key);
    if (UP.includes(key)) {
        state.maxHitpoints = npc.skills.hitpoints.level;
        setHitpoints(npc, hitpoints ?? state.maxHitpoints);
    }
};

const dives: npcInitActionHandler = ({ npc }) => {
    const pair = PAIRS.find(({ under, up }) => npc.key === under || npc.key === up)!;
    const spawnedAs = npc.key;
    const other = spawnedAs === pair.up ? pair.under : pair.up;
    // One that is spawned up looks for prey from the first (npc-combat.plugin.ts)
    let hunts = spawnedAs === pair.up;
    let hitpoints: number | null = null;
    const run = async (): Promise<void> => {
        while (npc.exists) {
            try {
                await npc.tickQueue.requestTicks({ ticks: npc.key === spawnedAs ? pair.lasts : pair.theOther, pausable: true });
            } catch {
                return;
            }
            if (isDying(npc)) {
                return;
            }
            const comesUp = npc.key === pair.under;
            if (!comesUp) {
                hitpoints = hitpointsOf(npc);
            }
            becomes(npc, npc.key === spawnedAs ? other : spawnedAs, hitpoints);
            if (comesUp && !hunts) {
                hunts = true;
                startHunting(npc, npcDetailsOf(npc)?.combat?.aggressionRadius ?? npc.size);
            }
        }
    };
    void run();
};

export default {
    pluginId: 'rs:spinolyps',
    hooks: [{ type: 'npc_init', npcs: [...UNDER, ...UP], handler: dives }],
} satisfies ContentPlugin;
