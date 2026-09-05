import type { Player } from '@engine/world/actor/player/player';
import { autocastSpellOf, isAutocasting } from '../autocast';
import type { AttackStrategy } from '../strategy';
import { isRangedWeapon, wieldedWeapon } from '../weapons';
import { magic } from './magic';
import { melee } from './melee';
import { ranged } from './ranged';

/**
 * How a player fights with what they wield: a staff set to autocast casts, a bow shoots, anything else strikes.
 */
export const playerStrategy = (player: Player): AttackStrategy => {
    const spell = isAutocasting(player) ? autocastSpellOf(player) : null;
    if (spell) {
        return magic(spell, { autocast: true });
    }
    return isRangedWeapon(wieldedWeapon(player)) ? ranged : melee;
};
