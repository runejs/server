import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * An item lying on a table is clicked where the client draws it, raised by the table's height: shears put where
 * Fred the Farmer's lie (3192, 3272, on the 435's table 12971). The harness used to point at the floor beneath, where its menu was empty.
 */
const TABLE = new Position(3192, 3272, 0);
/** human_pickuptable and pick2. */
const REACH_OUT = 832;
const PICK = 2582;
const shearsId = (): number => findItem('rs:shears')!.gameId;

describe('an item on a table', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: { x: 3191, y: 3272 } });
        ({ player, time } = await scene.begin());
        scene.world.findPlayer(scene.username)!.instance.spawnWorldItem({ itemId: shearsId(), amount: 1 }, TABLE);
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is offered Take, and taken', async () => {
        const shears = (await player.look(4)).groundItems.find(item => item.id === shearsId())!;
        expect(shears).toBeDefined();
        expect((await player.menuFor(shears.ref)).options).toContain('Take');
        await player.click(shears.ref, 'Take');
        await time.advance(5);
        expect(scene.world.findPlayer(scene.username)!.inventory.has(shearsId())).toBe(true);
    });

    /**
     * Puts shears there, has the player take them from where they are set, and says where they ended up, in which tick after the
     * click the last step and the item came, and whether the hand and the sound came with it.
     */
    const takes = async (at: Position, from: Position) => {
        const self = scene.world.findPlayer(scene.username)!;
        self.inventory.clear();
        self.settings.runEnabled = false;
        self.teleport(from);
        const put = self.instance.spawnWorldItem({ itemId: shearsId(), amount: 1 }, at);
        await time.advance(3);
        const lying = (await player.look(6)).groundItems.find(item => item.id === shearsId() && item.at.x === at.x && item.at.y === at.y)!;
        await player.click(lying.ref, 'Take');
        let lastStep = 0;
        let stood = self.position.x;
        for (let tick = 1; tick <= 10; tick++) {
            const { observations } = await time.advance(1);
            if (self.position.x !== stood) {
                stood = self.position.x;
                lastStep = tick;
            }
            if (put.removed) {
                const hand = observations.some(each => each.type === 'self.animation' && Number(each.id) === REACH_OUT);
                const heard = observations.some(each => each.type === 'message.PlaySound' && Number(each.soundId) === PICK);
                return { stood, lastStep, taken: tick, hand, heard };
            }
        }
        return { stood, lastStep, taken: null };
    };

    it('is walked to and reached for: hand, sound and item together, two ticks after the last step', async () => {
        const { lastStep, taken, ...how } = await takes(TABLE, new Position(3189, 3272, 0));
        expect(how).toEqual({ stood: 3191, hand: true, heard: true });
        expect(taken! - lastStep).toBe(2);
    }, 120_000);

    it('lying on the floor beside the player is stepped onto, and comes a tick after the step without the hand', async () => {
        const { lastStep, taken, ...how } = await takes(new Position(3190, 3272, 0), new Position(3189, 3272, 0));
        expect(how).toEqual({ stood: 3190, hand: false, heard: true });
        expect(taken! - lastStep).toBe(1);
    }, 120_000);

    it('takes a tick longer off a table than off the floor, for whoever is there already', async () => {
        const floor = await takes(new Position(3191, 3272, 0), new Position(3191, 3272, 0));
        const table = await takes(TABLE, new Position(3191, 3272, 0));
        expect([floor.hand, table.hand]).toEqual([false, true]);
        expect(table.taken! - floor.taken!).toBe(1);
    }, 120_000);
});
