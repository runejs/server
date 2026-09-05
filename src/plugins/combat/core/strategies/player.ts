import type { Player } from '@engine/world/actor/player/player';
import type { AttackStrategy } from '../strategy';
import { isRangedWeapon, wieldedWeapon } from '../weapons';
import { melee } from './melee';
import { ranged } from './ranged';

/**
 * How a player fights with what they wield: a bow shoots, anything else strikes.
 */
export const playerStrategy = (player: Player): AttackStrategy => (isRangedWeapon(wieldedWeapon(player)) ? ranged : melee);
