import { random, randomBetween } from '@engine/util/rng';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import type { Position } from '@engine/world/position';
import { isPraying } from '../prayer/prayers';
import { combatStateOf } from './combat-state';
import { drainCurrentStat } from './effects';
import { npcEffectiveLevel, roll } from './formulas';
import { queueHit } from './hits';
import { npcDetailsOf } from './npc-details';
import { DRAGONFIRE, fireProjectile, flightDistance, flightTicks } from './projectiles';
import { gapsBetween, withinMeleeReach } from './reach';
import { playerDefenceRoll } from './rolls';
/**
 * Dragonfire as 2004scape's `npc/scripts/dragon.rs2` and `quest_dragon/scripts/elvarg.rs2` have it. A dragon
 * with a `combat.dragonfire` block breathes instead of biting on a share of its turns at melee range (a quarter
 * for every dragon of 2006), by the `chromatic` rules of the world's dragons or Elvarg's hotter `elvarg` ones.
 */

export const ANTI_DRAGON_SHIELD = 1540;
const BREATH_ANIMATION = 84;
const BREATH_GRAPHIC = 1;
const BREATH_HEIGHT = 92;
// 2004scape's `dragonbreath`, matched to the cache by content
const BREATH_SOUND = 585;

// Elvarg's breath from afar: the fire blast's flight and impact, and its impact's sound as it lands, once each breath and none as it
// leaves: heard some thirty times on a film of 23 March 2013 (3eX72hQ7-PU, 35:48 to 37:04), the game of August 2007
// UNVERIFIED (CB-36): that sound in 2006, as the film is of after her lair was made anew; and the metal dragons', for whom the fire
// wave's cast sound stands in. OSRS plays `dragonslayer_dragonball` (3749, recorded), which came after the 435. A film with sound of
// either breathing from afar before 2007 would settle it.
const FIREBLAST_TRAVEL = 130;
const FIREBLAST_IMPACT = 131;
const FIREBLAST_HIT_SOUND = 'rs:sound/fireblast_hit';
const METAL_BREATH_SOUND = 162;

/**
 * An antifire potion lasts six minutes (`%dragonresist = map_clock + 600`).
 */
export const ANTIFIRE_TICKS = 600;

export const antifireActive = (player: Player): boolean =>
    typeof player.metadata.antifireUntil === 'number' && player.tickQueue.currentTick < player.metadata.antifireUntil;

export const drinkAntifire = (player: Player): void => {
    player.metadata.antifireUntil = player.tickQueue.currentTick + ANTIFIRE_TICKS;
};

const wearsShield = (player: Player): boolean => player.getEquippedItem('off_hand')?.itemId === ANTI_DRAGON_SHIELD;

/**
 * What a dragon's fire says of each protection, as the breath leaves it and the shield's before the potion's: a green dragon on a video
 * of 20 September 2006 (lSV2whAirvY, 0:40, Protect from Magic and no shield), black ones on another of 2 January 2007 (EyrELRk80sI, from
 * 0:09, the shield and an antifire potion), and the potion's words at the King Black Dragon on 14 September 2006 (7nY0kuIooZk, 0:18).
 */
const SHIELD_ABSORBS = 'Your shield absorbs most of the dragon fire!';
const PRAYERS_RESIST = 'Your prayers resist some of the dragon fire!';
const POTION_PROTECTS = "Your potion protects you from the heat of the dragon's breath!";

/**
 * The breath of a dragon of the world: thirty at most, fifty when its magic roll beats the player's defence; the
 * anti-dragon shield holds it to five and Protect from Magic to ten; an antifire potion takes fifteen off.
 */
const chromaticMaxHit = (npc: Npc, player: Player): number => {
    let maxHit = 30;
    if (wearsShield(player)) {
        maxHit = 5;
        player.sendMessage(SHIELD_ABSORBS);
    } else if (isPraying(player, 'protect_from_magic')) {
        maxHit = 10;
        player.sendMessage(PRAYERS_RESIST);
    } else {
        const attackType = npcDetailsOf(npc)?.combat?.attackType ?? 'slash';
        const attackRoll = roll(npcEffectiveLevel(npc.skills.magic.level), 0);
        if (randomBetween(0, attackRoll) > randomBetween(0, playerDefenceRoll(player, attackType))) {
            maxHit += 20;
            player.sendMessage("You're horribly burnt by the dragon fire!");
        } else {
            player.sendMessage('You manage to resist some of the dragon fire!');
        }
    }
    if (antifireActive(player)) {
        maxHit -= 15;
        player.sendMessage(POTION_PROTECTS);
    }
    return maxHit;
};

