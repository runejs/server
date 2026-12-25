import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { inMultiwayArea } from '../core/areas';
import { bystanders } from '../core/bystanders';
import { queueHit } from '../core/hits';
import { THROWN, fireProjectile, flightTicks, playerShotTicks } from '../core/projectiles';
import { strikeFirst } from '../core/pvp-terms';
import { distanceToFootprint } from '../core/reach';
import { playerRangedRoll, resolveSwing } from '../core/rolls';
import { playFightSound } from '../core/sounds';
import { registerSpecialAttack, setSpecialEnergy, specialEnergyOf } from '../core/specials';
import { shoot } from '../core/strategies/ranged';

/**
 * Chain-hit, from the specials of 14 June 2004: the axe is thrown for a tenth of the bar and, in a multi-way area,
 * springs from each creature it strikes to another, for another tenth a bounce, while the bar lasts. All of them are within three
 * tiles of the first and in its sight, and it is where the thrower and the next one stand that has to be multi-way (Lost City 377's
 * pvm_rune_thrownaxe.rs2). So one axe opens the three doors under Waterbirth Island, as Jagex's Knowledge Base says (article 2595).
 * One axe is spent for the whole chain.
 */
const ANIMATION = 1068;
const LAUNCH_GRAPHIC = 257;
const TRAVEL_GRAPHIC = 258;
// UNVERIFIED (MT-64), heard in no recording and on no film: chainshot by Jagex's name for the sound alone.
/** Heard for the throw and for each bounce, all in its tick (OSRS recording 1863: 11 for 11). */
const SOUND = 2528;
const BOUNCE_COST = 100;
const BOUNCE_REACH = 3;
const MAX_BOUNCES = 5;

/**
 * The next one the axe can spring to: a player or a fighting NPC near the first one struck, not yet struck this throw.
 */
const nextInChain = (attacker: Player, first: Actor, struck: Set<Actor>): Actor | undefined =>
    bystanders(attacker, first, first.position, BOUNCE_REACH * 2 + 1, 'ranged').find(
        other =>
            !struck.has(other) &&
            inMultiwayArea(other.position) &&
            hasLineOfSight(first.position, other.position, 1, isNpc(other) ? other.size : 1, attacker.instance),
    );

const chainHit = async (attacker: Player, target: Actor): Promise<void> => {
    const show = { animation: ANIMATION, launchGraphic: LAUNCH_GRAPHIC, travelGraphic: TRAVEL_GRAPHIC, sound: SOUND };
    const left = await shoot(attacker, target, show);
    if (left === null || !inMultiwayArea(attacker.position)) {
        return;
    }
    const struck = new Set<Actor>([target]);
    let from = target;
    // Each bounce leaves as the throw before it lands: the first lands as any thrown weapon (playerShotTicks)
    let delay = playerShotTicks(THROWN, distanceToFootprint(attacker, target));
    for (let bounce = 0; bounce < MAX_BOUNCES && specialEnergyOf(attacker) >= BOUNCE_COST; bounce++) {
        const next = nextInChain(attacker, target, struck);
        if (!next) {
            return;
        }
        if (isPlayer(next)) {
            strikeFirst(attacker, next, 'ranged');
        }
        setSpecialEnergy(attacker, specialEnergyOf(attacker) - BOUNCE_COST);
        const distance = distanceToFootprint(from, next);
        delay += flightTicks(fireProjectile(from, next, TRAVEL_GRAPHIC, distance, THROWN));
        playFightSound([attacker, next], SOUND);
        queueHit(next, await resolveSwing(attacker, next, playerRangedRoll(attacker), 'ranged', delay));
        struck.add(next);
        from = next;
    }
};

registerSpecialAttack('rs:rune_thrownaxe', chainHit);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_rune_thrownaxe',
    hooks: [],
};

export default plugin;
