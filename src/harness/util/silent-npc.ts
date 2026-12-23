import { type ActionHook, getActionHooks } from '@engine/action/hook/action-hook';
import { stringHookFilter } from '@engine/action/hook/hook-filters';

type TalkHook = ActionHook & { npcs?: string | string[]; options?: string | string[] };

/**
 * An NPC with a Talk-to option and nobody to answer it, for the scenes of what the game says then: Robert the Strong, whom only
 * a cutscene of A Tail of Two Cats shows (twocats_robert_cutscene), and who stands nowhere in the world.
 */
export const SILENT_NPC = 'rs:robert_the_strong';

/** Fails, saying what to do, once some plugin does answer Talk-to on him: a scene about silence would prove nothing by him. */
export const expectSilent = (npc: string = SILENT_NPC): void => {
    const answers = getActionHooks<TalkHook>(
        'npc_interaction',
        ({ npcs, options }) => (!npcs || stringHookFilter(npcs, npc)) && (!options || stringHookFilter(options, 'talk-to')),
    );
    if (answers.length) {
        throw new Error(
            `${npc} has a talk now, so he no longer shows what an NPC without one answers: give SILENT_NPC (src/harness/util/silent-npc.ts) another, from "talk-to" in src/tools/dead-clicks/known-dead.json or a cutscene's.`,
        );
    }
};
