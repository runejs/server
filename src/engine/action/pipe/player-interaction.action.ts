import type { RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter, stringHookFilter } from '@engine/action/hook/hook-filters';
import { nothingInteresting } from '@engine/action/nothing-interesting';
import { settled } from '@engine/world/actor/interaction';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

/**
 * Defines a player action hook.
 */
export interface PlayerInteractionActionHook extends ActionHook<PlayerInteractionAction, playerInteractionActionHandler> {
    // A single option name or a list of option names that this action applies to.
    options: string | string[];
    // Whether or not the player needs to walk to the other player before performing the action.
    walkTo: boolean;
}

/**
 * The player action hook handler function to be called when the hook's conditions are met.
 */
export type playerInteractionActionHandler = (playerInteractionAction: PlayerInteractionAction) => void;

/**
 * Details about a player action being performed.
 */
export interface PlayerInteractionAction {
    // The player performing the action.
    player: Player;
    // The player that the action is being performed on.
    otherPlayer: Player;
    // The position that the other player was at when the action was initiated.
    position: Position;
}

/**
 * The pipe that the game engine hands player actions off to.
 * @param player
 * @param otherPlayer
 * @param position
 * @param option
 */
const playerInteractionActionPipe = (
    player: Player,
    otherPlayer: Player,
    position: Position,
    option: string,
): RunnableHooks<PlayerInteractionAction> | null => {
    // Find all player action plugins that reference this option
    let matchingHooks = getActionHooks<PlayerInteractionActionHook>('player_interaction').filter(
        plugin => questHookFilter(player, plugin) && stringHookFilter(plugin.options, option),
    );
    const questActions = matchingHooks.filter(plugin => plugin.questRequirement !== undefined);

    if (questActions.length !== 0) {
        matchingHooks = questActions;
    }

    if (matchingHooks.length === 0) {
        nothingInteresting(
            player,
            { kind: 'actor', actor: otherPlayer },
            {
                kind: 'player',
                target: 'player',
                name: otherPlayer.username,
                option,
                at: { x: position.x, y: position.y, level: position.level },
            },
        );
        return null;
    }

    const walkToPlugins = matchingHooks.filter(plugin => plugin.walkTo);

    if (walkToPlugins.length > 0) {
        player.interact({
            target: { kind: 'actor', actor: otherPlayer },
            // A moving entity is used the cycle the player reaches it, unlike scenery (2004scape's tryInteract)
            arriveDelay: false,
            run: () => settled(walkToPlugins.map(plugin => plugin.handler?.({ player, otherPlayer, position: otherPlayer.position }))),
        });

        return null;
    }

    return {
        hooks: matchingHooks,
        action: {
            player,
            otherPlayer,
            position,
        },
    };
};

/**
 * Player action pipe definition.
 */
export default ['player_interaction', playerInteractionActionPipe];
