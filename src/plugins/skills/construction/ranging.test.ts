import { SHOTS, type Tally, scoreOf, winnersOf } from './ranging';

let mockRolls: boolean[] = [];
jest.mock('@engine/world/skill-util/stat-random', () => ({ statRandom: () => mockRolls.shift() ?? false }));
jest.mock('@engine/world/instances', () => ({ WorldInstance: jest.fn() }));

describe('a shot in the games room', () => {
    const scores = (game: Parameters<typeof scoreOf>[0], held: number): number => {
        mockRolls = Array(held).fill(true);
        return scoreOf(game, 50);
    };

    it('scores by how many rolls hold, one after another', () => {
        expect([0, 1, 2].map(held => scores('hoop_and_stick', held))).toEqual([0, 1, 1]);
        expect([0, 1, 2, 3].map(held => scores('dartboard', held))).toEqual([0, 1, 2, 3]);
        expect([0, 1, 2, 3, 4, 5].map(held => scores('archery_target', held))).toEqual([0, 1, 2, 3, 5, 10]);
    });
});

describe('the winner', () => {
    const game = (...all: [string, number, number][]): Map<string, Tally> =>
        new Map(all.map(([name, shots, score]) => [name, { shots, score }]));

    it('is nobody until everybody has had ten shots', () => {
        expect(winnersOf(game(['one', SHOTS, 9], ['other', 9, 0]))).toEqual([]);
        expect(winnersOf(new Map())).toEqual([]);
    });

    it('is the best, or all who are as good', () => {
        expect(winnersOf(game(['one', SHOTS, 9], ['other', SHOTS, 7]))).toEqual(['one']);
        expect(winnersOf(game(['one', SHOTS, 9], ['other', SHOTS, 9], ['third', SHOTS, 8]))).toEqual(['one', 'other']);
    });
});
