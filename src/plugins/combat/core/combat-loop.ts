import type { Actor } from '@engine/world/actor/actor';
import { ambientOf } from '@engine/world/actor/ambient/runner';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { take } from 'rxjs/operators';
import { combatStateOf, isDying, markInCombat } from './combat-state';
import type { AttackStrategy } from './strategy';

/**
 * Whether the target may not be fought: a player watching a cutscene.
 */
const untouchable = (target: Actor): boolean => isPlayer(target) && target.lock.untouchable;

/**
 * Makes the target the attacker's interaction and keeps swinging at it: every tick the attacker is within the
 * strategy's reach and their attack timer allows, the strategy performs a swing. The fight ends when the target
 * dies, when the attacker does something else, or when the target cannot be reached for a while.
 */
export const startCombat = (attacker: Actor, target: Actor, strategy: AttackStrategy): void => {
    const state = combatStateOf(attacker);
    if (state.dying || isDying(target) || untouchable(target)) {
        return;
    }

    let ended = false;
    const end = (): void => {
        if (ended) {
            return;
        }
        ended = true;
        if (state.target === target) {
            state.target = null;
        }
        strategy.ended?.(attacker);
        // A background character picks its business back up once the fight is over
        if (isNpc(attacker)) {
            ambientOf(attacker)?.resume();
        }
    };

    attacker.interact({
        target: { kind: 'actor', actor: target },
        repeat: true,
        arriveDelay: false,
        reach: actor => strategy.reach(actor, target),
        approach: actor => strategy.approach?.(actor, target) ?? [],
        pursuit: strategy.pursuit ?? 'route',
        // The target left the world, or the level: the fight is over
        lost: end,
        holds: strategy.holds
            ? () => {
                  if (strategy.holds?.(attacker, target)) {
                      return true;
                  }
                  end();
                  return false;
              }
            : undefined,
        run: () => {
            if (state.target !== target || isDying(target) || untouchable(target)) {
                end();
                return false;
            }

            const verdict = strategy.check?.(attacker, target) ?? 'attack';
            if (verdict === 'end') {
                end();
                return false;
            }

            const now = attacker.tickQueue.currentTick;
            if (verdict === 'wait' || now < state.nextAttackTick) {
                return;
            }
            state.nextAttackTick = now + strategy.speed(attacker);
            markInCombat(attacker);
            // The target counts as attacked from the swing, hit or miss, which is what the single-way rules read
            combatStateOf(target).attackers.set(attacker, target.tickQueue.currentTick);
            const outcome = strategy.perform(attacker, target);
            if (outcome instanceof Promise) {
                return outcome.then(result => {
                    if (result === false) {
                        end();
                    }
                    return result;
                });
            }
            if (outcome === false) {
                end();
            }
            return outcome;
        },
    });

    if (!attacker.interaction.active) {
        // Refused: the attacker is delayed or gone
        return;
    }

    state.target = target;
    // A background character drops what it was doing for the fight
    if (isNpc(attacker)) {
        ambientOf(attacker)?.pause();
    }
    // Whatever the attacker does next on their own initiative drops the interaction, and with it the fight
    attacker.interrupted$.pipe(take(1)).subscribe(end);
};
