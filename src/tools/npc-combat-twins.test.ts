import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { copyTwinCombat } from './npc-combat-twins';

/**
 * The twins' combat copy on a small world: a later copy of a fighter takes its fight, resolved through presets and
 * a parent; one with another skeleton, or twins that disagree, are left.
 */
describe('npcs:combat-twins', () => {
    let dir: string;
    const cache = (name: string, level: number, stand: number, models: number[]) => ({
        name,
        combat_level: level,
        size: 1,
        models,
        options: [null, 'Attack', null, null, null],
        animations: { stand, walk: stand + 1 },
    });
    const imported = () => JSON.parse(readFileSync(join(dir, 'npcs', 'imported', 'a.json'), 'utf8'));

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'npc-twins-'));
        mkdirSync(join(dir, 'npcs', 'imported'), { recursive: true });
        writeFileSync(
            join(dir, 'npcs', 'goblins.json'),
            JSON.stringify({
                presets: {
                    'rs:goblin_base': { killable: true, skills: { hitpoints: 5 }, combat: { type: 'melee', attack_type: 'crush' } },
                },
                'rs:goblin': { extends: 'rs:goblin_base', cache: cache('Goblin', 2, 311, [1, 2]) },
                'rs:guard': {
                    combat: { type: 'melee', attack_type: 'stab' },
                    skills: { hitpoints: 22 },
                    variations: [{ suffix: 0, cache: cache('Guard', 21, 808, [5]), skills: { attack: 19 } }],
                },
                'rs:cow': { combat: { type: 'melee' }, skills: { hitpoints: 8 }, cache: cache('Cow', 2, 900, [7]) },
                'rs:cow_2': { combat: { type: 'melee' }, skills: { hitpoints: 9 }, cache: cache('Cow', 2, 900, [7]) },
            }),
        );
        writeFileSync(
            join(dir, 'npcs', 'imported', 'a.json'),
            JSON.stringify({
                'rs:goblin:1769': { cache: cache('Goblin', 2, 311, [8, 9]) },
                'rs:guard:1076': { cache: cache('Guard', 21, 808, [5]) },
                'rs:goblin:5000': { cache: cache('Goblin', 2, 500, [8, 9]) },
                'rs:cow:1767': { cache: cache('Cow', 2, 900, [7]) },
            }),
        );
    });

    it("gives a later copy its twin's fight, through the twin's presets and parent", () => {
        const report = copyTwinCombat(join(dir, 'npcs'), { write: true, hand: false });
        expect(report.written).toEqual(['rs:goblin:1769 <- rs:goblin', 'rs:guard:1076 <- rs:guard:0']);
        expect(report.variantModels).toEqual(['rs:goblin:1769 (Goblin 2) <- rs:goblin']);
        const goblin = imported()['rs:goblin:1769'];
        expect(goblin).toMatchObject({ killable: true, skills: { hitpoints: 5 }, combat: { type: 'melee', attack_type: 'crush' } });
        expect(goblin.cache.models).toEqual([8, 9]);
        expect(imported()['rs:guard:1076'].skills).toEqual({ hitpoints: 22, attack: 19 });
    });

    it('leaves a copy with another skeleton, and one whose twins disagree', () => {
        const report = copyTwinCombat(join(dir, 'npcs'), { write: true, hand: false });
        expect(report.disagreeing).toEqual(['rs:cow:1767 (rs:cow, rs:cow_2)']);
        expect(imported()['rs:goblin:5000'].combat).toBeUndefined();
        expect(imported()['rs:cow:1767'].combat).toBeUndefined();
    });
});
