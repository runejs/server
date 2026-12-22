import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { objectNumbers } from '@engine/action/hook/hook-refs';
import itemPipe from '@engine/action/pipe/item-interaction.action';
import npcPipe from '@engine/action/pipe/npc-interaction.action';
import objectPipe, { type ObjectInteractionActionHook } from '@engine/action/pipe/object-interaction.action';
import { unhandledActions } from '@engine/action/unhandled';
import { widgets } from '@engine/config/config-handler';
import type { NpcDetails } from '@engine/config/npc-config';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { getItemOption } from '@engine/world/items/item';
import type { Position } from '@engine/world/position';
import type { LandscapeObject, ObjectConfig } from '@runejs/filestore';

/**
 * Whether anything answers a click, asked of the engine's own action pipes with a stand-in player: the same matching a
 * click in the game goes through, so the register can never disagree with it. No handler runs: a pipe hands back the
 * hooks it found, or asks the player to walk to the target, and either is an answer.
 *
 * `quest`: only at some stage of a quest, and "Nothing interesting happens." at the others, a new player's among them.
 */
export type Answer = 'always' | 'quest' | 'never';

interface Stage {
    questId: string;
    progress: QuestKey;
}

/** A player at one stage of one quest (new to every other), who notes whether a pipe set them walking to a target. */
const standIn = (stage?: Stage, morphed: NpcDetails | null = null): { player: Player; interacted: () => boolean } => {
    let interacting = false;
    const player = {
        username: 'dead-clicks',
        metadata: {},
        quests: stage
            ? [
                  {
                      questId: stage.questId,
                      complete: stage.progress === 'complete',
                      progress: stage.progress === 'complete' ? 0 : stage.progress,
                  },
              ]
            : [],
        interfaceState: { widgetSlots: {} },
        delayManager: { isDelayed: () => false },
        outgoingPackets: { chatboxMessage: () => undefined },
        sendMessage: () => undefined,
        getMorphedNpcDetails: () => morphed,
        interact: () => {
            interacting = true;
        },
    };
    return { player: player as unknown as Player, interacted: () => interacting };
};

/** Every quest stage any hook of this kind asks for. */
const stagesOf = (hooks: ActionHook[]): Stage[] => {
    const stages = new Map<string, Stage>();
    for (const { questRequirement } of hooks) {
        if (!questRequirement) {
            continue;
        }
        const { questId, stage, stages: several } = questRequirement;
        for (const progress of [...(several ?? []), ...(stage !== undefined ? [stage] : [])]) {
            stages.set(`${questId}@${progress}`, { questId, progress });
        }
    }
    return [...stages.values()];
};

/** The pipes report every click nobody answers to the server's catalogue of them, a file: this tool's are not players'. */
export const keepOutOfTheCatalogue = (): void => {
    unhandledActions.record = (_player, action) => ({ ...action, key: '', count: 0, players: [], first: 0, last: 0 });
};

type Ask = (stage?: Stage) => boolean;

/** Asks for a new player first, then at each stage a hook that could be meant is gated on. */
const answer = (ask: Ask, gated: ActionHook[]): Answer => {
    if (ask()) {
        return 'always';
    }
    return stagesOf(gated).some(stage => ask(stage)) ? 'quest' : 'never';
};

/** Only hooks gated on a quest, kept per kind: the pipes themselves sort out which of them the click is for. */
const gatedHooks = (type: 'object_interaction' | 'npc_interaction' | 'item_interaction'): ActionHook[] =>
    getActionHooks<ActionHook>(type, hook => hook.questRequirement !== undefined);

/** The objects some hook is for at one tile only: what answers them depends on where they stand. */
export const pinnedObjectIds = (): Set<number> =>
    new Set(
        getActionHooks<ObjectInteractionActionHook>('object_interaction', hook => hook.at !== undefined).flatMap(hook =>
            objectNumbers(hook.objectIds),
        ),
    );

/** An object's option, clicked where it stands; `option` as the packet sends it on, in lower case. */
export const objectAnswer = (object: LandscapeObject, config: ObjectConfig, position: Position, option: string): Answer =>
    answer(stage => {
        const { player, interacted } = standIn(stage);
        return objectPipe[1](player, object, config, position, option, true) !== null || interacted();
    }, gatedHooks('object_interaction'));

/** An NPC's option; `morphed` is the NPC it shows as, for one that turns into others. */
export const npcAnswer = (npc: NpcDetails, morphed: NpcDetails | null, position: Position, option: string): Answer =>
    answer(stage => {
        const { player, interacted } = standIn(stage, morphed);
        const answered = npcPipe[1](player, { key: npc.key, name: npc.name, position }, position, option);
        return answered !== null || interacted();
    }, gatedHooks('npc_interaction'));

/** An item's option in the inventory, 1 to 5 as the packets number them; null where the item has none. */
export const itemAnswer = (itemId: number, optionNumber: number): { option: string; answer: Answer } => {
    const { widgetId, containerId } = widgets.inventory;
    const option = getItemOption(itemId, optionNumber, { widgetId, containerId });
    return {
        option,
        answer: answer(
            stage => itemPipe[1](standIn(stage).player, itemId, 0, widgetId, containerId, option) !== null,
            gatedHooks('item_interaction'),
        ),
    };
};
