import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { isNpc } from '@engine/world/actor/util';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { WATCH_DISTANCE } from '@engine/world/world';
import { inMultiwayArea } from '@plugins/combat/core/areas';
import { callOffFight } from '@plugins/combat/core/call-off';
import { onFightStart, startCombat } from '@plugins/combat/core/combat-loop';
import { combatStateOf, inCombat, isDying, underAttackBy } from '@plugins/combat/core/combat-state';
import { setNpcAttackRule } from '@plugins/combat/core/npc-attacks';
import { npcDetailsOf } from '@plugins/combat/core/npc-details';
import { flightCycles, flightDistance } from '@plugins/combat/core/projectiles';
import { npcSoundsOf } from '@plugins/combat/core/sounds';
import { npcStrategy } from '@plugins/combat/core/strategies/npc';
import { byItself, oneTickIn, pick, waits } from '../by-itself';

/**
 * The battle north of the Tree Gnome Village: "seemingly endless hordes of gnomes and Khazard troopers fight" (Jagex's own page of it, article
 * 2679, 23 December 2006). By five OSRS recordings that pass by it, 4005, 3279, 821, 822 and 1698 (plans/server/review/place-battlefield.md).
 *
 * UNVERIFIED (MT-88): that all of this was so in 2006, and what the recordings do not show: whether a player who strikes a fighter draws him off
 * his foe (with us he sees to his foe first, as any monster in a fight does). A film of 2005 to 2007 of somebody crossing the bridges would
 * settle it.
 */
const GNOMES = ['rs:gnome_troop:2247', 'rs:gnome_troop:2248', 'rs:gnome:2249', 'rs:gnome:2250', 'rs:gnome:2251'];
const RIDERS = 'rs:mounted_terrorbird_gnome:2252';
const TROOPERS = ['rs:khazard_trooper:2245', 'rs:khazard_trooper:2246'];
const FIGHTERS = [...GNOMES, RIDERS, ...TROOPERS];

/** How near a foe must stand to be set upon: all 30 recorded beginnings are at one tile or two. */
const SETS_UPON_WITHIN = 2;
/**
 * How often one with a foe that near does: a gnome in 26 of 253 ticks, a trooper upon a gnome in 4 of 252. A trooper leaves the riders alone, 257
 * ticks of 257, and a rider beside a trooper begins in none of 91; yet one such fight is under way as the recorder comes (1698), so once in a
 * while one does. How seldom is not known (MT-88).
 */
const GNOME_BEGINS_ONE_TICK_IN = 10;
const TROOPER_BEGINS_ONE_TICK_IN = 63;
const RIDER_BEGINS_ONE_TICK_IN = 200;

/** Heard by everybody ten tiles around, each blow, cry of pain and fall; a fall is so by itself (sounds.ts). */
const HEARD_WITHIN = 10;
/** gnome_hit: an arrow as it strikes, heard with it. */
const ARROW_STRIKES = 455;

/** A gnome cries out with one shot in twelve (5 of 62), a trooper the tick after a blow, after one in eleven (6 of 67). */
const GNOME_CRIES_ONE_IN = 12;
const TROOPER_CRIES_ONE_IN = 11;
const GNOME_CRIES = ['Tally ho!', 'Get out of our lands!', "You won't take us without a fight!"];
const TROOPER_CRIES = ['Argh, get the gnome!', 'Get off me, ya little pest!', "You'll regret that!"];

const isGnome = ({ key }: Npc): boolean => GNOMES.includes(key);
const isTrooper = ({ key }: Npc): boolean => TROOPERS.includes(key);
const isFighter = ({ key }: Npc): boolean => FIGHTERS.includes(key);

/** Whether the two are of the battle, and on either side of it. */
const areFoes = (one: Actor, other: Actor): boolean =>
    isNpc(one) && isNpc(other) && isFighter(one) && isFighter(other) && isTrooper(one) !== isTrooper(other);

/** Whom he sets upon of himself: a trooper no rider, though he strikes back at one. */
const isPrey = (npc: Npc, foe: Npc): boolean => areFoes(npc, foe) && !(isTrooper(npc) && foe.key === RIDERS);

/** The battle is for somebody to see and hear: with nobody near, no fight begins and those under way are left off. */
const isWatched = ({ position, instance }: Npc): boolean =>
    activeWorld.findNearbyPlayers(position, WATCH_DISTANCE * 2 + 1, instance.instanceId).length !== 0;

