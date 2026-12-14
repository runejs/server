import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { startCombat } from './combat-loop';
import { combatStateOf, isDying } from './combat-state';
import { npcDetailsOf } from './npc-details';
import { npcStrategy } from './strategies/npc';

export interface TurnOnOptions {
    /**
     * An NPC to become first, by key: a Talk-to knight of the Round Table cannot fight, so a quest that turns
     * one hostile makes him a knight that can (`rs:black_knight`, `rs:renegade_knight`, `rs:sir_mordred`).
     */
    as?: string;
}

/**
 * Makes an NPC attack a player on content's word, as a quest script does when a conversation ends in a fight
 * (2004scape's `~npc_retaliate`): it becomes `as` if given, at full hitpoints, stops wandering, and fights the
 * player with its own combat block. Returns false, doing nothing more, when the NPC cannot fight or either of
 * them is dying.
 */
export const turnOn = (npc: Npc, player: Player, options: TurnOnOptions = {}): boolean => {
    if (options.as) {
        npc.changeType(options.as);
        combatStateOf(npc).maxHitpoints = npc.skills.hitpoints.level;
    }
    if (!npcDetailsOf(npc)?.combat || isDying(npc) || isDying(player)) {
        return false;
    }
    npc.haltRandomMovement();
    startCombat(npc, player, npcStrategy(npc));
    return true;
};
