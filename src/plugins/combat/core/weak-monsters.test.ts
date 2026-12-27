import { readFileSync } from 'fs';
import { join } from 'path';
import { type NpcDetails, loadNpcConfigurations } from '@engine/config/npc-config';
import { NpcRegistry } from '@engine/config/npc-registry';

/** What hits seldom and softly, by its name, its level and what is taken off its attack and strength: Lost City 377's attackbonus and strengthbonus below nought. */
const WEAK: [name: string, level: number, attack: number, strength: number][] = [
    ['Chicken', 1, -47, -42],
    ['Rooster', 3, -20, -20],
    ['Cow', 2, -15, -15],
    ['Rat', 1, -47, -53],
    ['Spider', 1, -35, -58],
    ['Giant spider', 2, -10, -10],
    ['Duck', 1, -47, -42],
    ['Imp', 2, -42, -37],
    ['Gnome', 1, -42, -42],
    ['Gnome woman', 1, -42, -42],
    ['Entrana Fire Bird', 2, -31, -26],
    ['Mugger', 6, 0, -21],
];

/**
 * A chicken without them killed whoever came off Tutorial Island and did not eat: they had never struck, so nobody had seen that they lacked them.
 *
 * With them the most that a chicken, duck, rat, spider, imp or gnome child can hit is nought (grown gnomes shoot, for 1), and so it is in Old School: 98 pecks, 354 bites of rats and 83
 * blows of imps with a splat to see, recorded to May 2025, are noughts all, where goblins (53 of 510), cows (9 of 55) and giant spiders (14 of 50) do
 * take 1. No floor lifts a nought to 1.
 * UNVERIFIED (CB-103): that it was so in 2006, which no page or film on hand tells; a film of a chicken that hits would settle it.
 */
describe('the weakest monsters', () => {
    let npcs: Record<string, NpcDetails>;

    beforeAll(async () => {
        ({ npcs } = await loadNpcConfigurations(
            join('data', 'config', 'npcs'),
            new NpcRegistry(JSON.parse(readFileSync(join('data', 'config', 'npc-registry.json'), 'utf8'))),
        ));
    });

    it.each(WEAK)('%s of level %i', (name, level, attack, strength) => {
        const kinds = Object.values(npcs).filter(npc => npc.killable && npc.name === name && npc.combatLevel === level);
        expect(kinds.length).toBeGreaterThan(0);
        for (const { key, offensiveStats } of kinds) {
            expect({ key, attack: offensiveStats?.attack ?? 0, strength: offensiveStats?.strength ?? 0 }).toEqual({
                key,
                attack,
                strength,
            });
        }
    });
});
