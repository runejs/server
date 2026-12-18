import { readFileSync } from 'fs';
import { join } from 'path';
import { type XpLamp, lampExperience, lampGrantedLines, lampRefusal } from './xp-lamps';

const lamps: Record<string, XpLamp> = JSON.parse(readFileSync(join(__dirname, '../../../../data/config/xp-lamps.json'), 'utf8'));
const registry = JSON.parse(readFileSync(join(__dirname, '../../../../data/config/item-registry.json'), 'utf8')).ids;

const built = () => true;
const notBuilt = () => false;

describe('experience lamps', () => {
    it('are the cache items they say they are', () => {
        expect(Object.fromEntries(Object.keys(lamps).map(key => [key, registry[key]]))).toEqual({
            'rs:lamp': 2528,
            'rs:antique_lamp': 4447,
            'rs:antique_lamp:6543': 6543,
            'rs:antique_lamp:7498': 7498,
        });
    });

    it("the genie's lamp gives 10 x the skill's level", () => {
        expect(lampExperience(lamps['rs:lamp'], 1)).toBe(10);
        expect(lampExperience(lamps['rs:lamp'], 90)).toBe(900);
        expect(lampExperience(lamps['rs:lamp'], 99)).toBe(990);
    });

    it("the antique lamps give their quest's fixed amount at any level", () => {
        expect(lampExperience(lamps['rs:antique_lamp'], 30)).toBe(10000);
        expect(lampExperience(lamps['rs:antique_lamp:6543'], 75)).toBe(2500);
        expect(lampExperience(lamps['rs:antique_lamp:7498'], 50)).toBe(20000);
    });

    it('an antique lamp refuses a skill below its level, and takes one at it', () => {
        const lamp = lamps['rs:antique_lamp:7498'];
        expect(lampRefusal(lamp, 'mining', 49, built, built)).toBe('This lamp can only advance a skill of level 50 or higher.');
        expect(lampRefusal(lamp, 'mining', 50, built, built)).toBeNull();
        expect(lampRefusal(lamps['rs:antique_lamp'], 'cooking', 29, built, built)).toContain('level 30');
        expect(lampRefusal(lamps['rs:lamp'], 'cooking', 1, built, built)).toBeNull();
    });

    it("the genie's lamp keeps Herblore and Runecraft for their quests, once those quests are built", () => {
        const lamp = lamps['rs:lamp'];
        expect(lampRefusal(lamp, 'herblore', 1, built, () => false)).toBe(
            'You need to complete the Druidic Ritual quest to choose that option.',
        );
        expect(lampRefusal(lamp, 'runecrafting', 1, built, () => false)).toBe(
            'You need to complete the Rune Mysteries quest to choose that option.',
        );
        expect(lampRefusal(lamp, 'herblore', 1, built, () => true)).toBeNull();
        expect(lampRefusal(lamp, 'herblore', 1, notBuilt, () => false)).toBeNull();
    });

    it('says what was given in the words of the lamp', () => {
        expect(lampGrantedLines(lamps['rs:lamp'], 'runecrafting', 210)).toEqual([
            'Your wish has been granted!',
            'You have been awarded 210 Runecrafting experience!',
        ]);
        expect(lampGrantedLines(lamps['rs:antique_lamp:6543'], 'hitpoints', 2500)).toEqual([
            'You have been awarded 2500 Hitpoints experience!',
        ]);
    });
});
