import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** The spinolyps of the kings' lair dive and come up by their clocks (OSRS 86 and 1863), and are not to be fought while they are under. */
describe('a spinolyp', () => {
    const HERE = { x: 3222, y: 3218 };
    const SPLASH = 1070;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2892 });
        scene.placePlayer({
            at: HERE,
            skills: { hitpoints: 99, defence: 99, attack: 1, strength: 1 },
            settings: { autoRetaliateEnabled: false },
        });
        scene.removeNpcsInView(HERE);
        ({ player, time } = await scene.begin());
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['rs:spinolyp', [35, 35, 35]],
        ['rs:suspicious_water:2893', [45, 45, 45]],
        ['rs:spinolyp:2896', [50, 10, 50]],
        ['rs:suspicious_water:2895', [50, 10, 50]],
    ])(
        'spawned as %s changes over after %j ticks, with a splash each time',
        async (key, waits) => {
            const npc = await scene.world.spawnNpc(key, new Position(HERE.x + 2, HERE.y, 0), 'WEST', 0, null, { respawn: false });
            const changes: { tick: number; heard: boolean }[] = [];
            let was = npc.key;
            const from = scene.world.currentTick;
            const all = waits.reduce((sum, wait) => sum + wait, 5);
            for (let tick = 0; tick < all; tick++) {
                self().skills.setLevel('hitpoints', 99);
                const { observations } = await time.advance(1);
                if (npc.key !== was) {
                    was = npc.key;
                    const heard = observations.some(
                        ({ type, soundId }) => type === 'message.PlaySoundAtPosition' && Number(soundId) === SPLASH,
                    );
                    changes.push({ tick: scene.world.currentTick, heard });
                }
            }
            const gaps = changes.map(({ tick }, index) => tick - (index ? changes[index - 1].tick : from));
            expect(gaps.slice(1)).toEqual(waits.slice(1));
            expect(Math.abs(gaps[0] - waits[0])).toBeLessThanOrEqual(1);
            expect(changes.every(({ heard }) => heard)).toBe(true);
            npc.despawn();
        },
        240_000,
    );

    it('leaves whoever fights it as it dives, comes up as hurt as it was, and sets upon them again', async () => {
        const npc: Npc = await scene.world.spawnNpc('rs:spinolyp', new Position(HERE.x + 1, HERE.y, 0), 'WEST', 0, null, {
            respawn: false,
        });
        await time.advance(2);
        await clickInView(player, time, `npc:${npc.worldIndex}`, 'Attack');
        await time.advance(4);
        expect(combatStateOf(self()).target).toBe(npc);
        expect(combatStateOf(npc).target).toBe(self());

        const until = async (key: string) => {
            for (let tick = 0; tick < 45 && npc.key !== key; tick++) {
                self().skills.setLevel('hitpoints', 99);
                if (npc.key === 'rs:spinolyp') setHitpoints(npc, 60);
                await time.advance(1);
            }
            expect(npc.key).toBe(key);
        };
        await until('rs:suspicious_water');
        await time.advance(2);
        expect(combatStateOf(self()).target).toBeNull();
        const { observations } = await time.advance(20);
        expect(observations.filter(({ type, index }) => type === 'npc.animation' && index === npc.worldIndex)).toEqual([]);

        await until('rs:spinolyp');
        // As it went under, but for the blow of that tick and what it heals by itself
        expect(Math.abs(hitpointsOf(npc) - 60)).toBeLessThanOrEqual(3);
        for (let tick = 0; tick < 12 && combatStateOf(npc).target === null; tick++) {
            await time.advance(1);
        }
        expect(combatStateOf(npc).target).toBe(self());
        npc.despawn();
    }, 240_000);
});
