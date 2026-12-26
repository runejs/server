import * as config from '@engine/config/config-handler';
import { SeededRandomSource } from '@engine/util/rng';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Heard, listen } from './util/listen';
import { clickObject } from './util/object-user';
import { type Area, placedIn } from './util/there-and-back';

/**
 * Mort Myre's gate, in and out, and shut by its message once Nature Spirit is on the server and not begun; and the gap in the
 * bridge to the grotto, over and fallen into, each way.
 */
const SWAMP: Area = { west: 3430, east: 3450, south: 3325, north: 3465 };
type Tile = [number, number];

describe("Mort Myre's ways", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];
    /** iron_door_open, as OSRS records the gate (1638 t1005, 366). */
    const GATE_OPENS = 71;
    const self = () => scene.world.findPlayer(scene.username)!;
    const where = (): Tile => [self().position.x, self().position.y];
    /** Uses the one of these nearest to the tile the player is put on. */
    const from = async (start: Tile, id: number, option: string) => {
        self().teleport(new Position(...start, 0));
        await time.advance(1);
        const away = (o: { x: number; y: number }) => Math.abs(o.x - start[0]) + Math.abs(o.y - start[1]);
        const [object] = placedIn(SWAMP, [id]).sort((a, b) => away(a) - away(b));
        await clickObject(player, time, object, option);
        await time.advance(14);
    };
    const told = async () => JSON.stringify([await player.interfaces(), (await player.look(0)).chat]);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 82 });
        scene.placePlayer({ at: { x: 3443, y: 3460 }, skills: { agility: 50, hitpoints: 60 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        heard = listen(time);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        [3506, 3444],
        [3507, 3443],
    ])('goes in by the gate %i, and out again, with its creak and its lines', async (id, x) => {
        heard.splice(0);
        await from([x, 3458], id, 'open');
        expect(where()).toEqual([x, 3457]);
        expect(await told()).toContain('You walk into the gloomy atmosphere of Mort Myre.');
        await from([x, 3457], id, 'open');
        expect(where()).toEqual([x, 3458]);
        expect(await told()).toContain('You skip gladly out of murky Mort Myre.');
        expect(heard.splice(0).map(sound => sound.id)).toEqual([GATE_OPENS, GATE_OPENS]);
    });

    it('reads the message on the gate once Nature Spirit is on the server and not begun, and still lets a player out', async () => {
        const find = jest
            .spyOn(config, 'findQuest')
            .mockImplementation(key => (key === 'rs:nature_spirit' ? ({ id: key } as never) : null));
        try {
            await from([3444, 3458], 3506, 'open');
            expect(where()).toEqual([3444, 3458]);
            expect(await told()).toContain('All persons wishing to enter must see Drezel.');
            self().interfaceState.closeAllSlots();
            await from([3444, 3457], 3506, 'open');
            expect(where()).toEqual([3444, 3458]);
        } finally {
            find.mockRestore();
            self().interfaceState.closeAllSlots();
        }
    });

    it.each([
        ['north', [3440, 3328], [3440, 3331], [3438, 3332]],
        ['south', [3440, 3332], [3441, 3329], [3438, 3327]],
    ] as [string, Tile, Tile, Tile][])(
        'jumps the gap in the bridge going %s, or falls in and is out again',
        async (_, start, over, out) => {
            for (const [roll, lands, paid] of [
                [0, over, 15],
                [0.999, out, 2],
            ] as [number, Tile, number][]) {
                self().skills.setLevel('hitpoints', 60);
                const before = self().skills.agility.exp;
                const dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(roll);
                try {
                    // Clicked in the client, which shows the bridge's raised floor as the ground
                    self().teleport(new Position(...start, 0));
                    await time.advance(4);
                    const away = (y: number) => Math.abs(y - start[1]);
                    const [side] = (await player.look(8)).entities
                        .filter(e => e.type === 'object' && e.id === 3522)
                        .sort((a, b) => away(a.at.y) - away(b.at.y));
                    expect(side).toBeDefined();
                    await clickInView(player, time, side.ref, 'Jump');
                    heard.splice(0);
                    await time.advance(14);
                } finally {
                    dice.mockRestore();
                }
                // `jump`, over the gap alone (OSRS 101 t24551)
                expect(heard.filter(({ id }) => id === 2461)).toHaveLength(roll ? 0 : 1);
                expect(where()).toEqual(lands);
                expect(canStandAt(self().instance, self().position)).toBe(true);
                expect(self().skills.agility.exp - before).toBeCloseTo(paid);
                expect(self().skills.getLevel('hitpoints')).toBe(roll ? 53 : 60);
            }
        },
    );
});
