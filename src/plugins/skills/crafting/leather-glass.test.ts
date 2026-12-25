import data from '../../../../data/config/crafting.json';
import { tooLittleLeather } from './leather-glass.plugin';

const rowOf = (product: string) => data.leather.rows.find(row => row.product === product)!;

describe('too little leather', () => {
    it("breaks before a dragonhide piece's name, with its capitals (video 1vY_uGOq6qM, 3 December 2006)", () => {
        expect(tooLittleLeather(rowOf('rs:green_d_hide_body'))).toEqual([
            "You don't have enough green Dragon Leather to make a green",
            'Dragonhide Body.',
        ]);
        expect(tooLittleLeather(rowOf('rs:black_d_hide_vamb'))).toEqual([
            "You don't have enough black Dragon Leather to make a pair of black",
            'Dragonhide Vambraces.',
        ]);
    });

    it('is one line of any other leather', () => {
        expect(tooLittleLeather(rowOf('rs:leather_body'))).toEqual(["You don't have enough leather to make a Leather Body."]);
        expect(tooLittleLeather(rowOf('rs:snakeskin_body'))).toEqual(["You don't have enough leather to make a snakeskin body."]);
    });
});
