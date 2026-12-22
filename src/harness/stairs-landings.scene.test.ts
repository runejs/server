import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Staircases the 435 map has that once said "These stairs do not lead anywhere yet.", landed where Lost City 377's
 * stairs.rs2 lands them: Burthorpe's pub up and down, the Crafting Guild's spiral down, and Port Sarim's two.
 */
const CLIMBS = [
    { where: 'Burthorpe pub, up', id: 1722, at: [2914, 3539, 0], from: [2913, 3539, 0], option: 'Climb-up', to: [2914, 3542, 1] },
    { where: 'Burthorpe pub, down', id: 1723, at: [2914, 3540, 1], from: [2914, 3542, 1], option: 'Climb-down', to: [2914, 3538, 0] },
    { where: 'Crafting Guild, down', id: 9584, at: [2932, 3282, 1], from: [2933, 3282, 1], option: 'Climb-down', to: [2932, 3281, 0] },
    { where: 'Port Sarim, down', id: 9584, at: [3024, 3261, 1], from: [3025, 3261, 1], option: 'Climb-down', to: [3025, 3261, 0] },
    { where: 'Port Sarim, down (south)', id: 9584, at: [3026, 3248, 1], from: [3025, 3248, 1], option: 'Climb-down', to: [3025, 3248, 0] },
    { where: "Draynor's copy, up", id: 7057, at: [2130, 4915, 0], from: [2129, 4915, 0], option: 'Climb-up', to: [2133, 4915, 1] },
    { where: "Draynor's copy, down", id: 7056, at: [2131, 4915, 1], from: [2133, 4915, 1], option: 'Climb-down', to: [2129, 4915, 0] },
    { where: 'square 44_79, up', id: 1722, at: [2841, 5093, 0], from: [2841, 5092, 0], option: 'Climb-up', to: [2841, 5096, 1] },
    { where: 'square 44_79, down', id: 1723, at: [2841, 5094, 1], from: [2841, 5096, 1], option: 'Climb-down', to: [2841, 5092, 0] },
    { where: "the lighthouse's copy, up", id: 4568, at: [2442, 4600, 0], from: [2442, 4602, 0], option: 'Climb-up', to: [2441, 4601, 1] },
] as const;

describe('staircases landed from Lost City 377', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const results: Array<{ where: string; landed: string; said: string[] }> = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 73 });
        scene.placePlayer({ at: { x: 2913, y: 3539 } });
        ({ player, time } = await scene.begin());
        const me = scene.world.findPlayer(scene.username)!;
        for (const climb of CLIMBS) {
            me.teleport(new Position(climb.from[0], climb.from[1], climb.from[2]));
            await time.advance(3);
            const stairs = (await player.look(6)).entities.find(
                e => e.type === 'object' && e.id === climb.id && e.at.x === climb.at[0] && e.at.y === climb.at[1],
            );
            if (!stairs) {
                results.push({ where: climb.where, landed: 'stairs not in view', said: [] });
                continue;
            }
            await player.click(stairs.ref, climb.option);
            const said: string[] = [];
            for (let tick = 0; tick < 10; tick++) {
                for (const o of (await time.advance(1)).observations) {
                    if (o.type === 'message.ReceiveChatboxMessage') {
                        said.push(String((o as { message?: string }).message));
                    }
                }
            }
            results.push({ where: climb.where, landed: `${me.position.x},${me.position.y},${me.position.level}`, said });
        }
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lands each where Lost City 377 lands it, without a word', () => {
        expect(results).toEqual(CLIMBS.map(climb => ({ where: climb.where, landed: climb.to.join(','), said: [] })));
    });
});
