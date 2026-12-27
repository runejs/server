import type { ActionPipe } from '@engine/action/action-pipeline';
import type { ActionHook } from '@engine/action/hook/action-hook';
import { getActionHooks, tellInTurn } from '@engine/action/hook/action-hook';
import { questHookFilter } from '@engine/action/hook/hook-filters';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains, areasOf } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';

/**
 * Runs when a player steps out of an area: one tile at a time, so the walk step and the run step of a running
 * player are each checked, and a teleport counts as a single step. Logging in inside an area is not a step.
 * Every matching hook runs, once for each of its areas that the step crosses.
 */
export interface AreaLeaveActionHook extends ActionHook<AreaLeaveAction, areaLeaveActionHandler> {
    // The area, or areas, that the hook watches
    areas: Area | Area[];
}

export type areaLeaveActionHandler = (action: AreaLeaveAction) => void | Promise<void>;

export interface AreaLeaveAction {
    player: Player;
    // The area the step crossed, one of the hook's
    area: Area;
    from: Position;
    to: Position;
    teleporting: boolean;
}

const areaLeaveActionPipe = async (player: Player, from: Position, to: Position, teleporting: boolean): Promise<void> => {
    for (const hook of getActionHooks<AreaLeaveActionHook>('area_leave', hook => questHookFilter(player, hook))) {
        for (const area of areasOf(hook.areas)) {
            if (areaContains(area, from) && !areaContains(area, to)) {
                await tellInTurn([hook], { player, area, from, to, teleporting });
            }
        }
    }
};

export default ['area_leave', areaLeaveActionPipe] as ActionPipe;
