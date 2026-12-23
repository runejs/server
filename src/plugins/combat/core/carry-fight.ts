import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { startCombat } from './combat-loop';
import { combatStateOf, isDying } from './combat-state';
import { pvpStrategy } from './pvp';
import { npcStrategy } from './strategies/npc';

const isAfter =
    (target: Actor) =>
    (actor: Actor | null): actor is Actor =>
        actor !== null && actor.metadata.combat?.target === target;

/**
 * Takes a fight over from a player's character that was kept in the world to the one they have just logged in with: when they were
 * last hit and by whom, how long until they can strike and walk, and whoever is after them. Ticks are counted from each one's own
 * clock, so they are carried as how long ago and how long yet.
 */
export const carryFight = (from: Player): ((to: Player) => void) => {
    const state = combatStateOf(from);
    const now = from.tickQueue.currentTick;
    const sinceAttacked = now - state.lastAttackedTick;
    const sinceCombat = now - state.lastCombatTick;
    const untilSwing = state.nextAttackTick - now;
    const heldFor = from.frozenUntilTick - now;
    const attackers = [...state.attackers].map(([attacker, tick]) => ({ attacker, ago: now - tick }));
    const dealt = [...state.damageLog];
    const pursuers = [...activeWorld.npcList, ...activeWorld.playerList].filter(isAfter(from));

    return to => {
        const theirs = combatStateOf(to);
        const tick = to.tickQueue.currentTick;
        theirs.lastAttackedTick = tick - sinceAttacked;
        theirs.lastCombatTick = tick - sinceCombat;
        theirs.nextAttackTick = tick + untilSwing;
        if (heldFor > 0) {
            to.freeze(heldFor, from.frozenLine);
        }
        for (const { attacker, ago } of attackers) {
            if (!attacker.hasLeft) {
                theirs.attackers.set(attacker, tick - ago);
                combatStateOf(attacker).rememberedBy.add(to);
            }
        }
        for (const [attacker, damage] of dealt) {
            if (!attacker.hasLeft) {
                theirs.damageLog.set(attacker, damage);
                combatStateOf(attacker).rememberedBy.add(to);
            }
        }
        for (const pursuer of pursuers) {
            // One who has found somebody else meanwhile is left to them
            if (pursuer.hasLeft || isDying(pursuer) || combatStateOf(pursuer).target) {
                continue;
            }
            startCombat(pursuer, to, isNpc(pursuer) ? npcStrategy(pursuer) : pvpStrategy(pursuer as Player, to));
        }
    };
};
