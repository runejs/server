import { dynamicItems, findItem } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';

/**
 * What examining an item says. A quest item's own text first (its clone's yaml text would describe something else);
 * then the examine yaml, which every static item's examine has come from; then the item config's `examine`, for the
 * items the yaml lacks. Where a static item has both and they differ, the yaml still wins until the difference has
 * been looked at.
 */
export const examineItem = (id: number): string | null => {
    const item = findItem(id);
    if (item && dynamicItems?.isDeclared(item.key)) {
        return item.examine || null;
    }
    return activeWorld.examine.getItem(id) ?? (item?.examine || null);
};
