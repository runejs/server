import { textWidth } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';
import { WIDEST_JOURNAL_LINE, journalLines } from '../quest-journal.plugin';
import { VAMPIRE_SLAYER_JOURNAL } from './journal';
import { GARLIC, HAMMER, STAKE, Stage } from './stages';

// The client's own fonts: the widths are part of what is tested
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

const pageOf = async (...carried: string[]): Promise<string> => {
    const page = VAMPIRE_SLAYER_JOURNAL[Stage.toldHowToKill];
    const player = { inventory: { has: (item: string) => carried.includes(item) } } as unknown as Player;
    return typeof page === 'function' ? page(player) : page!;
};
const plain = (page: string): string => page.replace(/<[^<>]*>/g, '').replace(/\n/g, ' ');

describe("Vampire Slayer's journal, once Dr Harlow has told how to kill one", () => {
    it.each([
        [
            'the stake alone',
            [STAKE],
            ['somewhere in Morgan’s house', "I'll also need a hammer"],
            ["I've got a hammer", 'I have some garlic'],
        ],
        ['the garlic too', [STAKE, GARLIC], ['I have some garlic', "I'll need a hammer"], ["I've got a hammer", 'Morgan’s house']],
        ['the hammer too', [STAKE, HAMMER], ["I've got a hammer", 'somewhere in Morgan’s house'], ['need a hammer', 'I have some garlic']],
        ['all three', [STAKE, GARLIC, HAMMER], ["I've got a hammer", 'I have some garlic'], ['need a hammer', 'Morgan’s house']],
        ['nothing, the stake lost', [], ['I should see what advice Dr Harlow'], ['gave me a stake']],
    ])('names what is carried and what is still to be fetched: %s', async (_, carried, says, leavesOut) => {
        const page = await pageOf(...carried);
        const text = plain(page).replace(/'s house/g, '’s house');
        for (const line of says) {
            expect(text).toContain(line);
        }
        for (const line of leavesOut) {
            expect(text).not.toContain(line);
        }
        expect(journalLines(page).filter(line => textWidth(line) > WIDEST_JOURNAL_LINE)).toEqual([]);
    });
});
