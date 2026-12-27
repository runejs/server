import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { Look, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The ladders between the surface and the dungeons 6400 tiles north of it, as 2004Scape's loc_1754, loc_1755,
 * loc_1757 and loc_1759 have them: the player is held the arrive delay beside the ladder, bends down (827) or reaches
 * up (828) the tick after, and lands straight below or above the tile they climbed from a tick later. 1754 and 1757
 * used to do nothing at all, and every ladder down played the reach up, as only 1759 does on record.
 */
describe('the dungeon ladders', () => {
    type Tile = { x: number; y: number };
    const REACH_UP = 828;
    const BEND_DOWN = 827;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;

    interface Climb {
        /** Ticks the player was shown on the tile they walked up to before the animation. */
        shownBeside: number;
        animation: number;
        from: Tile;
        to: Tile;
        /** Ticks from the animation to the landing. */
        ticksToLand: number;
    }

    const climb = async (start: Tile, id: number, at: Tile, option: string): Promise<Climb> => {
        self().teleport(new Position(start.x, start.y, 0));
        await time.advance(3);
        const ladder = (await player.look(12)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === at.x && e.at.y === at.y);
        if (!ladder) {
            throw new Error(`No ladder ${id} at ${at.x},${at.y} in view.`);
        }
        await player.click(ladder.ref, option);
        const positions: string[] = [];
        let animation = -1;
        let look: Look = await player.look(0);
        for (let tick = 0; tick < 20 && animation === -1; tick++) {
            const { observations } = await time.advance(1);
            look = await player.look(0);
            const played = observations.find((o: Observation) => o.type === 'self.animation' && (o as { id?: number }).id !== -1);
            if (played) {
                animation = (played as { id?: number }).id ?? -1;
                break;
            }
            positions.push(`${look.self.position.x},${look.self.position.y}`);
        }
        const from = { x: look.self.position.x, y: look.self.position.y };
        const here = `${from.x},${from.y}`;
        let ticksToLand = 0;
        while (Math.abs(look.self.position.y - from.y) < 6000 && ticksToLand < 5) {
            await time.advance(1);
            ticksToLand++;
            look = await player.look(0);
        }
        return {
            shownBeside: positions.filter(position => position === here).length,
            animation,
            from,
            to: { x: look.self.position.x, y: look.self.position.y },
            ticksToLand,
        };
    };

    let down1754: Climb;
    let down1759: Climb;
    let up1755: Climb;
    let up1757: Climb;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 46 });
        scene.placePlayer({ at: { x: 3230, y: 3501, level: 0 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);

        down1754 = await climb({ x: 3230, y: 3501 }, 1754, { x: 3230, y: 3504 }, 'Climb-down');
        down1759 = await climb({ x: 2884, y: 3394 }, 1759, { x: 2884, y: 3397 }, 'Climb-Down');
        up1755 = await climb({ x: 3113, y: 9849 }, 1755, { x: 3116, y: 9852 }, 'Climb-up');
        up1757 = await climb({ x: 3016, y: 9847 }, 1757, { x: 3019, y: 9850 }, 'Climb-up');
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes a player down a 1754, bending down, below where they stood', () => {
        expect(down1754.animation).toBe(BEND_DOWN);
        expect(down1754.to).toEqual({ x: down1754.from.x, y: down1754.from.y + 6400 });
    });

    it('takes a player down a 1759, reaching, as OSRS 358 t1364 has it', () => {
        expect(down1759.animation).toBe(REACH_UP);
        expect(down1759.to).toEqual({ x: down1759.from.x, y: down1759.from.y + 6400 });
    });

    it('takes a player up a 1755 and a 1757, reaching up, above where they stood', () => {
        expect([up1755.animation, up1757.animation]).toEqual([REACH_UP, REACH_UP]);
        expect(up1755.to).toEqual({ x: up1755.from.x, y: up1755.from.y - 6400 });
        expect(up1757.to).toEqual({ x: up1757.from.x, y: up1757.from.y - 6400 });
    });

    it('holds the player the arrive delay beside the ladder first, and climbs a tick after the animation', () => {
        expect([down1754.shownBeside, up1755.shownBeside, up1757.shownBeside]).toEqual([2, 2, 2]);
        expect([down1754.ticksToLand, up1755.ticksToLand, up1757.ticksToLand]).toEqual([1, 1, 1]);
    });
});
