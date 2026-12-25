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
     * Takes what is put there, and says tick by tick from the click where the player is, whether the hand goes out, whether it is
     * heard, and whether they have it by then.
     */
    const takes = async (at: Position, from: Position): Promise<string[]> => {
        const self = scene.world.findPlayer(scene.username)!;
        self.inventory.clear();
        self.settings.runEnabled = false;
        self.teleport(from);
        const put = self.instance.spawnWorldItem({ itemId: shearsId(), amount: 1 }, at);
        await time.advance(3);
        const lying = (await player.look(6)).groundItems.find(item => item.id === shearsId() && item.at.x === at.x && item.at.y === at.y)!;
        await player.click(lying.ref, 'Take');
        const ticks: string[] = [];
        for (let tick = 1; tick <= 6; tick++) {
            const { observations } = await time.advance(1);
            const hand = observations.some(each => each.type === 'self.animation' && Number(each.id) === REACH_OUT);
            const heard = observations.some(each => each.type === 'message.PlaySound' && Number(each.soundId) === PICK);
            ticks.push([self.position.x, hand && 'hand', heard && 'heard', put.removed && 'taken'].filter(Boolean).join(' '));
        }
        return ticks;
    };

    it('is reached for two ticks after the last step: hand, sound and item together', async () => {
        expect(await takes(TABLE, new Position(3189, 3272, 0))).toEqual([
            '3190',
            '3191',
            '3191',
            '3191 hand heard taken',
            '3191 taken',
            '3191 taken',
        ]);
    }, 120_000);

    it('is reached for a tick after the click from beside it', async () => {
        const [clicked, next] = await takes(TABLE, new Position(3191, 3272, 0));
        expect([clicked, next]).toEqual(['3191', '3191 hand heard taken']);
    }, 120_000);

    it('comes from the floor a tick after the last step, without the hand', async () => {
        expect(await takes(new Position(3190, 3272, 0), new Position(3189, 3272, 0))).toEqual([
            '3190',
            '3190 heard taken',
            '3190 taken',
            '3190 taken',
            '3190 taken',
            '3190 taken',
        ]);
    }, 120_000);
});
