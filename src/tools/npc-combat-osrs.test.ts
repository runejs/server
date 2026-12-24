import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { type MonsterRow, importOsrsCombat, withRangedDefence } from './npc-combat-osrs';

/**
 * The OSRS wiki combat import on a small world: matched by name and level, refused where the wiki is ambiguous or the
 * NPC is not melee, and looks borrowed from 2004scape NPCs that stand and walk alike, or a human's defaults.
 */
describe('npcs:combat-osrs', () => {
    let dir: string;
    const paths = () => ({
        source: join(dir, 'src'),
        soundNames: join(dir, 'sounds.txt'),
        npcsDir: join(dir, 'npcs'),
        npcRegistry: join(dir, 'npc-registry.json'),
    });
    const npc = (name: string, level: number, stand: number, walk: number, size?: number) => ({
        cache: { name, size, combat_level: level, options: [null, 'Attack', null, null, null], animations: { stand, walk } },
    });
    const row = (name: string, level: number, extra: Partial<MonsterRow> = {}): MonsterRow => ({
        name,
        id: ['1'],
        combat_level: level,
        hitpoints: 80,
        attack_level: 140,
        strength_level: 120,
        defence_level: 80,
        attack_speed: 4,
        attack_style: ['Crush'],
        is_aggressive: 'Yes',
        ...extra,
    });
    const written = () => JSON.parse(readFileSync(join(dir, 'npcs', 'imported', 'a.json'), 'utf8'));

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'npc-osrs-'));
        mkdirSync(join(dir, 'src', 'pack'), { recursive: true });
        mkdirSync(join(dir, 'src', 'scripts'), { recursive: true });
        mkdirSync(join(dir, 'npcs', 'imported'), { recursive: true });
        writeFileSync(join(dir, 'src', 'pack', 'npc.pack'), '1=troll\n');
        writeFileSync(
            join(dir, 'src', 'pack', 'seq.pack'),
            '284=troll_attack\n285=troll_block\n287=troll_death\n290=troll_ready\n291=troll_walk\n808=human_ready\n422=human_unarmedpunch\n424=human_unarmed_def\n836=human_death\n',
        );
        writeFileSync(
            join(dir, 'src', 'scripts', 'all.npc'),
            '[troll]\nname=Troll\nhitpoints=40\nreadyanim=troll_ready\nwalkanim=troll_walk\nparam=attack_anim,troll_attack\nparam=defend_anim,troll_block\nparam=death_anim,troll_death\n',
        );
        writeFileSync(join(dir, 'sounds.txt'), '2566\tunarmed_punch\n506\thuman_hit4\n505\thuman_death\n');
        writeFileSync(
            join(dir, 'npc-registry.json'),
            JSON.stringify({
                ids: { 'rs:troll': 1, 'rs:ice_troll': 10, 'rs:guard': 11, 'rs:man': 12, 'rs:crossbowman': 13, 'rs:beast': 14 },
            }),
        );
        writeFileSync(
            join(dir, 'npcs', 'imported', 'a.json'),
            JSON.stringify({
                'rs:troll': npc('Troll', 40, 290, 291),
                // Two tiles wide, and so it looks two tiles about it
                'rs:ice_troll': npc('Ice troll', 124, 290, 291, 2),
                'rs:guard': npc('Guard', 21, 808, 819),
                'rs:man': npc('Man', 24, 808, 819),
                'rs:crossbowman': npc('Crossbowman', 42, 808, 819),
                'rs:beast': npc('Beast', 50, 5000, 5001),
            }),
        );
    });

    const monsters = [
        row('Ice troll', 124),
        row('Guard', 21, { attack_style: ['Stab'], is_aggressive: 'No' }),
        row('Man', 24),
        row('Man', 24, { hitpoints: 7 }),
        row('Crossbowman', 42, { attack_style: ['Ranged'] }),
        row('Beast', 50),
    ];

    it("gives a later NPC the wiki's fight, and the looks of the 2004scape NPCs it stands and walks as", () => {
        const report = importOsrsCombat(paths(), monsters, { write: true, hand: false });
        expect(report.written).toEqual(['rs:ice_troll', 'rs:guard']);
        const { cache, ...troll } = written()['rs:ice_troll'];
        expect(troll).toMatchObject({
            skills: { hitpoints: 80, attack: 140, strength: 120, defence: 80 },
            offensive_stats: { speed: 4 },
            animations: { attack: 284, defend: 285, death: 287 },
            combat: { type: 'melee', attack_type: 'crush', aggressive: true, aggression_radius: 2 },
        });
    });

    it('gives a row the one ranged defence its ids had before the wiki split it, and leaves one the table disagrees on', () => {
        const table = '# a comment\nosrs_id\tname\tdranged\n5\tTroll\t200\n6\tTroll\t200\n7\tTroll\t0\n';
        const ranged = (id: string[]) => withRangedDefence([row('Troll', 69, { id })], table)[0].range_defence_bonus;
        expect(ranged(['5', '6'])).toBe(200);
        expect(ranged(['7'])).toBe(0);
        expect(ranged(['5', '7'])).toBeUndefined();
        expect(ranged(['8'])).toBeUndefined();
    });

    it('lists a name and level that gave one fight to NPCs with different models', () => {
        const file = join(dir, 'npcs', 'imported', 'a.json');
        const entries = JSON.parse(readFileSync(file, 'utf8'));
        entries['rs:ice_troll'].cache.models = [1, 2];
        entries['rs:ice_troll:2'] = { cache: { ...entries['rs:ice_troll'].cache, models: [3] } };
        writeFileSync(file, JSON.stringify(entries));
        const ids = JSON.parse(readFileSync(join(dir, 'npc-registry.json'), 'utf8'));
        ids.ids['rs:ice_troll:2'] = 15;
        writeFileSync(join(dir, 'npc-registry.json'), JSON.stringify(ids));
        expect(importOsrsCombat(paths(), monsters, { write: false, hand: false }).variantModels).toEqual([
            'Ice troll 124: rs:ice_troll, rs:ice_troll:2',
        ]);
    });

    it('gives an NPC the recordings show shooting its recorded attack, with the max hit the wiki gives its style', () => {
        const file = join(dir, 'npcs', 'imported', 'a.json');
        writeFileSync(
            file,
            JSON.stringify({
                ...written(),
                'rs:thrower_troll': npc('Thrower Troll', 67, 5000, 5001),
                'rs:dagannoth': npc('Dagannoth', 92, 5000, 5001),
            }),
        );
        const ids = JSON.parse(readFileSync(join(dir, 'npc-registry.json'), 'utf8'));
        ids.ids['rs:thrower_troll'] = 16;
        ids.ids['rs:dagannoth'] = 17;
        writeFileSync(join(dir, 'npc-registry.json'), JSON.stringify(ids));
        const rows = [
            ...monsters,
            row('Thrower Troll', 67, { attack_style: ['Ranged'], max_hit: ['6'] }),
            row('Dagannoth', 92, { attack_style: ['Stab'] }),
        ];

        const report = importOsrsCombat(paths(), rows, { write: true, hand: false });
        expect(report.written).toContain('rs:thrower_troll');
        expect(written()['rs:thrower_troll'].combat).toMatchObject({
            type: 'ranged',
            attacks: [{ type: 'ranged', animation: 1142, max_hit: 6, projectile: { launch: 275, travel: 276 } }],
        });
        // A Dagannoth that only bites is not given the shooting kind's spines, and has no looks to fight with here
        expect(report.noAnimations).toContain('rs:dagannoth');
    });

    it("gives a human with no kin 2004scape's human defaults", () => {
        importOsrsCombat(paths(), monsters, { write: true, hand: false });
        const guard = written()['rs:guard'];
        expect(guard.animations).toEqual({ attack: 422, defend: 424, death: 836 });
        expect(guard.combat.sounds).toEqual({ attack: 2566, defend: 506, death: 505 });
        expect(guard.combat.aggressive).toBeUndefined();
    });

    it("leaves 2004scape's own NPCs, the ambiguous, the ranged and those it cannot show fighting", () => {
        const report = importOsrsCombat(paths(), monsters, { write: true, hand: false });
        expect(report.ambiguous).toEqual(['rs:man (Man 24)']);
        expect(report.notMelee).toEqual(['rs:crossbowman (Crossbowman 42: ranged)']);
        expect(report.noAnimations).toEqual(['rs:beast']);
        expect(written()['rs:troll'].combat).toBeUndefined();
        expect(written()['rs:beast'].combat).toBeUndefined();
    });
});
