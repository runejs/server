import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { homeOf } from './home';

/** What a piece of furniture gives as much of as one likes, one at a time: each item by key, and what the list calls it. */
export type Stock = [item: string, called: string][];

/** The most an options menu holds. */
const MOST = 5;

/** Has the player take one thing out of a stock, from a list in pages; `taken` hears what it was, once they have it. */
export const takeFrom = async (
    player: Player,
    stock: Stock,
    packIsFull: string,
    title = 'Select an Option',
    taken?: (item: string) => void,
): Promise<void> => {
    const home = homeOf(player);
    if (!home) {
        return;
    }
    const aPage = stock.length > MOST ? MOST - 1 : MOST;
    const pages = Math.ceil(stock.length / aPage);
    let wanted: string | null = null;
    for (let page = 0; ; page = (page + 1) % pages) {
        let more = false;
        const row = ([item, called]: Stock[number]): [string, DialogueTree] => [called, [execute(() => (wanted = item))]];
        const rows = [
            ...stock.slice(page * aPage, (page + 1) * aPage).flatMap(row),
            ...(pages > 1 ? ['More', [execute(() => (more = true))]] : []),
        ];
        await dialogue([player], [options => titled(title, rows)]);
        if (!more) {
            break;
        }
    }
    if (wanted === null || homeOf(player) !== home) {
        return;
    }
    if (player.giveItem(wanted)) {
        taken?.(wanted);
    } else {
        await dialogue([player], [text => packIsFull]);
    }
};
