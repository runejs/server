import type { Actor } from '@engine/world/actor/actor';
import { ambientOf } from '@engine/world/actor/ambient/runner';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { take } from 'rxjs/operators';
import { attackRefused } from './attack-rules';
import { combatStateOf, isDying, markInCombat, rememberAttack } from './combat-state';
import { missesUnnoticed } from './npc-details';
import { brokenOff } from './npc-rules';
import { inOnePlace } from './one-place';
import type { AttackStrategy } from './strategy';

/**
 * Whether the actor may not be fought: a player watching a cutscene. Nor do they set upon anybody: one struck by a shot that was in the air as
 * it began would strike back, and shut its words.
 */
const untouchable = (actor: Actor): boolean => isPlayer(actor) && actor.lock.untouchable;

/** What content does as an actor sets out to attack another, before the first swing and from however far off. */
export type FightStartListener = (attacker: Actor, target: Actor) => void;

const startListeners = new Map<string, FightStartListener>();

/** Sets the listener kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const onFightStart = (name: string, listener: FightStartListener): void => {
    startListeners.set(name, listener);
};

/**
 * Makes the target the attacker's interaction and keeps swinging at it: every tick the attacker is within the
 * strategy's reach and their attack timer allows, the strategy performs a swing. The fight ends when the target
 * dies, when the attacker does something else, when one of them is taken to another place (one-place.ts), or when the target cannot be
 * reached for a while.
 */
export const startCombat = (attacker: Actor, target: Actor, strategy: AttackStrategy): void => {
    const state = combatStateOf(attacker);
    if (state.dying || isDying(target) || untouchable(target) || untouchable(attacker) || !inOnePlace(attacker, target)) {
        return;
    }
    // Asked here, and not by whether it has something in hand afterwards: that may be the fight it was in before
    if (attacker.delayManager.isDelayed()) {
        return;
    }

    let ended = false;
    let hooks: (() => void)[] = [];
    /** Takes the fight's listeners off both fighters: left on one who stays, they would keep the other for good. */
    const letGo = (): void => {
        hooks.forEach(off => off());
        hooks = [];
    };
    const end = (): void => {
        if (ended) {
            return;
        }
        ended = true;
        letGo();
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
        holds: () => {
            const holds = inOnePlace(attacker, target) && (strategy.holds?.(attacker, target) ?? true);
            if (holds && !(isPlayer(attacker) && isNpc(target) && brokenOff(attacker, target))) {
                return true;
            }
            end();
            return false;
        },
        run: () => {
            if (state.target !== target || isDying(target) || untouchable(target) || !inOnePlace(attacker, target)) {
                end();
                return false;
            }

            const verdict = strategy.check?.(attacker, target) ?? 'attack';
            if (verdict === 'end') {
                end();
                return false;
            }

            const now = attacker.tickQueue.currentTick;
            if (verdict === 'wait' || (now < state.nextAttackTick && !strategy.hastens?.(attacker))) {
                return;
            }
            if (isPlayer(attacker) && attackRefused(attacker, target, strategy.means === 'magic' ? 'magic' : 'other', 'swing')) {
                end();
                return false;
            }
            state.nextAttackTick = now + strategy.speed(attacker);
            markInCombat(attacker);
            // The target counts as attacked from the swing, hit or miss, which is what the single-way rules read
            if (!missesUnnoticed(attacker)) {
                rememberAttack(target, attacker);
            }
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
        // Refused: the attacker is gone
        return;
    }

    state.target = target;
    for (const listener of startListeners.values()) {
        listener(attacker, target);
    }
    if (isNpc(attacker)) {
        // Only now that it fights, and it wanders on as the fight ends: one who is refused would stand still for good
        attacker.haltRandomMovement();
        // A background character drops what it was doing for the fight
        ambientOf(attacker)?.pause();
    }
    // Whatever the attacker does next on their own initiative drops the interaction, and with it the fight
    const interruption = attacker.interrupted$.pipe(take(1)).subscribe(end);
    hooks = [
        () => interruption.unsubscribe(),
        attacker.onLeave(letGo),
        // The turn that would find the target gone may not come for hours, with nobody near the attacker
        target.onLeave(() => {
            letGo();
            if (state.target === target) {
                state.target = null;
            }
        }),
    ];
    if (ended) {
        letGo();
    }
};
