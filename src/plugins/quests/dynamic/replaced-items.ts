import type { Condition } from './schema';
import { isOwnItem } from './schema';
import type { DynamicQuestState } from './state';
import type { DynamicQuest } from './store';

/** What deciding a swap needs to know about one player. */
export interface SwapView {
    state: DynamicQuestState;
    complete: boolean;
    /** How many of an item (by key) the player holds, carried or worn. */
    holds(key: string): number;
    holdsCondition(condition: Condition): boolean;
    /** Keys already considered at an earlier login: never again. */
    considered: string[];
}

/**
 * The quest's own items this player should be handed in place of the ordinary item an earlier version of the quest
 * gave them (`replaces`), each as { own key, ordinary key }. Every own item with `replaces` is considered once per
 * player, owed or not; what is not owed at that first look is never swapped later.
 * @returns the swaps owed, and the keys now considered (to remember with the player).
 */
export const owedSwaps = (quest: DynamicQuest, view: SwapView): { swaps: { own: string; ordinary: string }[]; considered: string[] } => {
    const swaps: { own: string; ordinary: string }[] = [];
    const considered = [...view.considered];
    for (const item of quest.items().filter(isOwnItem)) {
        const own = quest.ownItemKey(item.id);
        if (!item.replaces || considered.includes(own)) {
            continue;
        }
        considered.push(own);
        const owed =
            !view.complete &&
            item.replaces.acts.includes(view.state.act) &&
            (item.replaces.when ?? []).every(condition => view.holdsCondition(condition)) &&
            view.holds(own) === 0 &&
            view.holds(item.replaces.item) > 0;
        if (owed) {
            swaps.push({ own, ordinary: item.replaces.item });
        }
    }
    return { swaps, considered };
};
