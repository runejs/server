import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { QueueType } from '@engine/world/actor/tick-queue';
import type { World } from '@engine/world/world';
import { setPhase } from '@plugins/combat/core/boss';
import { combatStateOf, hitpointsOf, isDying, setHitpoints } from '@plugins/combat/core/combat-state';

/**
 * The shades of Mort'ton: a shadow on the ground that rises as a shade when it reaches someone, or the tick after it is
 * struck, and sinks back once it has nobody to fight. Recorded (cap1846, the Loar; the other four by their names, which
 * match): it rises (1288) in the tick it turns, strikes three ticks on, and turns back without a sequence.
 */
const SHADES = new Map(['loar', 'phrin', 'riyl', 'asyn', 'fiyr'].map(kind => [`rs:${kind}_shadow`, `rs:${kind}_shade`]));
const SHADOWS = [...SHADES.keys()];
const RISE = 1288;
const STRIKES_AFTER = 3;
/**
 * UNVERIFIED (CB-27): how long it stays up with nobody to fight: its attack interval. The recorded ones that sank had been at
 * the temple wall, and did so 2 to 8 ticks after their last blow. A recording of one left by a player would settle it.
 */
const SINKS_AFTER = 4;

/** The shades that have risen: the shadow each was, and the ticks it has had nobody to fight. */
const risen = new Map<Npc, { shadow: string; idle: number }>();

const rise = (npc: Npc): void => {
    const shade = SHADES.get(npc.key);
    if (!shade || !npc.exists || isDying(npc)) {
        return;
    }
    risen.set(npc, { shadow: npc.key, idle: 0 });
    setPhase(npc, shade);
    npc.playAnimation(RISE);
    const state = combatStateOf(npc);
    state.nextAttackTick = Math.max(state.nextAttackTick, npc.tickQueue.currentTick + STRIKES_AFTER);
};

const reaches: npcAttackActionHandler = ({ npc, replace }) => {
    replace(() => rise(npc), { speed: STRIKES_AFTER });
};

const struck: combatHitActionHandler = ({ target }) => {
    const npc = target as Npc;
    if (hitpointsOf(npc) === 0) {
        // UNVERIFIED (CB-26): one struck dead by a single blow dies as its shade at once, since a shadow has no death of its
        // own. None of the recorded blows was as hard as that; a recording of one would settle it
        setPhase(npc, SHADES.get(npc.key)!);
        setHitpoints(npc, 0);
        return;
    }
    // On its own clock, so that its first strike is counted from the tick it rises in
    npc.tickQueue.requestTicks({ ticks: 1, type: QueueType.SOFT }).then(
        () => rise(npc),
        () => undefined,
    );
};

const sinkWithNobodyToFight = (): void => {
    for (const [npc, state] of risen) {
        if (!npc.exists || isDying(npc) || SHADES.has(npc.key)) {
            risen.delete(npc);
            continue;
        }
        state.idle = combatStateOf(npc).target === null ? state.idle + 1 : 0;
        if (state.idle >= SINKS_AFTER) {
            risen.delete(npc);
            setPhase(npc, state.shadow);
            npc.stopAnimation();
        }
    }
};

const followed = new WeakSet<World>();
const follow: npcInitActionHandler = () => {
    if (!followed.has(activeWorld)) {
        followed.add(activeWorld);
        activeWorld.tickComplete.subscribe(sinkWithNobodyToFight);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:shades',
    hooks: [
        { type: 'npc_init', npcs: SHADOWS, handler: follow },
        { type: 'npc_attack', npcs: SHADOWS, handler: reaches },
        { type: 'combat_hit', targets: 'npc', npcs: SHADOWS, handler: struck },
    ],
};

export default plugin;
