import { Scene } from './scene';

/**
 * Tutorial Island's houses and caves have their scenery: the 435 client loads fewer map squares there than elsewhere and
 * takes the keys that decrypt them in that shorter order (region-keys.ts). With a key for every square, as was sent,
 * the player stood on bare floors.
 */
describe("Tutorial Island's scenery", () => {
    it.each([
        ["the door of the RuneScape Guide's house", { x: 3094, y: 3106 }, 3014, { x: 3098, y: 3107 }],
        ['the furnace in the caves', { x: 3081, y: 9500 }, 3044, null],
    ])(
        'has %s',
        async (_, at, objectId, tile) => {
            const scene = await Scene.create({ seed: 91 });
            try {
                scene.placePlayer({ at });
                const { player, time } = await scene.begin();
                await time.advance(3);
                const found = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === objectId);
                expect(found).toBeDefined();
                if (tile) {
                    expect([found!.at.x, found!.at.y]).toEqual([tile.x, tile.y]);
                }
            } finally {
                await scene.destroy();
            }
        },
        240_000,
    );
});
