import { randomBetween } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { canAttackPlayer, strikeFirst } from './pvp-terms';
import { playerStrategy } from './strategies/player';
import type { AttackStrategy } from './strategy';

/** The option on one's opponent in a duel, in Attack's place. */
export const FIGHT_OPTION = 'Fight';

/**
 * How a player fights another: their usual strategy, or the one given (a spell from the book), with the
 * place's rules checked again before every swing, and the skull put on the first unprovoked one.
 */
export const pvpStrategy = (player: Player, other: Player, strategy: AttackStrategy = playerStrategy(player)): AttackStrategy => {
    return {
        ...strategy,
        check: (attacker: Actor, target: Actor): 'attack' | 'wait' | 'end' => {
            if (!canAttackPlayer(player, other, strategy.means)) {
                return 'end';
            }
            return strategy.check?.(attacker, target) ?? 'attack';
        },
        perform: (attacker: Actor, target: Actor) => {
            strikeFirst(player, other, strategy.means);
            return strategy.perform(attacker, target);
        },
    };
};

/**
 * The experience bonus for fighting players: a fortieth per twenty levels of the opponent, to an eighth.
 */
export const pvpExperienceMultiplier = (opponent: Actor): number =>
    isPlayer(opponent) ? Math.min(1.125, 1 + Math.floor(opponent.skills.getCombatLevel() / 20) / 40) : 1;

/**
 * What the winner hears, one of the game's lines.
 */
const DEFEAT_MESSAGES = [
    'You have defeated {name}.',
    '{name} was no match for you.',
    'With a crushing blow you finish {name}.',
    'Can anyone defeat you? Certainly not {name}.',
    '{name} regrets the day they met you in combat.',
    "It's all over for {name}.",
    "{name} didn't stand a chance against you.",
    'A humiliating defeat for {name}.',
    '{name} falls before your might.',
    '{name} has won a free ticket to Lumbridge.',
    'You were clearly a better fighter than {name}.',
];

export const defeatMessage = (loser: Player): string => {
    const line = DEFEAT_MESSAGES[randomBetween(0, DEFEAT_MESSAGES.length - 1)];
    return line.replace('{name}', loser.displayName);
};
