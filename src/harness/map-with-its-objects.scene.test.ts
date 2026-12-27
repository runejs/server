import type { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { WorldInstance } from '@engine/world/instances';
import { ComposedMap, LEVELS, type MapPiece } from '@engine/world/map/composed-map';
import { Position } from '@engine/world/position';
import { Route, setSail } from '@plugins/travel/ship';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Whoever is taken to another place sees it as it is in the tick they arrive: what somebody has put there, and what lies on the ground, comes
 * with the map and not a tick after it. A map put together from pieces is a tick ahead of what has changed on it, as in OSRS.
 */
describe('a map comes with what has changed on it', () => {
    const TREE = 1276;
    const BONES = 526;
    /** The cows' field, and a floor above the ground: the client takes a change to be on the floor it has the player on. */
    const PLACES: [name: string, at: Position][] = [
        ['a field', new Position(3252, 3284, 0)],
        ['a floor above', new Position(3208, 3217, 1)],
    ];
    /** On the deck off Karamja, a floor above the ground too. */
    const DECK = new Position(2956, 3143, 1);
    const START = new Position(3093, 3493, 0);
    /** The Crafting Guild's door, and the leaf it swings to. */
    const DOOR = { id: 2647, x: 2933, y: 3289 };
    const LEAF = 1535;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const puts = ({ x, y, level }: Position, instance = scene.world.globalInstance): void => {
        instance.spawnGameObject({ objectId: TREE, x: x + 2, y, level, type: 10, orientation: 0 } as LandscapeObject);
        instance.spawnWorldItem(BONES, new Position(x + 1, y, level));
    };
    const seen = async (): Promise<string[]> => {
        const { entities, groundItems } = await player.look(6);
        return [...entities, ...groundItems].map(({ id, at: { x, y } }) => `${id} ${x},${y}`);
    };
    const changesAt = ({ x, y }: Position): string[] => [`${TREE} ${x + 2},${y}`, `${BONES} ${x + 1},${y}`];
    const isNewMap = ({ type }: { type: string }): boolean => type === 'message.LoadStandardRegion';

    beforeAll(async () => {
        scene = await Scene.create({ seed: 7 });
        scene.placePlayer({ at: START });
        ({ player, time } = await scene.begin());
        [...PLACES.map(([, at]) => at), DECK].forEach(at => puts(at));
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each(PLACES)('at %s', async (_name, at) => {
        self().teleport(at.copy());
        const { observations } = await time.advance(1);
        expect(observations.some(isNewMap)).toBe(true);
        expect(await seen()).toEqual(expect.arrayContaining(changesAt(at)));
    });

    it('off a ship', async () => {
        void setSail(self(), { place: 'Karamja', route: Route.PORT_SARIM_TO_KARAMJA, destination: DECK }, null);
        let hasLanded = false;
        for (let tick = 0; tick < 15 && !hasLanded; tick++) {
            hasLanded = (await time.advance(1)).observations.some(isNewMap);
        }
        expect(hasLanded).toBe(true);
        expect(self().position.equals(DECK)).toBe(true);
        expect(await seen()).toEqual(expect.arrayContaining(changesAt(DECK)));
    }, 60_000);

    it('by a door opened in the tick before', async () => {
        const at = new Position(DOOR.x, DOOR.y - 2, 0);
        const { globalInstance } = scene.world;
        const door = scene.world.findObjectAtLocation(self(), DOOR.id, new Position(DOOR.x, DOOR.y, 0)).object!;
        const leaf = { ...door, objectId: LEAF, y: DOOR.y + 1, orientation: (door.orientation + 1) & 3 } as LandscapeObject;
        globalInstance.hideGameObject(door);
        globalInstance.spawnGameObject(leaf);
        await time.advance(1);
        self().teleport(at);
        await time.advance(1);
        expect(await seen()).not.toContain(`${DOOR.id} ${DOOR.x},${DOOR.y}`);
        globalInstance.despawnGameObject(leaf);
        globalInstance.showGameObject(door);
        await time.advance(1);
        expect(await seen()).toContain(`${DOOR.id} ${DOOR.x},${DOOR.y}`);
    });

    it('a tick after a map of pieces', async () => {
        const AT = { x: 6400, y: 6400 };
        const middle = new Position(AT.x + 52, AT.y + 52, 0);
        const grass: MapPiece = { from: { x: 1864, y: 5056, level: 0 }, turn: 0 };
        const pieces = Array.from({ length: LEVELS }, (_, level) =>
            Array.from({ length: 13 }, () => Array.from({ length: 13 }, () => (level === 0 ? grass : null))),
        );
        const instance = new WorldInstance('pieces');
        instance.composeMap(new ComposedMap(AT, pieces));
        puts(middle, instance);
        openArena(self(), { around: middle, instance, returnTo: START });
        await time.advance(1);
        const { x, y } = self().position;
        expect([Math.abs(x - middle.x) <= 2, Math.abs(y - middle.y) <= 2]).toEqual([true, true]);
        expect(await seen()).not.toEqual(expect.arrayContaining(changesAt(middle)));
        await time.advance(1);
        expect(await seen()).toEqual(expect.arrayContaining(changesAt(middle)));
    });
});
