import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** The bridge to the mausoleum by Fenkenstrain's Castle: Cross walks the player onto it and says nothing (OSRS cap369). */
describe('the bridge to the mausoleum', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let said: jest.SpyInstance;
    let heard: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y}`;

    const cross = async (id: number, x: number, y: number) => {
        const piece = (await player.look(6)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === x && e.at.y === y)!;
        await player.click(piece.ref, 'Cross');
    };
    /** Where they stand after each of the next ticks. */
    const steps = async (ticks: number) => {
        const stood: string[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            await time.advance(1);
            stood.push(at());
        }
        return stood;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 50 });
        scene.placePlayer({ at: { x: 3503, y: 3553 } });
        ({ player, time } = await scene.begin());
        self().settings.runEnabled = true;
        await time.advance(3);
        said = jest.spyOn(self(), 'sendMessage');
        heard = jest.spyOn(self(), 'playSound');
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('is walked onto, a tile a tick from the tick after the click, though they run', async () => {
        await cross(5159, 3503, 3556);
        const stood = await steps(7);
        const first = stood.indexOf('3503,3554');
        expect(first).toBeGreaterThan(0);
        expect(stood.slice(first, first + 3)).toEqual(['3503,3554', '3503,3555', '3503,3556']);
        expect(stood[stood.length - 1]).toBe('3503,3556');
    });

    it('goes no further than its last piece, and is silent throughout', async () => {
        await cross(5160, 3503, 3559);
        expect((await steps(7)).slice(-1)).toEqual(['3503,3559']);
        await cross(5160, 3503, 3559);
        expect(new Set(await steps(4))).toEqual(new Set(['3503,3559']));
        expect(said).not.toHaveBeenCalled();
        expect(heard).not.toHaveBeenCalled();
    });

    it('leaves them their own pace when they turn back', async () => {
        self().teleport(new Position(3503, 3552, 0));
        await time.advance(3);
        await cross(5159, 3503, 3557);
        await time.advance(3);
        expect(self().walkingQueue.speed).toBe('walk');
        await player.walkTo(3503, 3550);
        await time.advance(2);
        expect(self().walkingQueue.speed).toBeNull();
        await time.advance(4);
        expect(at()).toBe('3503,3550');
    });
});
