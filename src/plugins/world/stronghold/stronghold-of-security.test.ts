import { WAR, betweenDoors } from './doors';
import { QUESTIONS } from './questions';

describe("the Stronghold of Security's doors", () => {
    it.each(QUESTIONS.map(question => [question.ask, question] as const))('asks "%s", with a way in', (_, { choices }) => {
        expect(choices.some(({ passes }) => passes)).toBe(true);
        expect(new Set(choices.map(({ say }) => say)).size).toBe(choices.length);
    });

    it('lets through who believes that Jagex blocks a PIN, wrong as it calls them', () => {
        const wrong = QUESTIONS.flatMap(({ choices }) => choices).filter(({ passes, reply }) => passes && reply.startsWith('Wrong!'));
        expect(wrong.map(({ reply }) => reply)).toEqual([expect.stringContaining('Jagex does NOT block your PIN')]);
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
