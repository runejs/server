import { questProgressOf } from '@engine/action/hook/hook-filters';
import { type NpcInteractionActionHook, PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';

/**
 * Talk hooks for an NPC a classic quest gives lines to, ordered so a dynamic quest that casts the same NPC can be heard
 * too:
 * 1. while the player is in the middle of the classic quest, it answers, always (priority 10);
 * 2. otherwise it passes, and a dynamic quest's beat answers if one fits (the dynamic plugin's hook, priority 0);
 * 3. and failing that, the classic quest's own lines for a player who has not started it or has finished it
 *    (priority -10).
 * One handler serves both classic hooks; it reads the quest's stage itself.
 */
export const classicTalkHooks = (
    npcs: string | string[],
    questId: string,
    handler: npcInteractionActionHandler,
    /** Talked to from a distance too (an NPC behind bars): see NpcInteractionActionHook.approachRange. */
    reach: Pick<NpcInteractionActionHook, 'approachRange'> = {},
): NpcInteractionActionHook[] => {
    const underWay = (progress: ReturnType<typeof questProgressOf>): boolean => progress !== 0 && progress !== 'complete';
    return [
        {
            type: 'npc_interaction',
            npcs,
            options: 'talk-to',
            walkTo: true,
            ...reach,
            priority: 10,
            mayPass: true,
            handler: action => (underWay(questProgressOf(action.player, questId)) ? handler(action) : PASS),
        },
        {
            type: 'npc_interaction',
            npcs,
            options: 'talk-to',
            walkTo: true,
            ...reach,
            priority: -10,
            // In the turn order too, so it answers only when the hooks before it passed; it never passes itself
            mayPass: true,
            handler,
        },
    ];
};
