import { Skill, Skills, expToAddFor, levelUpLines } from './skills';

jest.mock('@engine/config/config-handler', () => ({ jingleEvents: { levelUp: jest.fn() } }));
jest.mock('@server/game/game-server', () => ({ serverConfig: { expRate: 1 } }));

describe('the experience limit', () => {
    it('stops a skill that has reached its level, and no other', () => {
        const taught = new Skills({ type: 'npc' } as never);
        taught.experienceLimit = 3;
        // Level 3 is 174 experience and level 2 is 83
        taught.setExp('attack', 174);
        taught.setExp('strength', 83);
        taught.addExp('attack', 10);
        taught.addExp('strength', 10);
        expect([taught.get('attack').exp, taught.get('strength').exp]).toEqual([174, 93]);
    });
});

describe('experience to the next level', () => {
    const skills = () => new Skills(null as never);

    it('is the gap between the experience and the next level', () => {
        const attack = skills();
        // Level 4 is 276 experience and level 5 is 388
        attack.setExp('attack', 286);
        expect(attack.expToNextLevel('attack')).toBe(388 - 286);
    });

    it('counts from the level the experience gives, not a boosted one', () => {
        const boosted = skills();
        boosted.setExp('strength', 276);
        boosted.setLevel('strength', 9);
        expect(boosted.expToNextLevel('strength')).toBe(388 - 276);
    });

    it('is nothing at the highest level', () => {
        const maxed = skills();
        maxed.setExp('cooking', maxed.getExpForLevel(99));
        expect(maxed.expToNextLevel('cooking')).toBe(0);
        maxed.setExp('cooking', 200_000_000);
        expect(maxed.expToNextLevel('cooking')).toBe(0);
    });

    it('is passed to addExp divided by the experience rate, never falling short', () => {
        expect(expToAddFor(112, 1)).toBe(112);
        expect(expToAddFor(112, 10)).toBe(11.2);
        // 100 / 3 is 33.33...: rounded up to a tenth, times the rate it reaches the level
        expect(expToAddFor(100, 3)).toBe(33.4);
        expect(expToAddFor(100, 3) * 3).toBeGreaterThanOrEqual(100);
    });
});

describe('what a level-up says', () => {
    const lines = (skill: Skill) => {
        const { chat, box } = levelUpLines(skill, 50);
        return [chat, ...box];
    };

    it('names the skill, with "an" before a vowel', () => {
        expect(lines(Skill.COOKING)).toEqual([
            'Congratulations, you just advanced a cooking level.',
            'Congratulations, you just advanced a cooking level.',
            'Your cooking level is now 50.',
        ]);
        expect(lines(Skill.AGILITY)[0]).toBe('Congratulations, you just advanced an agility level.');
    });

    it('has words of its own for ranged, hitpoints and runecrafting, as on film in 2006', () => {
        expect(lines(Skill.RANGED)).toEqual([
            'Congratulations, you just advanced a ranging level.',
            'Congratulations, you just advanced a ranged level.',
            'Your ranging level is now 50.',
        ]);
        expect(lines(Skill.HITPOINTS)).toEqual([
            'Congratulations, you just advanced a hitpoints level.',
            'Congratulations, you just advanced a hitpoints level.',
            'Your hitpoints are now 50.',
        ]);
        expect(lines(Skill.RUNECRAFTING)).toEqual([
            'Congratulations, you just advanced a runecraft level.',
            'Congratulations, you just advanced a runecraft level.',
            'Your runecraft level is now 50.',
        ]);
    });
});
