import { textWidth } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';
import { WIDEST_JOURNAL_LINE, journalLines } from '../quest-journal.plugin';
import { SPIRITS_OF_THE_ELID_JOURNAL } from './journal';
import { Stage } from './stages';

// The client's own fonts: the widths are what is tested
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

const page = async (stage: number | 'complete', carriesIt = false): Promise<string> => {
    const text = SPIRITS_OF_THE_ELID_JOURNAL[stage]!;
    const player = { inventory: { has: () => carriesIt }, equipment: { has: () => false } } as unknown as Player;
    return typeof text === 'function' ? await text(player) : text;
};
const struck = (text: string): string[] => [...text.matchAll(/<str>(.*?)<\/str>/gs)].map(([, line]) => line);

describe("the Elid's journal", () => {
    it('tells of a deed more, and forgets none, at every stage from the first to the last', async () => {
        const stages = Object.values(Stage).filter(stage => stage > Stage.notStarted);
        let before: string[] = [];
        for (const stage of [...stages, 'complete'] as const) {
            const told = struck(await page(stage));
            expect(told.slice(0, before.length)).toEqual(before);
            expect(told.length).toBeGreaterThan(before.length);
            before = told;
        }
        expect(before).toHaveLength(12);
    });

    it('knows whether the statuette is still carried', async () => {
        expect(await page(Stage.hasStatuette, true)).toContain('I should put the');
        expect(await page(Stage.hasStatuette)).toContain('I have lost the');
    });

    it('fits its scroll', async () => {
        const lines = journalLines(await page('complete'));
        expect(lines.length).toBeLessThan(100);
        expect(lines.filter(line => textWidth(line) > WIDEST_JOURNAL_LINE)).toEqual([]);
    });
});
