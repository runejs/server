import { seedRandom, unseedRandom } from '@engine/util/rng';
import { statRandomOdds } from '@engine/world/skill-util/stat-random';
import { GEM_ROCK_GEMS, gemRockGemFor, gemRockOdds, miningGemFor, rollForGem, rollOre } from './chance';
import { ROCKS, type Rock } from './rocks';

const rock = (oreName: string): Rock => ROCKS.find(candidate => candidate.oreName === oreName)!;

const share = (rolls: number, roll: () => boolean): number => {
    let hits = 0;
    for (let i = 0; i < rolls; i++) {
        if (roll()) {
            hits++;
        }
    }
    return hits / rolls;
};

describe('the ore roll', () => {
    beforeEach(() => seedRandom(106));
    afterEach(() => unseedRandom());

    // The old roll added the pickaxe's level to the odds; the pickaxe now only sets how often the roll comes
    it('takes the rock and the level, and nothing of the pickaxe', () => {
        expect(rollOre.length).toBe(2);
    });

    it("succeeds at the rock's stat_random odds", () => {
        const expected = statRandomOdds(1, 128, 400) / 256;
        expect(share(20000, () => rollOre(rock('copper'), 1))).toBeCloseTo(expected, 1);
    });

    it('is rare on runite at level 85', () => {
        const expected = statRandomOdds(85, 1, 18) / 256;
        expect(expected).toBeLessThan(0.07);
        expect(share(20000, () => rollOre(rock('runite'), 85))).toBeCloseTo(expected, 2);
    });
});

describe('a gem while mining', () => {
    beforeEach(() => seedRandom(106));
    afterEach(() => unseedRandom());

    it('comes one roll in 256', () => {
        expect(share(256 * 400, () => rollForGem(false))).toBeCloseTo(1 / 256, 3);
    });

    it('comes one roll in 86 with a charged glory', () => {
        expect(share(86 * 400, () => rollForGem(true))).toBeCloseTo(1 / 86, 2);
    });

    it("splits Lost City's 128 as diamond 2, ruby 8, emerald 16, sapphire 32, nothing 70", () => {
        const counts: Record<string, number> = {};
        for (let roll = 0; roll < 128; roll++) {
            const key = miningGemFor(roll)?.item ?? 'nothing';
            counts[key] = (counts[key] ?? 0) + 1;
        }
        expect(counts).toEqual({ 'rs:uncut_diamond': 2, 'rs:uncut_ruby': 8, 'rs:uncut_emerald': 16, 'rs:uncut_sapphire': 32, nothing: 70 });
    });

    it('says what it is, as OSRS does', () => {
        expect(miningGemFor(0)?.message).toBe('You just found a Diamond!');
        expect(miningGemFor(20)?.message).toBe('You just found an Emerald!');
        expect(miningGemFor(57)?.message).toBe('You just found a Sapphire!');
    });
});

describe('the gem rock', () => {
    it('triples its odds with a charged glory', () => {
        expect(gemRockOdds(rock('gems'), false)).toEqual([28, 70]);
        expect(gemRockOdds(rock('gems'), true)).toEqual([84, 210]);
    });

    it('gives opal 60, jade 30, red topaz 15, sapphire 9, emerald 5, ruby 5, diamond 4 of 128', () => {
        const counts: Record<string, number> = {};
        for (let roll = 0; roll < 128; roll++) {
            const { item } = gemRockGemFor(roll);
            counts[item] = (counts[item] ?? 0) + 1;
        }
        expect(counts).toEqual({
            'rs:uncut_opal': 60,
            'rs:uncut_jade': 30,
            'rs:uncut_red_topaz': 15,
            'rs:uncut_sapphire': 9,
            'rs:uncut_emerald': 5,
            'rs:uncut_ruby': 5,
            'rs:uncut_diamond': 4,
        });
    });

    it('names the gem it gives, "a piece of Jade" included', () => {
        expect(GEM_ROCK_GEMS.map(gem => gem.message)).toEqual([
            'You just mined an Opal!',
            'You just mined a piece of Jade!',
            'You just mined a Red Topaz!',
            'You just mined a Sapphire!',
            'You just mined an Emerald!',
            'You just mined a Ruby!',
            'You just mined a Diamond!',
        ]);
    });
});
