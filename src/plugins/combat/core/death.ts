import type { NpcDeathAction } from '@engine/action/pipe/npc-death.action';
import type { PlayerDeathRulesAction } from '@engine/action/pipe/player-death-rules.action';
import type { PlayerDeathAction } from '@engine/action/pipe/player-death.action';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { combatStateOf, forgetAttackers, maxHitpointsOf, setHitpoints } from './combat-state';
import { npcDetailsOf } from './npc-details';
import { DEATH_SOUND_DISTANCE } from './sounds';

/**
 * The player death sequence, and how long it plays before the respawn.
 */
export const PLAYER_DEATH_ANIMATION = 836;

/**
 * Where a dead player comes back unless content says otherwise: Lumbridge, by the castle.
 */
export const PLAYER_RESPAWN = new Position(3222, 3218, 0);
const PLAYER_DEATH_TICKS = 4;

/**
 * How long an NPC lies dead before it is removed, when its config does not say.
 */
const NPC_DEATH_TICKS = 2;

const deathTicksFor = (actor: Actor): number => {
    if (isNpc(actor)) {
        return npcDetailsOf(actor)?.combat?.deathTicks ?? NPC_DEATH_TICKS;
    }
    return PLAYER_DEATH_TICKS;
};

/** How long after the last blow an NPC still stands before it falls. */
const fallsAfter = (actor: Actor): number => (isNpc(actor) ? (npcDetailsOf(actor)?.combat?.fallsAfter ?? 0) : 0);

const deathAnimationFor = (actor: Actor): number => {
    if (isNpc(actor)) {
        return npcDetailsOf(actor)?.combatAnimations?.death ?? PLAYER_DEATH_ANIMATION;
    }
    return PLAYER_DEATH_ANIMATION;
};

/** The fall itself: the death's animation, and an NPC's cry. */
const fall = (actor: Actor): void => {
    actor.playAnimation(deathAnimationFor(actor));
    if (!isNpc(actor)) {
        return;
    }
    const death = npcDetailsOf(actor)?.combat?.sounds?.death;
    if (death !== undefined) {
        activeWorld.playLocationSound(actor.position, actor.instance.instanceId, death, 1, DEATH_SOUND_DISTANCE);
    }
};

/**
 * Kills the actor: they stop what they are doing and are held for the length of the death animation. As it starts,
 * content is told of an NPC through `npc_dying`; when it ends, of an NPC through `npc_death` or a player through
 * `player_death`. An NPC is removed afterwards and respawns on its timer; a player is left to the death plugin to revive.
 */
export const die = async (actor: Actor, killer: Actor | null): Promise<void> => {
    const state = combatStateOf(actor);
    if (state.dying) {
        return;
    }
    state.dying = true;
    state.target = null;
    // A cutscene or encounter holding a dying player lets go, so that the respawn can take them away
    if (isPlayer(actor)) {
        actor.lock.breakAll('death');
    }

    actor.interaction.cancel();
    actor.walkingQueue.clear();
    const ticks = deathTicksFor(actor);
    const stands = fallsAfter(actor);
    // Held for the death; an actor leaving the world mid-death rejects the delay, which the waits below also see
    actor.delayManager.applyDelay(stands + ticks).catch(() => undefined);
    if (stands === 0) {
        fall(actor);
    }
    if (isNpc(actor)) {
        const dying: NpcDeathAction = { npc: actor, killer, damageLog: state.damageLog };
        await actor.actionPipeline.call('npc_dying', dying);
    }

    try {
        if (stands > 0) {
            await actor.tickQueue.requestTicks({ ticks: stands, type: QueueType.SOFT });
            fall(actor);
        }
        await actor.tickQueue.requestTicks({ ticks, type: QueueType.SOFT });
    } catch {
        // The actor left the world mid-death: nothing to finish
        return;
    }

    if (killer?.hasLeft) {
        // Gone while it was dying: theirs if they are back already, and otherwise no one's (topDamageDealer)
        killer = isPlayer(killer) ? activeWorld.findPlayer(killer.username) : null;
    }

    if (isNpc(actor)) {
        const action: NpcDeathAction = { npc: actor, killer, damageLog: state.damageLog };
        await actor.actionPipeline.call('npc_death', action);
        actor.kill(true);
        return;
    }

    if (isPlayer(actor)) {
        // Content may change what the death costs and where the player comes back before the respawn reads it
        const rulesAction: PlayerDeathRulesAction = {
            player: actor,
            killer,
            rules: { dropItems: true, respawnAt: PLAYER_RESPAWN.copy() },
        };
        await actor.actionPipeline.call('player_death_rules', rulesAction);
        const action: PlayerDeathAction = { player: actor, killer, rules: rulesAction.rules };
        await actor.actionPipeline.call('player_death', action);
    }
};

/**
 * Brings the actor back with full hitpoints and a clean slate of attackers.
 */
export const revive = (actor: Actor): void => {
    const state = combatStateOf(actor);
    state.dying = false;
    state.target = null;
    forgetAttackers(actor);
    state.lastCombatTick = Number.NEGATIVE_INFINITY;
    setHitpoints(actor, maxHitpointsOf(actor));
};
