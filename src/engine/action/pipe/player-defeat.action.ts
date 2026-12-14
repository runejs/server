import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter } from '@engine/action/hook/hook-filters';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';

/**
 * Defines a player defeat hook: content that runs the moment a hit leaves a player with no hitpoints, before they
 * start dying, and may spare them, as a quest fight that losing does not end in a death. A sparing hook owns what
 * happens next: the player stays as they are, at whatever hitpoints the hook leaves them. Every matching hook runs.
 */
export type PlayerDefeatActionHook = ActionHook<PlayerDefeatAction, playerDefeatActionHandler>;

export type playerDefeatActionHandler = (action: PlayerDefeatAction) => void | Promise<void>;

export interface PlayerDefeatAction {
    player: Player;
    // Whoever struck the blow that emptied the player's hitpoints; null for a hazard with no one behind it
    killer: Actor | null;
    // Stops the death; the hook that calls it decides what becomes of the player
    spare: () => void;
}

const playerDefeatActionPipe = async (action: PlayerDefeatAction): Promise<void> => {
    const hooks = getActionHooks<PlayerDefeatActionHook>('player_defeat').filter(hook => questHookFilter(action.player, hook));
    for (const hook of hooks) {
        await hook.handler?.(action);
    }
};

/**
 * Player defeat pipe definition.
 */
export default ['player_defeat', playerDefeatActionPipe] as ActionPipe;
