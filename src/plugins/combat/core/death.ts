import type { NpcDeathAction } from '@engine/action/pipe/npc-death.action';
import type { NpcDyingAction } from '@engine/action/pipe/npc-dying.action';
import type { PlayerDeathRulesAction } from '@engine/action/pipe/player-death-rules.action';
import type { PlayerDeathAction } from '@engine/action/pipe/player-death.action';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Hold } from '@engine/world/actor/player/lock';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { combatStateOf, forgetAttackers, maxHitpointsOf, setHitpoints } from './combat-state';
import { npcDetailsOf } from './npc-details';
import { DEATH_SOUND_DISTANCE } from './sounds';

/** human_death. */
export const PLAYER_DEATH_ANIMATION = 836;

/**
 * A player's death, from the blow that takes the last: they stand for three ticks, fall, and four ticks later, all in one tick, are told,
 * lose what they lose and are back. So in all 30 recorded deaths in OSRS with the fall in view (three on ordinary worlds: 451 t336, 4028
 * t664, 4041 t447); so on two films of the Fight Pits (SofE4ylLApU, 24 March 2007, 4:50.4 to 4:54.8; toS7kJ6gNps); and so in
 * Lost City 377 (death.rs2: p_delay(1), human_death, p_delay(3), begun by the queue a tick after the blow).
 */
// UNVERIFIED (CB-61): that it is never sooner. On a film of 27 June 2006 (2TJp-tnFyxc, 0:50.6 to 0:54.1) it is two ticks and four, Elvarg's
// next bolt being on its way as the first one killed. Lost City's engine would do the same with another hit behind the last on the
// player's queue; OSRS's recordings with more hits landing the tick after do not. A second film of 2006 of a player killed with a shot on its way settles it.
const PLAYER_FALLS_AFTER = 3;
const PLAYER_DEATH_TICKS = 4;

/**
 * Where a dead player comes back unless content says otherwise: Lumbridge, by the castle.
 */
export const PLAYER_RESPAWN = new Position(3222, 3218, 0);

/**
 * How long an NPC lies dead before it is removed, when its config does not say: the same for all, the end of a long death cut off. Two
 * steel dragons on a film of 2 January 2007 (EyrELRk80sI, 0:48.8 and 0:52.2; it runs at twice the speed) are gone three ticks after the
 * last blow; and so Lost City 377 (npc_death.rs2: npc_delay(1)).
 */
// UNVERIFIED (CB-66): that no other kind lay longer yet in October 2006. OSRS's do by kind (a dragon five or six ticks, a demon five), and in
// Old School of 17 March 2013 the Khazard scorpion some three and Bouncer six (Oltfw1gvWjQ, 9:26 and 13:13). A film of 6 August 2006
// (e97JyqxsPc8, 1:10 to 2:00) has both of these die.
const NPC_DEATH_TICKS = 2;

const deathTicksFor = (actor: Actor): number => {
    if (isNpc(actor)) {
        return npcDetailsOf(actor)?.combat?.deathTicks ?? NPC_DEATH_TICKS;
    }
    return PLAYER_DEATH_TICKS;
};

/**
 * A monster falls the tick after the last blow, and one later still if it was walking and stepped in the tick before that blow. Of 612
 * recorded deaths in OSRS's ordinary worlds: 450 of 475 that had not stepped fell after one tick (24 in the blow's own tick, all of them in a
 * crowd, at Pest Control or in the God Wars, with others' blows about), 122 of 123 that had after two. 13 stepped in the blow's own tick and
 * fell after three, which none of ours does: its walk ends with the blow. Special worlds have their own way and are not counted. Lost City
 * 377 has it so in kind: the death goes on the monster's queue, and waits there for its last step (npc_death.rs2, npc_arrivedelay). On film
 * Elvarg (VPxaojkZOF4, 5 December 2006, 5:29.2) and the Temple guardian (Nhgp_fe9Ld4, 3:30.3) fall after one.
 */
const NPC_FALLS_AFTER = 1;
const NPC_STEPPED = 1;

/** How long after the last blow the actor still stands before they fall. */
const fallsAfter = (actor: Actor): number => {
    if (!isNpc(actor)) {
        return PLAYER_FALLS_AFTER;
    }
    const walked = actor.interaction.movedSince(actor.tickQueue.currentTick - 1);
    return npcDetailsOf(actor)?.combat?.fallsAfter ?? NPC_FALLS_AFTER + (walked ? NPC_STEPPED : 0);
};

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
 * Kills the actor: they stop what they are doing and are held until the death is over. As it starts,
 * content is told of an NPC through `npc_dying`; when it ends, of an NPC through `npc_death` or a player through
 * `player_death`. An NPC is removed afterwards and respawns on its timer; a player is left to the death plugin to revive. A script that
 * has waited its own ticks since the blow has it fall `atOnce`.
 */
export const die = async (actor: Actor, killer: Actor | null, { atOnce = false }: { atOnce?: boolean } = {}): Promise<void> => {
    const state = combatStateOf(actor);
    if (state.dying) {
        return;
    }
    state.dying = true;
    state.target = null;
    // A cutscene or encounter holding a dying player lets go, so that the respawn can take them away; and nothing they carry can be
    // eaten, put away or dropped until it has
    let hold: Hold | undefined;
    if (isPlayer(actor)) {
        actor.lock.breakAll('death');
        hold = actor.lock.hold('death');
    }

    actor.interaction.cancel();
    actor.walkingQueue.clear();
    const ticks = deathTicksFor(actor);
    const stands = atOnce ? 0 : fallsAfter(actor);
    // Held for the death; an actor leaving the world mid-death rejects the delay, which the waits below also see
    actor.delayManager.applyDelay(stands + ticks).catch(() => undefined);
    if (stands === 0) {
        fall(actor);
    }
    if (isNpc(actor)) {
        const dying: NpcDyingAction = { npc: actor, killer, damageLog: state.damageLog, fallsIn: stands };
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
        try {
            await actor.actionPipeline.call('player_death_rules', rulesAction);
            const action: PlayerDeathAction = { player: actor, killer, rules: rulesAction.rules };
            await actor.actionPipeline.call('player_death', action);
        } finally {
            hold?.release();
        }
    }
};

/**
 * Does this as a dying NPC falls, for content told of it with the blow (`npc_dying`): what is counted then rather than as it is gone. Waited
 * for on the NPC's own queue, where its fall waits too, and not awaited by the handler, or the fall would wait for it.
 */
export const asItFalls = ({ npc, fallsIn }: NpcDyingAction, then: () => void): void => {
    if (fallsIn === 0) {
        then();
        return;
    }
    npc.tickQueue.requestTicks({ ticks: fallsIn, type: QueueType.SOFT }).then(then, () => undefined);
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
