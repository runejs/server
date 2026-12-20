import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { SoundNames } from '@engine/config/sound-names';
import { auditSounds, configSoundNumbers, hookSoundNumbers } from './audit';

describe('the sound audit', () => {
    it('finds the numbers under a "sound" key in a config, at any depth, but not a distance or a delay beside one', () => {
        const config = {
            'rs:guard': { combat: { sounds: { attack: 2549, defend: 1979 }, max_hit: 4 } },
            'rs:door': { cache: { ambient_sound: { sound: 71, distance: 5 }, random_sounds: { sounds: [12, 13] } } },
            'rs:key': { combat: { sounds: { death: 'rs:sound/goblin_death' } } },
        };
        expect(configSoundNumbers(config)).toEqual([
            { path: 'rs:guard.combat.sounds.attack', id: 2549 },
            { path: 'rs:guard.combat.sounds.defend', id: 1979 },
            { path: 'rs:door.cache.ambient_sound.sound', id: 71 },
            { path: 'rs:door.cache.random_sounds.sounds[0]', id: 12 },
            { path: 'rs:door.cache.random_sounds.sounds[1]', id: 13 },
        ]);
    });

    it('finds the numbers a plugin plays or gives a sound constant, with their lines', () => {
        const source = [
            'const GONG_SOUND = 71;',
            'player.playSound(2276, 1, 0);',
            "player.playSound('rs:sound/iron_door_open');",
            'world.playLocationSound(position, instance, 469, 1, 10);',
            'playFightSound([target], 511, delay);',
        ].join('\n');
        expect(hookSoundNumbers(source)).toEqual([
            { line: 1, id: 71 },
            { line: 2, id: 2276 },
            { line: 4, id: 469 },
            { line: 5, id: 511 },
        ]);
    });

    it("names each, says which have no name, and skips the importer's records and tests", () => {
        const dir = mkdtempSync(join(tmpdir(), 'sound-audit-'));
        try {
            mkdirSync(join(dir, 'config'), { recursive: true });
            writeFileSync(
                join(dir, 'config', 'npcs.json'),
                JSON.stringify({ 'rs:guard': { combat: { sounds: { defend: 1979, death: 471 } } } }),
            );
            writeFileSync(join(dir, 'imported.json'), JSON.stringify({ sounds: { a: 3838 } }));
            writeFileSync(join(dir, 'door.plugin.ts'), 'const GONG_SOUND = 71;\n');
            writeFileSync(join(dir, 'door.plugin.test.ts'), 'const GONG_SOUND = 72;\n');
            const names = new SoundNames(
                new Map([
                    ['iron_door_open', 71],
                    ['goblin_death', 471],
                ]),
            );
            expect(auditSounds([dir], names, dir)).toEqual([
                { where: 'config/npcs.json rs:guard.combat.sounds.defend', id: 1979, name: 'UNNAMED (on the review list)' },
                { where: 'config/npcs.json rs:guard.combat.sounds.death', id: 471, name: 'goblin_death' },
                { where: 'door.plugin.ts:1', id: 71, name: 'iron_door_open' },
            ]);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});
