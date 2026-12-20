import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem, findNpc } from '@engine/config/config-handler';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The 435's sounds by Jagex's names (data/config/registry/sound-names.json): a server whose configs name a guard's swing
 * `rs:sound/goblin_attack` and the bronze javelin's throw `rs:sound/javelin` loads them as their numbers, and a hook
 * that plays `rs:sound/iron_door_open` sends the client 71.
 */
describe('sounds by name', () => {
    let work: string;
    let scene: Scene;
    let time: Lockstep;
    const sent: number[] = [];

    /** Rewrites one value in a JSON config of the scene's copy of the data. */
    const edit = (file: string, change: (config: any) => void) => {
        const path = join(work, 'data', 'config', file);
        const config = JSON.parse(readFileSync(path, 'utf8'));
        change(config);
        writeFileSync(path, JSON.stringify(config, null, 4));
    };

    beforeAll(async () => {
        work = mkdtempSync(join(tmpdir(), 'runejs-sound-names-'));
        cpSync('data', join(work, 'data'), { recursive: true });
        edit(join('npcs', 'guards.json'), config => {
            config['rs:guard'].combat.sounds.attack = 'rs:sound/goblin_attack';
        });
        edit(join('items', 'equipment', 'javelins.json'), config => {
            config['rs:bronze_javelin'].equipment_data.weapon_info.attack_sound = 'rs:sound/javelin';
        });
        scene = await Scene.create({ seed: 31, dataDir: join(work, 'data'), builtCacheDir: join(work, 'build') });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ time } = await scene.begin());
        const actor = scene.world.findPlayer(scene.username)!;
        const playSound = actor.outgoingPackets.playSound.bind(actor.outgoingPackets);
        actor.outgoingPackets.playSound = (id: number, ...rest: [number?, number?]) => {
            sent.push(id);
            playSound(id, ...rest);
        };
        actor.playSound('rs:sound/iron_door_open');
        await time.advance(1);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
        rmSync(work, { recursive: true, force: true });
    });

    it("loads a config's sound named by Jagex's name as its number", () => {
        expect(findNpc('rs:guard')!.combat!.sounds!.attack).toBe(469);
        expect(findItem('rs:bronze_javelin')!.equipmentData!.weaponInfo!.attack_sound).toBe(2699);
    });

    it('sends the number of a sound a hook plays by name', () => {
        expect(sent).toEqual([71]);
    });
});
