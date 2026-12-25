import { getItemOption } from './item';

// The interfaces as the 435 cache has them, and a puzzle box's piece as it is there: "Move" in the last place, where the pack has "Drop"
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});
const PIECE = 3666;
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: () => ({ inventoryOptions: [null, null, null, null, 'Move'] }),
}));

describe("an item's option in an interface", () => {
    it.each([
        ['a puzzle box', 363, 1],
        ['the other board of its kind, which nothing uses yet', 287, 2],
    ])('is its own where the interface shows its items as the pack does: %s', (_board, widgetId, containerId) => {
        expect(getItemOption(PIECE, 5, { widgetId, containerId })).toBe('move');
        expect(getItemOption(PIECE, 1, { widgetId, containerId })).toBe('option-1');
    });

    it('is not its own where the interface only shows it: the picture as it should be', () => {
        expect(getItemOption(PIECE, 5, { widgetId: 363, containerId: 7 })).toBe('option-5');
    });

    it.each([
        ["a shop's stock", 300, 75, ['value', 'buy-1', 'buy-5', 'buy-10', 'option-5']],
        ['the bank', 12, 89, ['withdraw-1', 'withdraw-5', 'withdraw-10', 'withdraw-all', 'withdraw-x']],
        ['what is offered in a trade', 335, 91, ['remove-1', 'remove-5', 'remove-10', 'remove-all', 'remove-x']],
        ['what is staked on a duel', 107, 98, ['remove-1', 'remove-5', 'remove-10', 'remove-all', 'remove-x']],
    ])("is the interface's where that names any: %s", (_where, widgetId, containerId, options) => {
        expect([1, 2, 3, 4, 5].map(number => getItemOption(PIECE, number, { widgetId, containerId }))).toEqual(options);
    });
});
