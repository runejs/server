import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { combatStateOf, hitpointsOf, isDying, maxHitpointsOf, setHitpoints, topDamageDealer } from '@plugins/combat/core/combat-state';
import { die } from '@plugins/combat/core/death';
import { drainStat } from '@plugins/combat/core/effects';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { COUNT, GARLIC, HAMMER, QUEST_ID, STAKE, carries, stageOf } from './stages';

/**
 * Count Draynor's rules, 2004scape's count_draynor.rs2: garlic weakens him, and only a stake driven in with a hammer
 * finishes him; anything else at no hitpoints and he regenerates. Each player raises a Count of their own (coffin.ts),
 * who lets go of them, and vanishes, once they are gone, more than ten tiles off or on another floor.
 */

/** 2004scape's chance, while the player carries garlic and the Count is not at full health, of the message alone. */
const GARLIC_MESSAGE_CHANCE = 64;
/** What the garlic takes the first time, from a Count at full health: npc_statsub, never below nothing. */
export const GARLIC_WEAKENS: [SkillName, number][] = [
    ['hitpoints', 10],
    ['attack', 10],
    ['strength', 10],
    ['defence', 40],
];
export const WEAKENED_MESSAGE = 'The vampire seems to weaken.';

export type GarlicEffect = 'weakens' | 'message' | 'none';

/**
 * What the garlic does as the Count swings or is struck: it weakens him if he is at full health, and otherwise the
 * message alone, one time in 64. `roll` is a whole number below 64.
 */
export const garlicEffect = (carriesGarlic: boolean, hitpoints: number, baseHitpoints: number, roll: number): GarlicEffect => {
    if (!carriesGarlic) {
        return 'none';
    }
    if (hitpoints === baseHitpoints) {
        return 'weakens';
    }
    return roll === 0 ? 'message' : 'none';
};

export type StakeOutcome = 'regenerates' | 'cannotPush' | 'staked';

/** What becomes of the Count at no hitpoints, by what the player who did him the most damage carries. */
export const stakeOutcome = (hasStake: boolean, hasHammer: boolean): StakeOutcome => {
    if (!hasStake) {
        return 'regenerates';
    }
    return hasHammer ? 'staked' : 'cannotPush';
};

// UNVERIFIED (CB-57): that he is whole again at once without a stake or a hammer, and both his lines, are Lost City 377's
// (count_draynor.rs2). On no film of the Count found so far. One of a player who comes without either would settle it.
export const STAKE_MESSAGES: { [outcome in StakeOutcome]: string[] } = {
    regenerates: ['The vampire seems to regenerate!'],
    cannotPush: ["You're unable to push the stake far enough in!", 'The vampire seems to regenerate!'],
    staked: ["You hammer the stake into the vampire's chest!"],
};

/** The player driving the stake in (Jagex's human_stake). */
const STAKE_ANIMATION = 806;
/** Recording 3275: the message comes the tick after the blow that empties him, and the quest two ticks after that. */
const STAKE_DELAY_TICKS = 1;
const COMPLETE_DELAY_TICKS = 2;
/** 2004scape's ai_timer: he goes when his player is further off than this, or elsewhere. */
// UNVERIFIED (CB-58): both, and that another click on the coffin raises a new one, are Lost City 377's too (count_draynor.rs2,
// quest_vampire.rs2). A film of a player who raises him and walks off, up to 2007, would settle them.
const LEASH_TILES = 10;
/** 2004scape's npc_add duration: he goes after this long whatever happens. */
const LIFETIME_TICKS = 500;

interface CountState {
    owner: Player;
    // The stake is in: what is left is his death and the quest's end
    staked: boolean;
}

const counts = new WeakMap<Npc, CountState>();
const countOf = new WeakMap<Player, Npc>();

const isCount = (npc: Npc): boolean => npc.key === COUNT;

/** The player's own Count, while he is in the world and not yet staked. */
export const risenCountOf = (player: Player): Npc | null => {
    const count = countOf.get(player);
    return count?.exists && !isDying(count) ? count : null;
};

const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

const strayed = (count: Npc, player: Player): boolean =>
    !isOnline(player) ||
    player.position.level !== count.position.level ||
    Math.max(Math.abs(player.position.x - count.position.x), Math.abs(player.position.y - count.position.y)) > LEASH_TILES;

/**
 * Makes `count` the player's: he goes when the player strays (checked every tick, as 2004scape's ai_timer) or when his
 * time is up.
 */
