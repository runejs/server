import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { callOffFight } from './call-off';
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
    /**
     * Whether it fights the player beside whoever else does, single-way ground or not, and they may strike another meanwhile: the
     * mummy and the scarabs somebody wakes in Pyramid Plunder.
     */
    besideOthers?: boolean;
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
    const details = npcDetailsOf(npc);
    if (!details?.combat || isDying(npc) || isDying(player)) {
        return false;
    }
    // One who came into the world as no fighter (a strange plant, a rock) has nothing on record of what full is, and its health bar would stay
    // whole however it is struck
    combatStateOf(npc).maxHitpoints ??= details.skills?.hitpoints ?? npc.skills.hitpoints.level;
    combatStateOf(npc).leash = { x: npc.position.x, y: npc.position.y, range: options.leash ?? TURN_LEASH };
    combatStateOf(npc).besideOthers = options.besideOthers;
    startCombat(npc, player, npcStrategy(npc));
    return true;
};

/**
 * Ends a fight between an NPC and a player without a death, as a quest does when a beaten foe yields: neither
 * swings again, the NPC neither runs from the player nor comes after them for the last blow, and becomes `as` again if given, with that NPC's own skills, at full hitpoints, and wanders as before if its spawn lets it.
 */
export const standDown = (npc: Npc, player: Player, options: { as?: string } = {}): void => {
    callOffFight(npc, player);
    const state = combatStateOf(npc);
    delete state.leash;
    delete state.besideOthers;
    if (options.as) {
        npc.changeType(options.as);
    }
    // Back as itself, it has its own full hitpoints again: those it had before it was turned, when it was.
    // Somebody else than it ever was, a next and stronger form, it has that one's.
    state.maxHitpoints = state.hitpointsBeforeTurn ?? (options.as ? null : state.maxHitpoints) ?? npc.skills.hitpoints.level;
    delete state.hitpointsBeforeTurn;
    setHitpoints(npc, maxHitpointsOf(npc));
    // Back to wandering, or home, as the fight loop's own end has it
    npc.resumeWandering();
};
