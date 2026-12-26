import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { NpcServerConfig } from '@engine/config/npc-config';

const FOLDER = join('data', 'config', 'npcs');
const files = [...readdirSync(FOLDER), ...readdirSync(join(FOLDER, 'imported')).map(file => join('imported', file))];
const all: Record<string, NpcServerConfig> = Object.assign(
    {},
    ...files.filter(file => file.endsWith('.json')).map(file => JSON.parse(readFileSync(join(FOLDER, file), 'utf8'))),
);

/**
 * Monsters that had a relative's movements or voice: what each strikes, blocks and dies with, as recorded in OSRS or as Lost City 377 and 289 have
 * it, held against Jagex's own names for the numbers (plans/server/review/fights-never-named.md, 26 December 2026).
 */
describe('a monster has a voice and movements of its own, not its relative’s', () => {
    it.each<[why: string, keys: string[], sounds: number[]]>([
        ['fire_giant_attack: 1,174 blows of 1,238', ['rs:fire_giant', 'rs:fire_giant:1582'], [447, 451, 450]],
        [
            'moss_giant_attack: 149 blows of 190 by the two kinds most met',
            ['rs:moss_giant', 'rs:moss_giant:1587', 'rs:moss_giant:1588'],
            [449, 451, 450],
        ],
        ['the large rock crab', ['rs:rock_crab', 'rs:rocks'], [718, 720, 719]],
        ['the small rock crab', ['rs:rock_crab:1267', 'rs:rocks:1268'], [717, 723, 722]],
        ['vampire_attack: 2,091 blows of 2,193', ['rs:death_spawn'], [879, 884, 882]],
        ['lizard_attack, placed on its tile', ['rs:dagannoth_fledgeling'], [605, 607, 606]],
        ['kilrag_attack: Lost City', ['rs:kalrag'], [541, 543, 542]],
    ])('%s', (_, keys, [attack, defend, death]) => {
        for (const key of keys) {
            expect([key, all[key].combat?.sounds]).toEqual([key, { attack, defend, death }]);
        }
    });

    it.each<[why: string, keys: string[], attack: number, defend: number]>([
        ['stab with the short sword they hold', ['rs:bandit:1926', 'rs:bandit:1931'], 386, 388],
        [
            'strike with their swords',
            ['rs:h_a_m_guard', 'rs:h_a_m_guard:1711', 'rs:h_a_m_guard:1712', 'rs:bedabin_nomad_fighter'],
            390,
            388,
        ],
        ['stab with the fork', ['rs:gardener', 'rs:gardener:3234', 'rs:gardener:3914'], 433, 434],
        ['pound', ['rs:warrior:1318', 'rs:borrokar'], 401, 404],
        ['block unarmed', ['rs:freidir', 'rs:freygerd', 'rs:lensa', 'rs:jennella'], 422, 424],
        ['block as recorded, 384 times', ['rs:dark_wizard', 'rs:dark_wizard:4658', 'rs:dark_wizard:4660'], 711, 425],
    ])('%s', (_, keys, attack, defend) => {
        for (const key of keys) {
            expect([key, all[key].animations]).toEqual([key, { attack, defend, death: 836 }]);
        }
    });

    it.each<[weapon: string, who: number[], attack: number, defend: number]>([
        ['great axe', [3246, 3248, 3250, 3252, 3257], 2067, 3238],
        ['mace', [3249, 3253, 3255, 3258], 401, 3240],
        ['sword', [3247, 3251, 3256], 390, 3239],
    ])('has the barbarians of the village fight as the %s they hold is swung, and cry as barbarians', (_, who, attack, defend) => {
        for (const id of who) {
            const { animations, combat } = all[`rs:barbarian:${id}`];
            expect([id, animations]).toEqual([id, { attack, defend }]);
            expect(combat?.sounds).toMatchObject({ defend: 504, death: 502 });
        }
    });

    it('has Dagannoth Prime’s wave land with its own sound', () => {
        expect(all['rs:dagannoth_prime'].combat?.attacks?.map(({ impact_sound }) => impact_sound)).toEqual([1072]);
    });
});
