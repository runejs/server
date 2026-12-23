import { keyedMapSquares } from './region-keys';

const at = (x: number, y: number) => keyedMapSquares(x >> 3, y >> 3).map(([squareX, squareY]) => `${squareX}_${squareY}`);

describe('keyedMapSquares', () => {
    it('names every square around the player, by column then row', () => {
        // Lumbridge: chunks 396 to 408 across and down, squares 49 to 51
        expect(at(3222, 3218)).toEqual(['49_49', '49_50', '49_51', '50_49', '50_50', '50_51', '51_49', '51_50', '51_51']);
    });

    it("leaves out the squares the client leaves out from Tutorial Island's houses", () => {
        // The RuneScape Guide's house
        expect(at(3094, 3106)).toEqual(['47_47', '47_48', '48_47', '48_48', '49_48']);
    });

    it("leaves them out in the island's caves", () => {
        // The mining instructor
        expect(at(3081, 9504)).toEqual(['47_148', '48_148']);
    });
});
