import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * How long a player who walked up stands beside an object before the item they used on it does something, as OSRS's recordings have it:
 * a tick for water and what is forged, two for a fire, a range, a sandpit and the runes' ruins, whose scripts wait the arrive delay;
 * ore at a furnace by Lost City 377. Used from right beside, all of them answer in the tick of the click.
 */
describe('an item used on an object that was walked to', () => {
    /** Lumbridge's courtyard. */
    const START = { x: 3222, y: 3218 };
    const APART = 4;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1414 });
        scene.placePlayer({ at: START, skills: { cooking: 99, smithing: 99 }, settings: { runEnabled: false } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    const answers = (observations: Observation[]): boolean =>
        observations.some(({ type, id }) => type === 'self.animation' && (id as number) > 0);

    /** Ticks the player is seen on the tile they used it from before their first gesture; and the same, used again from there. */
    const arrivals = async (objectId: number, item: string): Promise<[walked: number, inPlace: number]> => {
        const { instance } = self();
        const object = { objectId, x: START.x + APART, y: START.y, level: 0, type: 10, orientation: 0 } as LandscapeObject;
        instance.spawnGameObject(object);
        const use = async (): Promise<number> => {
            // Whatever they were still at ends for want of anything to go on with
            self().inventory.clear();
            await time.advance(6);
            self().giveItem(gameId(item));
            await time.advance(1);
            const target = `object:${objectId}@${object.x},${object.y}`;
            await player.openTab(3);
            await time.advance(1);
            await player.click('item:0', 'Use');
            const row = (await player.menuFor(target)).menu.find(({ option }) => option.startsWith('Use'))!;
            await player.click(target, row.option);
            const stood: string[] = [];
            for (let tick = 0; tick < 20; tick++) {
                const { observations } = await time.advance(1);
                const here = self().position.key;
                if (answers(observations)) {
                    return stood.filter(at => at === here).length;
                }
                stood.push(here);
            }
            throw new Error(`${item} on ${objectId} came to nothing`);
        };
        const walked = await use();
        const inPlace = await use();
        instance.despawnGameObject(object);
        self().teleport(new Position(START.x, START.y, 0));
        await time.advance(2);
        return [walked, inPlace];
    };

    it('answers a tick after the last step at a fountain', async () => {
        expect((await arrivals(879, 'rs:bucket'))[0]).toBe(1);
    }, 120_000);

    it.each([
        ['a fire', 2732, 'rs:raw_shrimp'],
        ['a sandpit', 2645, 'rs:bucket'],
        ['a furnace, given ore', 11666, 'rs:silver_ore'],
    ])(
        'answers two ticks after the last step at %s, and at once to one who stands there',
        async (_name, objectId, item) => {
            // A click is taken in the second tick from here, so that one in place is "at once"
            expect(await arrivals(objectId, item)).toEqual([2, 1]);
        },
        120_000,
    );
});
