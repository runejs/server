import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { inMultiwayArea } from '../core/areas';
import { isDying } from '../core/combat-state';
import { queueHit } from '../core/hits';
import { npcDetailsOf } from '../core/npc-details';
import { THROWN, fireProjectile, flightTicks, playerShotTicks } from '../core/projectiles';
import { distanceToFootprint } from '../core/reach';
import { playerRangedRoll, resolveSwing } from '../core/rolls';
import { playFightSound } from '../core/sounds';
import { registerSpecialAttack, setSpecialEnergy, specialEnergyOf } from '../core/specials';
import { shoot } from '../core/strategies/ranged';

/**
 * Chain-hit, from the specials of 14 June 2004: the axe is thrown for a tenth of the bar and, in a multi-way area,
 * springs from each creature it strikes to the next one near it, for another tenth a bounce, while the bar lasts.
 * One axe is spent for the whole chain.
 */
const ANIMATION = 1068;
const LAUNCH_GRAPHIC = 257;
const TRAVEL_GRAPHIC = 258;
/** Heard for the throw and for each bounce, all in its tick (OSRS recording 1863: 11 for 11). */
const SOUND = 2528;
const BOUNCE_COST = 100;
const BOUNCE_REACH = 3;
const MAX_BOUNCES = 5;

/**
 * The next creature the axe can spring to: a fighting NPC near the last one struck, not yet struck this throw.
 */
const nextInChain = (attacker: Player, from: Actor, struck: Set<Actor>): Actor | undefined =>
    activeWorld
        .findNearbyNpcs(from.position, BOUNCE_REACH * 2 + 1, attacker.instance.instanceId)
        .find(npc => !struck.has(npc) && !isDying(npc) && npcDetailsOf(npc)?.combat !== undefined);

const chainHit = async (attacker: Player, target: Actor): Promise<void> => {
    const show = { animation: ANIMATION, launchGraphic: LAUNCH_GRAPHIC, travelGraphic: TRAVEL_GRAPHIC, sound: SOUND };
    const left = await shoot(attacker, target, show);
    if (left === null || !inMultiwayArea(target.position)) {
        return;
    }
    const struck = new Set<Actor>([target]);
    let from = target;
    // Each bounce leaves as the throw before it lands: the first lands as any thrown weapon (playerShotTicks)
    let delay = playerShotTicks(THROWN, distanceToFootprint(attacker, target));
    for (let bounce = 0; bounce < MAX_BOUNCES && specialEnergyOf(attacker) >= BOUNCE_COST; bounce++) {
        const next = nextInChain(attacker, from, struck);
        if (!next) {
            return;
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
