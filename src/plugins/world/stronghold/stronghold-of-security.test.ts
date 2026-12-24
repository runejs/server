import { WAR, betweenDoors } from './doors';
import { QUESTIONS } from './questions';

describe("the Stronghold of Security's doors", () => {
    it.each(QUESTIONS.map(question => [question.ask, question] as const))('asks "%s", with a way in', (_, { choices }) => {
        expect(choices.some(({ passes }) => passes)).toBe(true);
        expect(new Set(choices.map(({ say }) => say)).size).toBe(choices.length);
    });

    it('lets nobody through whom it calls wrong', () => {
        const wrong = QUESTIONS.flatMap(({ choices }) => choices).filter(({ reply }) => reply.startsWith('Wrong!'));
        expect(wrong.length).toBeGreaterThan(20);
        expect(wrong.filter(({ passes }) => passes)).toEqual([]);
    });

    it('names where each reply is from, if no film has it', () => {
        const sources = QUESTIONS.flatMap(({ from, choices }) => [from, ...choices.map(choice => choice.from)]);
        expect(new Set(sources)).toEqual(new Set([undefined, '2009', 'osrs', 'ours']));
    });

    it('knows the passage between two doors from the rooms on either side', () => {
        expect(betweenDoors(WAR, 1859, 5239)).toBe(false);
        expect(betweenDoors(WAR, 1859, 5238)).toBe(true);
        expect(betweenDoors(WAR, 1858, 5236)).toBe(true);
        expect(betweenDoors(WAR, 1858, 5235)).toBe(false);
    });
});
