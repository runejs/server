import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** One thing on the ground and two who come for it in the same tick, from either side: one has it, and there is one of it. */
describe('one item and two takers', () => {
    const SWORD = gameId('rs:rune_scimitar');
    const AT = { x: 3230, y: 3218 };
    const STEPS = 3;

    let scene: Scene;
    let time: Lockstep;
    let channels: PlayerChannel[];

    const players = (): Player[] => [scene.username, scene.secondUsername].map(name => scene.world.findPlayer(name)!);
    const held = (itemId: number): number[] => players().map(({ inventory }) => inventory.amount(itemId));
    const lying = async (itemId: number) =>
        (await channels[0].look(8)).groundItems.filter(({ id, at }) => id === itemId && at.x === AT.x && at.y === AT.y);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 212 });
        scene.placePlayer({ at: { x: AT.x - STEPS, y: AT.y } });
        scene.placeSecondPlayer({ at: { x: AT.x + STEPS, y: AT.y } });
        const begun = await scene.begin();
        time = begun.time;
        channels = [begun.player, begun.second!];
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** Both on their sides of it, then both clicks before one tick; walks as far, and says who stood on it when. */
    const bothTake = async (itemId: number): Promise<number[]> => {
        players().forEach((player, side) => {
            player.inventory.clear();
            player.settings.runEnabled = false;
            player.teleport(new Position(AT.x + (side ? STEPS : -STEPS), AT.y, 0));
        });
        await time.advanceAll(3);
        for (const channel of channels) {
            const item = (await channel.look(8)).groundItems.find(({ id, at }) => id === itemId && at.x === AT.x && at.y === AT.y)!;
            await channel.click(item.ref, 'Take');
        }
        const arrived = [0, 0];
        for (let tick = 1; tick <= 8; tick++) {
            await time.advanceAll(1);
            players().forEach(({ position }, side) => {
                arrived[side] ||= position.x === AT.x && position.y === AT.y ? tick : 0;
            });
        }
        return arrived;
    };

    it('what lies there is taken by one of them', async () => {
        scene.world.globalInstance.spawnWorldItem({ itemId: SWORD, amount: 1 }, new Position(AT.x, AT.y, 0));
        const [one, other] = await bothTake(SWORD);
        // The case it is about: they come onto its tile in the same tick
        expect(one).toBeGreaterThan(0);
        expect(other).toBe(one);
        expect(held(SWORD).sort()).toEqual([0, 1]);
        expect(await lying(SWORD)).toEqual([]);
    }, 120_000);

    it('what comes back there comes back once', async () => {
        const BACK_AFTER = 20;
        scene.world.globalInstance.spawnWorldItem({ itemId: SWORD, amount: 1 }, new Position(AT.x, AT.y, 0), { respawns: BACK_AFTER });
        const [one, other] = await bothTake(SWORD);
        expect(other).toBe(one);
        expect(held(SWORD).sort()).toEqual([0, 1]);
        await time.advanceAll(BACK_AFTER + 2);
        expect(await lying(SWORD)).toHaveLength(1);
    }, 120_000);
});
