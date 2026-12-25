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

    /** Takes it, and says in which tick from the click each thing came: the last step, the hand, the item. */
    const takes = async (at: Position, from: Position) => {
        const self = scene.world.findPlayer(scene.username)!;
        self.inventory.clear();
        self.teleport(from);
        self.instance.spawnWorldItem({ itemId: shearsId(), amount: 1 }, at);
        await time.advance(3);
        const lying = (await player.look(6)).groundItems.find(item => item.id === shearsId() && item.at.x === at.x && item.at.y === at.y)!;
        await player.click(lying.ref, 'Take');
        let [step, hand, sound, item] = [0, 0, 0, 0];
        for (let tick = 1; tick <= 8; tick++) {
            const before = self.position.key;
            const { observations } = await time.advance(1);
            step = self.position.key !== before ? tick : step;
            hand ||= observations.some(each => each.type === 'self.animation' && Number(each.id) === REACH_OUT) ? tick : 0;
            sound ||= observations.some(each => each.type === 'message.PlaySound' && Number(each.soundId) === PICK) ? tick : 0;
            item ||= self.inventory.has(shearsId()) ? tick : 0;
        }
        return { step, hand, sound, item };
    };

    it('is taken two ticks after the last step, hand, sound and item together, and one after the click from beside it', async () => {
        const walked = await takes(TABLE, new Position(3189, 3272, 0));
        expect(walked.step).toBeGreaterThan(0);
        expect([walked.hand, walked.sound, walked.item].map(tick => tick - walked.step)).toEqual([2, 2, 2]);
        const beside = await takes(TABLE, new Position(3191, 3272, 0));
        expect(beside.step).toBe(0);
        // The click is played in the first tick
        expect([beside.hand, beside.sound, beside.item]).toEqual([2, 2, 2]);
    }, 120_000);

    it('comes from the floor a tick after the last step, without the hand', async () => {
        const floor = await takes(new Position(3190, 3272, 0), new Position(3188, 3272, 0));
        expect(floor.hand).toBe(0);
        expect([floor.sound, floor.item].map(tick => tick - floor.step)).toEqual([1, 1]);
    }, 120_000);
});
