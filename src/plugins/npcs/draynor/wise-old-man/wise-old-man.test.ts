import { gameId } from '@engine/config/item-keys';
import { seedRandom, unseedRandom } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { RECEIVERS, possibleFavours } from './favours';
import { JUNK, findsJunk } from './junk';
import { CORRESPONDENTS, onScroll } from './letters';
import { type Reward, drawsReward } from './pay';
import { THINGS } from './things';

jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

const SCROLL_LINES = 12;

const playerWith = ({ level = 99, done = [] as string[], bank = [] as string[] } = {}): Player =>
    ({
        // What is left of every one is nothing: he goes by what has been learnt
        skills: Object.fromEntries(
            ['prayer', 'smithing', 'mining', 'fishing', 'crafting'].map(skill => [skill, { level: 0, levelForExp: level }]),
        ),
        quests: done.map(questId => ({ questId, complete: true, progress: 'complete' })),
        getQuest: () => ({ metadata: {} }),
        inventory: { has: () => false },
        bank: { has: (id: number) => bank.some(key => gameId(key) === id) },
    }) as unknown as Player;

describe("the Wise Old Man's favours", () => {
    it('are 59 to one who can make anything: 34 easy things, 17 hard ones, seven letters and the monster', () => {
        const things = Object.values(THINGS);
        expect([things.length, things.filter(({ isHard }) => isHard).length]).toEqual([51, 17]);
        expect(possibleFavours(playerWith({ done: ['rs:rune_mysteries'] }))).toHaveLength(59);
        expect(RECEIVERS).toHaveLength(7);
    });

    it('ask nobody for what they could not make', () => {
        const asked = possibleFavours(playerWith({ level: 1 })).flatMap(favour => (favour.kind === 'thing' ? [favour.key] : []));
        expect(asked).toContain('rs:bronze_bar');
        for (const key of ['rs:iron_bar', 'rs:bow_string', 'rs:anchovies', 'rs:rune_essence']) {
            expect(asked).not.toContain(key);
        }
    });

    it('are of things that exist, in notes too where he may be shown those', () => {
        for (const [key, { orElse }] of Object.entries(THINGS)) {
            expect(gameId(key)).toBeGreaterThan(0);
            expect(orElse === undefined || gameId(orElse) > 0).toBe(true);
        }
    });

    it('have letters that fit the scroll', () => {
        for (const { letter } of Object.values(CORRESPONDENTS)) {
            expect([letter[0], onScroll(letter).length <= SCROLL_LINES]).toEqual([letter[0], true]);
        }
    });
});

describe('what he pays', () => {
    const draws = (isHard: boolean, level = 99): Reward[] =>
        Array.from({ length: 16_000 }, () => drawsReward(playerWith({ level }), isHard));
    const share = (rewards: Reward[], kind: string): number => rewards.filter(reward => reward.kind === kind).length / rewards.length;
    beforeAll(() => seedRandom(2005));
    afterAll(unseedRandom);

    it('is a blessing seven times in sixteen, and coins instead below Prayer 3', () => {
        const rewards = draws(false);
        expect(share(rewards, 'prayer')).toBeCloseTo(7 / 16, 1);
        expect(share(rewards, 'gem')).toBeCloseTo(1 / 16, 1);
        const without = draws(false, 2);
        expect(share(without, 'prayer')).toBe(0);
        expect(share(without, 'coins')).toBeCloseTo(9 / 16, 1);
    });

    it('is what a player wrote down in June 2009, and more for the hard things', () => {
        const least = (rewards: Reward[], of: (reward: Reward) => number | undefined): [number, number] => {
            const all = rewards.flatMap(reward => of(reward) ?? []);
            return [Math.min(...all), Math.max(...all)];
        };
        const experience = ({ experience }: Reward) => experience;
        const coins = ({ kind, items }: Reward) => (kind === 'coins' ? items[0][1] : undefined);
        const count =
            (kind: string) =>
            ({ kind: is, items }: Reward) =>
                is === kind ? items.reduce((sum, [, amount]) => sum + amount, 0) : undefined;
        const [easy, hard] = [draws(false), draws(true)];
        expect([least(easy, experience), least(hard, experience)]).toEqual([
            [185, 215],
            [370, 430],
        ]);
        expect([least(easy, coins), least(hard, coins)]).toEqual([
            [185, 215],
            [990, 1020],
        ]);
        expect([least(easy, count('herbs')), least(hard, count('herbs'))]).toEqual([
            [3, 3],
            [10, 10],
        ]);
        expect(least(easy, count('runes'))[0]).toBeGreaterThanOrEqual(10);
    });

    it('is of things that exist', () => {
        for (const [key] of [...draws(true), ...draws(false)].flatMap(({ items }) => items)) {
            expect(gameId(key)).toBeGreaterThan(0);
        }
    });
});

describe('his look through a bank', () => {
    it('knows the free quests’ things, each of which exists', () => {
        expect(JUNK.flatMap(({ items }) => items).every(key => gameId(key) > 0)).toBe(true);
    });

    it('names a thing only once its quest is done, and his own books always', () => {
        const bank = ['rs:silverlight_key', 'rs:maze_key', 'rs:book_of_folklore'];
        expect(findsJunk(playerWith({ bank }), 'bank')).toEqual(["That's my book! What's it doing in your bank?"]);
        expect(findsJunk(playerWith({ bank, done: ['rs:demon_slayer'] }), 'bank')).toHaveLength(2);
        expect(findsJunk(playerWith({ bank, done: ['rs:demon_slayer'] }), 'inventory')).toEqual([]);
    });
});
