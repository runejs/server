import type { CombatHit, CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import type { NpcDefeatAction } from '@engine/action/pipe/npc-defeat.action';
import type { PlayerDefeatAction } from '@engine/action/pipe/player-defeat.action';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import { QueueType } from '@engine/world/actor/tick-queue';
import type { Graphic } from '@engine/world/actor/update-flags';
import { DamageType } from '@engine/world/actor/update-flags';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { logger } from '@runejs/common';
import { blockAnimationFor } from './attack-styles';
import {
    beatenBy,
    combatStateOf,
    forgetDamage,
    hitpointsOf,
    isWhole,
    markInCombat,
    maxHitpointsOf,
    rememberAttack,
    setHitpoints,
    topDamageDealer,
} from './combat-state';
import { die } from './death';
import { departuresOf, isOutOfReach } from './departure';
import { goesUnnoticed, missesUnnoticed, npcDetailsOf } from './npc-details';
import { wieldsRequiredWeapon } from './npc-rules';
import { npcSoundsOf, playFightSound } from './sounds';

/**
 * A hit on its way to a target.
 */
export interface PendingHit extends CombatHit {
    source: Actor | null;
    // Ticks until it lands: none for melee, more for a projectile the further it flies
    delay: number;
    // Runs as it lands, before content hears of it: an arrow falls where it struck. With the damage it inflicts, which is no more than was
    // left, where the hit's own is what was rolled
    landed?: (inflicted: number) => void;
    // Whether the target shows a splat; a spell that splashes shows its splash instead
    splat?: boolean;
    // Whether the accuracy roll succeeded: a success may still roll no damage, which is a zero, not a miss
    accurate?: boolean;
    // What content has the target show in place of the blow's own impact (Ahrim's aura)
    shows?: Graphic;
    // The poison severity the blow carries, when the weapon, ammunition or creature is venomous
    poison?: number;
}

const splatType = (kind: CombatHit['kind']): DamageType => {
    switch (kind) {
        case 'hit':
            return DamageType.DAMAGE;
        case 'poison':
            return DamageType.POISON;
        default:
            return DamageType.NO_DAMAGE;
    }
};

/**
 * Puts a hit on the target's queue as a soft script: it lands when the target's queue next runs, through delays and
 * modal interfaces alike, and is dropped if the target leaves the world first. With no delay that is the target's
 * next turn, and since NPCs take their turns before players, an NPC's melee hit on a player lands in the same tick as
 * its swing while a player's hit on an NPC lands the tick after.
 *
 * Soft, not strong, though OSRS queues damage as strong. What strong adds there is already done: our queue closes a
 * player's modal interface when a soft task is requested, so a hit closes the bank at the attack, not when its
 * projectile lands (measured in the client). Strong here would also clear the player's weak tasks, which our skilling
 * loops are (woodcutting, mining, cooking and the rest), so every hit would stop them. Content that a hit should break
 * listens for `combat_hit` (the home teleport). A ring of recoil's return blow is a hit like any other: the recordings
 * show every hit that lands closing the player's open interface (85 of 85, plans/server/review/combat-hits.md UA-1), and
 * a shot closing it as it is made, never in flight or as it lands (21 of 21).
 *
 * A player who teleports leaves the blow behind (departure.ts), and so does one who is taken into a place of their own or out of it, whatever
 * it was: out of the Fight Cave, off Pest Control's island.
 */
export const queueHit = (target: Actor, hit: PendingHit): void => {
    const sentTo = whereaboutsOf(target);
    // Lost, it shuts nothing as it comes due: what they have open by then is opened where they are now
    const isVoid = (): boolean => isLost(target, hit, sentTo);
    target.tickQueue.requestTicks({ ticks: Math.max(0, hit.delay), type: QueueType.SOFT, isVoid }).then(
        () => arrive(target, hit, sentTo).catch(error => logger.error('Error landing a hit', error)),
        () => undefined,
    );
};

/** Where a target is as a blow is sent at them: the place, and how many teleports they have made. */
interface Whereabouts {
    instance: Actor['instance'];
    departures: number;
}

const whereaboutsOf = (target: Actor): Whereabouts => ({ instance: target.instance, departures: departuresOf(target) });

/** Whether a blow comes to nothing: its target is in another place by now, or has teleported from under it, or is about to. */
const isLost = (target: Actor, { source }: PendingHit, { instance, departures }: Whereabouts): boolean =>
    target.instance !== instance || (!!source && (departures !== departuresOf(target) || isOutOfReach(target)));

/**
 * Lands a hit that has come due, unless it is lost; damage no one dealt waits for a target who teleports.
 */
const arrive = async (target: Actor, hit: PendingHit, sentTo: Whereabouts): Promise<void> => {
    if (isLost(target, hit, sentTo)) {
        return;
    }
    if (isOutOfReach(target)) {
        queueHit(target, { ...hit, delay: 1 });
    } else {
        await land(target, hit);
    }
};

export interface DamageOptions {
    damage: number;
    // Who dealt it, credited and fought back against; none for a hazard, which neither draws retaliation nor counts
    // as being attacked for the single-way rules
    source?: Actor | null;
    // A red splat, or a green one for poison
    kind?: 'hit' | 'poison';
    // Ticks until it lands
    delay?: number;
    // A ring of recoil's return blow, which no ring recoils from in turn
    recoil?: boolean;
    // It strikes though nobody does (a cart, a crane, a thing thrown by itself), so the shield or the armour is heard when it does nothing.
    // Not for what hurts without a blow: a fall, a burn, poison
    unowned?: boolean;
    // Lands now and not on the target's queue: Lost City's ~damage_self, a script hurting its own player. A script that goes on after
    // a wait does so behind that turn's queue, so a hit put on it would come a tick after the script's own lines
    atOnce?: boolean;
}

/**
 * Deals damage that is no swing's, as a boss's special or a hazard does: it lands like any hit (the splat, the
 * `combat_hit` hooks, a defeat or a death), but no roll is made and no protection prayer turns it aside.
 */
export const dealDamage = (
    target: Actor,
    { damage, source = null, kind = 'hit', delay = 0, recoil, unowned, atOnce = false }: DamageOptions,
): void => {
    const hit: PendingHit = { source, damage: Math.max(0, damage), kind: damage > 0 ? kind : 'miss', delay, recoil, unowned };
    if (!atOnce) {
        queueHit(target, hit);
        return;
    }
    if (isPlayer(target)) {
        target.interfaceState.closeAllSlots();
    }
    arrive(target, hit, whereaboutsOf(target)).catch(error => logger.error('Error landing a hit', error));
};

/**
 * The target's block, shown as the attack is made: at once for a blow, and `clientDelay` client cycles on for anything that
 * flies, when it comes in. Recorded: 12,344 of 12,467 delayed blocks carry their projectile's own landing cycle, and an NPC
 * struck hand to hand blocks undelayed in the tick of the swing, its hit a tick later. Not shown while the target is
 * animating this tick already: an attack outranks a block. A blow may have a player do something of its own in its place.
 */
export const showBlock = (target: Actor, clientDelay = 0, instead?: number): void => {
    if (target.updateFlags.animation !== null) {
        return;
    }
    const block = isPlayer(target) && instead !== undefined ? instead : blockAnimationOf(target);
    if (block !== undefined) {
        target.playAnimation({ id: block, delay: clientDelay });
    }
};

/**
 * Shows the splat and the health bar. The client draws two a tick on an actor; a hit that finds no free slot keeps its
 * damage and shows its splat on the next tick.
 */
const showSplat = (target: Actor, hit: PendingHit, remaining: number): void => {
    const type = splatType(hit.kind);
    const max = maxHitpointsOf(target);
    if (target.updateFlags.addDamage(hit.damage, type, remaining, max) !== null) {
        return;
    }
    target.tickQueue.requestTicks({ ticks: 1, type: QueueType.SOFT }).then(
        () => target.updateFlags.addDamage(hit.damage, type, hitpointsOf(target), max),
        () => undefined,
    );
};

const blockAnimationOf = (target: Actor): number | undefined => {
    if (isPlayer(target)) {
        return blockAnimationFor(target);
    }
    if (isNpc(target)) {
        return npcDetailsOf(target)?.combatAnimations?.defend;
    }
    return undefined;
};

/**
 * An NPC cries out to the player who struck it in the tick the hit lands, by hand, bow, spell or special, on a zero too, and not
 * where a spell splashed. Recorded in OSRS: 26,571 of 26,828 cries come with the splat and undelayed, 1,174 of 1,175 zeros have one
 * (wt/music-tools/ear/crytick.py). On film: JmlR1NcDkGI (30 September 2006), 3:05.7 to 3:25.5, the Count 0.57 to 0.66 seconds after
 * each swing of a battleaxe; 3eX72hQ7-PU and SJXpaIaoze0 (2013), 1.2 seconds after 56 shots of a bow, whatever the arrow's own flight.
 */
const cryOut = (target: Actor, { source, kind, recoil, splat, accurate }: PendingHit): void => {
    // A spell that binds shows no splat either, but struck; a shove or a splash did not
    const struck = splat !== false || accurate === true;
    if (source && struck && isNpc(target) && kind !== 'poison' && !recoil) {
        playFightSound([source], npcSoundsOf(target).defend);
    }
};

/**
 * How many hits have landed on each actor, and which of them left it nothing. Hits due in one tick land one behind the other before the
 * first has been told to content, so that by the death it is known whether one landed behind the killing one (death.ts).
 */
const landings = new WeakMap<Actor, { landed: number; killing: number }>();

/** Counts the hit in; whether another has landed behind the one that killed is asked once content has heard of it. */
const countLanding = (target: Actor, kills: boolean): (() => boolean) => {
    const count = landings.get(target) ?? { landed: 0, killing: 0 };
    landings.set(target, count);
    count.landed++;
    if (kills) {
        count.killing = count.landed;
    }
    return () => count.landed > count.killing;
};

/**
 * Lands a hit: takes the hitpoints, shows the splat, has an NPC cry out, credits the source, tells content through
 * `combat_hit`, and starts the death when nothing is left.
 */
export const land = async (target: Actor, hit: PendingHit): Promise<void> => {
    const state = combatStateOf(target);
    if (state.dying) {
        return;
    }
    // Someone's blow at a player a hold keeps unhurt; a fall or a trap, which is no one's, still hurts them
    if (hit.source && isPlayer(target) && target.lock.unhurt) {
        return;
    }

    // A hit takes no more than is left; that is the damage shown, credited and rewarded
    const before = hitpointsOf(target);
    const damage = Math.min(hit.damage, before);
    const remaining = before - damage;
    const hitBehind = countLanding(target, before > 0 && remaining === 0);
    hit = { ...hit, damage };
    if (state.damageLog.size + state.damageByAbsent.size !== 0 && isWhole(target)) {
        // It has healed in full since the last blow, by whatever means: Lost City 377 clears the hero points then
        forgetDamage(target);
    }
    setHitpoints(target, remaining);
    if (hit.splat !== false) {
        showSplat(target, hit, remaining);
    }
    cryOut(target, hit);

    if (hit.source) {
        if (goesUnnoticed(hit.source) || (hit.accurate === false && missesUnnoticed(hit.source))) {
            hit.unnoticed = true;
        }
        rememberAttack(target, hit.source, hit.damage, hit.unnoticed);
        if (!hit.unnoticed) {
            markInCombat(target);
        }
        markInCombat(hit.source);
    }

    hit.landed?.(damage);

    const { source, delay: _delay, landed: _landed, splat, accurate: _accurate, poison: venom, ...struck } = hit;
    const action: CombatHitAction = { hit: splat === false ? { ...struck, unseen: true } : struck, source, target, poison: venom };
    await target.actionPipeline.call('combat_hit', action);

    // Read again rather than trusting `remaining`: a combat_hit hook may have healed the target
    if (hitpointsOf(target) === 0 && !state.dying && !(await spared(target, source))) {
        // The death runs for its own ticks; the hit that caused it has landed
        const killer = topDamageDealer(state);
        // Poison is nobody's blow: whoever gets the kill hears that
        die(target, killer, { hitBehind: hitBehind(), struckBy: source ?? killer }).catch(error =>
            logger.error('Error running a death', error),
        );
    }
};

/**
 * Whether an actor brought to nothing lives on. A player lives on when content spares them through
 * `player_defeat`. An NPC that only certain weapons can finish (`combat.death_requires`) is restored to full
 * hitpoints when the blow came from anything else, as the Black Knight Titan is without Excalibur; then content may
 * spare it through `npc_defeat`.
 */
const spared = async (target: Actor, source: Actor | null): Promise<boolean> => {
    if (isPlayer(target)) {
        let spare = false;
        const action: PlayerDefeatAction = { player: target, killer: source, spare: () => (spare = true) };
        await target.actionPipeline.call('player_defeat', action);
        return spare;
    }
    if (!isNpc(target)) {
        return false;
    }
    const npc = target;
    const beater = beatenBy(npc, source);
    const killer = beater && isPlayer(beater) ? beater : null;
    const requirement = npcDetailsOf(npc)?.combat?.deathRequires;
    if (requirement && !(killer && wieldsRequiredWeapon(killer, requirement))) {
        setHitpoints(npc, maxHitpointsOf(npc));
        if (requirement.message) {
            killer?.sendMessage(requirement.message);
        }
        return true;
    }
    let spare = false;
    const action: NpcDefeatAction = { npc, killer: beater, spare: () => (spare = true) };
    await npc.actionPipeline.call('npc_defeat', action);
    return spare;
};
