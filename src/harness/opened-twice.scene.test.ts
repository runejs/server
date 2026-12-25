import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { ObjectUser } from './util/object-user';
import { type Area, placedIn } from './util/there-and-back';

/**
 * Whatever opens for a while and shuts by itself, opened by hand, shut by hand and opened again: the first opening's timer
 * must not shut the second, and once the second has run out the map must be as it was, with nothing left on it.
 */
const VARROCK: Area = { west: 3136, east: 3290, south: 3376, north: 3500 };
const EDGEVILLE: Area = { west: 3072, east: 3135, south: 3456, north: 3519 };
const CAMELOT: Area = { west: 2740, east: 2780, south: 3470, north: 3520 };
const LUMBRIDGE: Area = { west: 3136, east: 3270, south: 3180, north: 3310 };
/** Between opening and shutting by hand, and before opening again. */
const STOOD = 60;
const LEFT_SHUT = 15;

/** A rock mined out. */
const EMPTIED = 450;
/** Edgeville's coffin at 3096,3469, open on the map, and the shut one. */
const OPEN_ON_THE_MAP = 399;
const SHUT = 398;

interface Kind {
    shut: number;
    open: number[];
    area: Area;
    ticks: number;
    closes?: string;
    /** What is clicked to shut it, when that is not the open one itself. */
    closer?: number;
}
const KINDS: [string, Kind][] = [
    ['a door', { shut: 1530, open: [1531], area: VARROCK, ticks: 500 }],
    ['a double door', { shut: 1516, open: [1517], area: { ...VARROCK, ...CAMELOT, west: 2400, east: 3300, south: 3100 }, ticks: 500 }],
    ['a gate', { shut: 1551, open: [1552], area: LUMBRIDGE, ticks: 500 }],
    ['a trapdoor', { shut: 1568, open: [1570], area: EDGEVILLE, ticks: 500 }],
    ['a manhole', { shut: 881, open: [882], area: VARROCK, ticks: 400, closer: 883 }],
    ['a curtain', { shut: 1528, open: [1529], area: VARROCK, ticks: 200 }],
    ['a chest', { shut: 375, open: [378], area: { west: 2400, east: 3300, south: 3000, north: 3600 }, ticks: 300, closes: 'shut' }],
    ['a wardrobe', { shut: 388, open: [389, 390], area: CAMELOT, ticks: 500 }],
    ["the Restless Ghost's coffin", { shut: 2145, open: [15061], area: LUMBRIDGE, ticks: 300 }],
];

describe('opened, shut and opened again', () => {
    let scene: Scene;
    let time: Lockstep;
    let user: ObjectUser;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = ({ x, y, level }: LandscapeObject) => new Position(x, y, level);
    /** One of these on the object's tile or by it that the map does not have there. */
    const near = (ids: number[], by: LandscapeObject): LandscapeObject | null => {
        for (let x = by.x - 2; x <= by.x + 2; x++) {
            for (let y = by.y - 2; y <= by.y + 2; y++) {
                for (const id of ids) {
                    const found = scene.world.findObjectAtLocation(self(), id, new Position(x, y, by.level));
                    if (found.object && !found.cacheOriginal) {
                        return found.object;
                    }
                }
            }
        }
        return null;
    };
    const use = async (object: LandscapeObject, option: string) => {
        self().teleport(at(object));
        await time.advance(1);
        await user.use(object, option);
        await time.advance(4);
    };
    /** Everything changed on the tiles about it. */
    const changed = (by: LandscapeObject): string[] => {
        const left: string[] = [];
        for (let x = by.x - 2; x <= by.x + 2; x++) {
            for (let y = by.y - 2; y <= by.y + 2; y++) {
                const { mods } = self().instance.getTileModifications(new Position(x, y, by.level));
                left.push(...mods.spawnedObjects.map(({ objectId }) => `${objectId} left on ${x},${y}`));
                left.push(...mods.hiddenObjects.map(({ objectId }) => `${objectId} hidden on ${x},${y}`));
            }
        }
        return left;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 78 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        const begun = await scene.begin();
        ({ time } = begun);
        user = new ObjectUser(scene, begun.player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(KINDS)(
        '%s stands open its full time the second time, and leaves nothing behind',
        async (_, { shut, open, area, ticks, closes = 'close', closer }) => {
            const [object] = placedIn(area, [shut]);
            expect(object).toBeDefined();
            expect(changed(object)).toEqual([]);

            await use(object, 'open');
            const first = time.tick;
            expect(near(open, object)).not.toBeNull();
            await time.advance(STOOD);
            await use(near(closer ? [closer] : open, object)!, closes);
            expect(near(open, object)).toBeNull();
            expect(changed(object)).toEqual([]);

            await time.advance(LEFT_SHUT);
            await use(object, 'open');
            const second = time.tick;
            // Past when the first would have shut it
            await time.advance(first + ticks + 5 - time.tick);
            expect(near(open, object)).not.toBeNull();
            expect(changed(object).filter(line => line.includes('hidden')).length).toBeGreaterThan(0);

            await time.advance(second + ticks + 5 - time.tick);
            expect(near(open, object)).toBeNull();
            expect(changed(object)).toEqual([]);
            expect(scene.world.findObjectAtLocation(self(), shut, at(object)).cacheOriginal).toBe(true);
        },
        120_000,
    );

    it('empties a rock for two players on the same tick, and fills it again once', async () => {
        const [rock] = placedIn({ ...VARROCK, south: 3355, north: 3375 }, [2090, 2091, 2094, 2095]);
        expect(rock).toBeDefined();
        self().teleport(new Position(rock.x + 1, rock.y + 2, rock.level));
        const { instance } = self();
        void instance.replaceGameObject(EMPTIED, rock, 20);
        void instance.replaceGameObject(EMPTIED, rock, 30);
        await time.advance(10);
        expect(changed(rock)).toHaveLength(2);
        await time.advance(15);
        expect(changed(rock)).toEqual([]);
        await time.advance(15);
        expect(changed(rock)).toEqual([]);
    });

    it('opens what the map has open again by itself, or by hand, and leaves nothing behind', async () => {
        const [coffin] = placedIn(EDGEVILLE, [OPEN_ON_THE_MAP]);
        expect(coffin).toBeDefined();
        self().teleport(new Position(coffin.x - 1, coffin.y, coffin.level));
        const { instance } = self();
        const shutIt = () => void instance.replaceGameObject(SHUT, coffin, 50);
        shutIt();
        await time.advance(10);
        void instance.replaceGameObject(OPEN_ON_THE_MAP, near([SHUT], coffin)!, 50);
        await time.advance(5);
        expect(changed(coffin)).toEqual([]);
        shutIt();
        // Past the first one's fifty ticks, and then its own
        await time.advance(42);
        expect(near([SHUT], coffin)).not.toBeNull();
        await time.advance(15);
        expect(changed(coffin)).toEqual([]);
    });

    it('was offered every one of these options by the client, at the mouse', () => {
        expect(user.neverClicked).toEqual([]);
    });
});
