import { resolve } from 'path';
import { type ItemDetails, loadItemConfigurations } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { ItemRegistry } from '@engine/config/item-registry';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { comesBack } from './errands';
import type { Favour } from './favours';
import { THINGS } from './things';

const mockItems: Record<string, ItemDetails> = {};
const mockById = new Map<number, ItemDetails>();
jest.mock('@engine/config/config-handler', () => ({
    get itemMap() {
        return mockItems;
    },
    findItem: (item: number | string) => (typeof item === 'number' ? mockById.get(item) : mockItems[item]) ?? null,
    widgets: { inventory: {} },
}));
jest.mock('@server/game/game-server', () => ({ filestore: {} }));
/** Whoever is spoken to walks off at the first line. */
jest.mock('@engine/world/actor/dialogue', () => ({ dialogue: jest.fn(async () => false), leadTo: jest.fn() }));

/**
 * Whoever comes back to him with any of his things, with a few of them, with bank notes or with nothing. Eight of the things have no note, and for as long
 * as one was asked for all the same he said "Greetings" and no more to who came back without them.
 */
describe('coming back to the Wise Old Man', () => {
    const WANTS = 5;
    const him = {} as Npc;
    const said = dialogue as unknown as jest.Mock<Promise<boolean>, [unknown, DialogueTree]>;
    /** What the first line of the last talk is, if there was one, and what he answers. */
    const lines = (): string[] => {
        const [, tree] = said.mock.calls.at(-1) ?? [null, [] as DialogueTree];
        return (tree as (((who: unknown) => [unknown, string]) | undefined)[]).flatMap(line => (line ? [line({})[1]] : []));
    };

    beforeAll(async () => {
        const registry = ItemRegistry.load(resolve('data/config/item-registry.json'), { readonly: true });
        Object.assign(mockItems, (await loadItemConfigurations(resolve('data/config/items'), registry)).items);
        Object.values(mockItems).forEach(item => mockById.set(item.gameId, item));
    });
    beforeEach(() => said.mockClear());

    const comesWith = (key: string, carried: Record<string, number>): Promise<boolean> => {
        const amount = (id: number): number => Object.entries(carried).find(([each]) => gameId(each) === id)?.[1] ?? 0;
        const favour: Favour = { kind: 'thing', key, left: WANTS };
        const player = { savedMetadata: { wiseOldMansFavour: favour }, inventory: { has: (id: number) => amount(id) > 0, amount } };
        return comesBack(player as unknown as Player, him);
    };
    const things = Object.keys(THINGS);
    const noteOf = (key: string): string | undefined => (mockItems[`${key}:noted`] ? `${key}:noted` : undefined);

    it('is asked of everything he wants, with a note and without', () => {
        expect(things).toHaveLength(51);
        expect(things.filter(key => !noteOf(key))).toHaveLength(8);
    });

    it.each(things)('without any %s is no talk of its own: he says what he always says', async key => {
        await expect(comesWith(key, {})).resolves.toBe(false);
        expect(said).not.toHaveBeenCalled();
    });

    it.each(things)('with some %s, or all of it, has him speak of that', async key => {
        await expect(comesWith(key, { [key]: WANTS - 1 })).resolves.toBe(true);
        expect(lines()).toContain("I've got some of the stuff you wanted.");
        await expect(comesWith(key, { [key]: WANTS })).resolves.toBe(true);
        expect(lines()).toEqual(["I've got all the stuff you asked me to fetch."]);
    });

    it.each(things)('with %s in bank notes, where there are such, has him refuse them', async key => {
        const note = noteOf(key);
        if (note) {
            await expect(comesWith(key, { [note]: WANTS })).resolves.toBe(true);
            expect(lines()).toEqual(["Here, I've got the items you wanted.", "Those are banknotes! I can't use those!"]);
        }
    });
});
