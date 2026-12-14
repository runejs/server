import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter } from '@engine/action/hook/hook-filters';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import type { PlayerDeathRules } from './player-death-rules.action';

/**
 * Defines a player death hook: content that runs when a player has finished dying, such as the respawn, the
 * message, and later the items kept and dropped. Every matching hook runs, after the death animation.
 */
export type PlayerDeathActionHook = ActionHook<PlayerDeathAction, playerDeathActionHandler>;

export type playerDeathActionHandler = (action: PlayerDeathAction) => void | Promise<void>;

export interface PlayerDeathAction {
    player: Player;
    // Whoever dealt the most damage; null when nothing with an actor behind it killed the player
    killer: Actor | null;
    // The rules of this death, as the player_death_rules hooks left them
    rules: PlayerDeathRules;
}

const playerDeathActionPipe = async (action: PlayerDeathAction): Promise<void> => {
    const hooks = getActionHooks<PlayerDeathActionHook>('player_death').filter(hook => questHookFilter(action.player, hook));

    for (const hook of hooks) {
        await hook.handler?.(action);
    }
};

/**
 * Player death pipe definition.
 */
export default ['player_death', playerDeathActionPipe] as ActionPipe;
