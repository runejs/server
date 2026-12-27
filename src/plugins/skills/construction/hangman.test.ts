import { FORMS, Hangman, WORDS } from './hangman';

describe('hangman', () => {
    it('shows every place of a letter that is right, and builds the figure for one that is not', () => {
        const game = new Hangman('ABYSSAL');
        expect(game.shown).toBe('_______');
        expect(game.guess('A')).toBe(true);
        expect(game.guess('E')).toBe(false);
        expect([game.shown, game.form]).toEqual(['A____A_', 1]);
    });

    it('is won by several letters when they are all the word wants', () => {
        const game = new Hangman('ABYSSAL');
        game.guess('A');
        expect(game.solve(['B', 'Y', 'S', 'L'])).toBe(true);
        expect([game.shown, game.won, game.form]).toEqual(['ABYSSAL', true, 0]);
    });

    it('shows nothing for a word guessed wrongly, and spares the figure', () => {
        const game = new Hangman('YANILLE');
        ['Y', 'A', 'L', 'E'].forEach(letter => game.guess(letter));
        // The N alone is right and not enough (OSRS, rsprox 2749 tick 2606)
        for (const letters of [[], ['N'], ['N', 'I', 'S'], ['N', 'N']]) {
            expect([letters, game.solve(letters)]).toEqual([letters, false]);
        }
        expect([game.shown, game.form]).toEqual(['YA__LLE', 0]);
        expect(game.solve(['I', 'N'])).toBe(true);
        expect(game.won).toBe(true);
    });

    it('is lost with the last of the ten figures', () => {
        const game = new Hangman('GOBLIN');
        for (let wrong = 1; wrong < FORMS; wrong++) {
            expect(game.lost).toBe(false);
            game.guess('Z');
        }
        expect([game.lost, game.form]).toEqual([true, 9]);
    });

    it('has words that its board can spell and its line can hold', () => {
        expect(WORDS).toHaveLength(100);
        expect(WORDS.filter(word => !/^[A-Z]{5,10}$/.test(word))).toEqual([]);
    });
});
