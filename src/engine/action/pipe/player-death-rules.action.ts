import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter } from '@engine/action/hook/hook-filters';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import type { Item } from '@engine/world/items/item';
import type { Position } from '@engine/world/position';

/**
 * What a player's death costs them and where they come back, as content may set it: an arena keeps what would be
 * lost, a quest sends the player somewhere other than Lumbridge.
 */
export interface PlayerDeathRules {
    // Whether anything is lost at all; false keeps everything the player carried and drops no bones
    dropItems: boolean;
    // Where the player comes back
    respawnAt: Position;
    // Takes what is lost in place of the ground: the death divides as usual, the kept units go back in the pack,
    // and the rest is handed here (no bones are dropped then)
    onLost?: (lost: Item[]) => void;
    // Where what is lost falls: the instance the player died in unless said (a private arena's death in the shared
    // world, where the player can walk back for it)
    dropIn?: WorldInstance;
    // Whether the player comes back in the arena they died in, which stays open: `respawnAt` is a tile of it. It closes unless said
    staysInArena?: boolean;
    // What the chatbox says of it, when a place has its own words for a death there; an empty line for none
    says?: string;
    // Whether the killer hears one of the game's lines on the loser; content that has its own says false. They do unless said
    tellKiller?: boolean;
}

/**
 * Defines a player death rules hook: content that runs when a player has died, before the respawn, and changes
 * the rules of that death. Every matching hook runs, in order; a later one sees what an earlier one set.
 */
export type PlayerDeathRulesActionHook = ActionHook<PlayerDeathRulesAction, playerDeathRulesActionHandler>;

export type playerDeathRulesActionHandler = (action: PlayerDeathRulesAction) => void | Promise<void>;

export interface PlayerDeathRulesAction {
    player: Player;
    killer: Actor | null;
    // Starts as the game's own rules (everything but the kept units lost, back in Lumbridge)
    rules: PlayerDeathRules;
}

const playerDeathRulesActionPipe = async (action: PlayerDeathRulesAction): Promise<void> => {
    const hooks = getActionHooks<PlayerDeathRulesActionHook>('player_death_rules').filter(hook => questHookFilter(action.player, hook));
    for (const hook of hooks) {
        await hook.handler?.(action);
    }
};

/**
 * Player death rules pipe definition.
 */
export default ['player_death_rules', playerDeathRulesActionPipe] as ActionPipe;
