import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { startCombat } from './combat-loop';
import { combatStateOf, isDying, maxHitpointsOf, setHitpoints } from './combat-state';
import { npcDetailsOf } from './npc-details';
import { npcStrategy } from './strategies/npc';

export interface TurnOnOptions {
    /**
     * An NPC to become first, by key: a Talk-to knight of the Round Table cannot fight, so a quest that turns
     * one hostile makes him a knight that can (`rs:black_knight`, `rs:renegade_knight`, `rs:sir_mordred`).
     */
    as?: string;
    /**
     * How many tiles from where the fight starts the NPC follows the player; a quest fight's own leash, in place of
     * its spawn's (a cast member who wanders nowhere would otherwise let go two tiles away). 16 when unset.
     */
    leash?: number;
}

/**
 * How far a fight content started follows its player, unless the caller says otherwise.
 */
export const TURN_LEASH = 16;

/**
 * Makes an NPC attack a player on content's word, as a quest script does when a conversation ends in a fight
 * (2004scape's `~npc_retaliate`): it becomes `as` if given, at full hitpoints, stops wandering, and fights the
 * player with its own combat block. Returns false, doing nothing more, when the NPC cannot fight or either of
 * them is dying.
 */
export const turnOn = (npc: Npc, player: Player, options: TurnOnOptions = {}): boolean => {
    if (options.as) {
        const state = combatStateOf(npc);
        state.hitpointsBeforeTurn ??= maxHitpointsOf(npc);
        npc.changeType(options.as);
        state.maxHitpoints = npc.skills.hitpoints.level;
    }
    if (!npcDetailsOf(npc)?.combat || isDying(npc) || isDying(player)) {
        return false;
    }
    npc.haltRandomMovement();
    combatStateOf(npc).leash = { x: npc.position.x, y: npc.position.y, range: options.leash ?? TURN_LEASH };
    startCombat(npc, player, npcStrategy(npc));
    return true;
};

/**
 * Ends a fight between an NPC and a player without a death, as a quest does when a beaten foe yields: neither
 * swings again (each one's fight loop sees its target gone on its next tick and stops), the NPC becomes `as` again
 * if given, with that NPC's own skills, at full hitpoints, and wanders as before if its spawn lets it.
 */
export const standDown = (npc: Npc, player: Player, options: { as?: string } = {}): void => {
    for (const actor of [npc, player]) {
        const state = combatStateOf(actor);
        if (state.target === npc || state.target === player) {
            state.target = null;
        }
    }
    const state = combatStateOf(npc);
    delete state.leash;
    if (options.as) {
        npc.changeType(options.as);
    }
    // Back as itself, it has its own full hitpoints again: those it had before it was turned, when it was.
    state.maxHitpoints = state.hitpointsBeforeTurn ?? state.maxHitpoints ?? npc.skills.hitpoints.level;
    delete state.hitpointsBeforeTurn;
    setHitpoints(npc, maxHitpointsOf(npc));
    // Back to wandering only where its spawn lets it, as the fight loop's own end has it
    if (npc.movementRadius > 0) {
        npc.initiateRandomMovement();
    }
};
