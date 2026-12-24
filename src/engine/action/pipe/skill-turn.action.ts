import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks } from '@engine/action/hook/action-hook';
import { stringHookFilter } from '@engine/action/hook/hook-filters';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { LandscapeObject } from '@runejs/filestore';

/** The work a player takes a turn at. */
export type SkillWork =
    | 'mining'
    | 'woodcutting'
    | 'fishing'
    | 'burying'
    | 'cooking'
    | 'smelting'
    | 'cannonballs'
    | 'spinning'
    | 'jewellery'
    | 'flax'
    | 'pickpocketing'
    | 'stalls'
    | 'chests'
    | 'spells';

/** One turn at a skill: a swing at a rock, a fish cooked, a spell cast. */
export interface SkillTurn {
    work: SkillWork;
    /** The scenery worked at: the rock, the tree, the stall. */
    object?: LandscapeObject;
    /** The NPC worked at: the fishing spot, the pocket's owner. */
    npc?: Npc;
}

export interface SkillTurnAction extends SkillTurn {
    player: Player;
}

/**
 * Defines a skill turn hook: content that may take a turn at a skill for something of its own, as a random event does. The hooks
 * are asked in the pipeline's order until one takes it.
 */
export interface SkillTurnActionHook extends ActionHook<SkillTurnAction, skillTurnActionHandler> {
    /** The work or works the hook is asked about. Omit for all. */
    works?: SkillWork | SkillWork[];
}

/** Answers at once whether it takes the turn: the skill asks in the middle of its own tick. */
export type skillTurnActionHandler = (action: SkillTurnAction) => boolean;

const skillTurnActionPipe = (action: SkillTurnAction, take: () => void): void => {
    const hooks = getActionHooks<SkillTurnActionHook>('skill_turn').filter(
        hook => !hook.works || stringHookFilter(hook.works, action.work),
    );
    if (hooks.some(hook => hook.handler?.(action))) {
        take();
    }
};

/**
 * Asked by a skill at each of its turns: whether something else takes it. What a taken turn costs is the skill's to say; most stop
 * there, with nothing spent.
 */
export const skillTurnTaken = (player: Player, turn: SkillTurn): boolean => {
    let taken = false;
    void player.actionPipeline.call('skill_turn', { player, ...turn }, () => {
        taken = true;
    });
    return taken;
};

/**
 * Skill turn pipe definition.
 */
export default ['skill_turn', skillTurnActionPipe] as ActionPipe;
