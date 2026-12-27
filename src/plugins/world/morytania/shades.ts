import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import type { World } from '@engine/world/world';
import { setPhase } from '@plugins/combat/core/boss';
import { combatStateOf, hitpointsOf, isDying, maxHitpointsOf, setHitpoints, topDamageDealer } from '@plugins/combat/core/combat-state';
import { die } from '@plugins/combat/core/death';
import { drainStat } from '@plugins/combat/core/effects';
import { logger } from '@runejs/common';

/**
 * The shades of Mort'ton: a shadow on the ground that rises as a shade when it reaches someone, or the tick after it is
 * struck, and sinks back once it has nobody to fight. Recorded in OSRS of the Loar (1846, revision 227, t7163 to t10424: 34 killed); the
 * other four by their names, which match.
 */
export const LOAR_SHADOW = 'rs:loar_shadow';
const SHADES = new Map(['loar', 'phrin', 'riyl', 'asyn', 'fiyr'].map(kind => [`rs:${kind}_shadow`, `rs:${kind}_shade`]));
export const SHADOWS = [...SHADES.keys()];
export const RISEN = [...SHADES.values()];
export const LOAR_SHADE = 'rs:loar_shade';

/** How a shade rises, held on its last picture until it is ended. */
const RISE = 1288;
/**
 * It does nothing else as it rises: on the second tick it takes its first step (7 of 8 with somebody to go to), or strikes whoever
 * is beside it (t7261, t7660). One struck dead meanwhile falls then, without sinking, and is gone two ticks later (5 of 5).
 */
const RISES_FOR = 2;
/** shade_appear: heard about one that comes to somebody by itself, not about one that was struck (t7259 and t9066). */
const APPEARS = { sound: 744, heardWithin: 10 };
/**
 * The ticks it stays up with nobody to fight. Recorded of two that let go of their player: the next one (3275 t30495, 3276 t28731).
 * After a fight at the temple it is longer, which is the temple's ({@link setErrand}).
 */
const SINKS_AFTER = 1;

/** shade_attack, on whoever one of its blows hurts (t7713; Lost City 289). */
const HURTS = { id: 293, height: 0, delay: 0 };
/**
 * UNVERIFIED (CB-90): that a blow that hurts takes a point of Strength, one in twenty: Jagex's Mod Ash of Old School, 3 September 2023, by
 * Lost City 289. On none of the five films of 2006 and 2007 with shades is anybody told so. A longer fight on film would settle it.
 */
const WEAKENS_ONE_IN = 20;

interface Risen {
    /** The shadow it was. */
    shadow: string;
    /** The world's tick in which it had done rising; null until then. */
    upSince: number | null;
    /** Who struck it dead as it rose, if somebody did. */
    felledBy?: { struckBy: Actor | null };
    /** The ticks it has had nobody to fight. */
    idle: number;
}

const risen = new Map<Npc, Risen>();
/** The shadows that have been struck, and rise in the coming tick; with who struck them dead since. */
const stirring = new Map<Npc, Risen['felledBy']>();

/** Falls where it stands: the sinking its death would show is ended in the tick it begins. */
const fallsAsItRose = (npc: Npc, struckBy: Actor | null): void => {
    die(npc, topDamageDealer(combatStateOf(npc)), { atOnce: true, struckBy }).catch(error => logger.error('Error felling a shade', error));
    npc.stopAnimation();
};

/** Whether it has risen, and is done with rising. */
export const standsUp = (npc: Npc): boolean => (risen.get(npc)?.upSince ?? null) !== null && !isDying(npc);

/** Whether a shade has something to do though it fights nobody, and so stays up: Mort'ton's temple. */
let hasErrand: (npc: Npc) => boolean = () => false;
export const setErrand = (rule: typeof hasErrand): void => {
    hasErrand = rule;
};

const isUp = (npc: Npc): void => {
    const state = risen.get(npc);
    if (!state || !npc.exists || isDying(npc)) {
        return;
    }
    state.upSince = activeWorld.currentTick;
    if (state.felledBy) {
        fallsAsItRose(npc, state.felledBy.struckBy);
    } else {
        npc.stopAnimation();
    }
};

