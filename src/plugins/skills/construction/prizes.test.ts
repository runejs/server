import { chestSays, endGame, offerPrize, roomFor } from './prizes';

let mockAnswer = true;
jest.mock('@engine/world/instances', () => ({ WorldInstance: jest.fn() }));
jest.mock('@engine/world/actor/dialogue', () => ({
    execute: (run: () => void) => run,
    titled: (_title: string, rows: unknown[]) => rows,
    dialogue: async (_who: unknown, [ask]: [(options: unknown) => [string, [() => void]]]) => mockAnswer && ask(null)[1][0](),
}));

const someone = () => {
    const pack: { itemId: number; amount: number }[] = [];
    return { pack, giveItem: (item: (typeof pack)[number]) => !!pack.push(item), sendMessage: jest.fn(), playSound: jest.fn() };
};
const homeWith = (storage: string, prize?: number) => {
    const owner = someone();
    const house = { prize, rooms: [{ kind: 'games_room', pieces: { storage } }] };
    return {
        owner,
        home: { owner, house } as never as Parameters<typeof offerPrize>[1],
        house: house as never as Parameters<typeof roomFor>[0],
    };
};

describe('the prize of a games room', () => {
    it('is no more than its chest holds', () => {
        expect(['oak_prize_chest', 'teak_prize_chest', 'mahogany_prize_chest'].map(chest => roomFor(homeWith(chest).house))).toEqual([
            500, 1000, 1500,
        ]);
        expect(roomFor(homeWith('oak_prize_chest', 400).house)).toBe(100);
        expect(roomFor({ rooms: [] } as never)).toBe(0);
    });

    it('goes to the winner of the game its owner offers it for, once', async () => {
        const { owner, home } = homeWith('oak_prize_chest', 300);
        const guest = someone();
        mockAnswer = true;
        await offerPrize(guest as never, home, 'dartboard');
        expect(chestSays(home)).toContain('Prize amount: 300. No game is currently being played for the prize.');
        await offerPrize(owner as never, home, 'dartboard');
        await offerPrize(owner as never, home, 'hangman');
        expect(chestSays(home)).toContain('The prize will be awarded to the winner of the darts game.');
        endGame(home, 'hangman', guest as never);
        expect(guest.pack).toEqual([]);
        endGame(home, 'dartboard', guest as never);
        endGame(home, 'dartboard', guest as never);
        expect(guest.pack).toEqual([{ itemId: 7678, amount: 1 }]);
        expect(guest.sendMessage).toHaveBeenCalledWith('A little key appears in your pack!');
    });

    it('waits for another game when it is not offered, when nobody wins, and when there is none', async () => {
        const { owner, home } = homeWith('oak_prize_chest', 300);
        mockAnswer = false;
        await offerPrize(owner as never, home, 'jester');
        expect(chestSays(home)).toContain('No game');
        mockAnswer = true;
        await offerPrize(owner as never, home, 'jester');
        endGame(home, 'jester');
        expect(chestSays(home)).toContain('No game');
        const empty = homeWith('oak_prize_chest');
        await offerPrize(empty.owner as never, empty.home, 'jester');
        expect(chestSays(empty.home)).toContain('Prize amount: 0. No game');
    });
});
