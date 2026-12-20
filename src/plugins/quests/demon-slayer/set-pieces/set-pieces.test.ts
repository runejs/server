import { cutsceneProblems } from '@engine/world/actor/player/cutscene/problems';
import { arisVision } from './aris-vision';
import { delrithSummoned } from './delrith';
import { INCANTATION_WORDS, ensureIncantation, spoken } from './incantation';

const playerWithQuest = () => {
    const metadata: Record<string, unknown> = {};
    return { getQuest: () => ({ metadata }), metadata } as never as { getQuest: () => { metadata: Record<string, unknown> } };
};

describe("Demon Slayer's incantation", () => {
    it("is the five words in an order of the player's own, made once and kept", () => {
        const player = playerWithQuest();
        const first = ensureIncantation(player as never, () => 0.3);
        expect([...first].sort()).toEqual([...INCANTATION_WORDS].sort());
        expect(ensureIncantation(player as never, () => 0.9)).toEqual(first);
    });

    it('differs between players', () => {
        const orders = new Set([0.1, 0.5, 0.9].map(seed => ensureIncantation(playerWithQuest() as never, () => seed).join(' ')));
        expect(orders.size).toBeGreaterThan(1);
    });

    it('is said a word at a time', () => {
        expect(spoken(['Aber', 'Gabindo', 'Purchai', 'Camerinthum', 'Carlem'])).toBe('Aber... Gabindo... Purchai... Camerinthum... Carlem');
    });
});

describe("Demon Slayer's cutscenes", () => {
    it("play as written: Aris's vision with the player's incantation in Wally's mouth", () => {
        const vision = arisVision(['Purchai', 'Aber', 'Gabindo', 'Carlem', 'Camerinthum']);
        expect(cutsceneProblems(vision)).toEqual([]);
        const lines = vision.steps.flatMap(step => ('dialogue' in step ? step.dialogue.map(line => line.text) : []));
        expect(lines).toContain('Purchai... Aber... Gabindo... Carlem... Camerinthum!');
    });

    it('play as written: Delrith summoned', () => {
        expect(cutsceneProblems(delrithSummoned)).toEqual([]);
    });
});
