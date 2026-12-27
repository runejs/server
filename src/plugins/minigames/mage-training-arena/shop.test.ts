import { REWARDS, inWords } from './shop';

const PRICES_2006: Record<string, number[]> = {
    'rs:infinity_boots': [120, 120, 1_200, 120],
    'rs:infinity_gloves': [175, 225, 1_500, 175],
    'rs:infinity_hat': [350, 400, 3_000, 350],
    'rs:infinity_top': [400, 450, 4_000, 400],
    'rs:infinity_bottoms': [450, 500, 5_000, 450],
    'rs:mage_s_book': [500, 550, 6_000, 500],
    'rs:master_wand': [240, 240, 2_400, 240],
    'rs:law_rune': [2, 0, 0, 0],
};

describe("the Rewards Guardian's shop", () => {
    it.each(Object.keys(PRICES_2006))("asks for %s what Jagex's article of 9 December 2006 has", item => {
        const { telekinetic, alchemist, enchantment, graveyard } = REWARDS.find(each => each.item === item)!.price;
        expect([telekinetic, alchemist, enchantment, graveyard]).toEqual(PRICES_2006[item]);
    });

    it('has the wands in the places marked "(Upgrade)", each for the one before it', () => {
        expect(REWARDS.slice(0, 5).map(({ before }) => before)).toEqual([
            undefined,
            'rs:beginner_wand',
            'rs:apprentice_wand',
            'rs:teacher_wand',
            undefined,
        ]);
        expect(REWARDS.length).toBeLessThanOrEqual(28);
    });

    it('names a price by the kinds it takes', () => {
        const [boots, laws, natures] = ['rs:infinity_boots', 'rs:law_rune', 'rs:nature_rune'].map(
            item => REWARDS.find(each => each.item === item)!.price,
        );
        expect(inWords(boots)).toBe('120 Telekinetic, 120 Alchemist, 1,200 Enchantment and 120 Graveyard Pizazz Points');
        expect(inWords(laws)).toBe('2 Telekinetic Pizazz Points');
        expect(inWords(natures)).toBe('1 Alchemist and 1 Graveyard Pizazz Points');
    });
});
