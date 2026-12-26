import type { WorldInstance } from '@engine/world/instances';
import type { LandscapeObject } from '@runejs/filestore';
import { showStage, stageStillThere } from './staged-object';

let waiting: Array<{ due: number; go: () => void }> = [];
let tick = 0;
jest.mock('@engine/world/task', () => ({
    schedule: (ticks: number) => new Promise<void>(go => waiting.push({ due: tick + ticks, go })),
}));

describe('an object that goes through stages', () => {
    const rock = { objectId: 4027, x: 3370, y: 3500, level: 0, type: 10, orientation: 2 } as LandscapeObject;
    const as = (objectId: number) => ({ ...rock, objectId }) as LandscapeObject;
    let hidden: number[];
    let spawned: number[];
    let instance: WorldInstance;

    const pass = async (ticks: number) => {
        for (let i = 0; i < ticks; i++) {
            tick++;
            const due = waiting.filter(each => each.due <= tick);
            waiting = waiting.filter(each => each.due > tick);
            due.forEach(each => each.go());
            await new Promise(resolve => setImmediate(resolve));
        }
    };

    beforeEach(() => {
        waiting = [];
        hidden = [];
        spawned = [];
        const without = (ids: number[], id: number) => ids.filter(each => each !== id);
        instance = {
            hideGameObject: (object: LandscapeObject) => hidden.push(object.objectId),
            showGameObject: (object: LandscapeObject) => (hidden = without(hidden, object.objectId)),
            spawnGameObject: (object: LandscapeObject) => spawned.push(object.objectId),
            despawnGameObject: (object: LandscapeObject) => (spawned = without(spawned, object.objectId)),
        } as unknown as WorldInstance;
    });

    it('shows one stage at a time, and the first wait does not end the second', async () => {
        void showStage(instance, rock, 4028, 39);
        await pass(30);
        void showStage(instance, as(4028), 4029, 19);
        expect([hidden, spawned]).toEqual([[4027], [4029]]);

        await pass(18);
        expect([hidden, spawned]).toEqual([[4027], [4029]]);
        await pass(1);
        expect([hidden, spawned]).toEqual([[], []]);
    });

    it('is gone for whoever works on a stage that has changed, or has gone back', async () => {
        expect(stageStillThere(instance, rock)).toBe(true);
        void showStage(instance, rock, 4028, 39);
        expect([stageStillThere(instance, rock), stageStillThere(instance, as(4028))]).toEqual([false, true]);
        await pass(39);
        expect([stageStillThere(instance, rock), stageStillThere(instance, as(4028))]).toEqual([true, false]);
    });

    it('is the map’s own again when it is changed back, and no wait of before touches it', async () => {
        void showStage(instance, rock, 4028, 39);
        await pass(10);
        void showStage(instance, as(4028), 4027, 39);
        expect([hidden, spawned]).toEqual([[], []]);
        expect(stageStillThere(instance, rock)).toBe(true);
        await pass(5);
        void showStage(instance, rock, 4028, 39);
        // The first wait would have ended here
        await pass(30);
        expect([hidden, spawned]).toEqual([[4027], [4028]]);
        await pass(9);
        expect([hidden, spawned]).toEqual([[], []]);
    });

    it('can go through its stages again', async () => {
        void showStage(instance, rock, 4028, 9);
        await pass(9);
        void showStage(instance, rock, 4028, 9);
        expect([hidden, spawned]).toEqual([[4027], [4028]]);
        await pass(9);
        expect([hidden, spawned]).toEqual([[], []]);
    });
});
