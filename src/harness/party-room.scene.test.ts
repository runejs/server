import type { LandscapeObject } from '@engine/world/map/landscape-object';
import { Position } from '@engine/world/position';
import { KNIGHT } from '@plugins/world/party-room/knights';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { quester } from './util/quester';

/**
 * The Party Room of Seers' Village: Lost City 377's game_partyroom, and the film Ve5UF8B3BMw (16 August 2006), whose words the lever's
 * menu and price are.
 */
describe('the Party Room', () => {
    const LEVER = { x: 2729, y: 3469 };
    const BEFORE_IT = { x: 2731, y: 3469 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    const balloons = (): LandscapeObject[] => {
        const found = new Set<LandscapeObject>();
        for (let x = 2724; x <= 2752; x++) {
            for (let y = 3456; y <= 3480; y++) {
                q.me()
                    .instance.getTileModifications(new Position(x, y, 0))
                    .mods.spawnedObjects.filter(({ objectId }) => objectId >= 115 && objectId <= 122)
                    .forEach(balloon => found.add(balloon));
            }
        }
        return [...found];
    };
    const knights = () => scene.world.findNpcsByKey(KNIGHT).filter(npc => npc.exists);
    const pulls = async (...choices: string[]): Promise<string> => {
        await q.goTo(BEFORE_IT);
        await q.clicks(2416, LEVER, 'Pull');
        return talkThrough(player, time, choices, 40);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2416, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BEFORE_IT });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    beforeEach(() => {
        q.me().interfaceState.closeAllSlots();
        q.me().inventory.clear();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('tells one with too little money the price, and no more', async () => {
        q.give({ 'rs:coins': 999 });
        const said = await pulls('Balloon Bonanza.');
        expect(said).toContain('Nightly Dance.');
        expect(said).toContain('No action.');
        expect(said).toContain('Balloon Bonanza costs 1000 coins.');
        expect(said).not.toContain('Continue?');
        expect([q.held('rs:coins'), balloons().length]).toEqual([999, 0]);
    }, 120_000);

    it('takes nothing for a No, nor for no action', async () => {
        q.give({ 'rs:coins': 1000 });
        expect(await pulls('Balloon Bonanza.', 'No.')).toContain('Continue?');
        await pulls('No action.');
        expect([q.held('rs:coins'), balloons().length]).toEqual([1000, 0]);
    }, 120_000);

    it('has six knights dance and one of them sing for 500 coins, and Pete have the last word', async () => {
        q.give({ 'rs:coins': 1200 });
        await pulls('Nightly Dance.', 'Yes.');
        await q.until(() => knights().length > 0, 5);
        expect(q.held('rs:coins')).toBe(700);
        expect(knights().map(({ position }) => position.x)).toEqual([2735, 2736, 2737, 2738, 2739, 2740]);
        const [, , singer] = knights();
        const sung: Observation[] = [];
        await q.clicks(2416, LEVER, 'Pull');
        expect(await talkThrough(player, time, ['Nightly Dance.', 'Yes.'], 25)).toContain('The party room knights are already here!');
        expect(q.held('rs:coins')).toBe(700);
        for (let tick = 0; tick < 60 && knights().length > 0; tick++) {
            sung.push(...(await time.advance(1)).observations.filter(({ type }) => type === 'npc.chat'));
        }
        expect(knights()).toHaveLength(0);
        expect(sung.some(({ index, text }) => index === singer.worldIndex && text === 'Like a party animal in the groove')).toBe(true);
        expect(sung.some(({ text }) => text === 'The party room is a silly place!')).toBe(true);
    }, 180_000);

    it('brings down 200 balloons under the roof for 1,000 coins, which burst under whoever stamps on them', async () => {
        q.give({ 'rs:coins': 1000 });
        await pulls('Balloon Bonanza.', 'Yes.');
        await q.until(() => balloons().length > 0, 8);
        expect(q.held('rs:coins')).toBe(0);
        // The first are gone again before the last find a free tile: counted as they come
        const ever = new Set<LandscapeObject>();
        const comesDown = async (ticks: number): Promise<void> => {
            for (let tick = 0; tick < ticks; tick++) {
                const lying = balloons();
                // One tile holds one balloon
                expect(new Set(lying.map(({ x, y }) => `${x},${y}`)).size).toBe(lying.length);
                lying.forEach(balloon => ever.add(balloon));
                await time.advance(1);
            }
        };
        await comesDown(40);

        const down = balloons();
        const { x, y } = q.me().position;
        const [near] = down.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
        await q.clicks(near.objectId, near, 'Burst');
        const seen = await q.until(() => !balloons().includes(near), 20);
        seen.push(...(await time.advance(3)).observations);
        expect(balloons()).not.toContain(near);
        expect([q.me().position.x, q.me().position.y]).toEqual([near.x, near.y]);
        expect(seen.some(({ type, id }) => type === 'self.animation' && id === 794)).toBe(true);

        await comesDown(480);
        expect(ever.size).toBe(200);
        expect(balloons()).toHaveLength(0);
    }, 600_000);
});
