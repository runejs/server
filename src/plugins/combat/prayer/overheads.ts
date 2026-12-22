import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { combatStateOf, hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from '../core/combat-state';
import { queueHit } from '../core/hits';
import { distanceToFootprint } from '../core/reach';
import { isPraying, takePrayerPoints } from './prayers';

/**
 * The three overhead prayers with an effect of their own, as the game had them from September 2005 (2004scape
 * predates them, so the OSRS wiki is the reference): Smite takes a quarter of the damage dealt from a player's
 * prayer points, Redemption heals a quarter of the prayer level when a hit leaves less than a tenth of the
 * hitpoints and spends every point doing it, and Retribution strikes the enemies beside a dying player for up
 * to a quarter of the prayer level.
 */
export const REDEMPTION_GRAPHIC = 436;
export const RETRIBUTION_GRAPHIC = 437;
// UNVERIFIED (PY-2): the name is Jagex's; that it is heard as the graphic plays is read from the name. A recording of
// Redemption healing would settle it
export const REDEMPTION_SOUND = 'rs:sound/redemption_heal';
const GRAPHIC_HEIGHT = 0;

/**
 * A quarter of the prayer level, the measure the three share.
 */
const quarterOfPrayer = (player: Player): number => Math.floor(player.skills.prayer.levelForExp / 4);

/**
 * Smite: the attacker's prayer takes a quarter of the damage from the struck player's points, players only.
 */
export const smite = (source: Actor | null, target: Actor, damage: number): void => {
    if (!source || !isPlayer(source) || !isPlayer(target) || damage <= 0 || !isPraying(source, 'smite')) {
        return;
    }
    const drained = Math.floor(damage / 4);
    if (drained > 0) {
        takePrayerPoints(target, drained);
    }
};

/**
 * Redemption: a hit that leaves the player alive with less than a tenth of their hitpoints heals them a quarter
 * of their prayer level and empties their prayer, ending every prayer with it.
 */
export const redeem = (target: Actor): void => {
    if (!isPlayer(target) || !isPraying(target, 'redemption')) {
        return;
    }
    const hitpoints = hitpointsOf(target);
    const max = maxHitpointsOf(target);
    if (hitpoints <= 0 || hitpoints >= Math.floor(max / 10)) {
        return;
    }
    setHitpoints(target, Math.min(max, hitpoints + quarterOfPrayer(target)));
    target.playGraphics({ id: REDEMPTION_GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    target.playSound(REDEMPTION_SOUND);
    takePrayerPoints(target, target.skills.prayer.level);
};

/**
 * Retribution: as the player dies, everyone who has been fighting them and stands beside them is struck for
 * up to a quarter of the prayer level, a zero included.
 */
export const retribute = (player: Player, random: () => number = Math.random): void => {
    if (!isPraying(player, 'retribution')) {
        return;
    }
    player.playGraphics({ id: RETRIBUTION_GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    const max = quarterOfPrayer(player);
    for (const attacker of combatStateOf(player).attackers.keys()) {
        if (isDying(attacker) || distanceToFootprint(player, attacker) > 1) {
            continue;
        }
        const damage = Math.floor(random() * (max + 1));
        queueHit(attacker, {
            source: player,
            damage,
            kind: damage > 0 ? 'hit' : 'miss',
            combatType: 'melee',
            attackType: 'crush',
            delay: 0,
            accurate: true,
        });
    }
};
