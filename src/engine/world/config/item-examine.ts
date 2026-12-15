import { findItem } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';

/**
 * What examining an item says: its config's `examine` (quest items, and every static item that has one, checked
 * against 2004scape and the wiki), and the examine yaml only for an item whose config has none.
 */
export const examineItem = (id: number): string | null => findItem(id)?.examine || activeWorld.examine.getItem(id);