/** Has a shadow rise as a shade where it is. */
export const rise = (npc: Npc): void => {
    const shade = SHADES.get(npc.key);
    const felledBy = stirring.get(npc);
    stirring.delete(npc);
    if (!shade || !npc.exists || isDying(npc)) {
        return;
    }
    risen.set(npc, { shadow: npc.key, upSince: null, felledBy, idle: 0 });
    setPhase(npc, shade);
    if (felledBy) {
        setHitpoints(npc, 0);
    }
    npc.playAnimation(RISE);
    const state = combatStateOf(npc);
    state.nextAttackTick = Math.max(state.nextAttackTick, npc.tickQueue.currentTick + RISES_FOR);
    npc.delayManager.applyDelay(RISES_FOR).then(
        () => isUp(npc),
        () => undefined,
    );
};

/**
 * UNVERIFIED (CB-91): that one which comes by itself is seen to rise. So it is in OSRS (t7259, t9066); Lost City 289 has it stand up at
 * once and strike, by two films of 2007 (3d4dxPVz-7k, 6:51, and Cgfa0ebrSac, 1:10), whose pictures nobody here has looked at.
 */
export const reaches: npcAttackActionHandler = ({ npc, replace }) => {
    replace(
        () => {
            const { sound, heardWithin } = APPEARS;
            activeWorld.playLocationSound(npc.position, npc.instance.instanceId, sound, 1, heardWithin, heardWithin);
            rise(npc);
        },
        { speed: RISES_FOR },
    );
};

export const struck: combatHitActionHandler = ({ target }) => {
    const npc = target as Npc;
    if (stirring.has(npc)) {
        return;
    }
    if (hitpointsOf(npc) === 0) {
        // UNVERIFIED (CB-26): one struck dead by a single blow dies as its shade at once, since a shadow has no death of its
        // own. None of the recorded blows was as hard as that; a recording of one would settle it
        setPhase(npc, SHADES.get(npc.key)!);
        setHitpoints(npc, 0);
        return;
    }
    stirring.set(npc, undefined);
    // On its own clock, so that its first strike is counted from the tick it rises in
    npc.tickQueue.requestTicks({ ticks: 1, type: QueueType.SOFT }).then(
        () => rise(npc),
        () => stirring.delete(npc),
    );
};

/** One struck dead before it is up falls when it is. */
export const felled: npcDefeatActionHandler = ({ npc, killer, spare }) => {
    if (stirring.has(npc)) {
        spare();
        stirring.set(npc, stirring.get(npc) ?? { struckBy: killer });
        return;
    }
    const state = risen.get(npc);
    if (!state) {
        return;
    }
    if (state.upSince === null) {
        spare();
        state.felledBy ??= { struckBy: killer };
    } else if (state.upSince === activeWorld.currentTick) {
        spare();
        fallsAsItRose(npc, killer);
    }
};

export const strikes: combatHitActionHandler = ({ hit, source, target }) => {
    const { upSince } = risen.get(source as Npc) ?? {};
    // Struck in the tick it is up, the end of its rising is all that is seen of it (t7261: the blow's sound and the player's block, and -1)
    if (upSince === activeWorld.currentTick) {
        source!.stopAnimation();
    }
    if (hit.damage === 0) {
        return;
    }
    target.playGraphics(HURTS);
    if (random() < 1 / WEAKENS_ONE_IN) {
        drainStat(target, 'strength', 1, 0);
        (target as Player).sendMessage('You feel weakened.');
    }
};

/**
 * UNVERIFIED (CB-90): that the four of the catacombs are whole again as they sink, and the Loar not: Lost City 289 alone. A film of one that was
 * hurt, left alone and struck again would settle it.
 */
const sink = (npc: Npc, shadow: string): void => {
    setPhase(npc, shadow);
    npc.stopAnimation();
    if (shadow !== LOAR_SHADOW) {
        setHitpoints(npc, maxHitpointsOf(npc));
    }
};

const sinkWithNobodyToFight = (): void => {
    for (const [npc, state] of risen) {
        if (!npc.exists || isDying(npc) || SHADES.has(npc.key)) {
            risen.delete(npc);
            continue;
        }
        state.idle = state.upSince !== null && combatStateOf(npc).target === null && !hasErrand(npc) ? state.idle + 1 : 0;
        if (state.idle >= SINKS_AFTER) {
            risen.delete(npc);
            sink(npc, state.shadow);
        }
    }
};

const followed = new WeakSet<World>();
export const follow: npcInitActionHandler = () => {
    if (!followed.has(activeWorld)) {
        followed.add(activeWorld);
        activeWorld.tickComplete.subscribe(sinkWithNobodyToFight);
    }
};
