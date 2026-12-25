import type { Player } from '@engine/world/actor/player/player';
import { done, red } from '@plugins/quests/journal-text';
import { DORICS_QUEST_JOURNAL } from './journal';

/** The journal of a player on the errand who carries this much of each. */
const journalWith = (carried: Record<string, number>): string =>
    (DORICS_QUEST_JOURNAL[10] as (player: Player) => string)({
        inventory: { amount: (itemKey: string) => carried[itemKey] ?? 0 },
    } as unknown as Player);

describe("Doric's journal", () => {
    it('strikes out what the player has enough of, and nothing they are short of', () => {
        const read = journalWith({ 'rs:clay': 6, 'rs:copper_ore': 3, 'rs:iron_ore': 5 });
        for (const line of [done('6 Clay.'), red('4 Copper Ore.'), done('2 Iron Ore.')]) {
            expect(read).toContain(line);
        }
    });

    it('strikes out none of them for an empty pack', () => {
        const read = journalWith({});
        for (const line of ['6 Clay.', '4 Copper Ore.', '2 Iron Ore.']) {
            expect(read).toContain(red(line));
        }
    });
});
