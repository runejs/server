import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { inMultiwayArea, wildernessLevel } from './areas';
import { combatStateOf, isDying, underAttackBy } from './combat-state';
import { skull } from './skull';
import { playerStrategy } from './strategies/player';
import type { AttackStrategy } from './strategy';

/**
 * Whether the player may attack the other: both in the Wilderness, deep enough for the difference in their
 * combat levels, and neither already in a single-way fight with someone else. Says why not.
 */
export const canAttackPlayer = (player: Player, other: Player): boolean => {
    if (isDying(other) || isDying(player)) {
        return false;
    }
    const level = Math.min(wildernessLevel(player.position), wildernessLevel(other.position));
    if (level < 1) {
        player.sendMessage("You can't attack players who aren't in the Wilderness.");
        return false;
    }
    const difference = Math.abs(player.skills.getCombatLevel() - other.skills.getCombatLevel());
    if (level < difference) {
        player.sendMessage('Your level difference is too great!');
        // The capital is on film: videos s5sDZdBzapk, 6 October 2005, at 2:17, and 8G92ZQxRamY, 13 September 2006, at 1:00
        player.sendMessage('You need to move deeper into the Wilderness.');
        return false;
    }
    if (!inMultiwayArea(other.position)) {
        if (underAttackBy(player).some(attacker => attacker !== other)) {
            player.sendMessage("I'm already under attack.");
            return false;
        }
        if (underAttackBy(other).some(attacker => attacker !== player)) {
            player.sendMessage('Someone else is already fighting your opponent.');
            return false;
        }
    }
    return true;
};

/**
 * Whether attacking the other now is unprovoked: they have not swung at the player since the player last
 * came back from the dead.
 */
export const deservesSkull = (player: Player, other: Player): boolean => !combatStateOf(player).attackers.has(other);

/**
 * How a player fights another: their usual strategy, or the one given (a spell from the book), with the
 * Wilderness rules checked again before every swing, and the skull put on the first unprovoked one.
 */
export const pvpStrategy = (player: Player, other: Player, strategy: AttackStrategy = playerStrategy(player)): AttackStrategy => {
    return {
        ...strategy,
        check: (attacker: Actor, target: Actor): 'attack' | 'wait' | 'end' => {
            if (!canAttackPlayer(player, other)) {
                return 'end';
            }
            return strategy.check?.(attacker, target) ?? 'attack';
        },
        perform: (attacker: Actor, target: Actor) => {
            if (deservesSkull(player, other)) {
                skull(player);
            }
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
    const line = DEFEAT_MESSAGES[Math.floor(Math.random() * DEFEAT_MESSAGES.length)];
    return line.replace('{name}', loser.displayName);
};