/**
 * Elvarg's breath: seventy at most. The shield takes sixty off, and with it the prayer and the potion three each;
 * without it they take fifteen each.
 */
// UNVERIFIED (CB-56): that she says nothing of how a player without the shield took her fire, and says both the shield's line and the
// prayer's to one with both, as Lost City 377 has it (elvarg.rs2). The one film of a player without it at her hides the chatbox
// (2TJp-tnFyxc, 27 June 2006). A film of her fire on such a player with the chat in view would settle it.
const elvargMaxHit = (player: Player): number => {
    let maxHit = 70;
    if (wearsShield(player)) {
        player.sendMessage(SHIELD_ABSORBS);
        maxHit -= 60;
        if (isPraying(player, 'protect_from_magic')) {
            maxHit -= 3;
            player.sendMessage(PRAYERS_RESIST);
        }
        if (antifireActive(player)) {
            maxHit -= 3;
            player.sendMessage(POTION_PROTECTS);
        }
    } else {
        if (isPraying(player, 'protect_from_magic')) {
            maxHit -= 15;
        }
        if (antifireActive(player)) {
            maxHit -= 15;
        }
    }
    return maxHit;
};

/**
 * The most a breath can burn this player for, after their shield, prayer and potion, and telling them how it was
 * taken. Never below nothing.
 */
export const dragonfireMaxHit = (npc: Npc, player: Player): number => {
    const rules = npcDetailsOf(npc)?.combat?.dragonfire?.rules ?? 'chromatic';
    return Math.max(0, rules === 'elvarg' ? elvargMaxHit(player) : chromaticMaxHit(npc, player));
};

/**
 * Whether this turn of the dragon's is breath rather than a bite.
 */
export const breathesThisTurn = (npc: Npc, target: Actor): boolean => {
    const dragonfire = npcDetailsOf(npc)?.combat?.dragonfire;
    return dragonfire !== undefined && isPlayer(target) && random() < dragonfire.chance;
};

/**
 * How long after the breath beside a player its burn shows, where a bite's shows at once. Recorded in OSRS of green, mithril, red,
 * black, blue and steel dragons (1149, 90, 552, 3023 and 91), against 210 of 223 bites at once; and Elvarg's on film: 3.0 seconds from
 * a bite to a breath and 1.8 from a breath to a bite, 11 times (YouTube, zmYEl97Smxs, 21 July 2006).
 */
const BREATH_LANDS_AFTER = 1;

/**
 * The breath: the animation, the fire graphic and the sound, then a hit of up to the protected maximum that no
 * protection prayer turns aside; Elvarg's also takes a tenth of the player's prayer.
 */
export const breathe = (npc: Npc, player: Player): void => {
    const dragonfire = npcDetailsOf(npc)?.combat?.dragonfire;
    const rules = dragonfire?.rules ?? 'chromatic';
    player.interfaceState.closeAllSlots();
    npc.playAnimation(dragonfire?.animation ?? BREATH_ANIMATION);
    npc.playGraphics({ id: BREATH_GRAPHIC, delay: 0, height: BREATH_HEIGHT });
    player.playSound(BREATH_SOUND);
    const maxHit = dragonfireMaxHit(npc, player);
    if (rules === 'elvarg') {
        drainCurrentStat(player, 'prayer', 0, 10);
    }
    const damage = randomBetween(0, maxHit);
    queueHit(player, { source: npc, damage, kind: damage > 0 ? 'hit' : 'miss', delay: BREATH_LANDS_AFTER });
};

/**
 * The breath from afar, as Elvarg's `elvarg_dragon_fire_ap`: the fire blast flies at the player and the hit lands
 * with it, `(51 - 5 + 10 × distance)` client cycles later; the same maximum as the breath at close range.
 */
