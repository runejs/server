import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { LOAR_SHADE, LOAR_SHADOW, rise, setErrand, standsUp } from '@plugins/world/morytania/shades';
import { SHADES_GO_TO, isInReach, isStruck, stands } from './temple';

/**
 * What the temple is to the Loars of Mort'ton: mortton_shades.rs2, and OSRS 1846. While anything of it stands they make for it from all over
 * the town, rise by it, and strike its walls, three blows and a rest, until nothing is left or somebody fights them. 1,982 such blows are recorded.
 *
 * Of the twenty-five only the four or five that live on the temple's side get there: the 435 map has a swamp between, with one bridge at
 * x 3506, and they go straight on and stop at its bank. OSRS has since laid open ground there (x 3501 to 3503), so 1846 has fifteen at the walls.
 */
const STRIKES = 1284;
const DEMOLISH = { sound: 'rs:sound/demolish_1', heardWithin: 5 } as const;
/** The ticks between two blows: 447, 438 and 419 times. */
const BETWEEN = { least: 4, most: 6 };
const BLOWS = 3;
/** A shade's own clock, for whatever it does of itself. */
const RESTS = { least: 1, most: 7 };
const SINKS = 1287;
const SINKS_FOR = 2;
/** Shadows rise as near as this to where they make for. */
const RISES_WITHIN = 5;
/** They are sent again every so often, from as far as this. */
export const SENT_EVERY = 4;
const COMES_FROM = 60;

interface Errand {
    /** The world's tick of its next blow, or of its rising. */
    next: number;
    blowsLeft: number;
    /** Stands still at the walls, and does not stroll off from them. */
    isAtWork: boolean;
    /** The tick until which it is seen to sink. */
    sinksUntil: number;
}

const loars = new Map<Npc, Errand>();

export const joins: npcInitActionHandler = ({ npc }) => {
    loars.set(npc, {
        next: activeWorld.currentTick + randomBetween(RESTS.least, RESTS.most),
        blowsLeft: BLOWS,
        isAtWork: false,
        sinksUntil: 0,
    });
};

const tilesOff = (npc: Npc): number =>
    npc.position.level === SHADES_GO_TO.level
        ? Math.max(Math.abs(npc.position.x - SHADES_GO_TO.x), Math.abs(npc.position.y - SHADES_GO_TO.y))
        : Number.POSITIVE_INFINITY;
const isFree = (npc: Npc): boolean => !isDying(npc) && combatStateOf(npc).target === null && !npc.interaction.active;

const isNear = (npc: Npc): boolean => tilesOff(npc) <= RISES_WITHIN || isInReach(npc.position);
setErrand(
    npc => npc.key === LOAR_SHADE && ((stands(npc.instance) && isNear(npc)) || activeWorld.currentTick < (loars.get(npc)?.sinksUntil ?? 0)),
);

const goesToWork = (npc: Npc, errand: Errand): void => {
    if (!errand.isAtWork) {
        errand.isAtWork = true;
        npc.haltRandomMovement();
    }
};
const leavesWork = (npc: Npc, errand: Errand): void => {
    if (errand.isAtWork) {
        errand.isAtWork = false;
        npc.resumeWandering();
    }
};

const strikes = (npc: Npc, errand: Errand): void => {
    const now = activeWorld.currentTick;
    npc.playAnimation(STRIKES);
    activeWorld.playLocationSound(npc.position, npc.instance.instanceId, DEMOLISH.sound, 1, DEMOLISH.heardWithin, DEMOLISH.heardWithin);
    isStruck(npc.instance);
    errand.blowsLeft--;
    errand.next = now + randomBetween(BETWEEN.least, BETWEEN.most);
    if (errand.blowsLeft === 0) {
        errand.blowsLeft = BLOWS;
        errand.next += randomBetween(RESTS.least, RESTS.most);
    }
};

const takesItsTurn = (npc: Npc, errand: Errand, isSent: boolean): void => {
    const now = activeWorld.currentTick;
    if (!stands(npc.instance) || !isFree(npc)) {
        if (errand.isAtWork && isFree(npc)) {
            // Nothing left to strike at: down it goes, and shades.ts makes a shadow of it
            errand.sinksUntil = now + SINKS_FOR;
            npc.playAnimation(SINKS);
        }
        leavesWork(npc, errand);
        return;
    }
    if (npc.key === LOAR_SHADOW && now >= errand.next && tilesOff(npc) <= RISES_WITHIN) {
        errand.next = now + randomBetween(RESTS.least, RESTS.most);
        rise(npc);
        return;
    }
    if (npc.key === LOAR_SHADE && standsUp(npc) && isInReach(npc.position)) {
        goesToWork(npc, errand);
        if (now >= errand.next) {
            strikes(npc, errand);
        }
        return;
    }
    leavesWork(npc, errand);
    if (isSent && tilesOff(npc) <= COMES_FROM) {
        npc.wanderTowards(SHADES_GO_TO);
    }
};

/** Every tick; `isSent` when they are called to the temple anew. */
export const loarsTakeTheirTurn = (isSent: boolean): void => {
    for (const [npc, errand] of loars) {
        if (npc.exists) {
            takesItsTurn(npc, errand, isSent);
        } else {
            loars.delete(npc);
        }
    }
};
