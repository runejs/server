import { Position } from '@engine/world/position';
import type { GroundItemView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The world's ground items, imported from Lost City 377's maps (data/config/item-spawns/imported, npm run
 * items:spawns): Fred's shears, the cow field's bucket, the Lumbridge castle kitchen's bowl, pot, jug and knife, the
 * castle's top-floor bronze pickaxes, Draynor Manor's bucket, and the bolts upstairs in Port Sarim, as the client sees them. The 2020 test pile of 25
 * coins outside the castle is gone.
 */
describe('the world ground items', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;

    const itemsAround = async (x: number, y: number, level = 0): Promise<GroundItemView[]> => {
        self().teleport(new Position(x, y, level));
        await time.advance(3);
        return (await player.look(10)).groundItems;
    };

    const named = (items: GroundItemView[], name: string): string[] =>
        items.filter(item => item.name === name).map(item => `${item.at.x},${item.at.y}`);

    let fredsField: GroundItemView[];
    let cowField: GroundItemView[];
    let kitchen: GroundItemView[];
    let castleTop: GroundItemView[];
    let draynorManor: GroundItemView[];
    let outsideCastle: GroundItemView[];
    let portSarim: GroundItemView[][];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1735, leaveOutItemSpawns: [] });
        scene.placePlayer({ at: { x: 3190, y: 3272 } });
        ({ player, time } = await scene.begin());
        fredsField = await itemsAround(3190, 3272);
        cowField = await itemsAround(3225, 3292);
        kitchen = await itemsAround(3208, 3216);
        castleTop = await itemsAround(3229, 3219, 2);
        draynorManor = await itemsAround(3119, 3361);
        outsideCastle = await itemsAround(3211, 3238);
        portSarim = [await itemsAround(3015, 3244, 1), await itemsAround(3027, 3259, 1)];
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("has the shears in Fred's house and a bucket in the cow field", () => {
        expect(named(fredsField, 'Shears')).toEqual(['3192,3272']);
        expect(named(cowField, 'Bucket')).toEqual(['3225,3294']);
    });

    it("has the kitchen's bowl, pot, jug and knife on the table, and the bronze pickaxes upstairs", () => {
        expect([named(kitchen, 'Bowl'), named(kitchen, 'Pot'), named(kitchen, 'Jug'), named(kitchen, 'Knife')]).toEqual([
            ['3208,3214'],
            ['3209,3214'],
            ['3211,3212'],
            ['3205,3212'],
        ]);
        expect(named(castleTop, 'Bronze pickaxe').sort()).toEqual(['3229,3215', '3229,3223']);
    });

    it("has Draynor Manor's bucket by the spade", () => {
        expect(named(draynorManor, 'Bucket')).toEqual(['3121,3359']);
        expect(named(draynorManor, 'Spade')).toEqual(['3120,3359']);
    });

    // Jagex's manual, 2 November 2006: "a couple of spawn points in the houses west of the Rusty Anchor"
    it('has bronze bolts upstairs in two houses of Port Sarim', () => {
        expect(portSarim.map(items => named(items, 'Bronze bolts'))).toEqual([['3016,3244'], ['3028,3259']]);
    });

    it('has no coins outside Lumbridge castle', () => {
        expect(named(outsideCastle, 'Coins')).toEqual([]);
    });
});
