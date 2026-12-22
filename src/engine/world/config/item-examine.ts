import { findItem } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import { noteText } from './examine-data';

/**
 * What examining an item says: a bank note's own words; its config's `examine` (quest items, and every static item that has
 * one); and the examine yaml only for an item whose config has none. The texts of both are `npm run examine:build`'s.
 */
export const examineItem = (id: number): string | null => {
    const item = findItem(id);
    if (item?.bankNoteTemplate && item.name) {
        return noteText(item.name);
    }
    return item?.examine || activeWorld.examine.getItem(id);
};

/**
 * What examining an item tells a player: its examine text, and for an admin the item's key (`rs:hennings_whip`, a
 * quest item's `dq:` key) on a line of its own, where a menu would otherwise have shown the bare id. Its own line,
 * because the chatbox does not wrap and an examine with the key after it can be wider than the chatbox.
 */
export const examineItemLines = (id: number, admin: boolean): string[] => {
    const text = examineItem(id);
    const key = admin ? findItem(id)?.key : undefined;
    return [...(text ? [text] : []), ...(key ? [`Item: ${key}`] : [])];
};
