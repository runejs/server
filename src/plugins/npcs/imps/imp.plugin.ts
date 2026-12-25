import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, inCombat } from '@plugins/combat/core/combat-state';

/**
 * Imps teleport, as 2004Scape's imp script has them (npc/scripts/imp.rs2, for Imp Catcher): on a timer, first 70
 * ticks after the imp appears and then every 50 to 200, an imp that has not fought in the last 8 ticks may vanish
 * in a puff of smoke and reappear on a free tile within 20; and one hit that survives the hit has a one-in-ten chance
 * of doing the same. Either way it drops whatever it was doing, and the timer does that every time it fires, teleport
 * or not (npc_setmode(null)).
 *
 * When the timer does not send it off, it laughs, flaps like a chicken or scratches itself, one as often as the other:
 * animations that came with Imp Catcher's rework of July 2006 (the 435 cache; qip_imp_catcher_laugh, _chicken and _scratch).
 * 508 of them in our OSRS recordings, 193, 165 and 150, always 50 to 200 ticks from the last, so no turn of the timer goes by
 * without one or the smoke. So it is one of four, as Mod Ash has the teleport ("a 1/4 chance", 9 October 2023); Lost City's
 * even chance was reckoned from how often imps go, before it had that.
 */
const IMP = 'rs:imp';

/** The timer: 70 ticks after it first appears (Mod Ash), then 50 to 200. */
const FIRST_TIMER_TICKS = 70;
const TIMER_TICKS: [number, number] = [50, 200];

const TELEPORT_CHANCE = 1 / 4;
/** Laughing, playing the chicken, scratching. */
const ANTICS = [4287, 4288, 4289];

/** smokepuff: graphic 86 at the height 2004Scape plays it. */
const SMOKEPUFF = 86;
const SMOKE_HEIGHT = 124;
/** Heard by all near where it vanished, and not where it lands: 160 times in the OSRS recordings (cap3275 t5016). */
const SMOKEPUFF_SOUND = 'rs:sound/smokepuff2';

/** How far an imp may land from where it vanished (map_findsquare's 20). */
const TELEPORT_RANGE = 20;
const TELEPORT_TRIES = 50;

/** A tile anything may stand on: no wall, object or floor in the way (the client's blocked-tile flags). */
const BLOCKED_TILE = 0x1280100;

const between = ([low, high]: [number, number]): number => low + Math.floor(random() * (high - low + 1));

/** A random free tile within range of the imp, or where it stands when none turns up. */
const findSquare = (npc: Npc): Position => {
    const { x, y, level } = npc.position;
    for (let i = 0; i < TELEPORT_TRIES; i++) {
        const tx = x + between([-TELEPORT_RANGE, TELEPORT_RANGE]);
        const ty = y + between([-TELEPORT_RANGE, TELEPORT_RANGE]);
        const tile = activeWorld.chunkManager.getTile(new Position(tx, ty, level));
        if (!tile?.blocked && (npc.pathfinding.tileFlags(tx, ty, level) & BLOCKED_TILE) === 0) {
            return new Position(tx, ty, level);
        }
    }
    return npc.position.copy();
};

/** npc_setmode(null): whatever it was doing, the imp lets go of it and goes back to wandering. */
const letGo = (npc: Npc): void => {
    if (npc.interaction.active) {
        npc.interaction.cancel();
        combatStateOf(npc).target = null;
    }
    npc.resumeWandering();
};

/** A puff of smoke where the imp was, the imp on a free tile within 20, and a puff there. */
export const teleportImp = (npc: Npc): void => {
    npc.instance.playGraphic(npc.position.copy(), SMOKEPUFF, SMOKE_HEIGHT);
    npc.playSound(SMOKEPUFF_SOUND);
    npc.teleport(findSquare(npc));
    npc.instance.playGraphic(npc.position.copy(), SMOKEPUFF, SMOKE_HEIGHT);
    letGo(npc);
};

/** What an imp does when its timer fires: off in smoke, or one of its antics; in a fight, neither. */
// UNVERIFIED (MF-139): that an imp in a fight plays none of the three. Lost City keeps it from teleporting there; in 508
// recorded none falls in a fight, but those are over in some ten ticks. A recording of a longer one would settle it.
export const takeATurn = (npc: Npc): void => {
    if (inCombat(npc)) {
        letGo(npc);
    } else if (random() < TELEPORT_CHANCE) {
        teleportImp(npc);
    } else {
        letGo(npc);
        npc.playAnimation(ANTICS[between([0, ANTICS.length - 1])]);
    }
};

/**
 * What an imp's timer had left when it died, by its spawn: it goes on with that when it is back, and does not start anew (ten
 * respawns in the OSRS recordings, the first antic 1 to 64 ticks after each, never 70; Lost City's engine leaves it alone too).
 */
const leftAtDeath = new WeakMap<Position, number>();

const onTimer = async (npc: Npc): Promise<void> => {
    const spawn = npc.original.position;
    let wait = leftAtDeath.get(spawn) ?? FIRST_TIMER_TICKS;
    while (npc.exists) {
        const since = npc.tickQueue.currentTick;
        try {
            await npc.tickQueue.requestTicks({ ticks: wait });
        } catch {
            // The imp left the world
            leftAtDeath.set(spawn, Math.max(1, wait - (npc.tickQueue.currentTick - since)));
            return;
        }
        if (!npc.exists || combatStateOf(npc).dying) {
            leftAtDeath.set(spawn, between(TIMER_TICKS));
            return;
        }
        takeATurn(npc);
        wait = between(TIMER_TICKS);
    }
};

const appear: npcInitActionHandler = ({ npc }) => {
    void onTimer(npc);
};

/**
 * A blow the imp survives may send it off, in the very tick it lands (OSRS cap3275 t5016, cap1549 t153, cap1098 t3072).
 */
// UNVERIFIED (MF-143): how often. One in ten is Lost City's (ai_queue2); our OSRS recordings have it after 16 of some 284 blows,
// which is nearer one in eighteen. A few hundred more blows, or a word of Jagex's, would settle it.
const OFF_BY_A_BLOW = 1 / 10;

const hit: combatHitActionHandler = ({ target }) => {
    const npc = target as Npc;
    if (hitpointsOf(npc) > 0 && !combatStateOf(npc).dying && random() < OFF_BY_A_BLOW) {
        teleportImp(npc);
    }
};

export default {
    pluginId: 'rs:imps',
    hooks: [
        { type: 'npc_init', npcs: IMP, handler: appear },
        { type: 'combat_hit', targets: 'npc', npcs: IMP, handler: hit },
    ],
};