/** In the strip where one fights one, whoever has a fight already is let be, whether with a player or another. */
const isFreeToFight = (npc: Npc): boolean => inMultiwayArea(npc.position) || underAttackBy(npc).length === 0;

const setsUponFoe = (npc: Npc): void => {
    if (npc.interaction.active || isDying(npc) || inCombat(npc) || !isFreeToFight(npc)) {
        return;
    }
    const foes = activeWorld
        .findNearbyNpcs(npc.position, SETS_UPON_WITHIN * 2 + 1, npc.instance.instanceId)
        .filter(
            other =>
                isPrey(npc, other) &&
                !isDying(other) &&
                isFreeToFight(other) &&
                hasLineOfSight(npc.position, other.position, npc.size, other.size, npc.instance),
        );
    if (foes.length === 0 || !isWatched(npc)) {
        return;
    }
    startCombat(npc, pick(foes), npcStrategy(npc));
};

/** How often a fighter is asked whether anybody is still there to see him. */
const LOOKED_AT_EVERY = 10;

/** Leaves the fight off once nobody is near, whether he can get at his foe or not: he would go after him for good. */
const whileWatched = async (npc: Npc, foe: Npc): Promise<void> => {
    do {
        await waits(npc, LOOKED_AT_EVERY);
        if (!isWatched(npc)) {
            callOffFight(npc, foe);
        }
    } while (combatStateOf(npc).target === foe);
};

const heardAbout = ({ position, instance }: Actor, sound: number | undefined, clientDelay = 0): void => {
    if (sound !== undefined) {
        activeWorld.playLocationSound(position, instance.instanceId, sound, 1, HEARD_WITHIN, HEARD_WITHIN, clientDelay);
    }
};

/** A gnome's arrow, which strikes with a sound of its own; undefined for who fights hand to hand. */
const arrowOf = (npc: Npc) => npcDetailsOf(npc)?.combat?.attacks?.find(({ type }) => type === 'ranged')?.projectile?.profile;

const strikes: npcAttackActionHandler = ({ npc, target }) => {
    if (!areFoes(npc, target)) {
        return;
    }
    heardAbout(npc, npcSoundsOf(npc).attack);
    const arrow = arrowOf(npc);
    if (arrow) {
        heardAbout(target, ARROW_STRIKES, flightCycles(arrow, flightDistance(npc, target)));
    }
    if (isGnome(npc) && random() < 1 / GNOME_CRIES_ONE_IN) {
        npc.say(pick(GNOME_CRIES));
    }
};

const isStruck: combatHitActionHandler = async ({ source, target }) => {
    if (!source || !isNpc(target) || !areFoes(source, target)) {
        return;
    }
    heardAbout(target, npcSoundsOf(target).defend);
    if (isTrooper(target) && random() < 1 / TROOPER_CRIES_ONE_IN) {
        waits(target, 1).then(
            () => {
                if (!isDying(target)) {
                    target.say(pick(TROOPER_CRIES));
                }
            },
            () => undefined,
        );
    }
};

onFightStart('gnome-battlefield', (attacker, target) => {
    if (areFoes(attacker, target)) {
        // Fallen, there is nothing to leave off
        whileWatched(attacker as Npc, target as Npc).catch(() => undefined);
    }
});

// A gnome shoots at a trooper from beside him too, 33 times of 33, where a player that near is struck by some of them
setNpcAttackRule('gnome-battlefield', (npc, target, attack) => !isGnome(npc) || !areFoes(npc, target) || attack.type === 'ranged');

export default {
    pluginId: 'rs:gnome_battlefield',
    hooks: [
        { type: 'npc_init', npcs: GNOMES, handler: byItself(oneTickIn(GNOME_BEGINS_ONE_TICK_IN), setsUponFoe) },
        { type: 'npc_init', npcs: RIDERS, handler: byItself(oneTickIn(RIDER_BEGINS_ONE_TICK_IN), setsUponFoe) },
        { type: 'npc_init', npcs: TROOPERS, handler: byItself(oneTickIn(TROOPER_BEGINS_ONE_TICK_IN), setsUponFoe) },
        { type: 'npc_attack', npcs: FIGHTERS, handler: strikes },
        { type: 'combat_hit', npcs: FIGHTERS, targets: 'npc', handler: isStruck },
    ],
} satisfies ContentPlugin;
