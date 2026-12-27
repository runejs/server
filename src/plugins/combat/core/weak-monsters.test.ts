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

/** A chicken without them killed whoever came off Tutorial Island and did not eat: they had never struck, so nobody had seen that they lacked them. */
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
