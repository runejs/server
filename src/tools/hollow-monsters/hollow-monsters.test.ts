import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as configHandler from '@engine/config/config-handler';
import { type Monster, missingOf, monsterOf, offItsLevel } from './monsters';
import { Origins } from './origins';
import { Monsters377 } from './source-377';

describe('whose word a value is', () => {
    const origins = new Origins([
        {
            presets: {
                'rs:beast': { skills: { hitpoints: 5 }, combat: { sounds: { death: 1 } } },
                'rs:big_beast': { extends: 'rs:beast', skills: { hitpoints: 9 } },
            },
        },
        {
            'rs:rat': {
                extends: 'rs:big_beast',
                skills: { attack: 3 },
                variations: [{ suffix: 0, skills: { strength: 4 } }],
            },
        },
    ]);

    it('is its own, its base NPC’s, a preset’s however deep, or nobody’s', () => {
        expect(origins.of('rs:rat', ['skills', 'attack'])).toBe('own');
        expect(origins.of('rs:rat:0', ['skills', 'strength'])).toBe('own');
        expect(origins.of('rs:rat:0', ['skills', 'attack'])).toBe("rs:rat's");
        expect(origins.of('rs:rat:0', ['skills', 'hitpoints'])).toBe('preset rs:big_beast');
        expect(origins.of('rs:rat', ['combat', 'sounds', 'death'])).toBe('preset rs:beast');
        expect(origins.of('rs:rat', ['skills', 'defence'])).toBeUndefined();
    });
});

describe('a monster', () => {
    const melee = { type: 'melee', attackType: 'crush', attackRange: 1, weight: 1 };
    const read = (details: Record<string, unknown>, own: Record<string, unknown> = {}): Monster => {
        const definition = { gameId: 5, name: 'Rat', combatLevel: 2, options: [null, 'Attack'] };
        jest.spyOn(configHandler, 'findNpc').mockReturnValue({ ...definition, ...details } as never);
        jest.spyOn(configHandler, 'npcDefinition').mockReturnValue(definition as never);
        return monsterOf('rs:rat', new Origins([{ 'rs:rat': own }]), id => (id === 5 ? 'Eek!' : null))!;
    };

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('lacks what nobody gives, and its max hit with the level it would come from', () => {
        const rat = read({
            skills: { hitpoints: 4, attack: 1, defence: 1 },
            combat: { attacks: [melee] },
            combatAnimations: { attack: 0 },
        });
        expect(rat.fights).toBe(true);
        expect(rat.statsMake).toBe(1);
        expect(missingOf(rat)).toEqual([
            ...['strength', 'speed', 'maxHit', 'blockAnimation', 'deathAnimation'],
            ...['attackSound', 'blockSound', 'deathSound', 'drops', 'respawn'],
        ]);
    });

    it('needs a ranged level only when it shoots, and no animation or sound in general when each attack has one', () => {
        const attacks = [{ ...melee, type: 'ranged', animation: 7, sound: 8, maxHit: 3 }];
        const archer = read({ skills: {}, combat: { attacks } });
        expect(missingOf(archer)).toContain('ranged');
        expect(archer.values.attackAnimation).toEqual({ is: '7', from: 'attacks' });
        expect(archer.values.attackSound).toEqual({ is: '8', from: 'attacks' });
        expect(archer.values.maxHit).toEqual({ is: '3', from: 'worked out' });
    });

    it('does not lack what its config says it has none of, and why', () => {
        const rat = read({ combat: { attacks: [melee] } }, { ___nothing: { drops: 'the sources list nothing' } });
        expect(rat.values.drops).toEqual({ is: 'none', from: 'the sources list nothing' });
        expect(missingOf(rat)).not.toContain('drops');
        expect(missingOf(rat)).toContain('respawn');
    });

    it('has the attack sounds of the spells it casts', () => {
        const mage = read({ combat: { attacks: [{ ...melee, type: 'magic', spell: 'rs:fire_strike' }] } });
        expect(mage.values.attackSound).toEqual({ is: '160', from: 'attacks' });
    });

    it('says what the form that offers the fight says', () => {
        const shell = { gameId: 4, name: null, options: [], childrenIds: [5] };
        const child = { gameId: 5, name: 'Rat', combatLevel: 2, options: [null, 'Attack'] };
        jest.spyOn(configHandler, 'findNpc').mockReturnValue(shell as never);
        jest.spyOn(configHandler, 'npcDefinition').mockImplementation(id => (id === 5 ? child : shell) as never);
        const monster = monsterOf('rs:rat', new Origins([]), id => (id === 5 ? 'Eek!' : null))!;
        expect(monster.values.examine).toEqual({ is: 'Eek!', from: 'own' });
    });

    it('that offers Attack without a combat config cannot fight', () => {
        expect(read({}).fights).toBe(false);
    });
});

describe('a monster off its level', () => {
    it.each([
        ['one whose numbers make another level than the cache shows', { fights: true, level: 94, statsMake: 90 }, true],
        ['not one whose numbers make it', { fights: true, level: 94, statsMake: 94 }, false],
        ['not one that shows no level', { fights: true, level: 0, statsMake: 3 }, false],
        ['not one that does not fight', { fights: false, level: 94, statsMake: 3 }, false],
    ])('is %s', (_which, monster, off) => {
        expect(offItsLevel(monster)).toBe(off);
    });
});

describe('Lost City’s monsters', () => {
    const files: Record<string, string> = {
        'pack/npc.pack': '1=rat\n2=slime\n3=ghoul\n',
        'pack/seq.pack': '10=human_death\n11=rat_death\n',
        'scripts/combat.param':
            '[death_anim]\ntype=seq\ndefault=human_death\n\n[death_sound]\ntype=synth\ndefault=human_death\n\n[death_drop]\ntype=namedobj\ndefault=bones\n',
        'scripts/rats.npc': '[rat]\nattack=3\nparam=death_anim,rat_death\n',
        'scripts/_unpack/377/all.npc': '[rat]\nattack=9\n\n[slime]\nparam=death_drop,null\n',
        'scripts/_unpack/727/all.npc': '[ghoul]\nattack=9\n',
    };
    let source: Monsters377;

    beforeAll(() => {
        const dir = mkdtempSync(join(tmpdir(), 'hollow-monsters-'));
        for (const [name, text] of Object.entries(files)) {
            mkdirSync(join(dir, name, '..'), { recursive: true });
            writeFileSync(join(dir, name), text);
        }
        source = new Monsters377(dir, new Map([['human_death', 512]]));
        rmSync(dir, { recursive: true, force: true });
    });

    it('are read from their own place over the unpacked one, and from no other revision', () => {
        expect(source.valueOf(1, 'attack')).toEqual({ text: '3', id: undefined });
        expect(source.valueOf(1, 'deathAnimation')).toEqual({ text: 'rat_death', id: 11 });
        expect([1, 2, 3].map(id => source.has(id))).toEqual([true, true, false]);
    });

    it('fall back on a human’s death, numbered as our sounds are, and leave bones unless they say otherwise', () => {
        expect(source.valueOf(1, 'deathSound')).toBeUndefined();
        expect(source.defaultOf('deathSound')).toEqual({ text: 'human_death', id: 512 });
        expect([1, 2, 3].map(id => source.remainsOf(id))).toEqual(['bones', null, undefined]);
    });
});