export const claimCount = (count: Npc, player: Player): void => {
    counts.set(count, { owner: player, staked: false });
    countOf.set(player, count);
    void (async () => {
        for (let tick = 0; tick < LIFETIME_TICKS; tick++) {
            await activeWorld.ticks(1);
            if (!count.exists || isDying(count) || counts.get(count)?.staked) {
                return;
            }
            if (strayed(count, player)) {
                break;
            }
        }
        if (count.exists && !isDying(count) && !counts.get(count)?.staked) {
            count.despawn();
        }
    })();
};

const weaken = (count: Npc, player: Player, hitpointsBefore: number): void => {
    const effect = garlicEffect(
        carries(player, GARLIC),
        hitpointsBefore,
        maxHitpointsOf(count),
        Math.floor(random() * GARLIC_MESSAGE_CHANCE),
    );
    if (effect === 'weakens') {
        for (const [skill, amount] of GARLIC_WEAKENS) {
            drainStat(count, skill, amount, 0);
        }
    }
    if (effect !== 'none') {
        player.sendMessage(WEAKENED_MESSAGE);
    }
};

/**
 * The garlic, smelt as the Count swings at his player and as his player strikes him (2004scape's ai_opplayer2 and
 * ai_queue2). There the garlic is smelt before a blow's damage is taken; here the hit has landed, so a blow on him is
 * judged by his hitpoints before it.
 */
export const smellGarlic: combatHitActionHandler = ({ hit, source, target }) => {
    const struck = isNpc(target) && isCount(target);
    const count = struck ? target : source && isNpc(source) && isCount(source) ? source : null;
    const player = struck ? source : target;
    if (!count || !player || !isPlayer(player)) {
        return;
    }
    const state = counts.get(count);
    if (!state || state.owner !== player || state.staked || isDying(count) || hitpointsOf(count) === 0) {
        return;
    }
    weaken(count, player, struck ? hitpointsOf(count) + hit.damage : hitpointsOf(count));
};

/** The stake goes in: the Count stops, falls, and the quest ends two ticks later. */
const driveStakeIn = async (count: Npc, player: Player): Promise<void> => {
    for (const actor of [count, player]) {
        const fight = combatStateOf(actor);
        if (fight.target === count || fight.target === player) {
            fight.target = null;
        }
    }
    await activeWorld.ticks(STAKE_DELAY_TICKS);
    if (!count.exists || !isOnline(player) || player.removeFirstItem(STAKE) === -1) {
        // The stake went before it could be driven in: he is back to full and leaves
        counts.get(count)!.staked = false;
        setHitpoints(count, maxHitpointsOf(count));
        count.despawn();
        return;
    }
    STAKE_MESSAGES.staked.forEach(message => player.sendMessage(message));
    player.playAnimation(STAKE_ANIMATION);
    void die(count, player, { atOnce: true });
    // The stake is gone, so the quest is done though they leave the world before the scroll
    const complete = evenIfTheyLeave(player, () => {
        if (stageOf(player) !== 'complete') {
            player.setQuestProgress(QUEST_ID, 'complete');
        }
    });
    await activeWorld.ticks(COMPLETE_DELAY_TICKS);
    complete();
};

/**
 * The Count at no hitpoints (2004scape's ai_queue3): the player who did him the most damage needs a stake and a
 * hammer, or he regenerates to full and fights on.
 */
export const countDefeated: npcDefeatActionHandler = ({ npc, killer, spare }) => {
    spare();
    const state = counts.get(npc);
    if (state?.staked) {
        return;
    }
    const top = topDamageDealer(combatStateOf(npc));
    const hero = top && isPlayer(top) ? top : killer && isPlayer(killer) ? killer : null;
    const outcome = hero ? stakeOutcome(carries(hero, STAKE), carries(hero, HAMMER)) : 'regenerates';
    if (!hero || !state || outcome !== 'staked') {
        STAKE_MESSAGES[outcome].forEach(message => hero?.sendMessage(message));
        setHitpoints(npc, maxHitpointsOf(npc));
        return;
    }
    state.staked = true;
    void driveStakeIn(npc, hero);
};

// 2004scape's npc_combat.rs2: once the quest is done he is no one's to fight
setAttackRule('vampire-slayer', (player, target) =>
    isNpc(target) && isCount(target) && stageOf(player) === 'complete' ? "You've done enough vampire slaying." : undefined,
);

/**
 * The garlic's edge in the fight (2004scape's player_melee.rs2:22, player_ranged.rs2:37, player_magic.rs2:81): a
 * player carrying garlic hits the Count up to 1 harder, with any style, added after the game's percentages.
 */
export const garlicMaxHit: combatModifierActionHandler = action => {
    if (isPlayer(action.attacker) && isNpc(action.defender) && isCount(action.defender) && carries(action.attacker, GARLIC)) {
        action.bonuses.push(1);
    }
};
