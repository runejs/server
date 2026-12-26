import { FORMS, Hangman, WORDS } from './hangman';

describe('hangman', () => {
    it('shows every place of a letter that is right, and a word that is whole is won', () => {
        const game = new Hangman('ABYSSAL');
        expect(game.shown).toBe('_______');
        expect(game.guess(['A'])).toBe(true);
        expect(game.shown).toBe('A____A_');
        expect(game.guess(['B', 'Y', 'S', 'L'])).toBe(true);
        expect([game.shown, game.won, game.form]).toEqual(['ABYSSAL', true, 0]);
    });

    it('shows none of several letters when one of them is wrong, and builds the figure once', () => {
        const game = new Hangman('ABYSSAL');
        expect(game.guess(['A', 'B', 'E'])).toBe(false);
        expect([game.shown, game.form]).toEqual(['_______', 1]);
    });

    it('is lost with the last of the ten figures', () => {
        const game = new Hangman('GOBLIN');
        for (let wrong = 1; wrong < FORMS; wrong++) {
            expect(game.lost).toBe(false);
            game.guess(['Z']);
        }
        expect([game.lost, game.form]).toEqual([true, 9]);
    });

    it('has words that its board can spell and its line can hold', () => {
        expect(WORDS).toHaveLength(100);
        expect(WORDS.filter(word => !/^[A-Z]{5,10}$/.test(word))).toEqual([]);
    });
});
