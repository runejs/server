import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { onFightStart } from './core/combat-loop';
import { combatStateOf, isDying } from './core/combat-state';
import { drainCurrentStat } from './core/effects';
import { npcStrategy, retaliationDelay } from './core/strategies/npc';
import { RETALIATE_READY_TICKS } from './npc-combat.plugin';

/**
 * The shadow spider: "extremely good at draining Prayer" (Jagex's manual, 2006), "drains half your prayer points" (tip.it, 2006), and "The
 * spider drains your prayer..." (on film, qCuX19-3SHc of 24 December 2006, at 3:12). When, as Lost City 377's shadow_spider.rs2: once as it
 * comes to blows, with its first or as it is first struck, and again only after it has not acted for a while.
 */
const SHADOW_SPIDER = 'rs:shadow_spider';
const LOST_PERCENT = 50;
/** `prayer_drain` */
const DRAIN_SOUND = 2672;

/** The tick each spider could next have attacked, by its last blow or flinch. */
const actedUntil = new WeakMap<Npc, number>();
/** The tick each set out on its last fight: a struck one turns on its attacker before or after this file hears of the blow. */
const setOut = new WeakMap<Npc, number>();

const restedAt = (spider: Npc, tick: number): boolean =>
    (actedUntil.get(spider) ?? Number.NEGATIVE_INFINITY) + RETALIATE_READY_TICKS < tick;

const drain = (target: Actor): void => {
    if (isPlayer(target)) {
        target.sendMessage('The spider drains your prayer...');
        target.playSound(DRAIN_SOUND);
        drainCurrentStat(target, 'prayer', 0, LOST_PERCENT);
    }
};

const bites: npcAttackActionHandler = ({ npc, target }) => {
    const now = npc.tickQueue.currentTick;
    if (restedAt(npc, now)) {
        drain(target);
    }
    actedUntil.set(npc, now + npcStrategy(npc).speed(npc));
};

const struck: combatHitActionHandler = ({ source, target }) => {
    if (!source || !isNpc(target) || isDying(target)) {
        return;
    }
    const now = target.tickQueue.currentTick;
    const idle = combatStateOf(target).target === null || setOut.get(target) === now;
    if (idle || restedAt(target, now)) {
        drain(source);
        actedUntil.set(target, now + retaliationDelay(target));
    }
};

onFightStart('shadow-spider', attacker => {
    if (isNpc(attacker) && attacker.key === SHADOW_SPIDER) {
        setOut.set(attacker, attacker.tickQueue.currentTick);
    }
});

const plugin: ContentPlugin = {
    pluginId: 'rs:shadow_spider',
    hooks: [
        { type: 'npc_attack', npcs: SHADOW_SPIDER, handler: bites },
        { type: 'combat_hit', targets: 'npc', npcs: SHADOW_SPIDER, handler: struck },
    ],
};

export default plugin;