export const breatheFromAfar = (npc: Npc, player: Player): void => {
    const dragonfire = npcDetailsOf(npc)?.combat?.dragonfire;
    const rules = dragonfire?.rules ?? 'chromatic';
    // Its own breath from afar if its config says how (the metal dragons'), else Elvarg's fire blast
    const far = dragonfire?.farBreath;
    player.interfaceState.closeAllSlots();
    npc.playAnimation(far?.animation ?? BREATH_ANIMATION);
    if (far?.launch !== undefined) {
        npc.playGraphics({ id: far.launch, delay: 0, height: BREATH_HEIGHT });
    }
    const distance = flightDistance(npc, player);
    const cycles = fireProjectile(npc, player, far?.travel ?? FIREBLAST_TRAVEL, distance, far?.profile ?? DRAGONFIRE);
    if (far) {
        player.playSound(METAL_BREATH_SOUND);
    } else {
        player.playSound(FIREBLAST_HIT_SOUND, 1, cycles);
    }
    const impact = far ? far.impact : FIREBLAST_IMPACT;
    if (impact !== undefined) {
        player.playGraphics({ id: impact, delay: cycles, height: BREATH_HEIGHT });
    }
    const maxHit = dragonfireMaxHit(npc, player);
    if (rules === 'elvarg') {
        drainCurrentStat(player, 'prayer', 0, 10);
    }
    const damage = randomBetween(0, maxHit);
    queueHit(player, { source: npc, damage, kind: damage > 0 ? 'hit' : 'miss', delay: flightTicks(cycles) });
};

/**
 * How a dragon that breathes from afar fights this turn, and whether it changes its mind for the next, as Lost City 377 has it from a word
 * of Jagex's of 2024: keeping its distance it breathes, and half the time closes in; up close a metal dragon goes back to its distance
 * one time in eight, then breathes or bites as any dragon does. Iron and steel dragons are recorded breathing both ways at a player
 * beside them (OSRS: 9 flying, 13 near).
 *
 * A metal dragon never closes in on a player who is not beside it already (dragon.rs2: "metal dragons never switch to melee if you are out of
 * range"; recorded breathing at players two, three and four tiles off): sent to bite one it could not get at, it stood idle for good.
 */
export const BREATH_CLOSES_IN = 1 / 2;
export const BREATH_BACKS_OFF = 1 / 8;

/**
 * Elvarg breathes by where one stands when her turn comes: beside her the flame, on two films, some ninety attacks with twenty-three breaths
 * among them, and never the bolt (zmYEl97Smxs, 21 July 2006, 1:48 to 3:43; VPxaojkZOF4, 5 December 2006, 3:38 to 5:30); anywhere else that
 * she sees one, the bolt. The one in eight for going back to it is of the game after her lair was made anew.
 */
// UNVERIFIED (CB-62): that who has been beside her and then goes off is sent the bolt again. No film shows it of one player; 2TJp-tnFyxc (27
// June 2006) has her up close with one at 0:17 to 0:26 and sending bolts at another across the ruins at 0:49, and the same state should
// have the same answer: or whoever stepped behind a rock could shoot her dead unharmed. A film of 2006 of somebody who runs from her and is
// still in her sight would settle it.
export const breathesByPlace = (npc: Npc): boolean => npcDetailsOf(npc)?.combat?.dragonfire?.rules === 'elvarg';

/**
 * Whether a dragon that has its breath for afar must use it at this target: a metal dragon at anybody not beside it, whatever it was about to do;
 * Elvarg when her bolt is due.
 */
export const mustBreatheFromAfar = (npc: Npc, target: Actor): boolean =>
    breathesByPlace(npc) ? boltIsDue(npc, target) : !withinMeleeReach(npc, target);

/** This near, a step more may bring her beside them in the same turn. */
const A_STEP_OFF = 2;

/** Where she stood as she last breathed from afar, until she fights beside somebody again. */
const lastBoltFrom = new WeakMap<Npc, Position>();

/** Notes how she spends her turn, and where when it is a bolt. */
export const breathesFrom = (npc: Npc, afar: boolean): void => {
    if (afar) {
        lastBoltFrom.set(npc, npc.position.copy());
    } else {
        lastBoltFrom.delete(npc);
    }
};

/**
 * Whether her bolt is due: it is her turn, and one is not beside her nor to be with a step, or her step has not brought her there. One who
 * stands where she stood for the last bolt has no step to wait for: a wall bars her way, and her bolts go on four ticks apart, as on film
 * (2TJp-tnFyxc, 27 June 2006, 0:49).
 */
export const boltIsDue = (npc: Npc, target: Actor): boolean => {
    const now = npc.tickQueue.currentTick;
    const turn = combatStateOf(npc).nextAttackTick;
    if (!breathesByPlace(npc) || now < turn || withinMeleeReach(npc, target)) {
        return false;
    }
    const { dx, dy } = gapsBetween(npc, target);
    return Math.max(dx, dy) > A_STEP_OFF || now > turn || lastBoltFrom.get(npc)?.equals(npc.position) === true;
};
