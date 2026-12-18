import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { importNpcCombat } from './npc-combat-import';

/**
 * The 2004scape combat import on a small world: one NPC of each kind the tool tells apart.
 */
describe('npcs:combat-2004scape', () => {
    let dir: string;
    const paths = () => ({
        source: join(dir, 'src'),
        soundNames: join(dir, 'sounds.txt'),
        npcsDir: join(dir, 'npcs'),
        npcRegistry: join(dir, 'npc-registry.json'),
        itemRegistry: join(dir, 'item-registry.json'),
        spells: join(dir, 'spells.json'),
    });
    const imported = () => JSON.parse(readFileSync(join(dir, 'npcs', 'imported', 'a.json'), 'utf8'));
    const attackable = (name: string) => ({ cache: { name, options: [null, 'Attack', null, null, null] } });

    beforeEach(() => {
        dir = mkdtempSync(join(tmpdir(), 'npc-combat-'));
        mkdirSync(join(dir, 'src', 'pack'), { recursive: true });
        mkdirSync(join(dir, 'src', 'scripts'), { recursive: true });
        mkdirSync(join(dir, 'npcs', 'imported'), { recursive: true });
        writeFileSync(join(dir, 'src', 'pack', 'npc.pack'), '10=giant\n11=caster\n12=tree\n13=handmade\n14=quiet\n');
        writeFileSync(
            join(dir, 'src', 'pack', 'seq.pack'),
            '128=giant_attack\n129=giant_block\n131=giant_death\n422=human_unarmedpunch\n424=human_unarmed_def\n836=human_death\n',
        );
        writeFileSync(join(dir, 'src', 'pack', 'obj.pack'), '532=big_bones\n526=bones\n');
        writeFileSync(join(dir, 'src', 'pack', 'spotanim.pack'), '');
        writeFileSync(
            join(dir, 'src', 'scripts', 'all.npc'),
            [
                '[giant]',
                'name=Giant',
                'hitpoints=35',
                'attack=18',
                'huntmode=cowardly',
                'huntrange=2',
                'maxrange=5',
                'param=attackrate,6',
                'param=damagetype,^crush_style',
                'param=attack_anim,giant_attack',
                'param=defend_anim,giant_block',
                'param=death_anim,giant_death',
                'param=attack_sound,giant_attack',
                'param=death_drop,big_bones',
                '[caster]',
                'name=Wizard',
                'hitpoints=10',
                '[tree]',
                'name=Tree',
                'hitpoints=10',
                '[handmade]',
                'name=Goblin',
                'hitpoints=5',
                '[quiet]',
                'name=Plant',
                'hitpoints=5',
                'param=attack_sound,null',
                'param=death_drop,null',
            ].join('\n'),
        );
        writeFileSync(join(dir, 'src', 'scripts', 'caster.rs2'), '[ai_applayer2,caster] ~npc_cast_spell(^wind_strike, 5);\n');
        writeFileSync(join(dir, 'sounds.txt'), '448\tgiant_attack\n2566\tunarmed_punch\n506\thuman_hit4\n505\thuman_death\n');
        writeFileSync(
            join(dir, 'npc-registry.json'),
            JSON.stringify({ ids: { 'rs:hill_giant': 10, 'rs:wizard': 11, 'rs:goblin_shield': 12, 'rs:goblin': 13, 'rs:plant': 14 } }),
        );
        writeFileSync(join(dir, 'item-registry.json'), JSON.stringify({ ids: { 'rs:bones_big': 532, 'rs:bones': 526 } }));
        writeFileSync(
            join(dir, 'spells.json'),
            JSON.stringify({ animation: 711, spells: [{ key: 'rs:fire_strike' }, { key: 'rs:weaken', animation: 717 }] }),
        );
        writeFileSync(
            join(dir, 'npcs', 'imported', 'a.json'),
            JSON.stringify({
                'rs:hill_giant': attackable('Hill Giant'),
                'rs:wizard': attackable('Wizard'),
                'rs:goblin_shield': attackable('Goblin'),
                'rs:plant': attackable('Plant'),
            }),
        );
        writeFileSync(join(dir, 'npcs', 'hand.json'), JSON.stringify({ 'rs:goblin': attackable('Goblin') }));
    });

    it("writes 2004scape's combat for the same NPC, renamed since, with its defaults", () => {
        const report = importNpcCombat(paths(), { write: true, hand: false });
        expect(report.written).toEqual(['rs:hill_giant', 'rs:plant']);
        const { cache, ...giant } = imported()['rs:hill_giant'];
        expect(giant).toEqual({
            killable: true,
            respawn_time: 100,
            skills: { hitpoints: 35, attack: 18 },
            offensive_stats: { speed: 6 },
            defensive_stats: {},
            animations: { attack: 128, defend: 129, death: 131 },
            combat: {
                type: 'melee',
                attack_type: 'crush',
                max_range: 5,
                aggressive: true,
                aggression_radius: 2,
                sounds: { attack: 448, defend: 506, death: 505 },
            },
            drop_table: [{ itemKey: 'rs:bones_big', frequency: 'always', amount: 1 }],
        });
    });

    it('gives no sound and no drop where 2004scape says null', () => {
        importNpcCombat(paths(), { write: true, hand: false });
        const plant = imported()['rs:plant'];
        expect(plant.combat.sounds).toEqual({ defend: 506, death: 505 });
        expect(plant.drop_table).toBeUndefined();
    });

    it('leaves out a caster, an id that is another thing in 2004scape, and a hand-written config', () => {
        const report = importNpcCombat(paths(), { write: true, hand: false });
        expect(report.scriptedCasters).toEqual(['rs:wizard (caster)']);
        expect(report.nameMismatch).toEqual(['rs:goblin_shield (Goblin / 2004scape Tree)']);
        expect(report.handWritten).toEqual(['rs:goblin (hand.json)']);
        expect(imported()['rs:wizard'].combat).toBeUndefined();
        expect(JSON.parse(readFileSync(join(dir, 'npcs', 'hand.json'), 'utf8'))['rs:goblin'].combat).toBeUndefined();
    });

    it('writes a hand-written entry and its variations only with --hand', () => {
        writeFileSync(
            join(dir, 'npcs', 'hand.json'),
            JSON.stringify({
                'rs:goblin': attackable('Goblin'),
                'rs:knight': { variations: [{ suffix: 0, ...attackable('Giant') }] },
            }),
        );
        const ids = JSON.parse(readFileSync(join(dir, 'npc-registry.json'), 'utf8'));
        ids.ids['rs:knight:0'] = 10;
        writeFileSync(join(dir, 'npc-registry.json'), JSON.stringify(ids));

        expect(importNpcCombat(paths(), { write: true, hand: false }).handWritten).toEqual([
            'rs:goblin (hand.json)',
            'rs:knight:0 (hand.json)',
        ]);
        const report = importNpcCombat(paths(), { write: true, hand: true });
        expect(report.written).toEqual(['rs:goblin', 'rs:knight:0']);
        const hand = JSON.parse(readFileSync(join(dir, 'npcs', 'hand.json'), 'utf8'));
        expect(hand['rs:goblin'].skills).toEqual({ hitpoints: 5 });
        expect(hand['rs:knight'].variations[0].skills).toEqual({ hitpoints: 35, attack: 18 });
        expect(hand['rs:knight'].variations[0].suffix).toBe(0);
    });

    it("gives a caster whose script is only its spell that spell, cast with the spell's animation", () => {
        writeFileSync(join(dir, 'src', 'pack', 'npc.pack'), '10=giant\n11=caster\n12=tree\n13=handmade\n14=quiet\n15=wizard\n');
        writeFileSync(
            join(dir, 'src', 'scripts', 'wizard.rs2'),
            '[ai_applayer2,wizard] ~npc_cast_spell_with_forced_max_hit(^fire_strike, 4, 4);\n',
        );
        writeFileSync(join(dir, 'src', 'scripts', 'wizard.npc'), '[wizard]\nname=Wizard\nhitpoints=14\nattackrange=8\n');
        const ids = JSON.parse(readFileSync(join(dir, 'npc-registry.json'), 'utf8'));
        ids.ids['rs:wizard_tower'] = 15;
        writeFileSync(join(dir, 'npc-registry.json'), JSON.stringify(ids));
        const file = join(dir, 'npcs', 'imported', 'a.json');
        writeFileSync(file, JSON.stringify({ ...imported(), 'rs:wizard_tower': attackable('Wizard') }));

        expect(importNpcCombat(paths(), { write: true, hand: false }).written).toContain('rs:wizard_tower');
        const wizard = imported()['rs:wizard_tower'];
        expect(wizard.combat).toMatchObject({
            type: 'magic',
            attack_type: 'magic',
            attack_range: 8,
            attacks: [{ type: 'magic', spell: 'rs:fire_strike', weight: 1, max_hit: 4, animation: 711 }],
        });
        expect(wizard.animations.attack).toBeUndefined();
    });

    it('only reports without --write', () => {
        const before = readFileSync(join(dir, 'npcs', 'imported', 'a.json'), 'utf8');
        expect(importNpcCombat(paths(), { write: false, hand: false }).written).toHaveLength(2);
        expect(readFileSync(join(dir, 'npcs', 'imported', 'a.json'), 'utf8')).toBe(before);
    });
});
