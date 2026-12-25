import { activeWorld } from '@engine/world';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { ObjectUser } from './util/object-user';

/**
 * Falador's doors, gates, staircases and ladders, and those of the farms south of it, which the 2006 rework numbered anew:
 * every one the map has there is used, the doors both ways and the stairs and ladders up and down again; the White Knights'
 * tower ladder and a house door by the tick, as OSRS records them (cap4101).
 */
const AREA = { west: 2930, east: 3070, south: 3280, north: 3400 };
/** Shut to open, by the leaf. */
const DOORS: Record<number, number> = { 11713: 11712, 11714: 11715, 8695: 8696, 11716: 11722, 11721: 11723, 11717: 11718, 11719: 11720 };
const GATES: Record<number, number> = { 7049: 7051, 7050: 7052 };
const UP = [11724, 11729, 11732, 11734, 11736, 11727, 11739, 11740];
const DOWN = [11725, 11731, 11733, 11735, 11737, 11728, 11741, 11742];

describe("Falador's ways", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let user: ObjectUser;
    const self = () => scene.world.findPlayer(scene.username)!;
    const where = () => [self().position.x, self().position.y, self().position.level];
    const name = ({ objectId, x, y, level }: LandscapeObject) => `${objectId} at ${x},${y},${level}`;

    /** Every object of these ids the map has in Falador. */
    const placed = (ids: number[]): LandscapeObject[] => {
        const found = new Map<string, LandscapeObject>();
        for (let level = 0; level < 4; level++) {
            for (let x = AREA.west; x <= AREA.east; x += 8) {
                for (let y = AREA.south; y <= AREA.north; y += 8) {
                    const chunk = activeWorld.chunkManager.getChunkForWorldPosition(new Position(x, y, level));
                    for (const object of chunk.filestoreLandscapeObjects.values()) {
                        if (ids.includes(object.objectId)) {
                            found.set(name(object), object);
                        }
                    }
                }
            }
        }
        return [...found.values()];
    };
    const use = async (id: number, at: Position, option: string, ticks: number) => {
        const { object } = scene.world.findObjectAtLocation(self(), id, at);
        if (!object) {
            throw new Error(`no ${id} at ${at.x},${at.y},${at.level}`);
        }
        await user.use(object, option);
        await time.advance(ticks);
    };
    const near = (id: number, at: LandscapeObject) => {
        for (let x = at.x - 2; x <= at.x + 2; x++) {
            for (let y = at.y - 2; y <= at.y + 2; y++) {
                const position = new Position(x, y, at.level);
                const { object, cacheOriginal } = scene.world.findObjectAtLocation(self(), id, position);
                // One the player swung, not another the map has beside it
                if (object && !cacheOriginal) {
                    return position;
                }
            }
        }
        return null;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 74 });
        scene.placePlayer({ at: { x: 2958, y: 3388 } });
        ({ player, time } = await scene.begin());
        user = new ObjectUser(scene, player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('swings every door and gate, and back again', async () => {
        const all = { ...DOORS, ...GATES };
        const shut = placed(Object.keys(all).map(Number));
        // The register's count of them, as a guard against finding none
        expect(shut.length).toBeGreaterThan(45);
        const wrong: string[] = [];
        for (const leaf of shut) {
            const at = new Position(leaf.x, leaf.y, leaf.level);
            self().teleport(at);
            await time.advance(1);
            await use(leaf.objectId, at, 'open', 3);
            const open = near(all[leaf.objectId], leaf);
            if (scene.world.findObjectAtLocation(self(), leaf.objectId, at).object || !open) {
                wrong.push(`${name(leaf)} does not open`);
                continue;
            }
            await use(all[leaf.objectId], open, 'close', 3);
            if (!scene.world.findObjectAtLocation(self(), leaf.objectId, at).object || near(all[leaf.objectId], leaf)) {
                wrong.push(`${name(leaf)} does not shut again`);
            }
        }
        expect(wrong).toEqual([]);
    }, 120_000);

    it('shuts the doors the map has standing open', async () => {
        const wrong: string[] = [];
        const open = placed([11712, 11715, 8696]);
        expect(open.length).toBeGreaterThanOrEqual(6);
        for (const leaf of open) {
            const at = new Position(leaf.x, leaf.y, leaf.level);
            const shutId = Number(Object.keys(DOORS).find(id => DOORS[Number(id)] === leaf.objectId));
            self().teleport(at);
            await time.advance(1);
            await use(leaf.objectId, at, 'close', 3);
            if (scene.world.findObjectAtLocation(self(), leaf.objectId, at).object || !near(shutId, leaf)) {
                wrong.push(name(leaf));
            }
        }
        expect(wrong).toEqual([]);
    });

    it('climbs every staircase and ladder a floor up or down, and back again from where it lands', async () => {
        const wrong: string[] = [];
        const bottoms = placed(UP);
        const tops = placed(DOWN);
        expect(bottoms.length).toBeGreaterThan(20);
        expect(tops.length).toBe(bottoms.length);
        /** The other end of a staircase or ladder: the one of them within two tiles of it a floor on. */
        const otherEnd = ({ x, y }: LandscapeObject, ends: LandscapeObject[], level: number) =>
            ends.find(end => end.level === level && Math.abs(end.x - x) <= 2 && Math.abs(end.y - y) <= 2);
        const beside = [
            [0, -1],
            [-1, 0],
            [0, 1],
            [1, 0],
            [0, 2],
            [2, 0],
            [0, 4],
            [4, 0],
        ];
        const thereAndBack = async (object: LandscapeObject, ends: LandscapeObject[], [there, back]: string[], by: number) => {
            const { objectId, x, y, level } = object;
            for (const [dx, dy] of beside) {
                const from = new Position(x + dx, y + dy, level);
                if (!canStandAt(self().instance, from)) {
                    continue;
                }
                self().teleport(from);
                await time.advance(1);
                await use(objectId, new Position(x, y, level), there, 9);
                if (self().position.level === level) {
                    // Not to be reached from that side
                    continue;
                }
                const landed = where();
                if (landed[2] !== level + by || !canStandAt(self().instance, self().position)) {
                    wrong.push(`${name(object)} leads to ${landed}`);
                    return;
                }
                const end = otherEnd(object, ends, level + by);
                if (!end) {
                    wrong.push(`${name(object)} has no other end`);
                    return;
                }
                await use(end.objectId, new Position(end.x, end.y, end.level), back, 9);
                if (self().position.level !== level) {
                    wrong.push(`${name(object)} strands a player at ${landed}`);
                }
                return;
            }
            wrong.push(`${name(object)} leads nowhere`);
        };
        for (const bottom of bottoms) {
            await thereAndBack(bottom, tops, ['climb-up', 'climb-down'], 1);
        }
        for (const top of tops) {
            await thereAndBack(top, bottoms, ['climb-down', 'climb-up'], -1);
        }
        expect(wrong).toEqual([]);
    }, 300_000);

    const watch = async (ticks: number) => {
        const seen: Observation[][] = [];
        for (let i = 0; i < ticks; i++) {
            seen.push((await time.advance(1)).observations);
        }
        return (type: string, value: (o: Observation) => unknown) =>
            seen.flatMap((observations, i) => observations.filter(o => o.type === type).map(o => [i, value(o)] as [number, unknown]));
    };

    it("climbs the White Knights' tower ladder as recorded: the reach two ticks after arriving, and out on its far side a tick on", async () => {
        self().teleport(new Position(2955, 3388, 0));
        await time.advance(10);
        const ladder = (await player.look(8)).entities.find(e => e.type === 'object' && e.id === 11740)!;
        await clickInView(player, time, ladder.ref, 'Climb-up');
        const all = await watch(16);
        const arrived = all('self.moved', o => JSON.stringify(o.to)).find(
            ([, to]) => String(to).includes('2954') && String(to).includes('3390'),
        )![0];
        const reach = all('self.animation', o => o.id).find(([, id]) => id === 828)![0];
        expect(reach - arrived).toBe(2);
        const landed = all('self.moved', o => o.to).find(([tick, to]) => tick > arrived && (to as { y: number }).y === 3388)![0];
        expect(landed - reach).toBe(1);
        expect(where()).toEqual([2954, 3388, 1]);

        const top = (await player.look(8)).entities.find(e => e.type === 'object' && e.id === 11741)!;
        await clickInView(player, time, top.ref, 'Climb-down');
        const down = await watch(8);
        expect(down('self.animation', o => o.id).map(([, id]) => id)).toContain(828);
        expect(where()).toEqual([2954, 3390, 0]);
    });

    it('was offered every one of these options by the client, at the mouse', () => {
        expect(user.neverClicked).toEqual([]);
    });
});
