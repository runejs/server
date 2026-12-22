import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Climbing an ordinary ladder or staircase says nothing in the chatbox. 2004scape's ~climb_ladder and its stairs
 * scripts send no message, and some 90 OSRS climbs of common ladders show none; of OSRS's staircases only Trouble
 * Brewing's talk. Up and down Camelot's south-west tower ladder (1747/1746) and its west staircase (1725/1726).
 */
describe('climbing an ordinary ladder or staircase', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const climbs: Array<{ what: string; level: number; said: string[] }> = [];

    /** Clicks the object, waits for the floor to change, and keeps what the chatbox gained meanwhile. */
    const climb = async (what: string, id: number, x: number, y: number, option: string): Promise<void> => {
        const object = (await player.look(10)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === x && e.at.y === y);
        if (!object) {
            throw new Error(`No ${what} (${id}) at ${x},${y} in view.`);
        }
        const levelBefore = (await player.look(0)).self.level;
        await player.click(object.ref, option);
        const said: string[] = [];
        for (let tick = 0; tick < 20; tick++) {
            const { observations } = await time.advance(1);
            for (const o of observations) {
                if (o.type === 'message.ReceiveChatboxMessage') {
                    said.push(String((o as { message?: string }).message));
                }
            }
            if ((await player.look(0)).self.level !== levelBefore) {
                break;
            }
        }
        await time.advance(2);
        climbs.push({ what, level: (await player.look(0)).self.level, said });
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 59 });
        scene.placePlayer({ at: { x: 2748, y: 3493 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        await climb('ladder up', 1747, 2747, 3493, 'Climb-up');
        await climb('ladder down', 1746, 2747, 3493, 'Climb-down');
        // Over to the foot of the west staircase, where the stairs scene starts
        scene.world.findPlayer(scene.username)!.teleport(new Position(2752, 3508, 0));
        await time.advance(3);
        await climb('staircase up', 1725, 2750, 3510, 'Climb-up');
        await climb('staircase down', 1726, 2750, 3511, 'Climb-down');
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes the player up and down each', () => {
        expect(climbs.map(each => [each.what, each.level])).toEqual([
            ['ladder up', 1],
            ['ladder down', 0],
            ['staircase up', 1],
            ['staircase down', 0],
        ]);
    });

    it('sends no message for any of the climbs', () => {
        for (const each of climbs) {
            expect({ what: each.what, said: each.said }).toEqual({ what: each.what, said: [] });
        }
    });
});
