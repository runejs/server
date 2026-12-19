import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter, stringHookFilter } from '@engine/action/hook/hook-filters';
import { reportUnhandled } from '@engine/action/unhandled';
import { settled } from '@engine/world/actor/interaction';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';

/**
 * Defines an npc action hook.
 */
export interface NpcInteractionActionHook extends ActionHook<NpcInteractionAction, npcInteractionActionHandler> {
    // A single NPC key or a list of NPC keys that this action applies to.
    npcs?: string | string[];
    // A single option name or a list of option names that this action applies to.
    options?: string | string[];
    // Whether or not the player needs to walk to this NPC before performing the action.
    walkTo: boolean;
    /**
     * The handler may answer {@link PASS} to let the next matching hook answer instead. When any hook that matches
     * a click declares this, the matching hooks run one after another in their order (quest-gated first, then by
     * descending `priority`) until one does not pass; otherwise every matching hook runs, as always.
     */
    mayPass?: boolean;
}

/** What an NPC hook's handler returns to let the next matching hook answer the click instead. */
export const PASS = 'pass' as const;

/**
 * The npc action hook handler function to be called when the hook's conditions are met. A hook declared
 * `mayPass` may return (or resolve to) {@link PASS}.
 */
export type npcInteractionActionHandler = (npcInteractionAction: NpcInteractionAction) => unknown;

/**
 * Details about an npc action being performed.
 */
export interface NpcInteractionAction {
    // The player performing the action.
    player: Player;
    // The NPC the action is being performed on.
    npc: Npc;
    // The position that the NPC was at when the action was initiated.
    position: Position;
    // The option used when interacting with the NPC
    option: string;
    /** In a chain of hooks that may pass: whether another hook would answer if this one passed. */
    fallback?: boolean;
}

/**
 * Runs hooks one after another until one answers, that is does not return {@link PASS}. Each is told whether another
 * stands behind it. If the last one passes too, nothing answers the click.
 */
const answerInTurn = async (hooks: NpcInteractionActionHook[], action: NpcInteractionAction): Promise<void> => {
    for (let i = 0; i < hooks.length; i++) {
        const answer = await hooks[i].handler?.({ ...action, fallback: i < hooks.length - 1 });
        if (answer !== PASS) {
            return;
        }
    }
};

/**
 * The pipe that the game engine hands npc actions off to.
 * @param player
 * @param npc
 * @param position
 * @param option
 */
const npcInteractionActionPipe = (
    player: Player,
    npc: Npc,
    position: Position,
    option: string,
): RunnableHooks<NpcInteractionAction> | null => {
    if (player.delayManager.isDelayed()) {
        return null;
    }

    const morphedNpc = player.getMorphedNpcDetails(npc);

    // Find all NPC action plugins that reference this NPC
    let matchingHooks = getActionHooks<NpcInteractionActionHook>('npc_interaction').filter(
        plugin =>
            questHookFilter(player, plugin) &&
            (!plugin.npcs || stringHookFilter(plugin.npcs, morphedNpc?.key || npc.key)) &&
            (!plugin.options || stringHookFilter(plugin.options, option)),
    );
    const questActions = matchingHooks.filter(plugin => plugin.questRequirement !== undefined);

    if (questActions.length !== 0) {
        matchingHooks = questActions;
    }

    if (matchingHooks.length === 0) {
        // Not every NPC has something to say: the player gets an ordinary game answer, the server log the details.
        player.outgoingPackets.chatboxMessage(
            option === 'talk-to' ? `${morphedNpc?.name || npc.name} is not interested in talking.` : 'Nothing interesting happens.',
        );
        reportUnhandled(player, {
            kind: 'npc',
            target: morphedNpc?.key || npc.key,
            name: morphedNpc?.name || npc.name,
            option,
            at: { x: position.x, y: position.y, level: position.level },
        });
        return null;
    }

    const walkToPlugins = matchingHooks.filter(plugin => plugin.walkTo);

    if (walkToPlugins.length > 0) {
        player.interact({
            target: { kind: 'actor', actor: npc },
            // A moving entity is used the cycle the player reaches it, unlike scenery (2004scape's tryInteract)
            arriveDelay: false,
            run: () =>
                walkToPlugins.some(plugin => plugin.mayPass)
                    ? answerInTurn(walkToPlugins, { player, npc, position: npc.position, option })
                    : settled(walkToPlugins.map(plugin => plugin.handler?.({ player, npc, position: npc.position, option }))),
        });

        return null;
    }

    return {
        hooks: matchingHooks,
        action: {
            player,
            npc,
            position,
            option,
        },
    };
};

/**
 * Npc action pipe definition.
 */
export default ['npc_interaction', npcInteractionActionPipe] as ActionPipe;
