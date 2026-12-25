import type { ActionPipe, RunnableHooks } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { PASS, askFirst, getActionHooks } from '@engine/action/hook/action-hook';
import { questHookFilter, stringHookFilter } from '@engine/action/hook/hook-filters';
import { nothingCameOfIt, nothingInteresting } from '@engine/action/nothing-interesting';
import type { UnhandledAction } from '@engine/action/unhandled';
import { findNpc } from '@engine/config/config-handler';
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
     * How many tiles away the NPC can be used from, given a line of sight (2004Scape's ap-ops with p_aprange): 2 for a banker,
     * across the booth. Beside it, square on, when unset.
     */
    approachRange?: number;
    /**
     * The hook answers the click in turn with the other hooks that declare this: they run one after another in their
     * order (quest-gated first, then by descending `priority`) until one does not return {@link PASS}. Hooks without
     * it run alongside, as always (a hook that hands something back, say, whoever answers).
     */
    mayPass?: boolean;
}

export { PASS };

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
 * Runs the hooks that answer in turn, one after another until one does not return {@link PASS}. Each is told whether
 * another stands behind it. False if the last one passes too: none of them answers the click.
 */
const answerInTurn = async (hooks: NpcInteractionActionHook[], action: NpcInteractionAction): Promise<boolean> => {
    for (let i = 0; i < hooks.length; i++) {
        const answer = await hooks[i].handler?.({ ...action, fallback: i < hooks.length - 1 });
        if (answer !== PASS) {
            return true;
        }
    }
    return false;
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

    // Find all NPC action plugins that reference this NPC. A variation of an NPC's config (rs:man:0 of rs:man) is
    // that NPC: where no hook names the variation itself, the hooks naming the NPC it varies answer for it.
    const key = morphedNpc?.key || npc.key;
    const hooks = getActionHooks<NpcInteractionActionHook>('npc_interaction').filter(
        plugin => questHookFilter(player, plugin) && (!plugin.options || stringHookFilter(plugin.options, option)),
    );
    const variationOf = (morphedNpc ?? findNpc(npc.key))?.variationOf;
    const answerAs = variationOf && !hooks.some(plugin => plugin.npcs && stringHookFilter(plugin.npcs, key)) ? variationOf : key;
    const allHooks = hooks.filter(plugin => !plugin.npcs || stringHookFilter(plugin.npcs, answerAs));
    const firstHooks = allHooks.filter(plugin => plugin.first);
    let matchingHooks = allHooks.filter(plugin => !plugin.first);
    const questActions = matchingHooks.filter(plugin => plugin.questRequirement !== undefined);

    if (questActions.length !== 0) {
        matchingHooks = questActions;
    }

    // Not every NPC has something to say: the player gets the game's answer for an option with no script, the server
    // log the details. Lost City 377's engine (Player.ts, its default op) and 2004scape send "Nothing interesting
    // happens." for any of them, Talk-to included; an NPC that refused to talk in 2006 was scripted to say so.
    const tried: UnhandledAction = {
        kind: 'npc',
        target: morphedNpc?.key || npc.key,
        name: morphedNpc?.name || npc.name,
        option,
        at: { x: position.x, y: position.y, level: position.level },
    };

    if (matchingHooks.length === 0 && firstHooks.length === 0) {
        nothingInteresting(player, { kind: 'actor', actor: npc }, tried);
        return null;
    }

    const walkToPlugins = matchingHooks.filter(plugin => plugin.walkTo);

    if (walkToPlugins.length > 0 || firstHooks.length > 0) {
        player.interact({
            target: { kind: 'actor', actor: npc },
            // A moving entity is used the cycle the player reaches it, unlike scenery (2004scape's tryInteract)
            arriveDelay: false,
            approachRange: walkToPlugins.find(plugin => plugin.approachRange !== undefined)?.approachRange,
            run: () => {
                const action = { player, npc, position: npc.position, option };
                const answer = askFirst(firstHooks, action);
                if (answer !== PASS) {
                    return settled([answer]);
                }
                if (matchingHooks.length === 0) {
                    return settled([nothingCameOfIt(player, tried)]);
                }
                const theRest = walkToPlugins.length ? walkToPlugins : matchingHooks;
                const inTurn = theRest.filter(plugin => plugin.mayPass);
                const alongside = theRest.filter(plugin => !plugin.mayPass);
                const answers = alongside.map(plugin => plugin.handler?.(action));
                const answered = async (): Promise<void> => {
                    if (!(await answerInTurn(inTurn, action)) && alongside.length === 0) {
                        await nothingCameOfIt(player, tried);
                    }
                };
                return settled(inTurn.length ? [...answers, answered()] : answers);
            },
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
