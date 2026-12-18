import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, inCombat } from '@plugins/combat/core/combat-state';

/**
 * Imps teleport, as 2004Scape's imp script has them (npc/scripts/imp.rs2, for Imp Catcher): on a timer, first 70
 * ticks after the imp appears and then every 50 to 200, an imp that has not fought in the last 8 ticks has an even
 * chance of vanishing in a puff of smoke and reappearing on a free tile within 20; and one hit that survives the hit
 * has a one-in-ten chance of doing the same. Either way it drops whatever it was doing, and the timer does that
 * every time it fires, teleport or not (npc_setmode(null)).
 */
const IMP = 'rs:imp';

/** The timer: 70 ticks after it appears (Mod Ash), then 50 to 200. */
const FIRST_TIMER_TICKS = 70;
const TIMER_TICKS: [number, number] = [50, 200];

/** smokepuff: graphic 86 at the height 2004Scape plays it, sound 1930 in the cache's numbering (2004Scape's 164). */
const SMOKEPUFF = 86;
const SMOKE_HEIGHT = 124;
const SMOKEPUFF_SOUND = 1930;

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
    const target = combatStateOf(npc).target;
    npc.instance.playGraphic(npc.position.copy(), SMOKEPUFF, SMOKE_HEIGHT);
    if (target && isPlayer(target)) {
        target.playSound(SMOKEPUFF_SOUND, 7);
    }
    npc.teleport(findSquare(npc));
    npc.instance.playGraphic(npc.position.copy(), SMOKEPUFF, SMOKE_HEIGHT);
    letGo(npc);
};

const onTimer = async (npc: Npc): Promise<void> => {
    let wait = FIRST_TIMER_TICKS;
    while (npc.exists) {
        try {
            await npc.tickQueue.requestTicks({ ticks: wait });
        } catch {
            // The imp left the world
            return;
        }
        if (!npc.exists || combatStateOf(npc).dying) {
            return;
        }
        if (random() < 0.5 && !inCombat(npc)) {
            teleportImp(npc);
        } else {
            letGo(npc);
        }
        wait = between(TIMER_TICKS);
    }
};

const appear: npcInitActionHandler = ({ npc }) => {
    void onTimer(npc);
};

/** One hit in ten that the imp survives sends it off (ai_queue2). */
const hit: combatHitActionHandler = ({ target }) => {
    const npc = target as Npc;
    if (hitpointsOf(npc) > 0 && !combatStateOf(npc).dying && random() < 0.1) {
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
