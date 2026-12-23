import { Position } from '@engine/world/position';
import type { QuadtreeKey } from '@engine/world/world';
import Quadtree from 'quadtree-lib';
import { Actor } from './actor';

/** An actor is where the world's searches find it from when it enters the world until it leaves, and never else. */
describe('an actor on the map', () => {
    const everywhere = { x: 0, y: 0, width: 10_000, height: 10_000 };
    let map: Quadtree<QuadtreeKey>;
    let actor: Actor;
    const found = (): [number, number][] => map.colliding(everywhere).map(({ x, y }) => [x, y]);

    beforeEach(() => {
        map = new Quadtree<QuadtreeKey>({ width: 10_000, height: 10_000 });
        // Its place alone, without the rest an actor is made of
        actor = Object.assign(Object.create(Actor.prototype), { vacate: () => undefined, occupy: () => undefined, mapEntry: null });
        actor.position = new Position(3200, 3200, 0);
    });

    it('is not found before it enters', () => {
        expect(found()).toEqual([]);
    });

    it('is found once, where it stands, wherever it goes', () => {
        actor.enterMap(map);
        actor.enterMap(map);
        expect(found()).toEqual([[3200, 3200]]);
        actor.position = new Position(3300, 3250, 0);
        expect(found()).toEqual([[3300, 3250]]);
    });

    it('is not found after it leaves, though its position is set after that', () => {
        actor.enterMap(map);
        actor.leaveMap();
        actor.position = new Position(3222, 3218, 0);
        expect(found()).toEqual([]);
    });
});
